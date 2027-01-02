import { describe, expect, it, vi } from 'vitest';

import { TestProject } from '../utils';

describe('Extension Protocol (wxt-extension:)', () => {
  it.each([
    { browser: 'chrome', protocol: 'chrome-extension:' },
    { browser: 'edge', protocol: 'chrome-extension:' },
    { browser: 'firefox', protocol: 'moz-extension:' },
    { browser: 'safari', protocol: 'safari-web-extension:' },
  ])(
    'should replace wxt-extension: with $protocol during $browser builds without warnings',
    async ({ browser, protocol }) => {
      const project = new TestProject();
      project.addFile('public/fonts/poppins.woff2', 'fake-font-data');
      project.addFile(
        'assets/fonts.css',
        `@font-face {
          font-family: 'SharedPoppins';
          src: url('wxt-extension://__MSG_@@extension_id__/fonts/poppins.woff2') format('woff2');
        }`,
      );
      project.addFile(
        'entrypoints/content/style.css',
        `@font-face {
          font-family: 'Poppins';
          src: url('wxt-extension://__MSG_@@extension_id__/fonts/poppins.woff2') format('woff2');
        }
        @font-face {
          font-family: 'ExplicitChrome';
          src: url('chrome-extension://__MSG_@@extension_id__/fonts/explicit.woff2') format('woff2');
        }`,
      );
      project.addFile(
        'entrypoints/content/index.ts',
        `import '../../assets/fonts.css';
        import './style.css';
        export default defineContentScript({
          matches: ['*://*/*'],
          main() {},
        });`,
      );

      const warnings: string[] = [];
      const customLogger = {
        info: vi.fn(),
        warn: vi.fn((msg: string) => warnings.push(msg)),
        warnOnce: vi.fn((msg: string) => warnings.push(msg)),
        error: vi.fn(),
        clearScreen: vi.fn(),
        hasErrorLogged: () => false,
        hasWarned: false,
      };

      const output = await project.build({
        browser,
        vite: () => ({ customLogger }),
      });

      const outDir = `.output/${browser}-mv${output.manifest.manifest_version}`;
      const css = await project.serializeFile(
        `${outDir}/content-scripts/content.css`,
      );

      expect(css).toContain(
        `${protocol}//__MSG_@@extension_id__/fonts/poppins.woff2`,
      );
      expect(css).not.toContain('wxt-extension://');
      expect(css).not.toContain('__wxt_extension_protocol__');
      // Respect explicit browser-specific protocols
      expect(css).toContain(
        'chrome-extension://__MSG_@@extension_id__/fonts/explicit.woff2',
      );
      // Should not emit any Vite warnings (unresolved asset or deprecation)
      expect(warnings).toEqual([]);
    },
  );

  it('should strip wxt-extension://__MSG_@@extension_id__ in dev server CSS while keeping protocol in content scripts', async () => {
    const project = new TestProject();
    project.addFile('public/fonts/poppins.woff2', 'fake-font-data');
    project.addFile(
      'entrypoints/popup/index.html',
      `<!doctype html>
      <html>
        <head>
          <link rel="stylesheet" href="./style.css" />
        </head>
        <body>Popup</body>
      </html>`,
    );
    project.addFile(
      'entrypoints/popup/style.css',
      `@font-face {
        font-family: 'Poppins';
        src: url('wxt-extension://__MSG_@@extension_id__/fonts/poppins.woff2') format('woff2');
      }
      @font-face {
        font-family: 'ExplicitChrome';
        src: url('chrome-extension://__MSG_@@extension_id__/fonts/explicit.woff2') format('woff2');
      }`,
    );
    project.addFile(
      'entrypoints/content/style.css',
      `@font-face {
        font-family: 'Poppins';
        src: url('wxt-extension://__MSG_@@extension_id__/fonts/poppins.woff2') format('woff2');
      }`,
    );
    project.addFile(
      'entrypoints/content/index.ts',
      `import './style.css';
      export default defineContentScript({
        matches: ['*://*/*'],
        main() {},
      });`,
    );

    const warnings: string[] = [];
    const customLogger = {
      info: vi.fn(),
      warn: vi.fn((msg: string) => warnings.push(msg)),
      warnOnce: vi.fn((msg: string) => warnings.push(msg)),
      error: vi.fn(),
      clearScreen: vi.fn(),
      hasErrorLogged: () => false,
      hasWarned: false,
    };

    const server = await project.startServer({
      webExt: { disabled: true },
      vite: () => ({ customLogger }),
    });
    try {
      // Popup CSS served by Vite dev server should strip wxt-extension://__MSG_@@extension_id__
      const cssRes = await fetch(
        `${server.origin}/entrypoints/popup/style.css?direct`,
      );
      expect(cssRes.status).toBe(200);
      const servedCss = await cssRes.text();
      expect(servedCss).not.toContain('wxt-extension://');
      expect(servedCss).not.toContain('__wxt_extension_protocol__');
      expect(servedCss).toContain(`${server.origin}/fonts/poppins.woff2`);
      // Respect explicit browser-specific protocols
      expect(servedCss).toContain(
        'chrome-extension://__MSG_@@extension_id__/fonts/explicit.woff2',
      );

      // Font file should be servable from the dev server
      const fontRes = await fetch(`${server.origin}/fonts/poppins.woff2`);
      expect(fontRes.status).toBe(200);
      expect(await fontRes.text()).toBe('fake-font-data');

      // Content script CSS built for dev should still use the target browser protocol
      const contentCss = await project.serializeFile(
        '.output/chrome-mv3-dev/content-scripts/content.css',
      );
      expect(contentCss).toContain(
        'chrome-extension://__MSG_@@extension_id__/fonts/poppins.woff2',
      );
      expect(contentCss).not.toContain('wxt-extension://');
      expect(contentCss).not.toContain('__wxt_extension_protocol__');
      expect(warnings).toEqual([]);
    } finally {
      await server.stop();
    }
  });
});
