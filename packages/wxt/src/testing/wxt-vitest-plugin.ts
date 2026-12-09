/**
 * Contains a Vitest plugin that configures your test environment to work with
 * WXT projects.
 *
 * @module wxt/testing/vitest-plugin
 */

import UnimportPlugin from 'unimport/unplugin';
import type * as vite from 'vite';

import {
  tsconfigPaths,
  addRuntimeEnvEntries,
  extensionApiMock,
  resolveAppConfig,
} from '../internal/builders/vite/plugins';
import { registerWxt, wxt } from '../internal/wxt';
import type { InlineConfig } from '../types';

/**
 * Vite plugin that configures Vitest with everything required to test a WXT
 * extension, based on the `<root>/wxt.config.ts`
 *
 * ```ts
 * // vitest.config.ts
 * import { defineConfig } from 'vitest/config';
 * import { WxtVitest } from 'wxt/testing/vitest-plugin';
 *
 * export default defineConfig({
 *   plugins: [WxtVitest()],
 * });
 * ```
 *
 * When Vitest runs this package as a project from a monorepo root, pass `root`
 * so WXT resolves this package's config instead of `process.cwd()`:
 *
 * ```ts
 * plugins: [WxtVitest({ root: import.meta.dirname })],
 * ```
 *
 * @param inlineConfig Customize WXT's config for testing. Any config specified
 *   here overrides the config from your `wxt.config.ts` file.
 */
export async function WxtVitest(
  inlineConfig?: InlineConfig,
): Promise<vite.PluginOption[]> {
  await registerWxt('serve', inlineConfig ?? {});

  const plugins: vite.PluginOption[] = [
    addRuntimeEnvEntries(wxt.config),
    tsconfigPaths(wxt.config),
    resolveAppConfig(wxt.config),
    extensionApiMock(),
  ];
  plugins.push(UnimportPlugin.vite(wxt.config.imports));

  return plugins;
}
