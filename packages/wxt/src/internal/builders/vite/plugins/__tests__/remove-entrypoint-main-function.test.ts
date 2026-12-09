import { resolve } from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { normalizePath } from '../../../../../internal-utils/path-utils';
import { fakeResolvedConfig } from '../../../../../internal-utils/testing/fake-objects';
import { removeEntrypointMainFunction } from '../remove-entrypoint-main-function';

function getIdFilter(root: string, path: string): RegExp {
  const plugin = removeEntrypointMainFunction(
    fakeResolvedConfig({ root }),
    path,
  );
  const transform = plugin.transform as { filter: { id: RegExp } };
  return transform.filter.id;
}

function toNormalizedAbsPath(path: string): string {
  return normalizePath(resolve(path));
}

describe('Remove Entrypoint Main Function Plugin', () => {
  it.each([
    '/projects/extension',
    '/projects/.claude/worktrees/sync+extension',
    '/projects/extension (copy)',
    '/projects/[extension]',
    '/projects/extension.v2',
  ])('matches the entrypoint in %s', (root) => {
    const filter = getIdFilter(root, 'entrypoints/content.ts');
    expect(
      filter.test(toNormalizedAbsPath(`${root}/entrypoints/content.ts`)),
    ).toBe(true);
  });

  it('matches the path literally', () => {
    const filter = getIdFilter(
      '/projects/sync+extension',
      'entrypoints/content.ts',
    );

    // Read as a regex, `c+` and `.` would match these too
    expect(
      filter.test(
        toNormalizedAbsPath('/projects/syncccextension/entrypoints/content.ts'),
      ),
    ).toBe(false);
    expect(
      filter.test(
        toNormalizedAbsPath('/projects/syncextension/entrypoints/content.ts'),
      ),
    ).toBe(false);
    expect(
      filter.test(
        toNormalizedAbsPath('/projects/sync+extension/entrypoints/contentXts'),
      ),
    ).toBe(false);
  });
});
