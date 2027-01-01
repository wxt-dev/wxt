import 'wxt';
import type { Options as ViteOptions } from '@vitejs/plugin-vue';
import vue from '@vitejs/plugin-vue';
import type { Options as ViteJsxOptions } from '@vitejs/plugin-vue-jsx';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { addImportPreset, addViteConfig, defineWxtModule } from 'wxt/modules';

export default defineWxtModule<VueModuleOptions>({
  name: '@wxt-dev/module-vue',
  configKey: 'vue',
  setup(wxt, options) {
    const { vite, jsx } = options ?? {};

    // Add plugin & set sourcemap option
    addViteConfig(wxt, () => ({
      plugins: [
        // @ts-ignore: Ignore vite version issues
        vue(vite),
        // @ts-ignore: Ignore vite version issues
        ...(jsx ? [vueJsx(jsx === true ? undefined : jsx)] : []),
      ],
    }));

    // Enable auto-imports in template files
    wxt.hook('config:resolved', (wxt) => {
      if (!wxt.config.imports) return;

      wxt.config.imports.addons ??= {};
      if (!Array.isArray(wxt.config.imports.addons)) {
        wxt.config.imports.addons.vueTemplate = true;
      } else {
        wxt.logger.warn(
          'Could not enable auto-imports in vue templates when using and array for imports.addons',
        );
      }

      if (jsx) {
        wxt.config.imports.dirsScanOptions ??= {};
        wxt.config.imports.dirsScanOptions.filePatterns ??= [
          // Default plus JSX/TSX
          '*.{ts,js,mjs,cjs,mts,cts,jsx,tsx}',
        ];
      }
    });

    if (jsx) {
      wxt.hook('prepare:tsconfig', (_, { tsconfig }) => {
        tsconfig.compilerOptions ??= {};
        tsconfig.compilerOptions.jsx ??= 'preserve';
        tsconfig.compilerOptions.jsxImportSource ??= 'vue';
      });
    }

    addImportPreset(wxt, 'vue');
  },
});

export interface VueModuleOptions {
  vite?: ViteOptions;
  /**
   * Enable Vue JSX/TSX support via `@vitejs/plugin-vue-jsx`.
   *
   * Pass `true` to enable with default options, or pass an options object to
   * configure `@vitejs/plugin-vue-jsx`.
   *
   * @default false
   */
  jsx?: boolean | ViteJsxOptions;
}

declare module 'wxt' {
  export interface InlineConfig {
    vue?: VueModuleOptions;
  }
}
