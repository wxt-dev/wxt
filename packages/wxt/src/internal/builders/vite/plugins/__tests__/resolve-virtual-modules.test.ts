import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import { fakeResolvedConfig } from '../../../../../internal-utils/testing/fake-objects';
import { virtualModules } from '../../../../../internal-utils/virtual-modules';
import { resolveVirtualModules } from '../resolve-virtual-modules';

vi.mock('../../../../../internal-utils/virtual-modules', () => ({
  virtualModules: {},
}));

describe('resolveVirtualModules', () => {
  const entrypointsDir = resolve('entrypoints');
  const plugin = resolveVirtualModules(
    fakeResolvedConfig({ entrypointsDir }),
  ).find(
    (plugin) => plugin.name === 'wxt:resolve-virtual-background-entrypoint',
  )!;
  const { handler } = plugin.load as { handler(id: string): string };

  it.each(["'", '"'])('escapes paths in %s-quoted imports', (quote) => {
    virtualModules['background-entrypoint'] = [
      `import definition from ${quote}virtual:user-background-entrypoint${quote};`,
      'import { initPlugins } from "virtual:wxt-plugins";',
    ].join('\n');
    const inputPath = resolve(entrypointsDir, 'background', `foo'bar"baz.ts`);
    const code = handler('\0virtual:wxt-background-entrypoint?' + inputPath);

    expect(code).toBe(
      `import definition from "${pathToFileURL(entrypointsDir).href}/background/foo'bar%22baz.ts";\n` +
        'import { initPlugins } from "virtual:wxt-plugins?entrypoint=background";',
    );
  });

  it('reports a missing user import in an entrypoint template', () => {
    virtualModules['background-entrypoint'] = 'export default {};';
    expect(() =>
      handler('\0virtual:wxt-background-entrypoint?background.ts'),
    ).toThrow('expected template import "virtual:user-background-entrypoint"');
  });
});
