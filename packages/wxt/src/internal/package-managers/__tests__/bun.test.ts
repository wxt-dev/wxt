import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { bun } from '../bun';

describe('Bun Package Management Utils', () => {
  describe('listDependencies', () => {
    const cwd = path.resolve(__dirname, 'fixtures/simple-bun-project');

    it('should list direct dependencies', async () => {
      const actual = await bun.listDependencies({ cwd });
      expect(actual).toEqual([
        { name: 'flatten', version: '1.0.3' },
        { name: 'mime-types', version: '2.1.35' },
      ]);
    });

    it('should list all dependencies', async () => {
      const actual = await bun.listDependencies({ cwd, all: true });
      expect(actual).toEqual([
        { name: 'flatten', version: '1.0.3' },
        { name: 'mime-db', version: '1.52.0' },
        { name: 'mime-types', version: '2.1.35' },
      ]);
    });

    it('should list dependencies when Bun emits ANSI colors', async () => {
      vi.stubEnv('FORCE_COLOR', '1');
      try {
        const actual = await bun.listDependencies({ cwd, all: true });
        expect(actual).toEqual([
          { name: 'flatten', version: '1.0.3' },
          { name: 'mime-db', version: '1.52.0' },
          { name: 'mime-types', version: '2.1.35' },
        ]);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });
});
