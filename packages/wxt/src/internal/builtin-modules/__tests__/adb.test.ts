import { beforeEach, describe, expect, it, vi } from 'bun:test';
import { execFile } from 'node:child_process';

import { createHooks } from 'hookable';

import { mock } from '../../../internal-utils/testing/mock';
import type { Wxt, WxtCommand, WxtHooks } from '../../../types';
import adb, { parseAdbDevices } from '../adb';

vi.mock('node:child_process', () => ({
  execFile: vi.fn(),
  execFileSync: vi.fn(),
}));
const execFileMock = vi.mocked(execFile);

function mockAdbDevicesOutput(stdout: string) {
  execFileMock.mockImplementation(((_bin: string, _args: string[], cb: any) =>
    cb(null, { stdout })) as any);
}

async function resolveConfigWithAdbModule(
  command: WxtCommand,
  webExtConfig: Wxt['config']['webExt']['config'],
) {
  const wxt = {
    config: { command, webExt: { config: webExtConfig } },
    logger: mock<Wxt['logger']>(),
    hooks: createHooks<WxtHooks>(),
  } as unknown as Wxt;
  await adb.setup!(wxt, undefined);
  await wxt.hooks.callHook('config:resolved', wxt);
  return wxt.config.webExt.config;
}

describe('ADB built-in module', () => {
  beforeEach(() => {
    execFileMock.mockReset();
    mockAdbDevicesOutput('List of devices attached\nemulator-5554\tdevice\n\n');
  });

  it('should use the connected device when targeting Firefox for Android in dev mode', async () => {
    const config = await resolveConfigWithAdbModule('serve', {
      target: 'firefox-android',
    });

    expect(config.adbDevice).toBe('emulator-5554');
  });

  it('should keep the configured device', async () => {
    const config = await resolveConfigWithAdbModule('serve', {
      target: 'firefox-android',
      adbDevice: 'configured-device',
    });

    expect(config.adbDevice).toBe('configured-device');
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('should not run adb outside of dev mode', async () => {
    const config = await resolveConfigWithAdbModule('build', {
      target: 'firefox-android',
    });

    expect(config.adbDevice).toBeUndefined();
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('should not run adb for other targets', async () => {
    await resolveConfigWithAdbModule('serve', {});

    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('should not pick a device when several are connected', async () => {
    mockAdbDevicesOutput(
      'List of devices attached\nemulator-5554\tdevice\nR58M123ABC\tdevice\n',
    );

    const config = await resolveConfigWithAdbModule('serve', {
      target: 'firefox-android',
    });

    expect(config.adbDevice).toBeUndefined();
  });
});

describe('parseAdbDevices', () => {
  it('should return the serials of ready devices', () => {
    const stdout = [
      'List of devices attached',
      'emulator-5554\tdevice',
      'R58M123ABC\tdevice',
      '',
    ].join('\r\n');

    expect(parseAdbDevices(stdout)).toEqual(['emulator-5554', 'R58M123ABC']);
  });

  it('should leave out offline and unauthorized devices', () => {
    const stdout = [
      'List of devices attached',
      'emulator-5554\toffline',
      'R58M123ABC\tunauthorized',
      '',
    ].join('\n');

    expect(parseAdbDevices(stdout)).toEqual([]);
  });
});
