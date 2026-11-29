import { lstat, readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { exec, unzip } from '../../src/internal-utils/testing/exec';
import { TestProject } from '../utils';

describe('Zipping', () => {
  it('should download packages and include them as overrides in the zipped package.json', async () => {
    const project = new TestProject({
      name: 'test',
      version: '1.0.0',
      dependencies: {
        flatten: '1.0.3',
      },
    });
    project.addFile(
      'entrypoints/background.ts',
      'export default defineBackground(() => {});',
    );
    const unzipDir = project.resolvePath('.output/test-1.0.0-sources');
    const sourcesZip = project.resolvePath('.output/test-1.0.0-sources.zip');

    await project.zip({
      browser: 'firefox',
      zip: { downloadPackages: ['flatten'] },
    });
    expect(await project.pathExists('.output/')).toBe(true);

    await unzip(sourcesZip, unzipDir);

    // Build zipped extension
    await expect(
      exec('bun', ['install'], { cwd: unzipDir }),
    ).resolves.toMatchObject({ exitCode: 0 });
    await expect(
      exec('bun', ['wxt', 'build', '-b', 'firefox'], { cwd: unzipDir }),
    ).resolves.toMatchObject({ exitCode: 0 });

    await expect(project.pathExists(unzipDir, '.output')).resolves.toBe(true);
    expect(
      await project.serializeFile(
        project.resolvePath(unzipDir, 'package.json'),
      ),
    ).toMatchInlineSnapshot(`
      ".output/test-1.0.0-sources/package.json
      ----------------------------------------
      {
        "name": "test",
        "description": "Example description",
        "version": "1.0.0",
        "dependencies": {
          "flatten": "1.0.3"
        },
        "overrides": {
          "flatten@1.0.3": "file://./.wxt/local_modules/flatten-1.0.3.tgz"
        }
      }"
    `);
  });

  it('should download local packages and produce a valid build when zipping sources', async () => {
    const project = new TestProject({
      name: 'test',
      version: '1.0.0',
      dependencies: {
        '@local/file': `file:../../tests/__fixtures__/local-package`,
        '@local/link': `link:../../tests/__fixtures__/local-package`,
      },
    });
    project.addFile(
      'entrypoints/background.ts',
      'export default defineBackground(() => {});',
    );
    const unzipDir = project.resolvePath('.output/test-1.0.0-sources');
    const sourcesZip = project.resolvePath('.output/test-1.0.0-sources.zip');

    await project.zip({
      browser: 'firefox',
      zip: { downloadPackages: ['@local/file', '@local/link'] },
    });
    expect(await project.pathExists('.output/')).toBe(true);

    await unzip(sourcesZip, unzipDir);
    // Build zipped extension
    await expect(
      exec('bun', ['install'], { cwd: unzipDir }),
    ).resolves.toMatchObject({ exitCode: 0 });
    for (const name of ['file', 'link']) {
      const installedDir = project.resolvePath(
        unzipDir,
        'node_modules/@local',
        name,
      );
      expect((await lstat(installedDir)).isSymbolicLink()).toBe(false);
      expect(
        JSON.parse(
          await readFile(
            project.resolvePath(installedDir, 'package.json'),
            'utf-8',
          ),
        ),
      ).toMatchObject({ name: 'local-package', version: '0.0.0' });
    }
    await expect(
      exec('bun', ['wxt', 'build', '-b', 'firefox'], { cwd: unzipDir }),
    ).resolves.toMatchObject({ exitCode: 0 });

    await expect(project.pathExists(unzipDir, '.output')).resolves.toBe(true);
    expect(
      await project.serializeFile(
        project.resolvePath(unzipDir, 'package.json'),
      ),
    ).toMatchInlineSnapshot(`
      ".output/test-1.0.0-sources/package.json
      ----------------------------------------
      {
        "name": "test",
        "description": "Example description",
        "version": "1.0.0",
        "dependencies": {
          "@local/file": "file:./.wxt/local_modules/local-package-0.0.0.tgz",
          "@local/link": "file:./.wxt/local_modules/local-package-0.0.0.tgz"
        }
      }"
    `);
  });

  it('should package workspace dependencies for a standalone source build', async () => {
    const project = new TestProject({
      name: 'test',
      version: '1.0.0',
      workspaces: {
        packages: ['packages/*'],
        catalog: { flatten: '1.0.3' },
        catalogs: { named: { 'mime-types': '2.1.35' } },
      },
      dependencies: {
        '@test/workspace-package': 'workspace:*',
        flatten: 'catalog:',
        'mime-types': 'catalog:named',
      },
    });
    project.addFile(
      'packages/workspace-package/package.json',
      JSON.stringify({
        name: '@test/workspace-package',
        version: '1.2.3',
        main: 'index.js',
        dependencies: { '@test/workspace-child': 'workspace:*' },
        devDependencies: { flatten: 'catalog:' },
        scripts: {
          prepack: `node -e "require('fs').writeFileSync('generated.js', 'export const value = 43;'); console.log('prepack')"`,
        },
      }),
    );
    project.addFile(
      'packages/workspace-package/index.js',
      'export { value } from "@test/workspace-child";',
    );
    project.addFile(
      'packages/workspace-package/generated.js',
      'export const value = 42;',
    );
    project.addFile(
      'packages/workspace-child/package.json',
      JSON.stringify({
        name: '@test/workspace-child',
        version: '2.0.0',
        main: 'index.js',
        dependencies: { '@test/workspace-grandchild': 'workspace:*' },
      }),
    );
    project.addFile(
      'packages/workspace-child/index.js',
      'export { value } from "@test/workspace-grandchild";',
    );
    project.addFile(
      'packages/workspace-grandchild/package.json',
      JSON.stringify({
        name: '@test/workspace-grandchild',
        version: '3.0.0',
        main: 'index.js',
        dependencies: { '@test/workspace-package': 'workspace:*' },
      }),
    );
    project.addFile(
      'packages/workspace-grandchild/index.js',
      'export const value = 99;',
    );
    project.addFile(
      'entrypoints/background.ts',
      "import { value } from '@test/workspace-package'; export default defineBackground(() => console.log(value));",
    );

    await project.zip({
      browser: 'firefox',
      zip: {
        downloadPackages: ['@test/workspace-package'],
        excludeSources: ['packages/**'],
      },
    });
    const unzipDir = project.resolvePath('.output/test-1.0.0-sources');
    await unzip(
      project.resolvePath('.output/test-1.0.0-sources.zip'),
      unzipDir,
    );
    const packageJson = JSON.parse(
      await readFile(project.resolvePath(unzipDir, 'package.json'), 'utf-8'),
    );
    expect(packageJson.dependencies['@test/workspace-package']).toBe(
      'file:./.wxt/local_modules/test-workspace-package-1.2.3.tgz',
    );
    expect(packageJson.dependencies.flatten).toBe('1.0.3');
    expect(packageJson.dependencies['mime-types']).toBe('2.1.35');
    expect(await project.pathExists(unzipDir, 'bun.lock')).toBe(false);
    const originalManifest = JSON.parse(
      await readFile(
        project.resolvePath('packages/workspace-package/package.json'),
        'utf-8',
      ),
    );
    expect(originalManifest.dependencies['@test/workspace-child']).toBe(
      'workspace:*',
    );
    await exec('bun', ['install'], { cwd: unzipDir });
    const installedDir = project.resolvePath(
      unzipDir,
      'node_modules/@test/workspace-package',
    );
    expect((await lstat(installedDir)).isSymbolicLink()).toBe(false);
    const installedManifest = JSON.parse(
      await readFile(
        project.resolvePath(installedDir, 'package.json'),
        'utf-8',
      ),
    );
    expect(installedManifest.devDependencies.flatten).toBe('1.0.3');
    expect(
      await readFile(
        project.resolvePath(installedDir, 'generated.js'),
        'utf-8',
      ),
    ).toContain('43');
    for (const name of ['workspace-child', 'workspace-grandchild']) {
      expect(
        (
          await lstat(project.resolvePath(unzipDir, 'node_modules/@test', name))
        ).isSymbolicLink(),
      ).toBe(false);
    }
    await exec('bun', ['wxt', 'build', '-b', 'firefox'], { cwd: unzipDir });
    expect(await project.pathExists(unzipDir, '.output')).toBe(true);
  });

  it('should correctly apply template variables for zip file names based on provided config', async () => {
    const project = new TestProject({
      name: 'test',
      version: '1.0.0-beta.1',
    });
    project.addFile(
      'entrypoints/background.ts',
      'export default defineBackground(() => {});',
    );
    const artifactZip = '.output/test-1.0.0-beta.1-firefox-dev.zip';
    const sourcesZip = '.output/test-1.0.0-beta.1-sources-dev.zip';

    await project.zip({
      browser: 'firefox',
      mode: 'development',
      zip: {
        artifactTemplate:
          '{{name}}-{{packageVersion}}-{{browser}}{{modeSuffix}}.zip',
        sourcesTemplate:
          '{{name}}-{{packageVersion}}-sources{{modeSuffix}}.zip',
      },
    });

    expect(await project.pathExists(artifactZip)).toBe(true);
    expect(await project.pathExists(sourcesZip)).toBe(true);
  });

  it('should not zip hidden files into sources by default', async () => {
    const project = new TestProject({
      name: 'test',
      version: '1.0.0',
    });
    project.addFile(
      'entrypoints/background.ts',
      'export default defineBackground(() => {});',
    );
    project.addFile('.env');
    project.addFile('.hidden-dir/file');
    const unzipDir = project.resolvePath('.output/test-1.0.0-sources');
    const sourcesZip = project.resolvePath('.output/test-1.0.0-sources.zip');

    await project.zip({
      browser: 'firefox',
    });
    await unzip(sourcesZip, unzipDir);
    expect(await project.pathExists(unzipDir, '.env')).toBe(false);
    expect(await project.pathExists(unzipDir, '.hidden-dir/file')).toBe(false);
  });

  it('should zip hidden files and directories when dotSources is enabled', async () => {
    const project = new TestProject({
      name: 'test',
      version: '1.0.0',
    });
    project.addFile(
      'entrypoints/background.ts',
      'export default defineBackground(() => {});',
    );
    project.addFile('.hidden-dir/file');
    project.addFile('.hidden-dir/nested/file');
    const unzipDir = project.resolvePath('.output/test-1.0.0-sources');
    const sourcesZip = project.resolvePath('.output/test-1.0.0-sources.zip');

    await project.zip({
      browser: 'firefox',
      zip: {
        dotSources: true,
      },
    });
    await unzip(sourcesZip, unzipDir);
    expect(await project.pathExists(unzipDir, '.hidden-dir/file')).toBe(true);
    expect(await project.pathExists(unzipDir, '.hidden-dir/nested/file')).toBe(
      true,
    );
  });

  it('should allow ignoring some hidden files', async () => {
    const project = new TestProject({
      name: 'test',
      version: '1.0.0',
    });
    project.addFile(
      'entrypoints/background.ts',
      'export default defineBackground(() => {});',
    );
    project.addFile('.env');
    project.addFile('.hidden-dir/file');
    project.addFile('.hidden-dir/nested/file1');
    project.addFile('.hidden-dir/nested/file2');
    const unzipDir = project.resolvePath('.output/test-1.0.0-sources');
    const sourcesZip = project.resolvePath('.output/test-1.0.0-sources.zip');

    await project.zip({
      browser: 'firefox',
      zip: {
        dotSources: true,
        excludeSources: ['.hidden-dir/nested'],
      },
    });
    await unzip(sourcesZip, unzipDir);
    expect(await project.pathExists(unzipDir, '.env')).toBe(true);
    expect(await project.pathExists(unzipDir, '.hidden-dir/file')).toBe(true);
    expect(await project.pathExists(unzipDir, '.hidden-dir/nested/file1')).toBe(
      false,
    );
    expect(await project.pathExists(unzipDir, '.hidden-dir/nested/file2')).toBe(
      false,
    );
  });

  it('should not include all files when includeSources is provided', async () => {
    const project = new TestProject({
      name: 'test',
      version: '1.0.0',
    });
    project.addFile(
      'entrypoints/background.ts',
      'export default defineBackground(() => {});',
    );
    project.addFile('utils/example.ts', 'export const x = 1;');
    project.addFile('secrets/api-key.txt', 'supersecret');
    project.addFile('cache/data.json', '{}');
    const unzipDir = project.resolvePath('.output/test-1.0.0-sources');
    const sourcesZip = project.resolvePath('.output/test-1.0.0-sources.zip');

    await project.zip({
      browser: 'firefox',
      zip: {
        includeSources: ['entrypoints/**', 'utils/**'],
      },
    });
    await unzip(sourcesZip, unzipDir);

    // Included files should be present
    expect(
      await project.pathExists(unzipDir, 'entrypoints/background.ts'),
    ).toBe(true);
    expect(await project.pathExists(unzipDir, 'utils/example.ts')).toBe(true);

    // Non-included files should NOT be present (allowlist behavior)
    expect(await project.pathExists(unzipDir, 'secrets/api-key.txt')).toBe(
      false,
    );
    expect(await project.pathExists(unzipDir, 'cache/data.json')).toBe(false);
  });

  it('should exclude skipped entrypoints from respective browser sources zip', async () => {
    const project = new TestProject({
      name: 'test',
      version: '1.0.0',
    });
    project.addFile(
      'entrypoints/not-firefox.content.ts',
      `export default defineContentScript({
        matches: ['*://*/*'],
        exclude: ['firefox'],
        main() {},
      });`,
    );
    project.addFile(
      'entrypoints/all.content.ts',
      `export default defineContentScript({
        matches: ['*://*/*'],
        main(ctx) {},
      });`,
    );
    const unzipDir = project.resolvePath('.output/test-1.0.0-sources');
    const sourcesZip = project.resolvePath('.output/test-1.0.0-sources.zip');

    await project.zip({
      browser: 'firefox',
    });
    await unzip(sourcesZip, unzipDir);
    expect(
      await project.pathExists(unzipDir, 'entrypoints/not-firefox.content.ts'),
    ).toBe(false);
    expect(
      await project.pathExists(unzipDir, 'entrypoints/all.content.ts'),
    ).toBe(true);
  });

  it.each(['firefox', 'opera'])(
    'should create sources zip for "%s" browser when sourcesZip is undefined',
    async (browser) => {
      const project = new TestProject({
        name: 'test',
        version: '1.0.0',
      });
      project.addFile(
        'entrypoints/background.ts',
        'export default defineBackground(() => {});',
      );
      const sourcesZip = project.resolvePath('.output/test-1.0.0-sources.zip');

      await project.zip({
        browser,
      });

      expect(await project.pathExists(sourcesZip)).toBe(true);
    },
  );

  it.each(['firefox', 'chrome'])(
    'should create sources zip for "%s" when sourcesZip is true',
    async (browser) => {
      const project = new TestProject({
        name: 'test',
        version: '1.0.0',
      });
      project.addFile(
        'entrypoints/background.ts',
        'export default defineBackground(() => {});',
      );
      const sourcesZip = project.resolvePath('.output/test-1.0.0-sources.zip');

      await project.zip({
        browser,
        zip: {
          zipSources: true,
        },
      });

      expect(await project.pathExists(sourcesZip)).toBe(true);
    },
  );

  it.each(['firefox', 'chrome'])(
    'should not create sources zip for "%s" when sourcesZip is false',
    async (browser) => {
      const project = new TestProject({
        name: 'test',
        version: '1.0.0',
      });
      project.addFile(
        'entrypoints/background.ts',
        'export default defineBackground(() => {});',
      );
      const sourcesZip = project.resolvePath('.output/test-1.0.0-sources.zip');

      await project.zip({
        browser,
        zip: {
          zipSources: false,
        },
      });

      expect(await project.pathExists(sourcesZip)).toBe(false);
    },
  );

  it('should include files in the zip when negated in zip.exclude', async () => {
    const project = new TestProject({
      name: 'test',
      version: '1.0.0',
    });
    project.addFile(
      'entrypoints/background.ts',
      'export default defineBackground(() => {});',
    );
    const unzipDir = project.resolvePath('.output/test-1.0.0-chrome');
    const sourcesZip = project.resolvePath('.output/test-1.0.0-chrome.zip');

    await project.zip({
      zip: {
        // Exclude all JSON files except for ones named `manifest.json`
        exclude: ['**/!(manifest).json'],
      },
    });

    await unzip(sourcesZip, unzipDir);
    expect(await project.pathExists(unzipDir, 'manifest.json')).toBe(true);
  });
});
