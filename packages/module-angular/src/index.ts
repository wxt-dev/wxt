import 'wxt';
import { resolve } from 'node:path';

import { ngp, type NgpPluginOptions } from '@push-based/vite-plugin-ngp';
import type { Plugin } from 'vite';
import { addViteConfig, defineWxtModule } from 'wxt/modules';

export default defineWxtModule<AngularModuleOptions>({
  name: '@wxt-dev/module-angular',
  configKey: 'angular',
  setup(wxt, options) {
    const { vite } = options ?? {};

    addViteConfig(wxt, () => ({
      plugins: [
        ngp({
          // WXT projects don't have a single `src/main.ts` entry. Instead of
          // listing every entrypoint, let ngp's analyzer read the project's
          // tsconfig, which already includes every file in the project.
          entryOnlyTsconfig: false,
          ...vite,
        }),
        devServerUrls(),
        importerCacheDir(),
      ],
    }));
  },
});

/**
 * TODO: Temporary, for testing only. Remove before merging this PR and replace
 * it with a proper fix in WXT core.
 *
 * WXT imports entrypoints in a separate Vite environment whose `cacheDir` is
 * `process.cwd()`. `vite-plugin-ngp` writes generated files to `cacheDir`, so a
 * `vite-plugin-ngp/` folder appears in the project root. A plugin's `config`
 * hook is merged after WXT's inline config, so this points it back to Vite's
 * default `node_modules/.vite`.
 */
function importerCacheDir(): Plugin {
  return {
    name: 'wxt:module-angular:importer-cache-dir',
    config(config) {
      if (config.cacheDir !== process.cwd()) return;
      return {
        cacheDir: resolve(config.root ?? process.cwd(), 'node_modules/.vite'),
      };
    },
  };
}

/**
 * In dev mode, `vite-plugin-ngp` adds root-relative scripts to HTML pages, like
 * its type check overlay (`/@ngp/type-check-client.js`). Extension pages are
 * not served by the dev server, so those URLs need to point to its origin.
 */
function devServerUrls(): Plugin {
  let origin: string | undefined;
  return {
    name: 'wxt:module-angular:dev-server-urls',
    apply: 'serve',
    configResolved(config) {
      origin = config.server.origin;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        if (!origin) return;
        return html.replaceAll(/(\ssrc=["'])(\/@ngp\/)/g, `$1${origin}$2`);
      },
    },
  };
}

export interface AngularModuleOptions {
  /**
   * Options passed to `ngp()` from `@push-based/vite-plugin-ngp`.
   *
   * @see https://push-based.github.io/vite-plugin-ngp/configuration
   */
  vite?: NgpPluginOptions;
}

declare module 'wxt' {
  export interface InlineConfig {
    angular?: AngularModuleOptions;
  }
}
