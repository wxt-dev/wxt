import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeResolvedConfig } from '../../../../../internal-utils/testing/fake-objects';
import { virtualModules } from '../../../../../internal-utils/virtual-modules';
import { resolveVirtualModules } from '../resolve-virtual-modules';

// Supply the fixture through the same template map as the bundled modules.
vi.mock('../../../../../internal-utils/virtual-modules', () => ({
  virtualModules: {},
}));

const tmpUrl = pathToFileURL('/tmp').href;
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe('resolveVirtualModules', () => {
  it.each([
    `import definition from 'virtual:user-background-entrypoint';`,
    `import definition from "virtual:user-background-entrypoint";`,
  ])(
    'should escape input paths with apostrophes when encountering: %s',
    async (template) => {
      const wxtModuleDir = await mkdtemp(join(tmpdir(), 'wxt-test-'));
      tempDirs.push(wxtModuleDir);

      const filePath = join(
        wxtModuleDir,
        'dist/virtual/background-entrypoint.mjs',
      );
      await mkdir(join(wxtModuleDir, 'dist/virtual'), { recursive: true });
      await writeFile(filePath, template);
      virtualModules['background-entrypoint'] = await readFile(
        filePath,
        'utf8',
      );

      const plugin = resolveVirtualModules(
        fakeResolvedConfig({ wxtModuleDir }),
      ).find(
        (plugin) => plugin.name === 'wxt:resolve-virtual-background-entrypoint',
      );

      expect(plugin).toBeDefined();

      const inputPath = `/tmp/foo'bar/background.ts`;
      const load = plugin!.load as { handler(id: string): string };
      const code = load.handler(
        '\0virtual:wxt-background-entrypoint?' + inputPath,
      );

      expect(code).toBe(
        `import definition from "${tmpUrl}/foo'bar/background.ts";`,
      );
    },
  );

  it.each([
    `import definition from 'virtual:user-background-entrypoint';`,
    `import definition from "virtual:user-background-entrypoint";`,
  ])(
    'should escape input paths with double quotes when encountering: %s',
    async (template) => {
      const wxtModuleDir = await mkdtemp(join(tmpdir(), 'wxt-test-'));
      tempDirs.push(wxtModuleDir);

      const filePath = join(
        wxtModuleDir,
        'dist/virtual/background-entrypoint.mjs',
      );
      await mkdir(join(wxtModuleDir, 'dist/virtual'), { recursive: true });
      await writeFile(filePath, template);
      virtualModules['background-entrypoint'] = await readFile(
        filePath,
        'utf8',
      );

      const plugin = resolveVirtualModules(
        fakeResolvedConfig({ wxtModuleDir }),
      ).find(
        (plugin) => plugin.name === 'wxt:resolve-virtual-background-entrypoint',
      );

      expect(plugin).toBeDefined();

      const inputPath = `/tmp/foo"bar/background.ts`;
      const load = plugin!.load as { handler(id: string): string };
      const code = load.handler(
        '\0virtual:wxt-background-entrypoint?' + inputPath,
      );

      expect(code).toBe(
        `import definition from "${tmpUrl}/foo%22bar/background.ts";`,
      );
    },
  );
});
