import { spawn } from 'node:child_process';

import { afterEach, expect, it, vi } from 'vitest';

import { run } from '../run';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
});

it('does not leave a startup timer when Firefox fails to spawn synchronously', async () => {
  vi.useFakeTimers();
  const error = new Error('spawn ENOTDIR');
  vi.mocked(spawn).mockImplementationOnce(() => {
    throw error;
  });

  await expect(
    run({
      target: 'firefox',
      browserBinaries: { firefox: '/invalid/firefox' },
      dataPersistence: 'project',
    }),
  ).rejects.toBe(error);
  expect(vi.getTimerCount()).toBe(0);
});
