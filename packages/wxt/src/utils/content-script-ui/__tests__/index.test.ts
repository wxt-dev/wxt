/** @vitest-environment happy-dom */
import { fakeBrowser } from '@webext-core/fake-browser';
import type { DetachedWindowAPI, IFetchInterceptor } from 'happy-dom';
import { describe, it, beforeEach, vi, expect, afterEach } from 'vitest';

import { ContentScriptContext } from '../../content-script-context';
import { createIframeUi } from '../iframe';
import { createIntegratedUi } from '../integrated';
import {
  createShadowRootUi,
  getShadowRootCssPropertyName,
} from '../shadow-root';
import type { ContentScriptUi } from '../types';

/** Util for floating promise. */
async function runMicrotasks() {
  return await new Promise((resolve) => setTimeout(resolve, 0));
}

function appendTestApp(container: HTMLElement) {
  container.innerHTML = '<app>Hello world</app>';
}

function appendTestElement({
  tagName = 'div',
  id,
}: {
  tagName?: string;
  id: string;
}) {
  const parent = document.querySelector('#parent');
  if (!parent) {
    throw Error(
      'Parent element not found. Please check the testing environment DOM',
    );
  }
  const element = document.createElement(tagName);
  element.id = id;
  parent.append(element);
  return element;
}

const fetch = vi.fn();

