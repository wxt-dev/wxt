import { readFile } from 'node:fs/promises';
import path from 'node:path';

import picomatch from 'picomatch';

import { normalizePath } from './path-utils';

type Catalogs = {
  catalog?: Record<string, string>;
  catalogs?: Record<string, Record<string, string>>;
  workspaces?:
    | string[]
    | {
        packages?: string[];
        catalog?: Record<string, string>;
        catalogs?: Record<string, Record<string, string>>;
      };
};

async function findCatalogs(packageDir: string): Promise<Catalogs | undefined> {
  let dir = packageDir;
  while (true) {
    let content: string | undefined;
    try {
      content = await readFile(path.join(dir, 'package.json'), 'utf-8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (content != null) {
      const manifest: Catalogs = JSON.parse(content);
      const workspaces = manifest.workspaces;
      const patterns = Array.isArray(workspaces)
        ? workspaces
        : workspaces?.packages;
      if (
        patterns &&
        (dir === packageDir ||
          patterns.some((pattern) =>
            picomatch(pattern)(normalizePath(path.relative(dir, packageDir))),
          ))
      ) {
        return manifest;
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

export async function resolveCatalogDependencies(
  manifest: Record<string, any>,
  packageDir: string,
): Promise<boolean> {
  let catalogs: Catalogs | undefined;
  let loaded = false;
  let changed = false;
  for (const section of [
    'dependencies',
    'devDependencies',
    'optionalDependencies',
    'peerDependencies',
  ]) {
    for (const [name, spec] of Object.entries(manifest[section] ?? {})) {
      if (typeof spec !== 'string' || !spec.startsWith('catalog:')) continue;
      if (!loaded) {
        catalogs = await findCatalogs(packageDir);
        loaded = true;
      }
      const workspace = catalogs?.workspaces;
      const nested = !Array.isArray(workspace) ? workspace : undefined;
      const catalogName = spec.slice('catalog:'.length);
      const catalog =
        catalogName && catalogName !== 'default'
          ? (nested?.catalogs?.[catalogName] ??
            catalogs?.catalogs?.[catalogName])
          : (nested?.catalog ?? catalogs?.catalog);
      const version = catalog?.[name];
      if (typeof version !== 'string' || !version) {
        throw new Error(
          `Cannot resolve ${spec} for "${name}" in ${path.join(packageDir, 'package.json')}`,
        );
      }
      manifest[section][name] = version;
      changed = true;
    }
  }
  return changed;
}
