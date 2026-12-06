import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';

import { createZip, type Zip } from '@aklinker1/zero-zip';
import * as tar from 'tar';
import { glob } from 'tinyglobby';

import { resolveCatalogDependencies } from './internal-utils/catalog-utils';
import { printFileList } from './internal-utils/log';
import { normalizePath } from './internal-utils/path-utils';
import { safeFilename } from './internal-utils/string-utils';
import { formatDuration } from './internal-utils/time-utils';
import { findEntrypoints } from './internal/find-entrypoints';
import { internalBuild } from './internal/internal-build';
import { getPackageJson } from './internal/package';
import { resolveWorkspacePackage } from './internal/package-managers/npm';
import { registerWxt, wxt } from './internal/wxt';
import { InlineConfig } from './types';

/**
 * Build and zip the extension for distribution.
 *
 * @param config Optional config that will override your `<root>/wxt.config.ts`.
 * @returns A list of all files included in the ZIP.
 */
export async function zip(config?: InlineConfig): Promise<string[]> {
  await registerWxt('build', config);
  const output = await internalBuild();
  await wxt.hooks.callHook('zip:start', wxt);

  const start = Date.now();
  wxt.logger.info('Zipping extension...');
  const zipFiles: string[] = [];

  const packageJson = await getPackageJson();
  const projectName =
    wxt.config.zip.name ??
    safeFilename(packageJson?.name || path.basename(process.cwd()));
  const modeSuffixes: Record<string, string | undefined> = {
    production: '',
    development: '-dev',
  };
  const modeSuffix = modeSuffixes[wxt.config.mode] ?? `-${wxt.config.mode}`;
  const applyTemplate = (template: string): string =>
    template
      .replaceAll('{{name}}', projectName)
      .replaceAll('{{browser}}', wxt.config.browser)
      .replaceAll('{{version}}', output.manifest.version)
      .replaceAll(
        '{{versionName}}',
        output.manifest.version_name ?? output.manifest.version,
      )
      .replaceAll('{{packageVersion}}', packageJson?.version)
      .replaceAll('{{modeSuffix}}', modeSuffix)
      .replaceAll('{{mode}}', wxt.config.mode)
      .replaceAll('{{manifestVersion}}', `mv${wxt.config.manifestVersion}`);

  await mkdir(wxt.config.outBaseDir, { recursive: true });

  // ZIP output directory
  await wxt.hooks.callHook('zip:extension:start', wxt);
  const outZipFilename = applyTemplate(wxt.config.zip.artifactTemplate);
  const outZipPath = path.resolve(wxt.config.outBaseDir, outZipFilename);
  await zipDir(wxt.config.outDir, outZipPath, {
    exclude: wxt.config.zip.exclude,
  });
  zipFiles.push(outZipPath);
  await wxt.hooks.callHook('zip:extension:done', wxt, outZipPath);

  if (wxt.config.zip.zipSources) {
    const entrypoints = await findEntrypoints();
    const skippedEntrypoints = entrypoints.filter((entry) => entry.skipped);
    const excludeSources = [
      ...wxt.config.zip.excludeSources,
      ...skippedEntrypoints.map((entry) =>
        path.relative(wxt.config.zip.sourcesRoot, entry.inputPath),
      ),
    ].map((paths) => paths.replaceAll('\\', '/')); // TODO: Use normalizePath?
    await wxt.hooks.callHook('zip:sources:start', wxt);
    const {
      overrides,
      localPackages,
      files: downloadedPackages,
    } = await downloadPrivatePackages();
    const sourcesZipFilename = applyTemplate(wxt.config.zip.sourcesTemplate);
    const sourcesZipPath = path.resolve(
      wxt.config.outBaseDir,
      sourcesZipFilename,
    );
    const files = await zipDir(wxt.config.zip.sourcesRoot, sourcesZipPath, {
      include: wxt.config.zip.includeSources,
      exclude: [
        ...excludeSources,
        ...(localPackages.some((pkg) => pkg.version.startsWith('workspace:'))
          ? [
              'bun.lock',
              'bun.lockb',
              'package-lock.json',
              'pnpm-lock.yaml',
              'yarn.lock',
            ].map((file) =>
              normalizePath(
                path.relative(
                  wxt.config.zip.sourcesRoot,
                  path.join(wxt.config.root, file),
                ),
              ),
            )
          : []),
      ],
      async transform(absolutePath, zipPath, content) {
        if (zipPath.endsWith('package.json')) {
          const updated = addOverridesToPackageJson(
            absolutePath,
            content,
            overrides,
            localPackages,
          );
          if (wxt.pm.name !== 'bun') return updated;
          const manifest = JSON.parse(updated);
          const changed = await resolveCatalogDependencies(
            manifest,
            path.dirname(absolutePath),
          );
          return changed ? JSON.stringify(manifest, null, 2) : updated;
        }
      },
      additionalFiles: downloadedPackages,
      dot: wxt.config.zip.dotSources,
    });
    zipFiles.push(sourcesZipPath);
    await wxt.hooks.callHook('zip:sources:done', wxt, sourcesZipPath);

    await printFileList(
      wxt.logger.info,
      `Sources included in \`${sourcesZipFilename}\``,
      wxt.config.zip.sourcesRoot,
      files,
    );
  }

  await printFileList(
    wxt.logger.success,
    `Zipped extension in ${formatDuration(Date.now() - start)}`,
    wxt.config.outBaseDir,
    zipFiles,
  );

  await wxt.hooks.callHook('zip:done', wxt, zipFiles);

  return zipFiles;
}

