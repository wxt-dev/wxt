import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  fakeBackgroundEntrypoint,
  fakeBuildOutput,
  fakeContentScriptEntrypoint,
  fakeDevServer,
  fakeOutputChunk,
  fakePopupEntrypoint,
  setFakeWxt,
} from '../../internal-utils/testing/fake-objects';
import { createFileReloader } from '../file-reloader';
import { findEntrypoints } from '../find-entrypoints';
import { rebuild } from '../rebuild';

vi.mock('../find-entrypoints', async () => {
  const actual = await vi.importActual<typeof import('../find-entrypoints')>(
    '../find-entrypoints',
  );
  return {
    ...actual,
    findEntrypoints: vi.fn(),
  };
});

vi.mock('../rebuild', async () => {
  const actual =
    await vi.importActual<typeof import('../rebuild')>('../rebuild');
  return {
    ...actual,
    rebuild: vi.fn(),
  };
});

describe('createFileReloader', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setFakeWxt({
      config: {
        root: '/root',
        entrypointsDir: '/root/src/entrypoints',
        dev: {
          server: {
            watchDebounce: 100,
          },
        },
      },
    });
    vi.mocked(findEntrypoints).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('should detect relevant file changes even when noisy file events happen first', async () => {
    const relevantFile = '/root/src/entrypoints/background.ts';
    const noisyProfileFile =
      '/root/private/.dev-profile/Default/Cache/Cache_Data/d573fa6484e43cf9_0';
    const backgroundEntrypoint = fakeBackgroundEntrypoint({
      inputPath: relevantFile,
      skipped: false,
    });
    const currentOutput = fakeBuildOutput({
      steps: [
        {
          entrypoints: backgroundEntrypoint,
          chunks: [fakeOutputChunk({ moduleIds: [relevantFile] })],
        },
      ],
      publicAssets: [],
    });
    const server = fakeDevServer({
      currentOutput,
      reloadExtension: vi.fn(),
    });

    vi.mocked(rebuild).mockResolvedValue({
      output: currentOutput,
      manifest: currentOutput.manifest,
      warnings: [],
    });
    vi.mocked(findEntrypoints).mockResolvedValue([backgroundEntrypoint]);

    const reloadOnChange = createFileReloader(server);

    const fixedFirst = reloadOnChange('change', noisyProfileFile);
    await vi.advanceTimersByTimeAsync(50);
    const fixedSecond = reloadOnChange('change', relevantFile);
    await vi.advanceTimersByTimeAsync(500);
    await Promise.all([fixedFirst, fixedSecond]);

    expect(rebuild).toHaveBeenCalledTimes(1);
    const [allEntrypoints, rebuiltGroups] = vi.mocked(rebuild).mock.calls[0];
    expect(
      allEntrypoints.some((entry) => entry.inputPath === relevantFile),
    ).toBe(true);
    expect(
      rebuiltGroups.flat().some((entry) => entry.inputPath === relevantFile),
    ).toBe(true);
    expect(server.reloadExtension).toHaveBeenCalledTimes(1);
  });

  it('should rebuild and reload extension when a new entrypoint is added', async () => {
    const backgroundFile = '/root/src/entrypoints/background.ts';
    const newEntrypointFile = '/root/src/entrypoints/popup.html';
    const backgroundEntrypoint = fakeBackgroundEntrypoint({
      inputPath: backgroundFile,
      skipped: false,
    });
    const popupEntrypoint = fakePopupEntrypoint({
      inputPath: newEntrypointFile,
      skipped: false,
    });
    const currentOutput = fakeBuildOutput({
      steps: [
        {
          entrypoints: backgroundEntrypoint,
          chunks: [fakeOutputChunk({ moduleIds: [backgroundFile] })],
        },
      ],
      publicAssets: [],
    });
    const server = fakeDevServer({
      currentOutput,
      reloadExtension: vi.fn(),
    });

    vi.mocked(findEntrypoints).mockResolvedValue([
      backgroundEntrypoint,
      popupEntrypoint,
    ]);
    vi.mocked(rebuild).mockResolvedValue({
      output: currentOutput,
      manifest: currentOutput.manifest,
      warnings: [],
    });

    const reloadOnChange = createFileReloader(server);
    const trigger = reloadOnChange('add', newEntrypointFile);
    await vi.advanceTimersByTimeAsync(500);
    await trigger;

    expect(rebuild).toHaveBeenCalledTimes(1);
    const [allEntrypoints, rebuiltGroups, cachedOutput] =
      vi.mocked(rebuild).mock.calls[0];
    expect(allEntrypoints).toEqual([backgroundEntrypoint, popupEntrypoint]);
    expect(
      rebuiltGroups
        .flat()
        .some((entry) => entry.inputPath === newEntrypointFile),
    ).toBe(true);
    expect(cachedOutput).toEqual(currentOutput);
    expect(server.reloadExtension).toHaveBeenCalledTimes(1);
    expect(server.reloadContentScript).not.toHaveBeenCalled();
  });

  it.each([
    [2, 'popup.html', 1, 0],
    [2, 'background.ts', 1, 0],
    [2, 'content.ts', 1, 0],
    [3, 'popup.html', 1, 0],
    [3, 'background.ts', 1, 0],
    [3, 'content.ts', 0, 1],
  ] as const)(
    'MV%i should send one reload event when %s changes',
    async (manifestVersion, file, extensionReloads, scriptReloads) => {
      const entrypointsDir = '/root/src/entrypoints';
      setFakeWxt({
        config: {
          root: '/root',
          entrypointsDir,
          manifestVersion,
          dev: { server: { watchDebounce: 100 } },
        },
      });
      const entries = [
        fakeBackgroundEntrypoint({
          inputPath: `${entrypointsDir}/background.ts`,
          skipped: false,
        }),
        fakeContentScriptEntrypoint({
          inputPath: `${entrypointsDir}/content.ts`,
          skipped: false,
        }),
      ];
      const currentOutput = fakeBuildOutput({
        steps: entries.map((entry) => ({
          entrypoints: entry,
          chunks: [fakeOutputChunk({ moduleIds: [entry.inputPath] })],
        })),
        publicAssets: [],
      });
      const inputPath = `${entrypointsDir}/${file}`;
      const added = file === 'popup.html';
      const server = fakeDevServer({ currentOutput });
      vi.mocked(findEntrypoints).mockResolvedValue(
        added
          ? [...entries, fakePopupEntrypoint({ inputPath, skipped: false })]
          : entries,
      );
      vi.mocked(rebuild).mockResolvedValue({
        output: currentOutput,
        manifest: currentOutput.manifest,
        warnings: [],
      });

      const reloadOnChange = createFileReloader(server);
      const trigger = reloadOnChange(added ? 'add' : 'change', inputPath);
      await vi.advanceTimersByTimeAsync(500);
      await trigger;

      expect(server.reloadExtension).toHaveBeenCalledTimes(extensionReloads);
      expect(server.reloadContentScript).toHaveBeenCalledTimes(scriptReloads);
    },
  );

  it('should ignore entrypoint directory changes when no new entrypoints are found', async () => {
    const backgroundFile = '/root/src/entrypoints/background.ts';
    const ignoredEntrypointDirFile = '/root/src/entrypoints/.DS_Store';
    const backgroundEntrypoint = fakeBackgroundEntrypoint({
      inputPath: backgroundFile,
      skipped: false,
    });
    const currentOutput = fakeBuildOutput({
      steps: [
        {
          entrypoints: backgroundEntrypoint,
          chunks: [fakeOutputChunk({ moduleIds: [backgroundFile] })],
        },
      ],
      publicAssets: [],
    });
    const server = fakeDevServer({
      currentOutput,
      reloadContentScript: vi.fn(),
      reloadExtension: vi.fn(),
    });

    vi.mocked(findEntrypoints).mockResolvedValue([backgroundEntrypoint]);

    const reloadOnChange = createFileReloader(server);
    const trigger = reloadOnChange('add', ignoredEntrypointDirFile);
    await vi.advanceTimersByTimeAsync(500);
    await trigger;

    expect(rebuild).not.toHaveBeenCalled();
    expect(server.reloadContentScript).not.toHaveBeenCalled();
    expect(server.reloadExtension).not.toHaveBeenCalled();
  });
});
