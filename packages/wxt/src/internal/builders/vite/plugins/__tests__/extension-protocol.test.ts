import type * as vite from 'vite';
import { describe, expect, it, vi } from 'vitest';

import { fakeResolvedConfig } from '../../../../../internal-utils/testing/fake-objects';
import { extensionProtocol, getExtensionProtocol } from '../extension-protocol';

function getPlugins(browser = 'chrome'): vite.Plugin[] {
  const plugins = extensionProtocol(fakeResolvedConfig({ browser }));
  if (!Array.isArray(plugins)) throw new Error('Expected plugin array');
  return plugins as vite.Plugin[];
}

function runTransform(plugin: vite.Plugin, code: string) {
  const transform = plugin.transform as {
    handler: (
      code: string,
      id: string,
    ) => { code: string; map: null } | undefined;
  };
  return transform.handler(code, '/root/style.css');
}

function runBuildPipeline(browser: string, input: string) {
  const plugins = getPlugins(browser);
  const pre = plugins.find(
    (p) => p.name === 'wxt:extension-protocol-build-pre',
  )!;
  const post = plugins.find((p) => p.name === 'wxt:extension-protocol-build')!;
  const masked = runTransform(pre, input);
  const afterPre = masked?.code ?? input;
  const unmasked = runTransform(post, afterPre);
  return { masked, unmasked, output: unmasked?.code ?? afterPre };
}

function runDevPipeline(browser: string, input: string) {
  const plugins = getPlugins(browser);
  const pre = plugins.find((p) => p.name === 'wxt:extension-protocol-dev-pre')!;
  const post = plugins.find((p) => p.name === 'wxt:extension-protocol-dev')!;
  const preResult = runTransform(pre, input);
  const afterPre = preResult?.code ?? input;
  const postResult = runTransform(post, afterPre);
  return { preResult, postResult, output: postResult?.code ?? afterPre };
}