async function zipDir(
  directory: string,
  outputPath: string,
  options?: {
    include?: string[];
    exclude?: string[];
    transform?: (
      absolutePath: string,
      zipPath: string,
      content: string,
    ) => Promise<string | undefined | void> | string | undefined | void;
    additionalWork?: (archive: Zip) => Promise<void> | void;
    additionalFiles?: string[];
    dot?: boolean;
  },
): Promise<string[]> {
  const archive = createZip({ level: wxt.config.zip.compressionLevel });
  // includeSources patterns are used directly (defaults to ['**/*'] from config)
  // excludeSources patterns are passed to glob's ignore option for efficient filtering
  const files = await glob(options?.include ?? ['**/*'], {
    cwd: directory,
    ignore: options?.exclude ?? [],
    onlyFiles: true,
    dot: options?.dot,
  });
  const filesToZip = [
    ...files,
    ...(options?.additionalFiles ?? []).map((file) =>
      path.relative(directory, file),
    ),
  ].sort();
  for (const file of filesToZip) {
    const absolutePath = path.resolve(directory, file);
    if (file.endsWith('.json')) {
      const content = await readFile(absolutePath, 'utf-8');
      archive.addFile(
        file,
        (await options?.transform?.(absolutePath, file, content)) || content,
      );
    } else {
      const content = await readFile(absolutePath);
      archive.addFile(file, content);
    }
  }
  await options?.additionalWork?.(archive);

  const zipBuffer = await archive.toBuffer();
  await writeFile(outputPath, zipBuffer);

  return filesToZip;
}

