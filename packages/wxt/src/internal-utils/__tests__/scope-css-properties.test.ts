import { describe, expect, it } from 'vitest';

// cspell:ignore olor
import { scopedCssProperty } from '../css-property-namespace';
import {
  collectCssProperties,
  scopeCssProperties,
  scopeCssStylesheets,
} from '../scope-css-properties';

describe('scopeCssProperties', () => {
  it('keeps extension IDs and property names unambiguous', () => {
    expect(scopedCssProperty('--b-color', 'a')).not.toBe(
      scopedCssProperty('--color', 'a-b'),
    );
    expect(scopedCssProperty('--color', 'a@b')).not.toBe(
      scopedCssProperty('--color', 'a_40_b'),
    );
  });

  it('only rewrites registrations, declarations and var references', () => {
    const css = `
@property --color-a { syntax: "*"; inherits: true; initial-value: red; }
@property --color-b { syntax: "*"; inherits: true; initial-value: blue; }
.--color-a, #--color-a, [title="--color-a"] {
  --color-a: blue;
  --other: var(--color-a, var(--unregistered, red));
  color: var(--color-b);
  content: "--color-a";
  background-image: url("/assets/--color-a.svg");
  transition-property: --color-a, --unregistered;
  transition: --color-b 1s, opacity var(--duration);
  /* --color-a */
}`;
    const result = scopeCssProperties(css, 'wxt-test');
    expect(result.registered).toEqual(new Set(['--color-a', '--color-b']));
    expect(result.css).toBe(`
@property --wxt-test-color-a { syntax: "*"; inherits: true; initial-value: red; }
@property --wxt-test-color-b { syntax: "*"; inherits: true; initial-value: blue; }
.--color-a, #--color-a, [title="--color-a"] {
  --wxt-test-color-a: blue;
  --other: var(--wxt-test-color-a, var(--unregistered, red));
  color: var(--wxt-test-color-b);
  content: "--color-a";
  background-image: url("/assets/--color-a.svg");
  transition-property: --wxt-test-color-a, --unregistered;
  transition: --wxt-test-color-b 1s, opacity var(--duration);
  /* --color-a */
}`);
  });

  it('matches escaped spellings of the same identifier', () => {
    const css = String.raw`@property --\63 olor {syntax:"*";inherits:true}
.test{--color:red;color:var(--\63 olor)}`;
    expect(scopeCssProperties(css, 'wxt-test').css).toBe(
      '@property --wxt-test-color {syntax:"*";inherits:true}\n' +
        '.test{--wxt-test-color:red;color:var(--wxt-test-color)}',
    );
  });

  it('handles escaped rule and property names inside conditional layers', () => {
    const css = String.raw`@media screen{@layer theme{@\70 roperty --\31 color{syntax:"*";inherits:true}}}
.test{--\31 color:red;color:var(--\31 color)}`;
    const result = scopeCssProperties(css, 'wxt-test');
    expect(result.registered).toEqual(new Set(['--1color']));
    expect(result.css).toContain('@\\70 roperty --wxt-test-1color');
    expect(result.css).toContain('--wxt-test-1color:red');
    expect(result.css).toContain('var(--wxt-test-1color)');
  });

  it('scopes var references in values the CSS parser keeps as raw text', () => {
    const css =
      '@property --color{syntax:"*";inherits:true}' +
      '.test{--other:{color:var(--color)};' +
      'color:if(style(--x:foo):var(--color);else:red);' +
      'content:"var(--color)";background:url(var(--color))}';
    const result = scopeCssProperties(css, 'wxt-test').css;
    expect(result).toContain('--other:{color:var(--wxt-test-color)}');
    expect(result).toContain('style(--x:foo):var(--wxt-test-color)');
    expect(result).toContain('content:"var(--color)"');
    expect(result).toContain('background:url(var(--color))');
  });

  it('scopes registered properties in complex style queries', () => {
    const css =
      '@property --color{syntax:"*";inherits:true}' +
      '@container style((--color:red) and (--x:var(--color))){.test{color:red}}';
    const result = scopeCssProperties(css, 'wxt-test').css;
    expect(result).toContain(
      'style((--wxt-test-color:red) and (--x:var(--wxt-test-color)))',
    );
  });

  it('scopes style queries in declaration if() values without changing other values', () => {
    const css = String.raw`
@property --color{syntax:"*";inherits:true}
.test {
  color: if(style(--color:red):var(--color);else:red);
  --result: if(style( /* before */ --\63 olor /* after */ ):yes;else:no);
  --nested: if(style((--color) and (--other:var(--color))):yes;else:no);
  --branches: if(style(--other:var(--color)):if(style(--color:blue):a;else:b);else:c);
  --escaped: if(\73 tyle(--\63 olor:blue):yes;else:no);
  --value: if(style(--other: --color):yes;else:no);
  --grouped-value: if(style(--other: (--color)):yes;else:no);
  --function-value: if(style(--other: fn(--color)):yes;else:no);
  --nested-value: if(style(--other:style(--color)):yes;else:no);
  --nested-if: if(style(--other:if(style(--color):yes;else:no)):yes;else:no);
  --after: if(style(--color:red):yes;else:no) style(--color:red);
  --branch-value: if(style(--color:red):style(--color:red);else:style(--color));
  --block-value: if(style(--color:red):{a:style(--color:red);b:style(--color:red)};else:no);
  --list-value: if(style(--color:red):[a;style(--color:red)];else:no);
  --unregistered: if(style(--other):yes;else:no);
  --data: style(--color:red);
  content: "if(style(--color:red):yes;else:no)";
}`;
    expect(scopeCssProperties(css, 'wxt-test').css).toBe(`
@property --wxt-test-color{syntax:"*";inherits:true}
.test {
  color: if(style(--wxt-test-color:red):var(--wxt-test-color);else:red);
  --result: if(style( /* before */ --wxt-test-color /* after */ ):yes;else:no);
  --nested: if(style((--wxt-test-color) and (--other:var(--wxt-test-color))):yes;else:no);
  --branches: if(style(--other:var(--wxt-test-color)):if(style(--wxt-test-color:blue):a;else:b);else:c);
  --escaped: if(\\73 tyle(--wxt-test-color:blue):yes;else:no);
  --value: if(style(--other: --color):yes;else:no);
  --grouped-value: if(style(--other: (--color)):yes;else:no);
  --function-value: if(style(--other: fn(--color)):yes;else:no);
  --nested-value: if(style(--other:style(--color)):yes;else:no);
  --nested-if: if(style(--other:if(style(--wxt-test-color):yes;else:no)):yes;else:no);
  --after: if(style(--wxt-test-color:red):yes;else:no) style(--color:red);
  --branch-value: if(style(--wxt-test-color:red):style(--color:red);else:style(--color));
  --block-value: if(style(--wxt-test-color:red):{a:style(--color:red);b:style(--color:red)};else:no);
  --list-value: if(style(--wxt-test-color:red):[a;style(--color:red)];else:no);
  --unregistered: if(style(--other):yes;else:no);
  --data: style(--color:red);
  content: "if(style(--color:red):yes;else:no)";
}`);
  });

  it('scopes if() style queries inside supports and container rules', () => {
    const css =
      '@property --color{syntax:"*";inherits:true}' +
      '@supports (--color:red){.test{color:if(style(--color:red):var(--color);else:red)}}' +
      '@supports (color:if(style(--color:red):red;else:blue)){.test{color:red}}' +
      '@container style(--color:red){.test{color:if(style(--color):red;else:blue)}}';
    expect(scopeCssProperties(css, 'wxt-test').css).toBe(
      '@property --wxt-test-color{syntax:"*";inherits:true}' +
        '@supports (--wxt-test-color:red){.test{color:if(style(--wxt-test-color:red):var(--wxt-test-color);else:red)}}' +
        '@supports (color:if(style(--wxt-test-color:red):red;else:blue)){.test{color:red}}' +
        '@container style(--wxt-test-color:red){.test{color:if(style(--wxt-test-color):red;else:blue)}}',
    );
  });

  it('scopes bare style queries without rewriting values or var arguments twice', () => {
    const css = String.raw`
@property --color{syntax:"*";inherits:true}
.test{--color:red}
@container style(--color){.test{color:red}}
@container style( /* before */ --\63 olor /* after */ ){.test{color:red}}
@container style((--color) and (--other:var(--color))){.test{color:red}}
@container style(--other: --color){.test{color:red}}
@container style(--unregistered){.test{color:red}}
@supports (--other: var(--color)){.test{color:red}}
`;
    expect(scopeCssProperties(css, 'wxt-test').css).toBe(`
@property --wxt-test-color{syntax:"*";inherits:true}
.test{--wxt-test-color:red}
@container style(--wxt-test-color){.test{color:red}}
@container style( /* before */ --wxt-test-color /* after */ ){.test{color:red}}
@container style((--wxt-test-color) and (--other:var(--wxt-test-color))){.test{color:red}}
@container style(--other: --color){.test{color:red}}
@container style(--unregistered){.test{color:red}}
@supports (--other: var(--wxt-test-color)){.test{color:red}}
`);
  });

  it('preserves stylesheets without registered properties', () => {
    const css =
      '.test { --custom-variable: red; color: var(--custom-variable) }';
    expect(scopeCssProperties(css, 'wxt-test').css).toBe(css);
  });

  it('collects possible collisions from property uses without collecting selectors or strings', () => {
    const css = String.raw`
.--wxt-selector {
  --\77 xt-3-abc-color: red;
  color: var(--wxt-3-abc-other, var(--wxt-3-abc-fallback));
  content: "--wxt-string";
  background: url("/--wxt-image.svg");
  --condition: if(style(--wxt-3-abc-if: red): yes; else: no);
}
@container style(--wxt-3-abc-query: red) { .test { color: red } }
@container style(--wxt-3-abc-bare) { .test { color: red } }
`;
    const result = scopeCssStylesheets([css], 'wxt-test');
    expect(result.stylesheets[0]).toBe(css);
    expect(result.candidates[0]).toEqual(
      new Set([
        '--wxt-3-abc-color',
        '--wxt-3-abc-other',
        '--wxt-3-abc-fallback',
        '--wxt-3-abc-query',
        '--wxt-3-abc-bare',
        '--wxt-3-abc-if',
      ]),
    );
  });

  it('scopes references across stylesheets with shared registrations', () => {
    const first = scopeCssProperties(
      '@property --x{syntax:"*";inherits:true}',
      'wxt-test',
    );
    expect(
      scopeCssProperties(
        '.test{--x:red;color:var(--x)}',
        'wxt-test',
        first.registered,
      ).css,
    ).toBe('.test{--wxt-test-x:red;color:var(--wxt-test-x)}');
  });

  it('collects registrations across all stylesheets before transforming', () => {
    const result = scopeCssStylesheets(
      ['.test{color:var(--x)}', '@property --x{syntax:"*";inherits:true}'],
      'wxt-test',
    );
    expect(result.stylesheets[0]).toBe('.test{color:var(--wxt-test-x)}');
    expect(result.stylesheets[1]).toContain('@property --wxt-test-x');
  });

  it('does not collect at-rule statements without a block', () => {
    expect(
      collectCssProperties('@property --x; .test{color:var(--x)}'),
    ).toEqual(new Set());
  });
});