describe('Extension Protocol Plugin', () => {
  describe('getExtensionProtocol', () => {
    it.each([
      ['chrome', 'chrome-extension:'],
      ['edge', 'chrome-extension:'],
      ['chromium', 'chrome-extension:'],
      ['opera', 'chrome-extension:'],
      ['firefox', 'moz-extension:'],
      ['safari', 'safari-web-extension:'],
    ])('should return %s protocol as %s', (browser, expected) => {
      expect(getExtensionProtocol(browser)).toBe(expected);
    });
  });

  describe('build transform', () => {
    it.each([
      ['chrome', 'chrome-extension:'],
      ['edge', 'chrome-extension:'],
      ['firefox', 'moz-extension:'],
      ['safari', 'safari-web-extension:'],
    ])(
      'should mask before vite:css and replace wxt-extension:// with target browser protocol for %s',
      (browser, expectedProtocol) => {
        const input = `
          @font-face {
            src: url('wxt-extension://__MSG_@@extension_id__/fonts/a.woff2'),
                 url("wxt-extension://__MSG_@@extension_id__/fonts/a.woff");
          }
        `;

        const { masked, unmasked, output } = runBuildPipeline(browser, input);

        expect(masked?.code).toContain(
          "url('https://__wxt_extension_protocol__/wxt-extension/__MSG_@@extension_id__/fonts/a.woff2')",
        );
        expect(masked?.map).toBeNull();
        expect(unmasked?.map).toBeNull();
        expect(output).toContain(
          `url('${expectedProtocol}//__MSG_@@extension_id__/fonts/a.woff2')`,
        );
        expect(output).toContain(
          `url("${expectedProtocol}//__MSG_@@extension_id__/fonts/a.woff")`,
        );
        expect(output).not.toContain('wxt-extension://');
        expect(output).not.toContain('__wxt_extension_protocol__');
      },
    );

    it('should preserve explicit browser protocols unchanged while masking them from vite:css', () => {
      const input = `
        @font-face {
          src: url('chrome-extension://__MSG_@@extension_id__/fonts/a.woff2'),
               url('moz-extension://__MSG_@@extension_id__/fonts/b.woff2'),
               url('safari-web-extension://__MSG_@@extension_id__/fonts/c.woff2');
        }
      `;

      const { masked, output } = runBuildPipeline('firefox', input);

      expect(masked?.code).toContain(
        'https://__wxt_extension_protocol__/chrome-extension/',
      );
      expect(masked?.code).toContain(
        'https://__wxt_extension_protocol__/moz-extension/',
      );
      expect(masked?.code).toContain(
        'https://__wxt_extension_protocol__/safari-web-extension/',
      );
      expect(output).toBe(input);
    });

    it('should also replace unmasked wxt-extension:// produced after vite:css', () => {
      const post = getPlugins('firefox').find(
        (p) => p.name === 'wxt:extension-protocol-build',
      )!;
      const result = runTransform(
        post,
        `@font-face { src: url('wxt-extension://__MSG_@@extension_id__/fonts/a.woff2'); }`,
      );

      expect(result?.code).toContain(
        "url('moz-extension://__MSG_@@extension_id__/fonts/a.woff2')",
      );
    });

    it('should return undefined when CSS has no extension-protocol URLs', () => {
      const { masked, unmasked } = runBuildPipeline(
        'chrome',
        'body { color: red; }',
      );

      expect(masked).toBeUndefined();
      expect(unmasked).toBeUndefined();
    });
  });

  describe('dev transform', () => {
    it('should strip wxt-extension://__MSG_@@extension_id__ to an absolute path before vite:css', () => {
      const input = `
        @font-face {
          src: url('wxt-extension://__MSG_@@extension_id__/fonts/poppins.woff2') format('woff2');
        }
      `;

      const { preResult, output } = runDevPipeline('chrome', input);

      expect(preResult?.code).toContain("url('/fonts/poppins.woff2')");
      expect(preResult?.map).toBeNull();
      expect(output).toContain("url('/fonts/poppins.woff2')");
      expect(output).not.toContain('wxt-extension://');
      expect(output).not.toContain('__MSG_@@extension_id__');
    });

    it('should replace non-__MSG_@@extension_id__ wxt-extension:// URLs with target protocol', () => {
      const input = `
        .icon { background: url('wxt-extension://custom-id/icon.png'); }
      `;

      const { output } = runDevPipeline('firefox', input);

      expect(output).toContain("url('moz-extension://custom-id/icon.png')");
    });

    it('should preserve explicit browser protocols in dev mode', () => {
      const input = `
        @font-face {
          src: url('chrome-extension://__MSG_@@extension_id__/fonts/a.woff2');
        }
      `;

      const { preResult, output } = runDevPipeline('chrome', input);

      expect(preResult?.code).toContain(
        'https://__wxt_extension_protocol__/chrome-extension/',
      );
      expect(output).toBe(input);
    });

    it('should also strip unmasked wxt-extension://__MSG_@@extension_id__ produced after vite:css', () => {
      const post = getPlugins('chrome').find(
        (p) => p.name === 'wxt:extension-protocol-dev',
      )!;
      const result = runTransform(
        post,
        `@font-face { src: url('wxt-extension://__MSG_@@extension_id__/fonts/a.woff2'); }`,
      );

      expect(result?.code).toContain("url('/fonts/a.woff2')");
    });
  });

  describe('external configuration', () => {
    function runConfigHook(userConfig: vite.UserConfig) {
      const buildPlugin = getPlugins('chrome').find(
        (p) => p.name === 'wxt:extension-protocol-build',
      )!;
      const configHook = buildPlugin.config as (
        config: vite.UserConfig,
      ) => void;
      configHook(userConfig);
      return userConfig;
    }

    it('should configure external regex when rollupOptions.external is unset', () => {
      const userConfig = runConfigHook({});
      const external = userConfig.build?.rollupOptions?.external;
      expect(Array.isArray(external)).toBe(true);
      const regex = (external as RegExp[])[0];
      expect(regex.test('wxt-extension://__MSG_@@extension_id__/a.woff2')).toBe(
        true,
      );
      expect(
        regex.test('chrome-extension://__MSG_@@extension_id__/a.woff2'),
      ).toBe(true);
      expect(regex.test('moz-extension://__MSG_@@extension_id__/a.woff2')).toBe(
        true,
      );
      expect(
        regex.test('safari-web-extension://__MSG_@@extension_id__/a.woff2'),
      ).toBe(true);
      expect(regex.test('/fonts/a.woff2')).toBe(false);
    });

    it('should preserve string, RegExp, and Array external options', () => {
      const withString = runConfigHook({
        build: { rollupOptions: { external: 'react' } },
      });
      expect(withString.build?.rollupOptions?.external).toEqual([
        'react',
        expect.any(RegExp),
      ]);

      const withArray = runConfigHook({
        build: { rollupOptions: { external: ['react', /^vue/] } },
      });
      expect(withArray.build?.rollupOptions?.external).toHaveLength(3);
    });

    it('should wrap an existing function external option without clobbering it', () => {
      const existingFn = vi.fn((source: string) => source === 'custom-ext');
      const userConfig = runConfigHook({
        build: { rollupOptions: { external: existingFn } },
      });
      const external = userConfig.build?.rollupOptions?.external as (
        source: string,
        importer: string | undefined,
        isResolved: boolean,
      ) => boolean;

      expect(typeof external).toBe('function');
      expect(
        external(
          'chrome-extension://__MSG_@@extension_id__/a.woff2',
          'x',
          false,
        ),
      ).toBe(true);
      expect(existingFn).not.toHaveBeenCalled();

      expect(external('custom-ext', 'x', false)).toBe(true);
      expect(existingFn).toHaveBeenCalledWith('custom-ext', 'x', false);
      expect(external('other-dep', 'x', false)).toBe(false);
    });

    it('should update rolldownOptions.external without adding rollupOptions when rolldownOptions is set', () => {
      const userConfig: vite.UserConfig = {
        build: {
          rolldownOptions: {
            external: ['existing'],
          },
        },
      };
      runConfigHook(userConfig);

      expect(userConfig.build?.rolldownOptions?.external).toHaveLength(2);
      expect(userConfig.build?.rollupOptions).toBeUndefined();
    });
  });
});
