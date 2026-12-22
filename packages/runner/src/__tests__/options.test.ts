import { beforeAll, describe, expect, it, vi } from 'bun:test';
import { mkdir } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { resolveRunOptions } from '../options';
import type { ResolvedRunOptions } from '../options';

vi.mock('node:os', async () => {
  const { vi } = await import('bun:test');
  const os: any = await vi.importActual('node:os');
  const { join } = await import('node:path');
  return {
    ...os,
    tmpdir: () => join(os.tmpdir(), 'tmpdir-mock'),
    homedir: () => join(os.tmpdir(), 'homedir-mock'),
  };
});

describe('Options', () => {
  beforeAll(async () => {
    // Make sure mock test directories exist
    await mkdir(tmpdir(), { recursive: true });
    await mkdir(homedir(), { recursive: true });
  });

  describe('extensionDir', () => {
    it('should default to the current working directory', async () => {
      const actual = await resolveRunOptions({});

      expect(actual).toMatchObject({
        extensionDir: process.cwd(),
      } satisfies Partial<ResolvedRunOptions>);
    });

    it('should resolve relative to the current working directory', async () => {
      const actual = await resolveRunOptions({
        extensionDir: './path/to/extension',
      });

      expect(actual).toMatchObject({
        extensionDir: resolve(process.cwd(), './path/to/extension'),
      } satisfies Partial<ResolvedRunOptions>);
    });

    it('should use absolute paths as-is', async () => {
      const actual = await resolveRunOptions({
        extensionDir: '/abs/path/to/extension2',
      });

      expect(actual).toMatchObject({
        extensionDir: resolve('/abs/path/to/extension2'),
      } satisfies Partial<ResolvedRunOptions>);
    });
  });

  describe('target', () => {
    it('should be "chrome" by default', async () => {
      const actual = await resolveRunOptions({});

      expect(actual).toMatchObject({
        target: 'chrome',
      } satisfies Partial<ResolvedRunOptions>);
    });

    it('should be what is passed in', async () => {
      const actual = await resolveRunOptions({
        target: 'custom',
        browserBinaries: {
          custom: '/path/to/custom/browser',
        },
      });

      expect(actual).toMatchObject({
        target: 'custom',
      } satisfies Partial<ResolvedRunOptions>);
    });

    it('should throw an error if the target binary could not be found', async () => {
      const actual = resolveRunOptions({
        target: 'custom',
      });

      await expect(actual).rejects.toThrow('Could not find "custom" binary.');
    });
  });

  describe('browserBinary', () => {
    it('should denormalize the browserBinary', async () => {
      const path =
        process.platform === 'win32'
          ? 'C:/path/to/custom/browser.exe'
          : '/path/to/custom/browser';
      const expectedPath =
        process.platform === 'win32'
          ? 'C:\\path\\to\\custom\\browser.exe'
          : path;
      const actual = await resolveRunOptions({
        target: 'custom',
        browserBinaries: {
          custom: path,
        },
      });
      expect(actual).toMatchObject({
        browserBinary: expectedPath,
      } satisfies Partial<ResolvedRunOptions>);
    });
  });

  describe('chromiumArgs', () => {
    it('should log a warning when --user-data-dir is passed in', async () => {
      const warnSpy = vi.spyOn(console, 'warn');

      await resolveRunOptions({
        chromiumArgs: ['--user-data-dir=some/custom/path'],
      });

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Custom Chromium --user-data-dir argument ignored',
        ),
      );
    });

    it('should log a warning when --remote-debugging-port is passed in', async () => {
      const warnSpy = vi.spyOn(console, 'warn');

      await resolveRunOptions({
        chromiumArgs: ['--remote-debugging-port=9222'],
      });

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Custom Chromium --remote-debugging-port argument ignored',
        ),
      );
    });

    it('should combine default args with user provided ones', async () => {
      const actual = await resolveRunOptions({
        chromiumArgs: ['--window-size=1920,1080'],
      });

      expect(actual.chromiumArgs).toEqual([
        // Defaults
        '--disable-features=Translate,OptimizationHints,MediaRouter,DialMediaRouteProvider,CalculateNativeWinOcclusion,InterestFeedContentSuggestions,CertificateTransparencyComponentUpdater,AutofillServerCommunication,PrivacySandboxSettings4',
        '--disable-component-extensions-with-background-pages',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-client-side-phishing-detection',
        '--disable-sync',
        '--metrics-recording-only',
        '--disable-default-apps',
        '--no-default-browser-check',
        '--no-first-run',
        '--disable-background-timer-throttling',
        '--disable-ipc-flooding-protection',
        '--password-store=basic',
        '--use-mock-keychain',
        '--force-fieldtrials=*BackgroundTracing/default/',
        '--disable-hang-monitor',
        '--disable-prompt-on-repost',
        '--disable-domain-reliability',
        '--propagate-iph-for-testing',
        // Debugging
        expect.stringContaining('--remote-debugging-port='),
        '--remote-debugging-pipe',
        expect.stringContaining('--user-data-dir='), // See dataPersistence tests
        '--enable-unsafe-extension-debugging',
        // User provided
        '--window-size=1920,1080',
      ]);
    });
  });

  describe('firefoxArgs', () => {
    it('should log a warning when --profile is passed in', async () => {
      const warnSpy = vi.spyOn(console, 'warn');

      await resolveRunOptions({
        firefoxArgs: ['--profile=some/custom/path'],
      });

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Custom Firefox --profile argument ignored'),
      );
    });

    it('should log a warning when --remote-debugging-port is passed in', async () => {
      const warnSpy = vi.spyOn(console, 'warn');

      await resolveRunOptions({
        firefoxArgs: ['--remote-debugging-port=9222'],
      });

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Custom Firefox --remote-debugging-port argument ignored',
        ),
      );
    });

    it('should combine default args with user provided ones', async () => {
      const actual = await resolveRunOptions({
        firefoxArgs: ['--window-size=1920,1080'],
      });

      expect(actual.firefoxArgs).toEqual([
        // Defaults
        '--new-instance',
        '--no-remote',
        '--profile',
        expect.any(String), // See dataPersistence tests
        expect.stringContaining('--remote-debugging-port='),
        'about:debugging#/runtime/this-firefox',
        // User provided
        '--window-size=1920,1080',
      ]);
    });
  });

  describe('chromiumRemoteDebuggingPort', () => {
    it('should default to 0', async () => {
      const actual = await resolveRunOptions({});
      expect(actual).toMatchObject({
        chromiumRemoteDebuggingPort: 0,
        chromiumArgs: expect.arrayContaining([`--remote-debugging-port=0`]),
      } satisfies Partial<ResolvedRunOptions>);
    });

    it('should respect user provided port', async () => {
      const actual = await resolveRunOptions({
        chromiumRemoteDebuggingPort: 9222,
      });
      expect(actual).toMatchObject({
        chromiumRemoteDebuggingPort: 9222,
        chromiumArgs: expect.arrayContaining([`--remote-debugging-port=9222`]),
      } satisfies Partial<ResolvedRunOptions>);
    });
  });

  describe('firefoxRemoteDebuggingPort', () => {
    it('should default to 0', async () => {
      const actual = await resolveRunOptions({});
      expect(actual).toMatchObject({
        firefoxRemoteDebuggingPort: 0,
        firefoxArgs: expect.arrayContaining([`--remote-debugging-port=0`]),
      } satisfies Partial<ResolvedRunOptions>);
    });

    it('should respect user provided port', async () => {
      const actual = await resolveRunOptions({
        firefoxRemoteDebuggingPort: 9222,
      });
      expect(actual).toMatchObject({
        firefoxRemoteDebuggingPort: 9222,
        firefoxArgs: expect.arrayContaining([`--remote-debugging-port=9222`]),
      } satisfies Partial<ResolvedRunOptions>);
    });
  });

  describe('dataPersistence', () => {
    it('should default to "none"', async () => {
      const actual = await resolveRunOptions({});
      expect(actual).toMatchObject({
        dataPersistence: 'none',
      } satisfies Partial<ResolvedRunOptions>);
    });

    it('should use a temporary directory when set to "none"', async () => {
      const actual = await resolveRunOptions({
        dataPersistence: 'none',
      });
      expect(actual).toMatchObject({
        dataPersistence: 'none',
        dataDir: expect.stringContaining(join(tmpdir(), 'wxt-runner-')),
        chromiumArgs: expect.arrayContaining([
          expect.stringContaining(
            `--user-data-dir=${join(tmpdir(), 'wxt-runner-')}`,
          ),
        ]),
        firefoxArgs: expect.arrayContaining([
          expect.stringContaining(join(tmpdir(), 'wxt-runner-')),
        ]),
      } satisfies Partial<ResolvedRunOptions>);
    });

    it('should use a directory in the current working directory when set to "project"', async () => {
      const actual = await resolveRunOptions({
        dataPersistence: 'project',
      });
      expect(actual).toMatchObject({
        dataPersistence: 'project',
        dataDir: expect.stringContaining(join(process.cwd(), '.wxt-runner')),
        chromiumArgs: expect.arrayContaining([
          expect.stringContaining(
            `--user-data-dir=${join(process.cwd(), '.wxt-runner')}`,
          ),
        ]),
        firefoxArgs: expect.arrayContaining([
          expect.stringContaining(join(process.cwd(), '.wxt-runner')),
        ]),
      } satisfies Partial<ResolvedRunOptions>);
    });

    it('should use a directory in the user\'s home directory when set to "user"', async () => {
      const actual = await resolveRunOptions({
        dataPersistence: 'user',
      });
      expect(actual).toMatchObject({
        dataPersistence: 'user',
        dataDir: expect.stringContaining(join(homedir(), '.wxt-runner')),
        chromiumArgs: expect.arrayContaining([
          expect.stringContaining(
            `--user-data-dir=${join(homedir(), '.wxt-runner')}`,
          ),
        ]),
        firefoxArgs: expect.arrayContaining([
          expect.stringContaining(join(homedir(), '.wxt-runner')),
        ]),
      } satisfies Partial<ResolvedRunOptions>);
    });
  });
});
