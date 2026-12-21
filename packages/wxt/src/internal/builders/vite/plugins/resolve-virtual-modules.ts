import { pathToFileURL } from 'node:url';

import type { Plugin } from 'vite';

import { getEntrypointName } from '../../../../internal-utils/entrypoint-utils';
import { normalizePath } from '../../../../internal-utils/path-utils';
import { virtualModules } from '../../../../internal-utils/virtual-modules';
import type { ResolvedConfig } from '../../../../types';
import type { VirtualModuleId } from '../../../virtual-modules';
import { virtualModuleNames } from '../../../virtual-modules';

/**
 * Resolve all the virtual modules to the templates bundled as strings in
 * `internal-utils/virtual-modules.ts`.
 */
export function resolveVirtualModules(config: ResolvedConfig): Plugin[] {
  return virtualModuleNames.map((name) => {
    const virtualId: `${VirtualModuleId}?` = `virtual:wxt-${name}?`;
    const userVirtualId = `virtual:user-${name}`;
    const userImport = new RegExp(`(['"])${userVirtualId}\\1`);
    const resolvedVirtualId = '\0' + virtualId;

    return {
      name: `wxt:resolve-virtual-${name}`,
      resolveId: {
        filter: {
          id: new RegExp(virtualId),
        },
        handler(id) {
          const inputPath = normalizePath(
            id.substring(id.indexOf(virtualId) + virtualId.length),
          );
          return resolvedVirtualId + inputPath;
        },
      },
      load: {
        filter: {
          id: new RegExp(`^${resolvedVirtualId}`),
        },
        handler(id) {
          const inputPath = id.replace(resolvedVirtualId, '');
          const template = virtualModules[name];
          // File URLs can contain apostrophes, so replace the surrounding quotes too.
          const code = template.replace(
            userImport,
            () => `"${pathToFileURL(inputPath).href}"`,
          );
          if (code === template && name.endsWith('-entrypoint')) {
            throw new Error(
              `Failed to resolve virtual module "${name}": expected template import "${userVirtualId}"`,
            );
          }
          const entrypointName = getEntrypointName(
            config.entrypointsDir,
            inputPath,
          );
          return code.replace(
            'virtual:wxt-plugins',
            `virtual:wxt-plugins?entrypoint=${encodeURIComponent(entrypointName)}`,
          );
        },
      },
    };
  });
}
