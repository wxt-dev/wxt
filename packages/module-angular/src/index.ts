import 'wxt';
import { ngp } from '@push-based/vite-plugin-ngp';
import type { NgpPluginOptions } from '@push-based/vite-plugin-ngp';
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
      ],
    }));
  },
});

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
