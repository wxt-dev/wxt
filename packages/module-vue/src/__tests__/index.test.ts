import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Wxt } from 'wxt';
import { addImportPreset, addViteConfig } from 'wxt/modules';

import vueModule from '../index';

vi.mock('@vitejs/plugin-vue', () => ({
  default: vi.fn((options) => ({ name: 'vite:vue', options })),
}));

vi.mock('@vitejs/plugin-vue-jsx', () => ({
  default: vi.fn((options) => ({ name: 'vite:vue-jsx', options })),
}));

vi.mock('wxt/modules', async (importOriginal) => {
  const actual = await importOriginal<typeof import('wxt/modules')>();
  return {
    ...actual,
    addImportPreset: vi.fn(),
    addViteConfig: vi.fn(),
  };
});

const vueMock = vi.mocked(vue);
const vueJsxMock = vi.mocked(vueJsx);
const addImportPresetMock = vi.mocked(addImportPreset);
const addViteConfigMock = vi.mocked(addViteConfig);

function createMockWxt() {
  const hooks = new Map<string, Array<(...args: any[]) => any>>();
  const wxt = {
    config: {
      imports: {
        addons: undefined as any,
        dirsScanOptions: undefined as any,
      },
    },
    logger: {
      warn: vi.fn(),
    },
    hook: vi.fn((name: string, fn: (...args: any[]) => any) => {
      const list = hooks.get(name) ?? [];
      list.push(fn);
      hooks.set(name, list);
    }),
    callHook(name: string, ...args: any[]) {
      for (const fn of hooks.get(name) ?? []) {
        fn(...args);
      }
    },
  };
  return wxt;
}

describe('@wxt-dev/module-vue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vueMock.mockImplementation(
      (options) => ({ name: 'vite:vue', options }) as any,
    );
    vueJsxMock.mockImplementation(
      (options) => ({ name: 'vite:vue-jsx', options }) as any,
    );
  });

  it('registers only @vitejs/plugin-vue when jsx is not enabled', () => {
    const wxt = createMockWxt();

    vueModule.setup!(wxt as unknown as Wxt, {
      vite: { isProduction: true },
    });

    expect(addViteConfigMock).toHaveBeenCalledTimes(1);
    const viteConfigFn = addViteConfigMock.mock.calls[0][1];
    const viteConfig = viteConfigFn({ command: 'build', mode: 'production' });

    expect(vueMock).toHaveBeenCalledWith({ isProduction: true });
    expect(vueJsxMock).not.toHaveBeenCalled();
    expect(viteConfig?.plugins).toHaveLength(1);
    expect(addImportPresetMock).toHaveBeenCalledWith(wxt, 'vue');

    wxt.callHook('config:resolved', wxt);
    expect(wxt.config.imports.addons).toEqual({ vueTemplate: true });
    expect(wxt.config.imports.dirsScanOptions).toBeUndefined();
    expect(wxt.hook).not.toHaveBeenCalledWith(
      'prepare:tsconfig',
      expect.any(Function),
    );
  });

  it('registers @vitejs/plugin-vue-jsx with default options when jsx is true', () => {
    const wxt = createMockWxt();

    vueModule.setup!(wxt as unknown as Wxt, {
      jsx: true,
    });

    const viteConfigFn = addViteConfigMock.mock.calls[0][1];
    const viteConfig = viteConfigFn({ command: 'build', mode: 'production' });

    expect(vueMock).toHaveBeenCalledWith(undefined);
    expect(vueJsxMock).toHaveBeenCalledWith(undefined);
    expect(viteConfig?.plugins).toHaveLength(2);
    expect(viteConfig?.plugins?.[0]).toMatchObject({ name: 'vite:vue' });
    expect(viteConfig?.plugins?.[1]).toMatchObject({ name: 'vite:vue-jsx' });

    wxt.callHook('config:resolved', wxt);
    expect(wxt.config.imports.dirsScanOptions?.filePatterns).toEqual([
      '*.{ts,js,mjs,cjs,mts,cts,jsx,tsx}',
    ]);

    const tsconfig: Record<string, any> = { compilerOptions: {} };
    wxt.callHook('prepare:tsconfig', wxt, { tsconfig });
    expect(tsconfig.compilerOptions).toEqual({
      jsx: 'preserve',
      jsxImportSource: 'vue',
    });
  });

  it('forwards custom options to @vitejs/plugin-vue-jsx when jsx is an object', () => {
    const wxt = createMockWxt();
    const jsxOptions = { transformOn: true, optimize: true };

    vueModule.setup!(wxt as unknown as Wxt, {
      jsx: jsxOptions,
    });

    const viteConfigFn = addViteConfigMock.mock.calls[0][1];
    const viteConfig = viteConfigFn({ command: 'serve', mode: 'development' });

    expect(vueJsxMock).toHaveBeenCalledWith(jsxOptions);
    expect(viteConfig?.plugins).toHaveLength(2);
  });

  it('does not register @vitejs/plugin-vue-jsx when jsx is false', () => {
    const wxt = createMockWxt();

    vueModule.setup!(wxt as unknown as Wxt, {
      jsx: false,
    });

    const viteConfigFn = addViteConfigMock.mock.calls[0][1];
    const viteConfig = viteConfigFn({ command: 'build', mode: 'production' });

    expect(vueJsxMock).not.toHaveBeenCalled();
    expect(viteConfig?.plugins).toHaveLength(1);
    expect(wxt.hook).not.toHaveBeenCalledWith(
      'prepare:tsconfig',
      expect.any(Function),
    );
  });

  it('preserves existing filePatterns and tsconfig jsx compilerOptions', () => {
    const wxt = createMockWxt();
    wxt.config.imports.dirsScanOptions = {
      filePatterns: ['*.custom.tsx'],
    };

    vueModule.setup!(wxt as unknown as Wxt, {
      jsx: true,
    });

    wxt.callHook('config:resolved', wxt);
    expect(wxt.config.imports.dirsScanOptions.filePatterns).toEqual([
      '*.custom.tsx',
    ]);

    const tsconfig: Record<string, any> = {
      compilerOptions: {
        jsx: 'react-jsx',
        jsxImportSource: 'custom',
      },
    };
    wxt.callHook('prepare:tsconfig', wxt, { tsconfig });
    expect(tsconfig.compilerOptions).toEqual({
      jsx: 'react-jsx',
      jsxImportSource: 'custom',
    });
  });
});
