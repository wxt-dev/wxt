import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createHooks } from 'hookable';
import { describe, it, expect } from 'vitest';

import { addImportPreset, addViteConfig, formatImportPath } from '../';
import { fakeWxt } from '../../internal-utils/testing/fake-objects';

describe('Module Utilities', () => {
  describe('formatImportPath', () => {
    it.each([
      ["/tmp/foo'bar/main.ts", 'file:///tmp/foo%27bar/main.ts'],
      ['src/my file#1.ts', './src/my%20file%231.ts'],
      ['.config/index.ts', './.config/index.ts'],
      ['./src/main.ts', './src/main.ts'],
      ['..\\src\\main.ts', '../src/main.ts'],
      ['src/it\'s "100%"?.ts', './src/it%27s%20%22100%25%22%3F.ts'],
      ['src/%23.ts', './src/%2523.ts'],
    ])('should format "%s" as "%s"', (input, expected) => {
      expect(formatImportPath(input)).toBe(expected);
    });

    it('should detect absolute paths using the host OS', () => {
      expect(formatImportPath('C:/src/main.ts')).toBe(
        process.platform === 'win32'
          ? 'file:///C:/src/main.ts'
          : './C%3A/src/main.ts',
      );
    });

    it.each([
      [
        "C:\\Users\\My Project\\#config's?.js",
        'file:///C:/Users/My%20Project/%23config%27s%3F.js',
      ],
      ['\\\\server\\share\\main.ts', 'file://server/share/main.ts'],
    ])(
      'should support explicit Windows paths on any OS: %s',
      (input, expected) => {
        expect(formatImportPath(input, true)).toBe(expected);
      },
    );

    it('should resolve a relative path when an absolute import is requested', () => {
      const path = "src/it's here.ts";
      expect(fileURLToPath(formatImportPath(path, true))).toBe(resolve(path));
    });
  });

  describe('addViteConfig', () => {
    it('should add base vite config', async () => {
      const wxt = fakeWxt({
        hooks: createHooks(),
      });
      const expected = { build: { sourcemap: true } };
      const userConfig = {};
      const moduleConfig = { build: { sourcemap: true } };

      wxt.config.vite = () => Promise.resolve(userConfig);
      addViteConfig(wxt, () => moduleConfig);
      await wxt.hooks.callHook('config:resolved', wxt);
      const actual = await wxt.config.vite(wxt.config.env);

      expect(actual).toEqual(expected);
    });

    it('should allow user config to override any changes made', async () => {
      const wxt = fakeWxt({
        hooks: createHooks(),
      });
      const expected = { build: { sourcemap: true, test: 2 } };
      const userConfig = { build: { sourcemap: true } };
      const moduleConfig = { build: { sourcemap: false, test: 2 } };

      wxt.config.vite = () => userConfig;
      addViteConfig(wxt, () => moduleConfig);
      await wxt.hooks.callHook('config:resolved', wxt);
      const actual = await wxt.config.vite(wxt.config.env);

      expect(actual).toEqual(expected);
    });
  });

  describe('addImportPreset', () => {
    it('should add the import to the config', async () => {
      const preset = 'vue';
      const wxt = fakeWxt({ hooks: createHooks() });

      addImportPreset(wxt, preset);
      await wxt.hooks.callHook('config:resolved', wxt);

      expect(wxt.config.imports && wxt.config.imports.presets).toContain(
        preset,
      );
    });

    it('should not add duplicate presets', async () => {
      const preset = 'vue';
      const wxt = fakeWxt({
        hooks: createHooks(),
        config: {
          imports: {
            presets: ['vue', 'react'],
          },
        },
      });

      addImportPreset(wxt, preset);
      await wxt.hooks.callHook('config:resolved', wxt);

      expect(wxt.config.imports && wxt.config.imports.presets).toHaveLength(2);
    });
  });
});
