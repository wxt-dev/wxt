import { mkdir, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

import { x as spawn } from 'tinyexec';

import { Dependency } from '../../types';
import { WxtPackageManagerImpl } from './types';

export const npm: WxtPackageManagerImpl = {
  overridesKey: 'overrides',
  async downloadDependency(id, downloadDir, options) {
    await mkdir(downloadDir, { recursive: true });
    const normalizedId = await normalizeId(id, options?.cwd);
    const res = await spawn(
      'npm',
      ['pack', normalizedId, '--json', '--foreground-scripts=false'],
      {
        throwOnError: true,
        nodeOptions: { cwd: downloadDir },
      },
    );
    const packed: PackedDependency[] = JSON.parse(res.stdout);
    return path.resolve(downloadDir, packed[0].filename);
  },
  async listDependencies(options) {
    const args = ['ls', '--json'];
    if (options?.all) {
      args.push('--depth', 'Infinity');
    }
    const res = await spawn('npm', args, {
      throwOnError: true,
      nodeOptions: { cwd: options?.cwd },
    });
    const project: NpmListProject = JSON.parse(res.stdout);

    return flattenNpmListOutput([project]);
  },
};

export function flattenNpmListOutput(projects: NpmListProject[]): Dependency[] {
  const queue: Record<string, NpmListDependency>[] = projects.flatMap(
    (project) => {
      const acc: Record<string, NpmListDependency>[] = [];
      if (project.dependencies) acc.push(project.dependencies);
      if (project.devDependencies) acc.push(project.devDependencies);
      return acc;
    },
  );
  const dependencies: Dependency[] = [];
  while (queue.length > 0) {
    Object.entries(queue.pop()!).forEach(([name, meta]) => {
      dependencies.push({
        name,
        version: meta.version,
      });
      if (meta.dependencies) queue.push(meta.dependencies);
      if (meta.devDependencies) queue.push(meta.devDependencies);
    });
  }
  return dedupeDependencies(dependencies);
}

export function dedupeDependencies(dependencies: Dependency[]): Dependency[] {
  const hashes = new Set<string>();
  return dependencies.filter((dep) => {
    const hash = `${dep.name}@${dep.version}`;
    if (hashes.has(hash)) {
      return false;
    } else {
      hashes.add(hash);
      return true;
    }
  });
}

export interface NpmListProject {
  name: string;
  dependencies?: Record<string, NpmListDependency>;
  devDependencies?: Record<string, NpmListDependency>;
}

export interface NpmListDependency {
  version: string;
  resolved?: string;
  overridden?: boolean;
  dependencies?: Record<string, NpmListDependency>;
  devDependencies?: Record<string, NpmListDependency>;
}

interface PackedDependency {
  id: string;
  name: string;
  version: string;
  filename: string;
}

/**
 * Normalizes local package ids to point to an absolute path so they can be
 * resolved from downloadDir. Bun can report file dependencies as bare paths.
 */
async function normalizeId(id: string, cwd?: string) {
  const workspaceMatch = id.match(/^(@?[^@]+)@workspace:.+$/);
  if (workspaceMatch) {
    return resolveWorkspacePackage(workspaceMatch[1], cwd);
  }
  const match = id.match(
    /^(@?[^@]+)(?:@@?[^@]+)?@(?:(?:file|link):|(?=\.{1,2}[\\/]))(.+)$/,
  );

  if (!match) {
    return id;
  }

  const [_, dependency, relativePath] = match;

  return `${dependency}@file:${path.resolve(cwd ?? '', relativePath)}`;
}

export async function resolveWorkspacePackage(name: string, cwd?: string) {
  let dir = path.resolve(cwd ?? process.cwd());
  while (true) {
    const candidate = path.join(dir, 'node_modules', name);
    let resolved: string;
    try {
      resolved = await realpath(candidate);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
      continue;
    }
    const manifest = JSON.parse(
      await readFile(path.join(resolved, 'package.json'), 'utf-8'),
    );
    if (manifest.name !== name || resolved === candidate) {
      throw new Error(
        `Workspace dependency "${name}" is not linked to its workspace package`,
      );
    }
    return resolved;
  }
  throw new Error(
    `Could not find installed workspace dependency "${name}" from ${cwd ?? process.cwd()}`,
  );
}