async function downloadPrivatePackages() {
  const overrides: Record<string, string> = {};
  const localPackages: Array<{ name: string; id: string; version: string }> =
    [];
  const files: string[] = [];

  if (wxt.config.zip.downloadPackages.length > 0) {
    const _downloadPackages = new Set(wxt.config.zip.downloadPackages);
    const allPackages = await wxt.pm.listDependencies({
      all: true,
      cwd: wxt.config.root,
    });
    const downloadPackages = allPackages
      .filter((pkg) => _downloadPackages.has(pkg.name))
      .map((pkg) => ({ ...pkg, cwd: wxt.config.root }));
    const processed = new Set<string>();

    for (const pkg of downloadPackages) {
      wxt.logger.info(`Downloading package: ${pkg.name}@${pkg.version}`);
      const id = `${pkg.name}@${pkg.version}`;
      const workspaceDir = pkg.version.startsWith('workspace:')
        ? await resolveWorkspacePackage(pkg.name, pkg.cwd)
        : undefined;
      const key = workspaceDir ?? id;
      if (processed.has(key)) continue;
      processed.add(key);
      const tgzPath = await wxt.pm.downloadDependency(
        id,
        wxt.config.zip.downloadedPackagesDir,
        { cwd: pkg.cwd },
      );
      files.push(tgzPath);

      // make sure alias packages are correctly overridden
      // alias@name@spec -> alias@spec
      let overrideId = id.replace(/^(.+?)(@.+)@(.+)$/, '$1@$3');
      if (workspaceDir) {
        const nested = await rewriteWorkspaceArchive(tgzPath, workspaceDir);
        for (const dep of nested) {
          downloadPackages.push({ ...dep, cwd: workspaceDir });
        }
        const manifest = JSON.parse(
          await readFile(path.join(workspaceDir, 'package.json'), 'utf-8'),
        );
        if (typeof manifest.version !== 'string' || !manifest.version) {
          throw new Error(`Workspace dependency "${pkg.name}" has no version`);
        }
        overrideId = `${pkg.name}@${manifest.version}`;
      }
      overrides[overrideId] = tgzPath;
      if (/^(?:file:|link:|workspace:|\.{1,2}[\\/])/.test(pkg.version)) {
        localPackages.push({
          name: pkg.name,
          id: overrideId,
          version: pkg.version,
        });
      }
    }
  }

  async function rewriteWorkspaceArchive(
    tgzPath: string,
    workspaceDir: string,
  ): Promise<Array<{ name: string; version: string }>> {
    const tmp = await mkdtemp(
      path.join(path.dirname(tgzPath), '.wxt-workspace-'),
    );
    try {
      await tar.x({ file: tgzPath, cwd: tmp, strict: true });
      const manifestPath = path.join(tmp, 'package', 'package.json');
      const manifest = JSON.parse(await readFile(manifestPath, 'utf-8'));
      const catalogChanged =
        wxt.pm.name === 'bun' &&
        (await resolveCatalogDependencies(manifest, workspaceDir));
      const dependencies: Array<{ name: string; version: string }> = [];
      for (const section of [
        'dependencies',
        'optionalDependencies',
        'peerDependencies',
      ]) {
        for (const [name, spec] of Object.entries(manifest[section] ?? {})) {
          if (typeof spec !== 'string' || !spec.startsWith('workspace:'))
            continue;
          const dir = await resolveWorkspacePackage(name, workspaceDir);
          const child = JSON.parse(
            await readFile(path.join(dir, 'package.json'), 'utf-8'),
          );
          if (typeof child.version !== 'string' || !child.version) {
            throw new Error(`Workspace dependency "${name}" has no version`);
          }
          manifest[section][name] = child.version;
          dependencies.push({ name, version: spec });
        }
      }
      if (dependencies.length > 0 || catalogChanged) {
        await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
        const archive = path.join(tmp, 'rewritten.tgz');
        await tar.c({ cwd: tmp, gzip: true, file: archive }, ['package']);
        await rename(archive, tgzPath);
      }
      return dependencies;
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }

  return { overrides, localPackages, files };
}

function addOverridesToPackageJson(
  absolutePackageJsonPath: string,
  content: string,
  overrides: Record<string, string>,
  localPackages: Array<{ name: string; id: string; version: string }>,
): string {
  if (Object.keys(overrides).length === 0) return content;

  const packageJsonDir = path.dirname(absolutePackageJsonPath);
  const oldPackage = JSON.parse(content);
  const newPackage = {
    ...oldPackage,
    [wxt.pm.overridesKey]: { ...oldPackage[wxt.pm.overridesKey] },
  };
  const remainingOverrides = { ...overrides };
  // Direct workspace dependencies cannot be installed outside their workspace.
  // Bun also does not apply version-scoped overrides to direct local dependencies.
  for (const section of [
    'dependencies',
    'devDependencies',
    'optionalDependencies',
  ]) {
    const dependencies = oldPackage[section];
    if (!dependencies) continue;
    for (const { name, id, version } of localPackages) {
      const isWorkspace =
        version.startsWith('workspace:') &&
        typeof dependencies[name] === 'string' &&
        dependencies[name].startsWith('workspace:');
      const isBunLocal =
        wxt.pm.name === 'bun' &&
        typeof dependencies[name] === 'string' &&
        /^(?:file:|link:)/.test(dependencies[name]) &&
        !version.startsWith('workspace:') &&
        path.resolve(
          packageJsonDir,
          dependencies[name].replace(/^(?:file|link):/, ''),
        ) ===
          path.resolve(wxt.config.root, version.replace(/^(?:file|link):/, ''));
      if (!isWorkspace && !isBunLocal) {
        continue;
      }
      newPackage[section] = { ...newPackage[section] };
      newPackage[section][name] =
        'file:./' + normalizePath(path.relative(packageJsonDir, overrides[id]));
      if (!isWorkspace) delete remainingOverrides[id];
    }
  }
  Object.entries(remainingOverrides).forEach(([key, absolutePath]) => {
    newPackage[wxt.pm.overridesKey][key] =
      'file://./' + normalizePath(path.relative(packageJsonDir, absolutePath));
  });
  if (
    oldPackage[wxt.pm.overridesKey] == null &&
    Object.keys(newPackage[wxt.pm.overridesKey]).length === 0
  ) {
    delete newPackage[wxt.pm.overridesKey];
  }
  return JSON.stringify(newPackage, null, 2);
}