describe('Content Script UIs', () => {
  let ctx: ContentScriptContext;

  beforeEach(() => {
    // Happy DOM cannot fetch chrome-extension:// URLs. Enable iframe loading and
    // return an empty document so mount() does not log unsupported-scheme errors.
    const settings = (
      window as Window & typeof globalThis & { happyDOM: DetachedWindowAPI }
    ).happyDOM.settings;
    settings.enableIframePageLoading = true;

    const interceptor: IFetchInterceptor = {
      async beforeAsyncRequest({ request, window: iframeWindow }) {
        if (request.url.startsWith('chrome-extension://')) {
          return new iframeWindow.Response('<!doctype html><html></html>', {
            headers: { 'Content-Type': 'text/html' },
          });
        }
      },
    };
    settings.fetch.interceptor = interceptor;

    document.body.innerHTML = `
      <div id="parent">
        <p id="one">one</p>
        <p id="two">two</p>
        <p id="three"></p>
      </div>
    `;
    vi.stubGlobal('fetch', fetch);
    fetch.mockResolvedValue({ text: () => Promise.resolve('') });
    ctx = new ContentScriptContext('test');
  });

  describe('type', () => {
    describe('integrated', () => {
      it('should add a wrapper and custom UI to the page', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          onMount: appendTestApp,
        });
        ui.mount();

        expect(document.body.children).toContain(ui.wrapper);
        expect(document.querySelector('app')).not.toBeNull();
      });

      it('should allow customizing the wrapper tag', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          tag: 'pre',
          onMount: appendTestApp,
        });
        ui.mount();

        expect(document.querySelector('pre')).toBe(ui.wrapper);
        expect(document.querySelector('app')).not.toBeNull();
      });
    });

    describe('iframe', () => {
      it('should add a wrapper and iframe to the page', () => {
        const ui = createIframeUi(ctx, {
          page: '/page.html',
          position: 'inline',
        });
        ui.mount();

        expect(document.body.children).toContain(ui.wrapper);
        expect(document.querySelector('iframe')).toBeDefined();
      });
    });

    describe('shadow-root', () => {
      it('scopes static and dynamic registered properties with the same extension ID', async () => {
        const marker = 'wxt-extension-id-placeholder';
        const metadata = btoa(
          JSON.stringify({ registered: ['--static'], candidates: [] }),
        );

        fetch.mockResolvedValue({
          text: () =>
            Promise.resolve(
              `/*wxt-css-scope:${marker}:${metadata}*/\n` +
                `@property --${marker}-static{syntax:"*";inherits:true}` +
                `.static{color:var(--dynamic);--${marker}-static:red}`,
            ),
        });
        ctx = new ContentScriptContext('test', {
          matches: ['*://*/*'],
          cssInjectionMode: 'ui',
        });
        const ui = await createShadowRootUi(ctx, {
          position: 'inline',
          name: 'test-component',
          css: `
            @property --dynamic { syntax: "*"; inherits: true; }
            .dynamic { --dynamic: blue; color: var(--static); width: var(--dynamic); }
          `,
          onMount: appendTestApp,
        });
        ui.mount();

        try {
          const staticName = getShadowRootCssPropertyName('--static');
          const dynamicName = getShadowRootCssPropertyName('--dynamic');
          const shadowCss = ui.shadow.querySelector('style')?.textContent;
          const documentCss = document.querySelector(
            'style[wxt-shadow-root-document-styles]',
          )?.textContent;

          expect(documentCss).toContain(`@property ${staticName}`);
          expect(documentCss).toContain(`@property ${dynamicName}`);
          expect(shadowCss).toContain(`color:var(${dynamicName})`);
          expect(shadowCss).toContain(`color: var(${staticName})`);
          ui.uiContainer.className = 'dynamic';
          ui.uiContainer.style.setProperty(dynamicName, '42px');
          expect(ui.uiContainer.style.getPropertyValue(dynamicName)).toBe(
            '42px',
          );
          expect(getComputedStyle(ui.uiContainer).width).toBe('42px');
        } finally {
          ui.remove();
        }
      });

      it('does not scope unregistered dynamic properties', async () => {
        const ui = await createShadowRootUi(ctx, {
          position: 'inline',
          name: 'test-component',
          css: '.test { --progress: 42px; width: var(--progress); }',
          onMount: appendTestApp,
        });
        expect(ui.shadow.querySelector('style')?.textContent).toContain(
          '--progress: 42px; width: var(--progress)',
        );
      });

      it('rejects a collision within dynamically supplied CSS', async () => {
        const collision = getShadowRootCssPropertyName('--color');
        await expect(
          createShadowRootUi(ctx, {
            name: 'test-component',
            position: 'inline',
            css: `@property --color{syntax:"*";inherits:true}.x{${collision}:red}`,
            onMount: appendTestApp,
          }),
        ).rejects.toThrow(
          `CSS property collision: --color becomes ${collision}`,
        );
        expect(document.querySelector('test-component')).toBeNull();
      });

      it('recognizes escaped spellings of a colliding property', async () => {
        const collision = getShadowRootCssPropertyName('--color');
        const escaped = collision.replace('--wxt-', String.raw`--\77 xt-`);
        await expect(
          createShadowRootUi(ctx, {
            name: 'test-component',
            position: 'inline',
            css: `@property --color{syntax:"*";inherits:true}.x{${escaped}:red}`,
            onMount: appendTestApp,
          }),
        ).rejects.toThrow(
          `CSS property collision: --color becomes ${collision}`,
        );
      });

      it.each(['static registration', 'dynamic registration'])(
        'rejects collisions between static and dynamic CSS: %s',
        async (registration) => {
          const collision = getShadowRootCssPropertyName('--color');
          const marker = 'wxt-extension-id-placeholder';
          const staticRegistration = registration === 'static registration';
          const metadata = btoa(
            JSON.stringify({
              registered: staticRegistration ? ['--color'] : [],
              candidates: staticRegistration ? [] : [collision],
            }),
          );
          fetch.mockResolvedValue({
            text: async () =>
              `/*wxt-css-scope:${marker}:${metadata}*/\n` +
              (staticRegistration
                ? `@property --${marker}-color{syntax:"*";inherits:true}`
                : `.static{${collision}:red}`),
          });
          ctx = new ContentScriptContext('test', {
            matches: ['*://*/*'],
            cssInjectionMode: 'ui',
          });
          await expect(
            createShadowRootUi(ctx, {
              name: 'test-component',
              position: 'inline',
              css: staticRegistration
                ? `.dynamic{color:var(${collision})}`
                : '@property --color{syntax:"*";inherits:true}',
              onMount: appendTestApp,
            }),
          ).rejects.toThrow(
            `CSS property collision: --color becomes ${collision}`,
          );
        },
      );

      it('rejects collisions recorded across static stylesheets', async () => {
        const collision = getShadowRootCssPropertyName('--color');
        const marker = 'wxt-extension-id-placeholder';
        const metadata = btoa(
          JSON.stringify({ registered: ['--color'], candidates: [collision] }),
        );
        fetch.mockResolvedValue({
          text: async () =>
            `/*wxt-css-scope:${marker}:${metadata}*/\n` +
            `@property --${marker}-color{syntax:"*";inherits:true}`,
        });
        ctx = new ContentScriptContext('test', {
          matches: ['*://*/*'],
          cssInjectionMode: 'ui',
        });
        await expect(
          createShadowRootUi(ctx, {
            name: 'test-component',
            position: 'inline',
            onMount: appendTestApp,
          }),
        ).rejects.toThrow(
          `CSS property collision: --color becomes ${collision}`,
        );
      });

      it('allows a generated name that is itself registered', async () => {
        const collision = getShadowRootCssPropertyName('--color');
        const ui = await createShadowRootUi(ctx, {
          name: 'test-component',
          position: 'inline',
          css:
            `@property --color{syntax:"*";inherits:true}` +
            `@property ${collision}{syntax:"*";inherits:true}` +
            `.x{--color:red;${collision}:blue}`,
          onMount: appendTestApp,
        });
        expect(ui.shadow.querySelector('style')?.textContent).toContain(
          `${getShadowRootCssPropertyName(collision)}:blue`,
        );
      });

      it('rejects dynamically registering an already scoped static name', async () => {
        const collision = getShadowRootCssPropertyName('--color');
        const marker = 'wxt-extension-id-placeholder';
        const metadata = btoa(
          JSON.stringify({ registered: ['--color'], candidates: [] }),
        );
        fetch.mockResolvedValue({
          text: async () =>
            `/*wxt-css-scope:${marker}:${metadata}*/\n` +
            `@property --${marker}-color{syntax:"*";inherits:true}`,
        });
        ctx = new ContentScriptContext('test', {
          matches: ['*://*/*'],
          cssInjectionMode: 'ui',
        });
        await expect(
          createShadowRootUi(ctx, {
            name: 'test-component',
            position: 'inline',
            css: `@property ${collision}{syntax:"*";inherits:true}`,
            onMount: appendTestApp,
          }),
        ).rejects.toThrow('which is registered dynamically');
      });

      it('does not rescope static names when dynamic CSS registers another property', async () => {
        const collision = getShadowRootCssPropertyName('--color');
        const marker = 'wxt-extension-id-placeholder';
        const metadata = btoa(
          JSON.stringify({
            registered: ['--color', collision],
            candidates: [collision],
          }),
        );
        fetch.mockResolvedValue({
          text: async () =>
            `/*wxt-css-scope:${marker}:${metadata}*/\n` +
            `@property --${marker}-color{syntax:"*";inherits:true}` +
            `@property --${marker}-${collision.slice(2)}{syntax:"*";inherits:true}` +
            `.x{--${marker}-color:red;--${marker}-${collision.slice(2)}:blue}`,
        });
        ctx = new ContentScriptContext('test', {
          matches: ['*://*/*'],
          cssInjectionMode: 'ui',
        });
        const ui = await createShadowRootUi(ctx, {
          name: 'test-component',
          position: 'inline',
          css: '@property --other{syntax:"*";inherits:true}',
          onMount: appendTestApp,
        });
        const css = ui.shadow.querySelector('style')?.textContent;
        expect(css).toContain(`${collision}:red`);
        expect(css).toContain(
          `${getShadowRootCssPropertyName(collision)}:blue`,
        );
      });

      it('does not reject unrelated names, selectors or strings', async () => {
        const collision = getShadowRootCssPropertyName('--color');
        const ui = await createShadowRootUi(ctx, {
          name: 'test-component',
          position: 'inline',
          css:
            `@property --color{syntax:"*";inherits:true}` +
            `.${collision}{content:"${collision}";--wxt-other:red}`,
          onMount: appendTestApp,
        });
        expect(ui.shadow.querySelector('style')?.textContent).toContain(
          `content:"${collision}"`,
        );
      });

      it('keeps registrations from different extensions separate', async () => {
        const originalId = fakeBrowser.runtime.id;
        const hostStyle = document.createElement('style');
        hostStyle.textContent =
          '@property --color{syntax:"<length>";inherits:true;initial-value:0px}';
        document.head.append(hostStyle);
        const property =
          '@property --color{syntax:"<color>";inherits:false;initial-value:red}';
        const css = `${property}.test{color:var(--color)}`;
        const uis: Awaited<ReturnType<typeof createShadowRootUi>>[] = [];

        try {
          for (const id of ['one@example.test', 'one-example.test']) {
            fakeBrowser.runtime.id = id;
            const ui = await createShadowRootUi(ctx, {
              position: 'inline',
              name: 'test-component',
              css,
              onMount: appendTestApp,
            });
            ui.mount();
            uis.push(ui);
          }
          const styles = [
            ...document.querySelectorAll(
              'style[wxt-shadow-root-document-styles]',
            ),
          ].map((style) => style.textContent);
          expect(styles).toHaveLength(2);
          expect(styles[0]).not.toBe(styles[1]);
          expect(
            styles.every((style) => !style?.includes('@property --color')),
          ).toBe(true);
          expect(hostStyle.textContent).toContain('@property --color');
        } finally {
          uis.forEach((ui) => ui.remove());
          hostStyle.remove();
          fakeBrowser.runtime.id = originalId;
        }
      });

      it('should load a shadow root to the page', async () => {
        const ui = await createShadowRootUi(ctx, {
          position: 'inline',
          name: 'test-component',
          onMount(uiContainer) {
            appendTestApp(uiContainer);
          },
        });
        ui.mount();

        expect(document.querySelector('test-component')).toBe(ui.shadowHost);
        expect(ui.shadow.querySelector('app')).not.toBeNull();
      });

      it.each([true, false])(
        'should strip a leading BOM from raw CSS before splitting it (inheritStyles: %s)',
        async (inheritStyles) => {
          const font = '@font-face{font-family:Example;src:local(Example)}';
          const local = '.a{}\uFEFF.b{}';
          const ui = await createShadowRootUi(ctx, {
            position: 'inline',
            name: 'test-component',
            css: '\uFEFF' + font + local,
            inheritStyles,
            onMount: appendTestApp,
          });

          ui.mount();

          try {
            const style = document.head.querySelector(
              'style[wxt-shadow-root-document-styles]',
            );
            expect(style?.textContent).toBe(font);
            const shadowCss = ui.shadow.querySelector('style')?.textContent;
            expect(shadowCss).toContain(local);
            expect(shadowCss).not.toContain(font);
          } finally {
            ui.remove();
          }
        },
      );

      it.each([
        ['open', 'open'],
        [undefined, 'open'],
        ['closed', 'closed'],
      ] as const)(
        'should respect the shadow root mode (%s -> %s)',
        async (input, expected) => {
          const ui = await createShadowRootUi(ctx, {
            position: 'inline',
            name: 'test-component',
            mode: input,
            onMount: appendTestApp,
          });

          expect(ui.shadow.mode).toBe(expected);
        },
      );
    });
  });

  describe('position', () => {
    describe('inline', () => {
      it('should wrap the UI in a simple div', () => {
        const ui = createIframeUi(ctx, {
          position: 'inline',
          page: '/page.html',
        });

        expect(ui.wrapper.outerHTML).toMatchInlineSnapshot(
          `"<div><iframe src="chrome-extension://test-extension-id/page.html"></iframe></div>"`,
        );
      });
    });

    describe('overlay', () => {
      it('should wrap the UI in a positioned div when alignment=undefined', () => {
        const ui = createIframeUi(ctx, {
          position: 'overlay',
          page: '/page.html',
        });
        ui.mount();

        expect(ui.wrapper.outerHTML).toMatchInlineSnapshot(
          `"<div style="overflow: visible; position: relative; width: 0px; height: 0px; display: block;"><iframe src="chrome-extension://test-extension-id/page.html" style="position: absolute; top: 0px; left: 0px;"></iframe></div>"`,
        );
      });

      it('should wrap the UI in a positioned div when alignment=top-left', () => {
        const ui = createIframeUi(ctx, {
          position: 'overlay',
          page: '/page.html',
          alignment: 'top-left',
        });
        ui.mount();

        expect(ui.wrapper.outerHTML).toMatchInlineSnapshot(
          `"<div style="overflow: visible; position: relative; width: 0px; height: 0px; display: block;"><iframe src="chrome-extension://test-extension-id/page.html" style="position: absolute; top: 0px; left: 0px;"></iframe></div>"`,
        );
      });

      it('should wrap the UI in a positioned div when alignment=top-right', () => {
        const ui = createIframeUi(ctx, {
          position: 'overlay',
          page: '/page.html',
          alignment: 'top-right',
        });
        ui.mount();

        expect(ui.wrapper.outerHTML).toMatchInlineSnapshot(
          `"<div style="overflow: visible; position: relative; width: 0px; height: 0px; display: block;"><iframe src="chrome-extension://test-extension-id/page.html" style="position: absolute; top: 0px; right: 0px;"></iframe></div>"`,
        );
      });

      it('should wrap the UI in a positioned div when alignment=bottom-right', () => {
        const ui = createIframeUi(ctx, {
          position: 'overlay',
          page: '/page.html',
          alignment: 'bottom-right',
        });
        ui.mount();

        expect(ui.wrapper.outerHTML).toMatchInlineSnapshot(
          `"<div style="overflow: visible; position: relative; width: 0px; height: 0px; display: block;"><iframe src="chrome-extension://test-extension-id/page.html" style="position: absolute; bottom: 0px; right: 0px;"></iframe></div>"`,
        );
      });

      it('should wrap the UI in a positioned div when alignment=bottom-left', () => {
        const ui = createIframeUi(ctx, {
          position: 'overlay',
          page: '/page.html',
          alignment: 'bottom-left',
        });
        ui.mount();

        expect(ui.wrapper.outerHTML).toMatchInlineSnapshot(
          `"<div style="overflow: visible; position: relative; width: 0px; height: 0px; display: block;"><iframe src="chrome-extension://test-extension-id/page.html" style="position: absolute; bottom: 0px; left: 0px;"></iframe></div>"`,
        );
      });

      it('should respect the provided zIndex', () => {
        const zIndex = 123;
        const ui = createIframeUi(ctx, {
          position: 'overlay',
          page: '/page.html',
          zIndex,
        });
        ui.mount();

        expect(ui.wrapper.style.zIndex).toBe(String(zIndex));
      });
    });

    describe('modal', () => {
      it('should wrap the UI in a div with a fixed position', () => {
        const ui = createIframeUi(ctx, {
          position: 'modal',
          page: '/page.html',
        });
        ui.mount();

        expect(ui.wrapper.outerHTML).toMatchInlineSnapshot(
          `"<div style="overflow: visible; position: relative; width: 0px; height: 0px; display: block;"><iframe src="chrome-extension://test-extension-id/page.html" style="position: fixed; top: 0px; bottom: 0px; left: 0px; right: 0px;"></iframe></div>"`,
        );
      });

      it('should respect the provided zIndex', () => {
        const zIndex = 123;
        const ui = createIframeUi(ctx, {
          position: 'modal',
          page: '/page.html',
          zIndex,
        });
        ui.mount();

        expect(ui.wrapper.style.zIndex).toBe(String(zIndex));
      });
    });
  });

  describe('anchor', () => {
    describe('undefined', () => {
      it('should append the element to the body', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          onMount: appendTestApp,
        });
        ui.mount();

        expect(document.body.children).toContain(ui.wrapper);
      });
    });

    describe('string', () => {
      it('should append the element using the specified query selector', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          onMount: appendTestApp,
          anchor: '#parent',
        });
        ui.mount();

        expect(document.querySelector('#parent')!.children).toContain(
          ui.wrapper,
        );
      });

      it('should append the element using an XPath string', () => {
        vi.stubGlobal('XPathResult', { FIRST_ORDERED_NODE_TYPE: 9 });
        document.evaluate = vi.fn().mockReturnValue({
          singleNodeValue: document.querySelector('#three'),
        });

        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          onMount: appendTestApp,
          anchor: '//p[@id="three"]',
        });
        ui.mount();

        expect(document.querySelector('#three')!.children[0]).toBe(ui.wrapper);
      });
    });

    describe('Element', () => {
      it('should append the element using the specified element', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          onMount: appendTestApp,
          anchor: document.getElementById('parent'),
        });
        ui.mount();

        expect(document.querySelector('#parent')!.children).toContain(
          ui.wrapper,
        );
      });
    });

    describe('function', () => {
      it('should append the element using the specified function', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          onMount: appendTestApp,
          anchor: () => document.getElementById('parent'),
        });
        ui.mount();

        expect(document.querySelector('#parent')!.children).toContain(
          ui.wrapper,
        );
      });
    });

    it('should throw an error when the anchor does not exist', () => {
      const ui = createIntegratedUi(ctx, {
        position: 'inline',
        onMount: appendTestApp,
        anchor: () => document.getElementById('i-do-not-exist'),
      });

      expect(ui.mount).toThrow();
    });
  });

  describe('append', () => {
    describe.each([undefined, 'last'] as const)('%s', (append) => {
      it('should append the element as the last child of the anchor', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: '#parent',
          append,
          onMount: appendTestApp,
        });
        ui.mount();

        expect(
          document.querySelector('#parent')!.lastElementChild,
        ).not.toBeNull();
      });
    });

    describe('first', () => {
      it('should append the element as the last child of the anchor', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: '#parent',
          append: 'first',
          onMount: appendTestApp,
        });
        ui.mount();

        expect(
          document.querySelector('#parent')!.children[0].firstElementChild,
        ).not.toBeNull();
      });
    });

    describe('replace', () => {
      it('should replace the the anchor', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: '#parent',
          append: 'replace',
          onMount: appendTestApp,
        });
        ui.mount();

        expect(document.body.children).toContain(ui.wrapper);
        expect(document.querySelector('#parent')).toBeNull();
      });
    });

    describe('before', () => {
      it('should append the UI before the anchor', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: '#one',
          append: 'before',
          onMount: appendTestApp,
        });
        ui.mount();

        expect(document.querySelector('#parent')!.firstElementChild).toBe(
          ui.wrapper,
        );
      });
    });

    describe('after', () => {
      it('should append the UI after the anchor', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: '#three',
          append: 'after',
          onMount: appendTestApp,
        });
        ui.mount();

        expect(document.querySelector('#parent')!.lastElementChild).toBe(
          ui.wrapper,
        );
      });

      it('should append the UI directly after the anchor when text follows it', () => {
        const parent = document.querySelector('#parent')!;
        parent.innerHTML = 'Costs <b>$10</b><!-- marker --> per month';

        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: '#parent > b',
          append: 'after',
          onMount: appendTestApp,
        });
        ui.mount();

        expect(ui.wrapper.previousSibling).toBe(parent.querySelector('b'));
      });

      it('should not count comments, or text after the next element', () => {
        const parent = document.querySelector('#parent')!;
        parent.innerHTML = 'Costs <b>$10</b><!-- marker --><i></i> per month';

        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: '#parent > b',
          append: 'after',
          onMount: appendTestApp,
        });
        ui.mount();

        expect(ui.wrapper.nextSibling).toBe(parent.querySelector('i'));
        expect(ui.wrapper.previousSibling?.nodeType).toBe(Node.COMMENT_NODE);
      });

      it('should keep whitespace between the anchor and the UI when no text follows', () => {
        const one = document.querySelector('#one')!;
        const whitespace = one.nextSibling;

        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: one,
          append: 'after',
          onMount: appendTestApp,
        });
        ui.mount();

        expect(ui.wrapper.previousSibling).toBe(whitespace);
        expect(ui.wrapper.nextSibling).toBe(document.querySelector('#two'));
      });
    });

    describe.each(['before', 'after'] as const)('%s', (append) => {
      it('should append the UI when the anchor is directly inside a shadow root', () => {
        const shadow = document
          .querySelector('#parent')!
          .attachShadow({ mode: 'open' });
        shadow.innerHTML = '<b></b>';

        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: () => shadow.querySelector('b'),
          append,
          onMount: appendTestApp,
        });
        ui.mount();

        expect([...shadow.children].indexOf(ui.wrapper)).toBe(
          append === 'before' ? 0 : 1,
        );
      });

      it('should do nothing when the anchor is the <html> element', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: 'html',
          append,
          onMount: appendTestApp,
        });

        expect(ui.mount).not.toThrow();
        expect(ui.wrapper.isConnected).toBe(false);
      });
    });

    describe('function', () => {
      it('should append the UI using a function', () => {
        const ui = createIntegratedUi(ctx, {
          position: 'inline',
          anchor: '#parent',
          append: (anchor, ui) => {
            anchor.replaceWith(ui);
          },
          onMount: appendTestApp,
        });
        ui.mount();

        expect(document.body.children).toContain(ui.wrapper);

        expect(document.querySelector('#parent')).toBeNull();
      });
    });
  });

  describe('mounted value', () => {
    describe('integrated', () => {
      it('should set the mounted value based on the onMounted return value', () => {
        const expected = Symbol();

        const ui = createIntegratedUi(new ContentScriptContext('test'), {
          position: 'inline',
          onMount: () => expected,
        });
        expect(ui.mounted).toBeUndefined();

        ui.mount();
        expect(ui.mounted).toBe(expected);

        ui.remove();
        expect(ui.mounted).toBeUndefined();
      });
    });

    describe('iframe', () => {
      it('should set the mounted value based on the onMounted return value', async () => {
        const expected = Symbol();

        const ui = createIframeUi(new ContentScriptContext('test'), {
          page: '',
          position: 'inline',
          onMount: () => expected,
        });
        expect(ui.mounted).toBeUndefined();

        ui.mount();
        expect(ui.mounted).toBe(expected);

        ui.remove();
        expect(ui.mounted).toBeUndefined();
      });
    });

    describe('shadow-root', () => {
      it('should set the mounted value based on the onMounted return value', async () => {
        const expected = Symbol();

        const ui = await createShadowRootUi(new ContentScriptContext('test'), {
          name: 'test-component',
          position: 'inline',
          onMount: () => expected,
        });
        expect(ui.mounted).toBeUndefined();

        ui.mount();
        expect(ui.mounted).toBe(expected);

        ui.remove();
        expect(ui.mounted).toBeUndefined();
      });
    });
  });

  /** Need call runMicrotasks after floating-promise and append/remove dom */
  describe('auto mount', () => {
    const DYNAMIC_CHILD_ID = 'dynamic-child';
    let ui: ContentScriptUi<any>;
    beforeEach(async () => {
      ui?.remove();
      await runMicrotasks();
    });
    afterEach(async () => {
      ui?.remove();
      await runMicrotasks();
    });

    describe.each([
      {
        name: 'integrated',
        createUiFunction: createIntegratedUi,
        uiSelector: '[data-wrapper-name="integrated"]',
      },
      {
        name: 'iframe',
        createUiFunction: createIframeUi,
        uiSelector: `[data-wrapper-name="iframe"]`,
      },
      {
        name: 'shadow-root',
        createUiFunction: createShadowRootUi,
        uiSelector: 'test-component',
      },
    ] as const)(
      'built-in UI type: $name',
      ({ name, createUiFunction, uiSelector }) => {
        const onMount = vi.fn((wrapper: HTMLElement) => {
          if (name === 'shadow-root') return;

          wrapper.setAttribute('data-wrapper-name', name);
          appendTestApp(wrapper);
        });

        it('should mount if an anchor already exists at the initialization', async () => {
          ui = await createUiFunction(ctx, {
            position: 'inline',
            onMount,
            anchor: `#parent > #${DYNAMIC_CHILD_ID}`,
            page: name === 'iframe' ? '/page.html' : undefined,
            name: 'test-component',
          });

          appendTestElement({ id: DYNAMIC_CHILD_ID });

          ui.autoMount();
          await runMicrotasks();

          await expect
            .poll(() => document.querySelector(uiSelector))
            .not.toBeNull();
        });

        it('should mount when an anchor is dynamically added and unmount when an anchor is removed', async () => {
          const onRemove = vi.fn();
          ui = await createUiFunction(ctx, {
            position: 'inline',
            onMount,
            onRemove,
            anchor: `#parent > #${DYNAMIC_CHILD_ID}`,
            page: name === 'iframe' ? '/page.html' : undefined,
            name: 'test-component',
          });
          let dynamicEl;
          ui.autoMount();
          await runMicrotasks();

          for (let index = 0; index < 3; index++) {
            await expect
              .poll(() => document.querySelector(uiSelector))
              .toBeNull();

            dynamicEl = appendTestElement({ id: DYNAMIC_CHILD_ID });
            await runMicrotasks();
            await expect
              .poll(() => document.querySelector(uiSelector))
              .not.toBeNull();

            dynamicEl.remove();
            await runMicrotasks();
          }

          expect(onMount).toHaveBeenCalledTimes(3);
          expect(onRemove).toHaveBeenCalledTimes(3);
        });

        it('should resolve the anchor once per mutation batch, not once per mutation', async () => {
          const anchor = vi.fn(() => `#parent > #${DYNAMIC_CHILD_ID}`);
          ui = await createUiFunction(ctx, {
            position: 'inline',
            onMount,
            anchor,
            page: name === 'iframe' ? '/page.html' : undefined,
            name: 'test-component',
          });
          ui.autoMount();
          await runMicrotasks();
          anchor.mockClear();

          const noise = appendTestElement({ id: 'noise' });
          for (let index = 0; index < 50; index++) {
            noise.setAttribute('data-index', String(index));
          }
          await runMicrotasks();

          expect(anchor).toHaveBeenCalledTimes(1);
        });

        describe('options', () => {
          it('should auto-mount only once mount and remove when the `once` option is true', async () => {
            const onRemove = vi.fn();
            ui = await createUiFunction(ctx, {
              position: 'inline',
              onMount,
              onRemove,
              anchor: `#parent > #${DYNAMIC_CHILD_ID}`,
              page: name === 'iframe' ? '/page.html' : undefined,
              name: 'test-component',
            });
            let dynamicEl;
            ui.autoMount({ once: true });
            await runMicrotasks();
            await expect
              .poll(() => document.querySelector(uiSelector))
              .toBeNull();

            dynamicEl = appendTestElement({ id: DYNAMIC_CHILD_ID });
            await runMicrotasks();
            await expect
              .poll(() => document.querySelector(uiSelector))
              .not.toBeNull();

            dynamicEl.remove();
            await runMicrotasks();
            expect(onMount).toHaveBeenCalledTimes(1);
            expect(onRemove).toHaveBeenCalledTimes(1);

            // re-append after once cycle
            dynamicEl = appendTestElement({ id: DYNAMIC_CHILD_ID });
            await runMicrotasks();

            // expect stop automount
            await expect
              .poll(() => document.querySelector(uiSelector))
              .toBeNull();
            expect(onMount).toHaveBeenCalledTimes(1);
            expect(onRemove).toHaveBeenCalledTimes(1);
          });
        });

        describe('invalid anchors', () => {
          it('should throw when anchor is set as type Element', async () => {
            ui = await createUiFunction(ctx, {
              position: 'inline',
              onMount,
              anchor: document.documentElement,
              page: name === 'iframe' ? '/page.html' : undefined,
              name: 'test-component',
            });
            expect(() => ui.autoMount()).toThrow(
              'autoMount and Element anchor option cannot be combined. Avoid passing `Element` directly or `() => Element` to the anchor.',
            );
          });

          it('should throw when anchor is set as type `() => Element`', async () => {
            ui = await createUiFunction(ctx, {
              position: 'inline',
              onMount,
              anchor: () => document.documentElement,
              page: name === 'iframe' ? '/page.html' : undefined,
              name: 'test-component',
            });
            expect(() => ui.autoMount()).toThrow(
              'autoMount and Element anchor option cannot be combined. Avoid passing `Element` directly or `() => Element` to the anchor.',
            );
          });
        });

        describe('StopAutoMount', () => {
          it('should stop auto-mounting and remove ui when `ui.remove` is called', async () => {
            const onRemove = vi.fn();
            ui = await createUiFunction(ctx, {
              position: 'inline',
              onMount,
              onRemove,
              anchor: `#parent > #${DYNAMIC_CHILD_ID}`,
              page: name === 'iframe' ? '/page.html' : undefined,
              name: 'test-component',
            });
            let dynamicEl;
            ui.autoMount();
            await runMicrotasks();

            dynamicEl = appendTestElement({ id: DYNAMIC_CHILD_ID });
            await runMicrotasks();
            await expect
              .poll(() => document.querySelector(uiSelector))
              .not.toBeNull();

            dynamicEl.remove();
            await runMicrotasks();
            expect(onMount).toHaveBeenCalledTimes(1);
            expect(onRemove).toHaveBeenCalledTimes(1);

            ui.remove();

            dynamicEl = appendTestElement({ id: DYNAMIC_CHILD_ID });
            dynamicEl.remove();
            await runMicrotasks();
            expect(onMount).toHaveBeenCalledTimes(1);
            expect(onRemove).toHaveBeenCalledTimes(2);
          });

          it('should call internal StopAutoMount when `ui.remove` is called', async () => {
            const onRemove = vi.fn();
            const onStop = vi.fn();
            ui = await createUiFunction(ctx, {
              position: 'inline',
              onMount,
              onRemove,
              anchor: `#parent > #${DYNAMIC_CHILD_ID}`,
              page: name === 'iframe' ? '/page.html' : undefined,
              name: 'test-component',
            });
            ui.autoMount({ onStop });
            ui.remove();
            expect(onStop).toHaveBeenCalledTimes(1);
            expect(onRemove).toHaveBeenCalledTimes(1);
          });

          it('should call internal StopAutoMount when the context is invalidated', async () => {
            const onRemove = vi.fn();
            const onStop = vi.fn();
            ui = await createUiFunction(ctx, {
              position: 'inline',
              onMount,
              onRemove,
              anchor: `#parent > #${DYNAMIC_CHILD_ID}`,
              page: name === 'iframe' ? '/page.html' : undefined,
              name: 'test-component',
            });
            ui.autoMount({ onStop });
            ctx.notifyInvalidated();
            expect(onStop).toHaveBeenCalledTimes(1);
            expect(onRemove).toHaveBeenCalledTimes(1);

            // Auto-mount must not react to anchors reappearing after invalidation.
            const dynamicEl = appendTestElement({ id: DYNAMIC_CHILD_ID });
            await runMicrotasks();
            await expect
              .poll(() => document.querySelector(uiSelector))
              .toBeNull();
            dynamicEl.remove();
          });

          it('should allow calling automount again after internal StopAutoMount is called', async () => {
            ui = await createUiFunction(ctx, {
              position: 'inline',
              onMount,
              anchor: `#parent > #${DYNAMIC_CHILD_ID}`,
              page: name === 'iframe' ? '/page.html' : undefined,
              name: 'test-component',
            });
            const onStop = vi.fn();
            ui.autoMount({ onStop });
            ui.autoMount({ onStop });

            ui.remove();
            expect(onStop).toHaveBeenCalledTimes(1);

            ui.autoMount({ onStop });

            ui.remove();
            expect(onStop).toHaveBeenCalledTimes(2);
          });
        });
      },
    );
  });
});
