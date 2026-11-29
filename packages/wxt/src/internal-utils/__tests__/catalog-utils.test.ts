import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { resolveCatalogDependencies } from '../catalog-utils';

describe('resolveCatalogDependencies', () => {
  let root: string;
  let project: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'wxt-catalog-test-'));
    project = path.join(root, 'packages', 'app');
    await mkdir(project, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('resolves default and named catalogs in all dependency sections', async () => {
    await writeFile(
      path.join(root, 'package.json'),
      JSON.stringify({
        workspaces: {
          packages: ['packages/*'],
          catalog: { a: '^1', b: '^2' },
          catalogs: { test: { c: '~3', d: '^4' } },
        },
      }),
    );
    const manifest = {
      dependencies: { a: 'catalog:', ordinary: '^5' },
      devDependencies: { b: 'catalog:default' },
      optionalDependencies: { c: 'catalog:test' },
      peerDependencies: { d: 'catalog:test' },
    };
    expect(await resolveCatalogDependencies(manifest, project)).toBe(true);
    expect(manifest).toEqual({
      dependencies: { a: '^1', ordinary: '^5' },
      devDependencies: { b: '^2' },
      optionalDependencies: { c: '~3' },
      peerDependencies: { d: '^4' },
    });
  });

  it('does not use a parent workspace that excludes the package', async () => {
    await writeFile(
      path.join(root, 'package.json'),
      JSON.stringify({ workspaces: ['other/*'], catalog: { a: '^1' } }),
    );
    await expect(
      resolveCatalogDependencies({ dependencies: { a: 'catalog:' } }, project),
    ).rejects.toThrow('Cannot resolve catalog: for "a"');
  });

  it('resolves catalogs declared at the workspace root level', async () => {
    await writeFile(
      path.join(root, 'package.json'),
      JSON.stringify({
        workspaces: ['packages/*'],
        catalog: { a: '^1' },
        catalogs: { named: { b: '~2' } },
      }),
    );
    const manifest = { dependencies: { a: 'catalog:', b: 'catalog:named' } };
    expect(await resolveCatalogDependencies(manifest, project)).toBe(true);
    expect(manifest.dependencies).toEqual({ a: '^1', b: '~2' });
  });

  it('leaves manifests without catalog references unchanged', async () => {
    const manifest = { dependencies: { a: '^1' } };
    expect(await resolveCatalogDependencies(manifest, project)).toBe(false);
    expect(manifest.dependencies.a).toBe('^1');
  });

  it('reports missing catalog entries', async () => {
    await writeFile(
      path.join(root, 'package.json'),
      JSON.stringify({ workspaces: ['packages/*'], catalog: {} }),
    );
    await expect(
      resolveCatalogDependencies(
        { dependencies: { missing: 'catalog:testing' } },
        project,
      ),
    ).rejects.toThrow('Cannot resolve catalog:testing for "missing"');
  });
});
