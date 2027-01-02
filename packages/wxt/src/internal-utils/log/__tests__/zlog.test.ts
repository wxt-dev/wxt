import { levels } from '@suveshmoza/zlog/cli';
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('zlog', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [{}, levels.info],
    [{ NODE_ENV: 'test' }, levels.info],
    [{ TEST: 'true' }, levels.info],
    [{ NODE_ENV: 'test', DEBUG: 'true' }, levels.debug],
    [{ ZLOG_LEVEL: 'warn' }, levels.warn],
    [{ DEBUG: 'true', ZLOG_LEVEL: '0' }, levels.error],
  ] as const)('selects the initial level for %j', async (env, expected) => {
    vi.resetModules();
    for (const key of ['NODE_ENV', 'TEST', 'DEBUG', 'ZLOG_LEVEL']) {
      vi.stubEnv(key, undefined);
    }
    for (const [key, value] of Object.entries(env)) {
      vi.stubEnv(key, value);
    }

    const { zlog } = await import('../zlog');
    expect(zlog.level).toBe(expected);
  });
});
