import type * as vite from 'vite';
import { describe, expect, it } from 'vitest';

import { fakeResolvedConfig } from '../../../../internal-utils/testing/fake-objects';
import { ViteBuilder } from '../index';

async function getBaseConfig(
  viteVersion: string,
  userConfig: vite.InlineConfig = {},
): Promise<vite.InlineConfig> {
  const builder = new ViteBuilder(
    { version: viteVersion } as typeof vite,
    fakeResolvedConfig({ vite: () => userConfig }),
    {} as any,
    () => undefined,
  );
  return await (builder as any).getBaseConfig();
}

describe('Dependency scan externalizes #imports', () => {
  describe('Vite 8+ (rolldown)', () => {
    it('should add a plugin that marks #imports as external', async () => {
      const config = await getBaseConfig('8.2.0');

      const plugins = config.optimizeDeps?.rolldownOptions?.plugins as any[];
      expect(plugins).toHaveLength(1);
      const { filter, handler } = plugins[0].resolveId;
      expect(filter.id.test('#imports')).toBe(true);
      expect(filter.id.test('#imports/foo')).toBe(false);
      expect(filter.id.test('#analytics')).toBe(false);
      expect(handler('#imports')).toEqual({ id: '#imports', external: true });
      expect(config.optimizeDeps?.esbuildOptions).toBeUndefined();
    });

    it('should preserve user-defined rolldown plugins', async () => {
      const userPlugin = { name: 'user-plugin' };
      const config = await getBaseConfig('8.2.0', {
        optimizeDeps: { rolldownOptions: { plugins: [userPlugin] } },
      });

      const plugins = config.optimizeDeps?.rolldownOptions?.plugins as any[];
      expect(plugins).toHaveLength(2);
      expect(plugins[0]).toBe(userPlugin);
    });
  });

  describe.each(['6.4.6', '7.3.8'])('Vite %s (esbuild)', (version) => {
    it('should add a plugin that marks #imports as external', async () => {
      const config = await getBaseConfig(version);

      const plugins = config.optimizeDeps?.esbuildOptions?.plugins ?? [];
      expect(plugins).toHaveLength(1);
      const onResolve: [{ filter: RegExp }, (args: any) => any][] = [];
      plugins[0].setup({
        onResolve: (options: any, cb: any) => onResolve.push([options, cb]),
      } as any);
      const [[{ filter }, callback]] = onResolve;
      expect(filter.test('#imports')).toBe(true);
      expect(filter.test('#imports/foo')).toBe(false);
      expect(callback({ path: '#imports' })).toEqual({
        path: '#imports',
        external: true,
      });
      expect(config.optimizeDeps?.rolldownOptions).toBeUndefined();
    });

    it('should preserve user-defined esbuild plugins', async () => {
      const userPlugin = { name: 'user-plugin', setup() {} };
      const config = await getBaseConfig(version, {
        optimizeDeps: { esbuildOptions: { plugins: [userPlugin] } },
      });

      const plugins = config.optimizeDeps?.esbuildOptions?.plugins ?? [];
      expect(plugins).toHaveLength(2);
      expect(plugins[0]).toBe(userPlugin);
    });
  });
});
