import { describe, it, expect } from 'vitest';

import { splitShadowRootCss } from '../split-shadow-root-css';

describe('Shadow Root Utils', () => {
  describe('splitShadowRootCss', () => {
    const font = '@font-face{font-family:Example;src:local(Example)}';
    const property =
      '@property --accent{syntax:"<color>";inherits:false;initial-value:red}';

    it.each([
      ['', ''],
      [' \n\t ', ''],
      [
        '  .one { color: red }\n.two { color: blue }  ',
        '.one { color: red }\n.two { color: blue }',
      ],
      [
        '@import "theme.css";@keyframes fade{to{opacity:0}}',
        '@import "theme.css";@keyframes fade{to{opacity:0}}',
      ],
    ])('should trim only the outer whitespace of %j', (css, shadowCss) => {
      expect(splitShadowRootCss(css)).toEqual({ shadowCss, documentCss: '' });
    });

    it.each([
      ['a comment', '/* @font-face { font-family: fake } */ .one {}'],
      ['a string', '.one::before { content: "@property --fake {}" }'],
      ['an escaped selector', String.raw`.\@font-face { color: red }`],
      ['an attribute selector', '[title="@font-face{}"] { color: red }'],
      ['an unquoted URL', '.one { background: url(images/@font-face.svg) }'],
      [
        'a custom property',
        ':host { --value: @property --fake {}; --other: @font-face {} }',
      ],
      ['a keyframe', '@keyframes spin { from { --x: @font-face {} } }'],
      [
        'a supports condition',
        '@supports (--value: @property --fake {}) { .one {} }',
      ],
      [
        'an unknown at-rule',
        '@unknown { @font-face{font-family:x;src:local(x)} }',
      ],
      ['a longer at-rule name', '@property-group --x {} @font-face-extra {}'],
      ['a numeric suffix', '@property2{} @font-face2{}'],
      ['an escaped suffix', String.raw`@property\31 --x{} @font-face\32 {}`],
      [
        'a statement without a block',
        '@property --x; .one {} @font-face; .two {}',
      ],
    ])(
      'should ignore lookalikes in %s and still extract later rules',
      (_, css) => {
        expect(splitShadowRootCss(css)).toEqual({
          shadowCss: css,
          documentCss: '',
        });
        expect(splitShadowRootCss(css + font + '.after{}' + property)).toEqual({
          shadowCss: css + '.after{}',
          documentCss: font + property,
        });
      },
    );

    it('should leave a stylesheet with no registrations in the shadow root', () => {
      const css =
        '@layer a, b; @media (width > 10px) { .one { color: green } }';
      expect(splitShadowRootCss(css)).toEqual({
        shadowCss: css,
        documentCss: '',
      });
    });

    it('should extract adjacent document rules without any shadow CSS', () => {
      const css = font + property;

      expect(splitShadowRootCss(`  ${css}\n`)).toEqual({
        shadowCss: '',
        documentCss: css,
      });
    });

    it('should keep trailing styles after the last escaped registration', () => {
      const escaped = String.raw`@\70 roperty --x{syntax:"*";inherits:false}`;
      const between = '.note{content:"@font-face{}"}/* @property */';
      const tail = '@media print{.a{color:red}}@layer theme{.b{color:blue}}';

      expect(splitShadowRootCss(font + between + escaped + tail)).toEqual({
        shadowCss: between + tail,
        documentCss: font + escaped,
      });
    });

    it('should finish open groups after the last registration', () => {
      const opening = '@media screen{\n  @supports (display:grid){';
      const closing = '\n  }\n}';
      const style = '.inside{color:red}';

      expect(
        splitShadowRootCss(opening + font + style + closing + '.after{}'),
      ).toEqual({
        shadowCss: opening + style + closing + '.after{}',
        documentCss: opening + font + closing,
      });
    });

    it('should resume an at-rule prelude after a nested block', () => {
      const statement = '@custom fn({x:y}; "}") /* ; */;';
      const block = '@unknown{a:b;c:d}';

      expect(splitShadowRootCss(statement + font + block + property)).toEqual({
        shadowCss: statement + block,
        documentCss: font + property,
      });
    });

    it('should preserve repeated rules and their preceding whitespace', () => {
      const rule = '@font-face{font-family:x;src:local(x)}';

      expect(
        splitShadowRootCss(`${rule}/* keep */.one{}\r\n\t${rule}.two{}`),
      ).toEqual({
        shadowCss: '/* keep */.one{}.two{}',
        documentCss: `${rule}\r\n\t${rule}`,
      });
    });

    it.each([
      '@FONT-FACE{font-family:x;src:local(x)}',
      '@PrOpErTy --x{syntax:"*";inherits:false}',
      String.raw`@f\6f nt-face{font-family:x;src:local(x)}`,
      String.raw`@\70 roperty --x{syntax:"*";inherits:false}`,
      '@font-face/**/{font-family:"}";src:local(x)}',
      String.raw`@font-face{font-family:'it\'s }';src:local(x)}`,
      String.raw`@font-face{font-family:a\}b;src:local(x)}`,
      '@font-face{font-family:x;/* } */src:url("a}.woff2")}',
      '@font-face{font-family:x;src:url(a}.woff2)}',
      '@font-face{font-family:x;src:URL( fonts/a}b.woff2 )}',
      '@font-face{font-family:x;src:url( "fonts/a}b.woff2" )}',
      '@font-face{font-family:x;src:url(a/*b.woff2)}',
      String.raw`@font-face{font-family:x;src:u\72 l(a/*b.woff2)}`,
      String.raw`@font-face{font-family:x;src:\75 rl(a{b.woff2)}`,
      String.raw`@font-face{font-family:x;src:url(a\)}.woff2)}`,
      '@property --x{syntax:"*";inherits:false;initial-value:{a:b}}',
    ])('should extract the complete %s rule', (rule) => {
      expect(splitShadowRootCss(`.one{}${rule}.two{}`)).toEqual({
        shadowCss: '.one{}.two{}',
        documentCss: rule,
      });
    });

    it.each([
      'url',
      String.raw`u\72l`,
      String.raw`\000075 rl`,
      String.raw`U\R\4c`,
      String.raw`ur\6c`,
    ])('should treat comment markers inside %s() as URL text', (url) => {
      const shadowCss = `.icon{background:${url}(/icons/*/logo.svg)}`;
      const documentCss = `@font-face{font-family:Test;src:${url}(/fonts/*/a.woff2)}`;
      expect(splitShadowRootCss(shadowCss + documentCss)).toEqual({
        shadowCss,
        documentCss,
      });
    });

    it.each(['#url', '@url', 'myurl', 'custom-url'])(
      'should read comments normally inside %s()',
      (name) => {
        const css = `:root{--value:${name}(/* ) " */)}`;
        expect(splitShadowRootCss(css + font)).toEqual({
          shadowCss: css,
          documentCss: font,
        });
      },
    );

    it.each([
      String.raw`.icon{background:u\72l(a[b)}`,
      String.raw`.icon{background:\75\72\6c (a/*b)}`,
      '.icon{content:"oops\n}',
      String.raw`.icon\'{color:red}`,
      '@custom fn(a;@property --inside{}) [b;@font-face{}];',
      '.icon{--my-value:fn([{}]);content:"continued\\\r\n}"}',
    ])('should find a rule following %s', (css) => {
      expect(splitShadowRootCss(css + property)).toEqual({
        shadowCss: css,
        documentCss: property,
      });
    });

    it('should treat literal U+FEFF as part of a name even at the start', () => {
      const rule = '@property --x{syntax:"*";inherits:false}';
      const css = '\uFEFF' + rule + '.one{}\uFEFF' + font;
      expect(splitShadowRootCss(css)).toEqual({
        shadowCss: css,
        documentCss: '',
      });
    });

    it.each(['\uFEFF', '\uFFFE', '\u00A0'])(
      'should preserve non-CSS whitespace %j around shadow rules',
      (prefix) => {
        const local = prefix + font + '.one{}';
        expect(splitShadowRootCss('  ' + local + property)).toEqual({
          shadowCss: local,
          documentCss: property,
        });
        expect(splitShadowRootCss('  ' + prefix + '.one{}')).toEqual({
          shadowCss: prefix + '.one{}',
          documentCss: '',
        });
      },
    );

    it('should preserve boundaries across simple and escaped values in a group', () => {
      const first = '@property --x{syntax:"*";inherits:false}';
      const second = String.raw`@font-face{font-family:"a\"}";src:url(a\).woff2)}`;
      const style = '.one{--value:fn([{}]);color:red}';
      expect(
        splitShadowRootCss(`@media print{${first}${style}${second}}.two{}`),
      ).toEqual({
        shadowCss: `@media print{${style}}.two{}`,
        documentCss: `@media print{${first}${second}}`,
      });
    });

    it('should recognize rules inside top-level HTML comment delimiters', () => {
      expect(splitShadowRootCss(`<!-- ${font} -->`)).toEqual({
        shadowCss: '<!-- -->',
        documentCss: font,
      });
    });

    it('should keep the conditions and order of nested rules in both outputs', () => {
      const css = `@layer fonts {
  .one {}
  @media print {
    @font-face { font-family: a; src: local(a) }
    .two {}
    @supports (display: grid) {
      @property --x { syntax: "*"; inherits: false }
    }
    @font-face { font-family: b; src: local(b) }
  }
  @media screen { .three {} }
}`;

      expect(splitShadowRootCss(css)).toEqual({
        shadowCss: `@layer fonts {
  .one {}
  @media print {
    .two {}
    @supports (display: grid) {
    }
  }
  @media screen { .three {} }
}`,
        documentCss: `@layer{@layer fonts {
  @media print {
    @font-face { font-family: a; src: local(a) }
    @supports (display: grid) {
      @property --x { syntax: "*"; inherits: false }
    }
    @font-face { font-family: b; src: local(b) }
  }
}}`,
      });
    });

    it.each([
      '@MEDIA (min-width: 40em)',
      '@supports (display: grid)',
      '@supports (--value: {a:b})',
      '@-moz-document url-prefix("https://example.org/")',
      '@document url-prefix("https://example.org/")',
    ])(
      'should preserve the source of the %s wrapper in both outputs',
      (group) => {
        expect(splitShadowRootCss(`${group}{${font}}.one{}`)).toEqual({
          shadowCss: `${group}{}.one{}`,
          documentCss: `${group}{${font}}`,
        });
      },
    );

    it.each(['@container (width>1px)', '@scope (.a)', '@starting-style'])(
      'should extract global registrations from %s without moving local styles',
      (group) => {
        const style = '.a{color:blue}';
        expect(
          splitShadowRootCss(`${group}{${font}${style}${property}}`),
        ).toEqual({
          shadowCss: `${group}{${style}}`,
          documentCss: font + property,
        });
      },
    );

    it('should move conditional registrations without making them unconditional', () => {
      const media = `@media print{${font}}`;
      const supports = `@supports (display:grid){${property}}`;
      const last = '@property --size{syntax:"*";inherits:false}';
      expect(splitShadowRootCss(media + supports + last)).toEqual({
        shadowCss: '@media print{}@supports (display:grid){}',
        documentCss: media + supports + last,
      });
    });

    it('should keep an anonymous layer anonymous', () => {
      const css = `@layer{${font}}`;
      expect(splitShadowRootCss(css)).toEqual({
        shadowCss: '@layer{}',
        documentCss: css,
      });
    });

    it('should isolate a named layer from the host page', () => {
      const css = `@layer base{${font}}`;
      expect(splitShadowRootCss(css)).toEqual({
        shadowCss: '@layer base{}',
        documentCss: `@layer{${css}}`,
      });
    });

    it('should keep unlayered properties at their original priority when adding a layered font', () => {
      const layer = `@layer base{${font}}`;
      for (const css of [property + layer, layer + property]) {
        expect(splitShadowRootCss(css)).toEqual({
          shadowCss: '@layer base{}',
          documentCss: `@layer{${layer}}${property}`,
        });
      }
    });

    it('should preserve conditions on both layered and unlayered registrations', () => {
      const conditional = (rules: string) =>
        `@media print{@supports (display:grid){${rules}}}`;
      const layer = `@layer base{${font}}`;
      const css = conditional(property + layer + '.local{}');
      expect(splitShadowRootCss(css)).toEqual({
        shadowCss: conditional('@layer base{}.local{}'),
        documentCss: `@layer{${conditional(layer)}}${conditional(property)}`,
      });
    });

    it('should reuse an existing anonymous parent for nested layer names', () => {
      const css = `@layer{@layer base{${font}}}${property}`;
      expect(splitShadowRootCss(css)).toEqual({
        shadowCss: '@layer{@layer base{}}',
        documentCss: css,
      });
    });

    it('should isolate reopened layers together across unlayered registrations', () => {
      const order = '@layer base,theme;';
      const theme = `@layer theme{${property}}`;
      const base = `@layer base{${font}}`;
      const css = order + theme + property + base + font + theme;
      expect(splitShadowRootCss(css)).toEqual({
        shadowCss: order + '@layer theme{}@layer base{}@layer theme{}',
        documentCss: `@layer{${order}${theme}${base}${theme}}${property}${font}`,
      });
    });

    // The red registration wins when z is declared before a. Keep both
    // registrations in one anonymous layer so the page's own a/z order is safe.
    it.each([
      ['@layer z,a;', '@layer z,a;'],
      ['@layer z{}', '@layer z{}'],
      ['@layer z{.local{}}', '@layer z{}'],
      ['@media screen{@layer z,a;}', '@media screen{@layer z,a;}'],
      ['@media print{@layer z,a;}', '@media print{@layer z,a;}'],
      ['@layer theme,base;', ''],
      ['@layer Z,A;', ''],
      ['@layer z(foo);', ''],
      ['@layer theme /*, z */;', ''],
      ['@layer theme,/**/z;', '@layer theme,/**/z;'],
      [String.raw`@layer theme\,z;`, ''],
      [String.raw`@layer \7a ,a;`, String.raw`@layer \7a ,a;`],
    ])('should preserve relevant layer order from %s', (prefix, order) => {
      const first = `@layer a{${property}}`;
      const second =
        '@layer z{@property --accent{syntax:"<color>";inherits:false;initial-value:blue}}';
      expect(splitShadowRootCss(prefix + first + second)).toEqual({
        shadowCss: prefix + '@layer a{}@layer z{}',
        documentCss: `@layer{${order}${first}${second}}`,
      });
    });

    it('should preserve layer order declared outside nested conditions', () => {
      const order = '@layer z,a;';
      const first = '@layer a{@font-face{font-family:first;src:local(first)}}';
      const second =
        '@layer z{@font-face{font-family:second;src:local(second)}}';
      const css = `${order}@media print{@supports (display:grid){${first}${second}}}`;

      expect(splitShadowRootCss(css)).toEqual({
        shadowCss: `${order}@media print{@supports (display:grid){@layer a{}@layer z{}}}`,
        documentCss: `@layer{${css}}`,
      });
    });

    it('should leave layer ordering in the shadow root for an unlayered font', () => {
      const css = '@layer theme,base;@layer theme{.one{}}';
      expect(splitShadowRootCss(css + font)).toEqual({
        shadowCss: css,
        documentCss: font,
      });
    });

    it('should distinguish nested layer names from escaped dots', () => {
      const unrelated = String.raw`@layer base\.a,base\.z;`;
      const order = '@layer base.z,base.a;';
      const target = `@layer base{@layer a{${property}}@layer z{${font}}}`;
      expect(splitShadowRootCss(unrelated + order + target)).toEqual({
        shadowCss: unrelated + order + '@layer base{@layer a{}@layer z{}}',
        documentCss: `@layer{${order}${target}}`,
      });
    });

    it.each([
      [String.raw`one\,two`, String.raw`one\2c two`],
      [String.raw`one\.two`, String.raw`one\2e two`],
      [String.raw`\31 st`, String.raw`\000031st`],
      [String.raw`-\7a`, '-z'],
    ])('should match equivalent layer names %s and %s', (first, second) => {
      const order = `@layer other, /* . , */ ${first};`;
      const layer = `@layer ${second}`;
      const css = `@layer base{${order}${layer}{${font}}}`;
      expect(splitShadowRootCss(css)).toEqual({
        shadowCss: `@layer base{${order}${layer}{}}`,
        documentCss: `@layer{${css}}`,
      });
    });

    it('should leave a rule ignored after a stray semicolon at the top level', () => {
      const css = `.a{};${font}.b{color:green}`;
      expect(splitShadowRootCss(css + property)).toEqual({
        shadowCss: css,
        documentCss: property,
      });
    });

    it.each(['.a{color:red}}', '}}/* comment */', '@unknown }'])(
      'should keep the ignored block after %s with the unmatched brace',
      (prefix) => {
        const css = prefix + font + '.b{color:green}';
        expect(splitShadowRootCss(css + property)).toEqual({
          shadowCss: css,
          documentCss: property,
        });
      },
    );

    it('should resume after an invalid at-rule ending in a semicolon', () => {
      expect(splitShadowRootCss(`@unknown };${font}`)).toEqual({
        shadowCss: '@unknown };',
        documentCss: font,
      });
    });

    it('should ignore a group with an unmatched brace in its prelude', () => {
      const invalid = `@layer base }@media all{${font}}`;
      expect(splitShadowRootCss(invalid + property)).toEqual({
        shadowCss: invalid,
        documentCss: property,
      });
    });

    it.each(['@scope (.a)', '@container (width>1px)', '@starting-style'])(
      'should preserve the context of a stray semicolon inside %s',
      (group) => {
        const css = `${group}{.a{};${font}.b{color:green}}`;
        expect(splitShadowRootCss(css)).toEqual({
          shadowCss: `${group}{.a{}.b{color:green}}`,
          documentCss: `${group}{;${font}}`,
        });
      },
    );

    it.each([
      `@scope (.a){@media all{; /* separator */ ${font}}}`,
      `@media all{;@scope (.a){${font}}}`,
    ])(
      'should retain nested wrappers around a stray semicolon in %s',
      (css) => {
        expect(splitShadowRootCss(css).documentCss).toBe(css);
      },
    );

    it.each([';', '; /* separator */ '])(
      'should keep %s with its rule inside a media query',
      (separator) => {
        // Firefox accepts this registration. Chrome and Safari ignore it.
        // Leaving the semicolon before .b would change which rule they ignore.
        expect(
          splitShadowRootCss(
            `@media print{.a{}${separator}${font}.b{color:green}}`,
          ),
        ).toEqual({
          shadowCss: '@media print{.a{}.b{color:green}}',
          documentCss: `@media print{${separator}${font}}`,
        });
      },
    );

    it.each([
      ['@layer base{', `@layer{@layer base{${font}}}`],
      ['@media print{', `@media print{${font}}`],
      [
        '@layer base{@media print{',
        `@layer{@layer base{@media print{${font}}}}`,
      ],
      [
        '@media print{@layer base{',
        `@layer{@media print{@layer base{${font}}}}`,
      ],
    ])(
      'should close %s at EOF around a complete registration',
      (group, documentCss) => {
        expect(splitShadowRootCss(group + '.a{}' + font)).toEqual({
          shadowCss: group + '.a{}',
          documentCss,
        });
      },
    );

    it('should move a complete font before an unfinished font in an unclosed group', () => {
      const tail = '@font-face{font-family:unfinished';
      expect(splitShadowRootCss('@media print{' + font + tail)).toEqual({
        shadowCss: '@media print{' + tail,
        documentCss: `@media print{${font}}`,
      });
    });

    it.each([
      ['an unterminated string', '@font-face { font-family: "unterminated }'],
      ['a property block', '.one {} @property --unfinished { syntax: "*"'],
      ['a comment', '/* @font-face { font-family: x }'],
    ])('should leave %s unfinished without losing earlier rules', (_, tail) => {
      expect(splitShadowRootCss(tail)).toEqual({
        shadowCss: tail,
        documentCss: '',
      });
      expect(splitShadowRootCss(font + '.before{}' + tail)).toEqual({
        shadowCss: '.before{}' + tail,
        documentCss: font,
      });
    });

    it('should leave deeply nested unfinished blocks intact', () => {
      const tail = '@font-face{'.repeat(8000) + '}';
      expect(splitShadowRootCss(property + tail)).toEqual({
        documentCss: property,
        shadowCss: tail,
      });
    });

    it('should extract @property and @font-face declarations from minified tailwindcss v4', () => {
      const css = `/*! tailwindcss v4.0.13 | MIT License | https://tailwindcss.com */@layer theme{:root,:host{--font-sans:ui-sans-serif,system-ui,sans-serif,"Apple Color Emoji","Segoe UI Emoji","Segoe UI Symbol","Noto Color Emoji";--font-mono:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,"Liberation Mono","Courier New",monospace;--spacing:.25rem;--container-3xl:48rem;--container-5xl:64rem;--text-lg:1.125rem;--text-lg--line-height:calc(1.75/1.125);--text-xl:1.25rem;--text-xl--line-height:calc(1.75/1.25);--text-2xl:1.5rem;--text-2xl--line-height:calc(2/1.5);--text-3xl:1.875rem;--text-3xl--line-height: 1.2 ;--text-4xl:2.25rem;--text-4xl--line-height:calc(2.5/2.25);--text-5xl:3rem;--text-5xl--line-height:1;--font-weight-light:300;--font-weight-semibold:600;--font-weight-bold:700;--radius-md:.375rem;--radius-xl:.75rem;--aspect-video:16/9;--default-transition-duration:.15s;--default-transition-timing-function:cubic-bezier(.4,0,.2,1);--default-font-family:var(--font-sans);--default-font-feature-settings:var(--font-sans--font-feature-settings);--default-font-variation-settings:var(--font-sans--font-variation-settings);--default-mono-font-family:var(--font-mono);--default-mono-font-feature-settings:var(--font-mono--font-feature-settings);--default-mono-font-variation-settings:var(--font-mono--font-variation-settings);--color-primary:#ffc700;--color-primary-content:#000;--color-secondary:#c00;--color-secondary-content:#fff;--color-base:#000;--color-base-content:#fff;--color-neutral:#1c1c1c;--color-neutral-content:#fff;--color-white:#fff;--color-black:#000;--font-poppins:Poppins,sans-serif;--spacing-main-navigation:calc(20*var(--spacing))}}@layer base{*,:after,:before,::backdrop{box-sizing:border-box;border:0 solid;margin:0;padding:0}::file-selector-button{box-sizing:border-box;border:0 solid;margin:0;padding:0}html,:host{-webkit-text-size-adjust:100%;-moz-tab-size:4;tab-size:4;line-height:1.5;font-family:var(--default-font-family,ui-sans-serif,system-ui,sans-serif,"Apple Color Emoji","Segoe UI Emoji","Segoe UI Symbol","Noto Color Emoji");font-feature-settings:var(--default-font-feature-settings,normal);font-variation-settings:var(--default-font-variation-settings,normal);-webkit-tap-highlight-color:transparent}body{line-height:inherit}hr{height:0;color:inherit;border-top-width:1px}abbr:where([title]){-webkit-text-decoration:underline dotted;text-decoration:underline dotted}h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}a{color:inherit;-webkit-text-decoration:inherit;text-decoration:inherit}b,strong{font-weight:bolder}code,kbd,samp,pre{font-family:var(--default-mono-font-family,ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,"Liberation Mono","Courier New",monospace);font-feature-settings:var(--default-mono-font-feature-settings,normal);font-variation-settings:var(--default-mono-font-variation-settings,normal);font-size:1em}small{font-size:80%}sub,sup{vertical-align:baseline;font-size:75%;line-height:0;position:relative}sub{bottom:-.25em}sup{top:-.5em}table{text-indent:0;border-color:inherit;border-collapse:collapse}:-moz-focusring{outline:auto}progress{vertical-align:baseline}summary{display:list-item}ol,ul,menu{list-style:none}img,svg,video,canvas,audio,iframe,embed,object{vertical-align:middle;display:block}img,video{max-width:100%;height:auto}button,input,select,optgroup,textarea{font:inherit;font-feature-settings:inherit;font-variation-settings:inherit;letter-spacing:inherit;color:inherit;opacity:1;background-color:#0000;border-radius:0}::file-selector-button{font:inherit;font-feature-settings:inherit;font-variation-settings:inherit;letter-spacing:inherit;color:inherit;opacity:1;background-color:#0000;border-radius:0}:where(select:is([multiple],[size])) optgroup{font-weight:bolder}:where(select:is([multiple],[size])) optgroup option{padding-inline-start:20px}::file-selector-button{margin-inline-end:4px}::placeholder{opacity:1;color:color-mix(in oklab,currentColor 50%,transparent)}textarea{resize:vertical}::-webkit-search-decoration{-webkit-appearance:none}::-webkit-date-and-time-value{min-height:1lh;text-align:inherit}::-webkit-datetime-edit{display:inline-flex}::-webkit-datetime-edit-fields-wrapper{padding:0}::-webkit-datetime-edit{padding-block:0}::-webkit-datetime-edit-year-field{padding-block:0}::-webkit-datetime-edit-month-field{padding-block:0}::-webkit-datetime-edit-day-field{padding-block:0}::-webkit-datetime-edit-hour-field{padding-block:0}::-webkit-datetime-edit-minute-field{padding-block:0}::-webkit-datetime-edit-second-field{padding-block:0}::-webkit-datetime-edit-millisecond-field{padding-block:0}::-webkit-datetime-edit-meridiem-field{padding-block:0}:-moz-ui-invalid{box-shadow:none}button,input:where([type=button],[type=reset],[type=submit]){-webkit-appearance:button;-moz-appearance:button;appearance:button}::file-selector-button{-webkit-appearance:button;-moz-appearance:button;appearance:button}::-webkit-inner-spin-button{height:auto}::-webkit-outer-spin-button{height:auto}[hidden]:where(:not([hidden=until-found])){display:none!important}*{min-width:0;min-height:0}body{background-color:var(--color-base);color:var(--color-base-content)}}@layer components{.btn{--btn-bg:var(--color-primary);--btn-text:var(--color-primary-content);background-color:var(--btn-bg);color:var(--btn-text);border-radius:calc(2*var(--spacing));font-weight:500;font-family:var(--font-poppins);padding:calc(3*var(--spacing))calc(6*var(--spacing));justify-content:center;align-items:center;gap:calc(3*var(--spacing));cursor:pointer;transition:transform .2s;display:flex}.btn:hover{transform:scale(1.05)}.btn:active{transform:scale(.97)}.btn-neutral{--btn-bg:var(--color-neutral);--btn-text:var(--color-neutral-content)}.btn-base{--btn-bg:var(--color-base);--btn-text:var(--color-base-content)}.btn-white{--btn-bg:var(--color-white);--btn-text:var(--color-black)}.btn-secondary{--btn-bg:var(--color-secondary);--btn-text:var(--color-secondary-content)}.btn-square{padding:calc(3*var(--spacing))}.nav-link{font-family:var(--font-poppins);font-size:var(--text-xl);transition:color .2s;position:relative}.nav-link:hover,.nav-link.active{color:var(--color-primary)}.nav-link.active:after{content:"";bottom:calc(-1*var(--spacing));background-color:var(--color-primary);width:100%;height:2px;position:absolute;left:0}.link{color:color-mix(in srgb,var(--color-secondary),white 30%);font-weight:500;text-decoration:underline}.link-white{color:var(--color-white)}}@layer utilities{.absolute{position:absolute}.fixed{position:fixed}.relative{position:relative}.inset-0{inset:calc(var(--spacing)*0)}.inset-x-0{inset-inline:calc(var(--spacing)*0)}.top-0{top:calc(var(--spacing)*0)}.z-0{z-index:0}.z-1{z-index:1}.z-10{z-index:10}.mx-4{margin-inline:calc(var(--spacing)*4)}.mx-auto{margin-inline:auto}.mt-2{margin-top:calc(var(--spacing)*2)}.mt-main-navigation{margin-top:var(--spacing-main-navigation)}.-mr-2{margin-right:calc(var(--spacing)*-2)}.mb-4{margin-bottom:calc(var(--spacing)*4)}.-ml-2{margin-left:calc(var(--spacing)*-2)}.i-heroicons-bars-3{width:1.5em;height:1.5em;-webkit-mask-image:var(--svg);mask-image:var(--svg);--svg:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' width='24' height='24'%3E%3Cpath fill='none' stroke='black' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5'/%3E%3C/svg%3E");background-color:currentColor;display:inline-block;-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}.i-heroicons-calendar-days{width:1.5em;height:1.5em;-webkit-mask-image:var(--svg);mask-image:var(--svg);--svg:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' width='24' height='24'%3E%3Cpath fill='none' stroke='black' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5m-9-6h.008v.008H12zM12 15h.008v.008H12zm0 2.25h.008v.008H12zM9.75 15h.008v.008H9.75zm0 2.25h.008v.008H9.75zM7.5 15h.008v.008H7.5zm0 2.25h.008v.008H7.5zm6.75-4.5h.008v.008h-.008zm0 2.25h.008v.008h-.008zm0 2.25h.008v.008h-.008zm2.25-4.5h.008v.008H16.5zm0 2.25h.008v.008H16.5z'/%3E%3C/svg%3E");background-color:currentColor;display:inline-block;-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}.i-heroicons-chevron-right{width:1.5em;height:1.5em;-webkit-mask-image:var(--svg);mask-image:var(--svg);--svg:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' width='24' height='24'%3E%3Cpath fill='none' stroke='black' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='m8.25 4.5l7.5 7.5l-7.5 7.5'/%3E%3C/svg%3E");background-color:currentColor;display:inline-block;-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}.i-heroicons-x-mark{width:1.5em;height:1.5em;-webkit-mask-image:var(--svg);mask-image:var(--svg);--svg:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' width='24' height='24'%3E%3Cpath fill='none' stroke='black' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 18L18 6M6 6l12 12'/%3E%3C/svg%3E");background-color:currentColor;display:inline-block;-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}.flex{display:flex}.grid{display:grid}.hidden{display:none}.aspect-square{aspect-ratio:1}.aspect-video{aspect-ratio:var(--aspect-video)}.h-12{height:calc(var(--spacing)*12)}.h-20{height:calc(var(--spacing)*20)}.h-\\[70vh\\]{height:70vh}.h-\\[95vh\\]{height:95vh}.h-\\[100vh\\]{height:100vh}.h-full{height:100%}.h-main-navigation{height:var(--spacing-main-navigation)}.w-24{width:calc(var(--spacing)*24)}.w-40{width:calc(var(--spacing)*40)}.w-full{width:100%}.max-w-3xl{max-width:var(--container-3xl)}.max-w-5xl{max-width:var(--container-5xl)}.flex-1{flex:1}.shrink-0{flex-shrink:0}.transform{transform:var(--tw-rotate-x)var(--tw-rotate-y)var(--tw-rotate-z)var(--tw-skew-x)var(--tw-skew-y)}.cursor-pointer{cursor:pointer}.grid-cols-1{grid-template-columns:repeat(1,minmax(0,1fr))}.flex-col{flex-direction:column}.flex-wrap{flex-wrap:wrap}.items-center{align-items:center}.justify-between{justify-content:space-between}.justify-center{justify-content:center}.justify-items-center{justify-items:center}.gap-2{gap:calc(var(--spacing)*2)}.gap-4{gap:calc(var(--spacing)*4)}.gap-8{gap:calc(var(--spacing)*8)}.gap-16{gap:calc(var(--spacing)*16)}:where(.divide-y>:not(:last-child)){--tw-divide-y-reverse:0;border-bottom-style:var(--tw-border-style);border-top-style:var(--tw-border-style);border-top-width:calc(1px*var(--tw-divide-y-reverse));border-bottom-width:calc(1px*calc(1 - var(--tw-divide-y-reverse)))}:where(.divide-base>:not(:last-child)){border-color:var(--color-base)}.overflow-hidden{overflow:hidden}.rounded-md{border-radius:var(--radius-md)}.rounded-xl{border-radius:var(--radius-xl)}.border-t{border-top-style:var(--tw-border-style);border-top-width:1px}.border-white\\/50{border-color:color-mix(in oklab,var(--color-white)50%,transparent)}.bg-base\\/0{background-color:color-mix(in oklab,var(--color-base)0%,transparent)}.bg-base\\/100{background-color:color-mix(in oklab,var(--color-base)100%,transparent)}.bg-neutral{background-color:var(--color-neutral)}.object-cover{object-fit:cover}.object-center{object-position:center}.p-8{padding:calc(var(--spacing)*8)}.p-16{padding:calc(var(--spacing)*16)}.px-4{padding-inline:calc(var(--spacing)*4)}.px-8{padding-inline:calc(var(--spacing)*8)}.py-20{padding-block:calc(var(--spacing)*20)}.pt-main-navigation{padding-top:var(--spacing-main-navigation)}.text-center{text-align:center}.font-poppins{font-family:var(--font-poppins)}.text-2xl{font-size:var(--text-2xl);line-height:var(--tw-leading,var(--text-2xl--line-height))}.text-3xl{font-size:var(--text-3xl);line-height:var(--tw-leading,var(--text-3xl--line-height))}.text-4xl{font-size:var(--text-4xl);line-height:var(--tw-leading,var(--text-4xl--line-height))}.text-5xl{font-size:var(--text-5xl);line-height:var(--tw-leading,var(--text-5xl--line-height))}.text-lg{font-size:var(--text-lg);line-height:var(--tw-leading,var(--text-lg--line-height))}.text-xl{font-size:var(--text-xl);line-height:var(--tw-leading,var(--text-xl--line-height))}.leading-\\[3\\]{--tw-leading:3;line-height:3}.font-bold{--tw-font-weight:var(--font-weight-bold);font-weight:var(--font-weight-bold)}.font-light{--tw-font-weight:var(--font-weight-light);font-weight:var(--font-weight-light)}.font-semibold{--tw-font-weight:var(--font-weight-semibold);font-weight:var(--font-weight-semibold)}.text-primary{color:var(--color-primary)}.text-secondary{color:var(--color-secondary)}.text-white{color:var(--color-white)}.opacity-0{opacity:0}.opacity-40{opacity:.4}.opacity-50{opacity:.5}.opacity-70{opacity:.7}.opacity-100{opacity:1}.shadow-2xl{--tw-shadow:0 25px 50px -12px var(--tw-shadow-color,#00000040);box-shadow:var(--tw-inset-shadow),var(--tw-inset-ring-shadow),var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow)}.ring-4{--tw-ring-shadow:var(--tw-ring-inset,)0 0 0 calc(4px + var(--tw-ring-offset-width))var(--tw-ring-color,currentColor);box-shadow:var(--tw-inset-shadow),var(--tw-inset-ring-shadow),var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow)}.shadow-primary\\/50{--tw-shadow-color:color-mix(in oklab,var(--color-primary)50%,transparent)}.ring-primary\\/30{--tw-ring-color:color-mix(in oklab,var(--color-primary)30%,transparent)}.transition{transition-property:color,background-color,border-color,outline-color,text-decoration-color,fill,stroke,--tw-gradient-from,--tw-gradient-via,--tw-gradient-to,opacity,box-shadow,transform,translate,scale,rotate,filter,-webkit-backdrop-filter,backdrop-filter;transition-timing-function:var(--tw-ease,var(--default-transition-timing-function));transition-duration:var(--tw-duration,var(--default-transition-duration))}.transition-all{transition-property:all;transition-timing-function:var(--tw-ease,var(--default-transition-timing-function));transition-duration:var(--tw-duration,var(--default-transition-duration))}.select-none{-webkit-user-select:none;user-select:none}@media (hover:hover){.hover\\:text-primary:hover{color:var(--color-primary)}}@media (width>=48rem){.md\\:mx-16{margin-inline:calc(var(--spacing)*16)}.md\\:block{display:block}.md\\:flex{display:flex}.md\\:hidden{display:none}.md\\:aspect-square{aspect-ratio:1}.md\\:h-56{height:calc(var(--spacing)*56)}.md\\:h-full{height:100%}.md\\:w-\\[unset\\]{width:unset}.md\\:flex-1{flex:1}.md\\:grid-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}.md\\:flex-row-reverse{flex-direction:row-reverse}.md\\:items-start{align-items:flex-start}.md\\:justify-start{justify-content:flex-start}.md\\:justify-items-start{justify-items:start}.md\\:gap-12{gap:calc(var(--spacing)*12)}.md\\:px-16{padding-inline:calc(var(--spacing)*16)}.md\\:pr-\\[30vw\\]{padding-right:30vw}.md\\:text-left{text-align:left}}@media (width>=64rem){.lg\\:aspect-\\[4\\/3\\]{aspect-ratio:4/3}.lg\\:grid-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}}}@property --tw-rotate-x{syntax:"*";inherits:false;initial-value:rotateX(0)}@property --tw-rotate-y{syntax:"*";inherits:false;initial-value:rotateY(0)}@property --tw-rotate-z{syntax:"*";inherits:false;initial-value:rotateZ(0)}@property --tw-skew-x{syntax:"*";inherits:false;initial-value:skewX(0)}@property --tw-skew-y{syntax:"*";inherits:false;initial-value:skewY(0)}@property --tw-divide-y-reverse{syntax:"*";inherits:false;initial-value:0}@property --tw-border-style{syntax:"*";inherits:false;initial-value:solid}@property --tw-leading{syntax:"*";inherits:false}@property --tw-font-weight{syntax:"*";inherits:false}@property --tw-shadow{syntax:"*";inherits:false;initial-value:0 0 #0000}@property --tw-shadow-color{syntax:"*";inherits:false}@property --tw-inset-shadow{syntax:"*";inherits:false;initial-value:0 0 #0000}@property --tw-inset-shadow-color{syntax:"*";inherits:false}@property --tw-ring-color{syntax:"*";inherits:false}@property --tw-ring-shadow{syntax:"*";inherits:false;initial-value:0 0 #0000}@property --tw-inset-ring-color{syntax:"*";inherits:false}@property --tw-inset-ring-shadow{syntax:"*";inherits:false;initial-value:0 0 #0000}@property --tw-ring-inset{syntax:"*";inherits:false}@property --tw-ring-offset-width{syntax:"<length>";inherits:false;initial-value:0}@property --tw-ring-offset-color{syntax:"*";inherits:false;initial-value:#fff}@property --tw-ring-offset-shadow{syntax:"*";inherits:false;initial-value:0 0 #0000}@font-face{font-family: "custom-font";font-display: swap;font-weight: 500;src: url("fonts/custom-font.otf") format("opentype");}`;

      const actual = splitShadowRootCss(css);

      expect(actual).toMatchSnapshot();
    });

    // Preserve the original formatting regression, including @property blocks
    // without all required descriptors. Splitting does not validate descriptors.
    it('should maintain the same rule ordering and spacing as the original', () => {
      const css = `
.one {
  color: blue;
}

@property --test-1 {
  initial-value: 0;
}

.two {
  color: red;
}

@property --test-2 {
  initial-value: 0;
}

@font-face {
  font-family: "custom-font";
  font-display: swap;
  font-weight: 500;
  src: url("~~/assets/fonts/custom-font.otf") format("opentype");
}
      `.trim();
      const expectedShadowCss = `
.one {
  color: blue;
}

.two {
  color: red;
}
`.trim();
      const expectedDocumentCss = `
@property --test-1 {
  initial-value: 0;
}

@property --test-2 {
  initial-value: 0;
}

@font-face {
  font-family: "custom-font";
  font-display: swap;
  font-weight: 500;
  src: url("~~/assets/fonts/custom-font.otf") format("opentype");
}
`.trim();

      const actual = splitShadowRootCss(css);

      expect(actual).toEqual({
        shadowCss: expectedShadowCss,
        documentCss: expectedDocumentCss,
      });
    });
  });
});
