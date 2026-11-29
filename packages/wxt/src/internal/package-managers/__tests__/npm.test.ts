import path from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import { pathExists } from '../../../internal-utils/fs-utils';
import { exec } from '../../../internal-utils/testing/exec';
import { npm } from '../npm';

describe('NPM Package Management Utils', () => {
  describe('listDependencies', () => {
    const cwd = path.resolve(__dirname, 'fixtures/simple-npm-project');
    beforeAll(async () => {
      // NPM needs the modules installed for 'npm ls' to work
      await exec('npm', ['install'], { cwd });
    }, 60e3);

    it('should list direct dependencies', async () => {
      const actual = await npm.listDependencies({ cwd });
      expect(actual).toEqual([
        { name: 'flatten', version: '1.0.3' },
        { name: 'mime-types', version: '2.1.35' },
      ]);
    });

    it('should list all dependencies', async () => {
      const actual = await npm.listDependencies({ cwd, all: true });
      expect(actual).toEqual([
        { name: 'flatten', version: '1.0.3' },
        { name: 'mime-types', version: '2.1.35' },
        { name: 'mime-db', version: '1.52.0' },
      ]);
    });
  });

  describe('downloadDependency', () => {
    const cwd = path.resolve(__dirname, 'fixtures/simple-npm-project');

    it('should download the dependency as a tarball', async () => {
      const downloadDir = path.resolve(cwd, 'dist');
      const id = 'mime-db@1.52.0';
      const expected = path.resolve(downloadDir, 'mime-db-1.52.0.tgz');

      const actual = await npm.downloadDependency(id, downloadDir);

      expect(actual).toEqual(expected);
      expect(await pathExists(actual)).toBe(true);
    });

    it.each([
      '@local/file@file:./__fixtures__/local-package',
      '@local/link@link:./__fixtures__/local-package',
      '@local/file@./__fixtures__/local-package',
    ])(
      'should pack local dependency %s relative to the project',
      async (id) => {
        const projectDir = path.resolve(__dirname, '../../../../e2e/tests');
        const downloadDir = path.resolve(cwd, 'dist/local');
        const actual = await npm.downloadDependency(id, downloadDir, {
          cwd: projectDir,
        });

        expect(actual).toBe(
          path.resolve(downloadDir, 'local-package-0.0.0.tgz'),
        );

        expect(await pathExists(actual)).toBe(true);
      },
    );

    it.each(['workspace:*', 'workspace:packages/browser'])(
      'should pack an installed workspace dependency specified as %s',
      async (specifier) => {
        const projectDir = path.resolve(__dirname, '../../../..');
        const downloadDir = path.resolve(cwd, 'dist/workspace');
        const actual = await npm.downloadDependency(
          `@wxt-dev/browser@${specifier}`,
          downloadDir,
          { cwd: projectDir },
        );
        expect(path.basename(actual)).toMatch(/^wxt-dev-browser-.*\.tgz$/);
        expect(await pathExists(actual)).toBe(true);
      },
    );

    it('should report a missing workspace dependency', async () => {
      await expect(
        npm.downloadDependency(
          '@wxt-test/nonexistent-workspace@workspace:*',
          path.resolve(cwd, 'dist/workspace'),
          { cwd },
        ),
      ).rejects.toThrow('Could not find installed workspace dependency');
    });
  });
});
