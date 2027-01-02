import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockProxy } from 'vitest-mock-extended';
import { mock } from 'vitest-mock-extended';
import type { WebExtRunInstance } from 'web-ext';
import webExt from 'web-ext';
import logger from 'web-ext/util/logger';

import { setFakeWxt } from '../../../internal-utils/testing/fake-objects';
import type { ResolvedConfig } from '../../../types';
import { WebExtRunner } from '../web-ext';

const DEFAULT_IS_WSL = false;
const DEFAULT_TARGET_BROWSER = 'chrome';
const DEFAULT_WEB_EXT_CONFIG = undefined;

let isWsl = DEFAULT_IS_WSL;
let targetBrowser = DEFAULT_TARGET_BROWSER;
let webExtConfig: ResolvedConfig['webExt']['config'] | undefined =
  DEFAULT_WEB_EXT_CONFIG;

vi.mock('is-wsl', () => ({
  get default() {
    return isWsl;
  },
}));

vi.mock('web-ext', () => ({
  default: {
    cmd: {
      run: vi.fn(),
    },
  },
}));
const webExtCmdRunMock = vi.mocked(webExt.cmd.run);

vi.mock('web-ext/util/logger', () => ({
  default: {
    consoleStream: {},
  },
}));

describe('WebExtRunner', () => {
  function setupRunner() {
    return new WebExtRunner(webExt, logger, setupWxt().config);
  }

  function setupWxt() {
    return setFakeWxt({
      config: {
        browser: targetBrowser,
        webExt: {
          config: webExtConfig,
        },
      },
    });
  }

  beforeEach(() => {
    isWsl = DEFAULT_IS_WSL;
    targetBrowser = DEFAULT_TARGET_BROWSER;
    webExtConfig = DEFAULT_WEB_EXT_CONFIG;
  });

  describe('canOpen', () => {
    async function canOpen() {
      const runner = setupRunner();
      return await runner.canOpen();
    }

    it('should return true', async () => {
      expect(await canOpen()).toBe(true);
    });
  });

  describe('openBrowser', () => {
    async function openBrowser() {
      const runner = setupRunner();
      await runner.openBrowser();
    }
    function expectNothing() {
      expect(webExtCmdRunMock).not.toHaveBeenCalled();
    }

    describe('when in WSL', () => {
      beforeEach(() => {
        isWsl = true;
      });

      it('should do nothing', async () => {
        await openBrowser();
        expectNothing();
      });
    });

    describe('when targeting Safari', () => {
      beforeEach(() => {
        targetBrowser = 'safari';
      });

      it('should do nothing', async () => {
        await openBrowser();
        expectNothing();
      });
    });

    describe('when webExt.disabled=true', () => {
      beforeEach(() => {
        webExtConfig = { disabled: true };
      });

      it('should do nothing', async () => {
        await openBrowser();
        expectNothing();
      });
    });

    it('should open the browser', async () => {
      await openBrowser();
      expect(webExtCmdRunMock).toHaveBeenCalledTimes(1);
    });

    it('should forward JSON log packets from web-ext', async () => {
      const config = setupWxt().config;
      const runner = new WebExtRunner(webExt, logger, config);
      await runner.openBrowser();

      logger.consoleStream.write(
        JSON.stringify({ level: 30, msg: 'info', name: 'web-ext' }),
      );
      expect(config.logger.warn).not.toHaveBeenCalled();
      expect(config.logger.error).not.toHaveBeenCalled();

      logger.consoleStream.write(
        JSON.stringify({ level: 40, msg: 'warning', name: 'web-ext' }),
      );
      expect(config.logger.warn).toHaveBeenCalledWith('warning');
      expect(config.logger.error).not.toHaveBeenCalled();

      logger.consoleStream.write(
        JSON.stringify({ level: 50, msg: 'error', name: 'web-ext' }),
      );
      expect(config.logger.error).toHaveBeenCalledWith('error');
      expect(config.logger.error).toHaveBeenCalledTimes(1);
      expect(config.logger.warn).toHaveBeenCalledTimes(1);
    });

    it("should forward logs written by web-ext's real logger", async () => {
      const realLogger = await vi.importActual<
        typeof import('web-ext/util/logger')
      >('web-ext/util/logger');
      const originalWrite = realLogger.consoleStream.write;
      const config = setupWxt().config;

      try {
        await new WebExtRunner(webExt, realLogger, config).openBrowser();
        const log = realLogger.createLogger(import.meta.url);
        log.info('info message');
        log.warn('warning message');
        log.error('error message');

        expect(config.logger.warn).toHaveBeenCalledExactlyOnceWith(
          'warning message',
        );
        expect(config.logger.error).toHaveBeenCalledExactlyOnceWith(
          'error message',
        );
      } finally {
        realLogger.consoleStream.write = originalWrite;
      }
    });

    it('should create a missing Chromium profile directory, including parent directories', async () => {
      const tmp = await mkdtemp(join(tmpdir(), 'wxt-web-ext-'));
      const chromiumProfile = join(tmp, 'missing-parent', 'chrome-data');
      webExtConfig = { chromiumProfile, keepProfileChanges: true };

      try {
        await openBrowser();

        expect((await stat(chromiumProfile)).isDirectory()).toBe(true);
        expect(webExtCmdRunMock).toHaveBeenCalledWith(
          expect.objectContaining({ chromiumProfile }),
          { shouldExitProgram: false },
        );
      } finally {
        await rm(tmp, { recursive: true, force: true });
      }
    });

    it('should merge the config sources correctly', async () => {
      webExtConfig = {
        startUrls: ['https://example.com'],
      };
      await openBrowser();

      expect(webExtCmdRunMock).toHaveBeenCalledTimes(1);
      expect(webExtCmdRunMock).toHaveBeenCalledWith(
        {
          args: [
            '--unsafely-disable-devtools-self-xss-warnings',
            '--test-type',
          ],
          chromiumPref: {
            devtools: {
              synced_preferences_sync_disabled: {
                'skip-content-scripts': false,
                skipContentScripts: false,
              },
            },
          },
          noInput: true,
          noReload: true,
          noReloadManagerExtension: true,
          sourceDir: expect.any(String),
          startUrl: ['https://example.com'],
          target: 'chromium',
        },
        {
          shouldExitProgram: false,
        },
      );
    });

    it('should pass the Android options when targeting Firefox for Android', async () => {
      targetBrowser = 'firefox';
      webExtConfig = {
        target: 'firefox-android',
        adbDevice: 'emulator-5554',
        firefoxPref: { 'some.pref': true },
      };
      await openBrowser();

      expect(webExtCmdRunMock).toHaveBeenCalledWith(
        {
          adbDevice: 'emulator-5554',
          firefoxApk: 'org.mozilla.firefox',
          pref: { 'some.pref': true },
          noInput: true,
          noReload: true,
          noReloadManagerExtension: true,
          sourceDir: expect.any(String),
          target: 'firefox-android',
        },
        {
          shouldExitProgram: false,
        },
      );
    });
  });

  describe('when web-ext leaves stdin in raw mode', () => {
    const stdin = process.stdin as any;
    const original = { isTTY: stdin.isTTY, setRawMode: stdin.setRawMode };

    beforeEach(() => {
      stdin.isTTY = true;
      stdin.setRawMode = vi.fn();
    });
    afterEach(() => {
      Object.assign(stdin, original);
    });

    it('should restore it for Firefox for Android so Ctrl+C works', async () => {
      targetBrowser = 'firefox';
      webExtConfig = { target: 'firefox-android' };

      await setupRunner().openBrowser();

      expect(stdin.setRawMode).toHaveBeenCalledWith(false);
    });

    it('should leave stdin alone for other targets', async () => {
      await setupRunner().openBrowser();

      expect(stdin.setRawMode).not.toHaveBeenCalled();
    });
  });

  describe('closeBrowser', () => {
    async function closeBrowser(runner: WebExtRunner = setupRunner()) {
      await runner.closeBrowser();
    }
    let instance: MockProxy<WebExtRunInstance>;

    beforeEach(() => {
      instance = mock<WebExtRunInstance>();
      webExtCmdRunMock.mockResolvedValueOnce(instance);
    });

    describe("when openBrowser hasn't been called", () => {
      it('should do nothing', async () => {
        await closeBrowser();
        expect(webExtCmdRunMock).not.toHaveBeenCalled();
      });
    });

    it('should close the browser', async () => {
      const runner = setupRunner();

      await runner.openBrowser();
      await closeBrowser(runner);

      expect(instance.exit).toHaveBeenCalledTimes(1);
    });
  });

  describe('reloadExtension', () => {
    let instance: MockProxy<WebExtRunInstance>;

    beforeEach(() => {
      instance = mock<WebExtRunInstance>();
      webExtCmdRunMock.mockResolvedValueOnce(instance);
    });

    it('should make web-ext reload the extension on Firefox for Android', async () => {
      targetBrowser = 'firefox';
      webExtConfig = { target: 'firefox-android' };
      const runner = setupRunner();

      await runner.openBrowser();
      await runner.reloadExtension();

      expect(instance.reloadAllExtensions).toHaveBeenCalledTimes(1);
    });

    it('should do nothing for browsers that read the output directory', async () => {
      const runner = setupRunner();

      await runner.openBrowser();
      await runner.reloadExtension();

      expect(instance.reloadAllExtensions).not.toHaveBeenCalled();
    });
  });
});
