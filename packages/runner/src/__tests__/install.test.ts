import { describe, it, expect, vi } from 'bun:test';
import { ChildProcess } from 'node:child_process';

import { createBidiConnection } from '../bidi';
import type { BidiConnection } from '../bidi';
import { createCdpConnection } from '../cdp';
import type { CDPConnection } from '../cdp';
import { installChromium, installFirefox } from '../install';

vi.mock('../cdp');
const createCdpConnectionMock = vi.mocked(createCdpConnection);

vi.mock('../bidi');
const createBidiConnectionMock = vi.mocked(createBidiConnection);

describe('Install', () => {
  describe('Chromium', () => {
    it('Should send the install command to the process', async () => {
      const browserProcess = new ChildProcess();
      const connection = {
        send: vi.fn(),
        close: vi.fn(),
        [Symbol.dispose]: vi.fn(),
      } satisfies CDPConnection;
      const extensionDir = '/path/to/extension';
      const expectedExtensionId = 'chromium-extension-id';

      createCdpConnectionMock.mockReturnValue(connection);
      connection.send.mockResolvedValueOnce({ id: expectedExtensionId });

      const res = await installChromium(browserProcess, extensionDir);

      expect(createCdpConnectionMock).toHaveBeenCalledTimes(1);
      expect(createCdpConnectionMock).toHaveBeenCalledWith(browserProcess);

      expect(connection.send).toHaveBeenCalledTimes(1);
      expect(connection.send).toHaveBeenCalledWith('Extensions.loadUnpacked', {
        path: extensionDir,
      });

      expect(res).toEqual({ id: expectedExtensionId });
    });
  });

  describe('Firefox', () => {
    it('Should connect to the server, start a session, then install the extension', async () => {
      const debuggerUrl = 'http://127.0.0.1:9222';
      const extensionDir = '/path/to/extension';
      const expectedExtensionId = 'firefox-extension-id';
      const connection = {
        send: vi.fn(),
        close: vi.fn(),
        [Symbol.dispose]: vi.fn(),
      } satisfies BidiConnection;

      createBidiConnectionMock.mockResolvedValue(connection);
      connection.send
        .mockResolvedValueOnce({ sessionId: 'session-id' })
        .mockResolvedValueOnce({ extension: expectedExtensionId });

      const res = await installFirefox(debuggerUrl, extensionDir);

      expect(createBidiConnectionMock).toHaveBeenCalledTimes(1);
      expect(createBidiConnectionMock).toHaveBeenCalledWith(debuggerUrl);

      expect(connection.send).toHaveBeenCalledTimes(2);
      expect(connection.send).toHaveBeenNthCalledWith(1, 'session.new', {
        capabilities: {},
      });
      expect(connection.send).toHaveBeenNthCalledWith(
        2,
        'webExtension.install',
        {
          extensionData: {
            type: 'path',
            path: extensionDir,
          },
        },
      );

      expect(res).toEqual({ extension: expectedExtensionId });
    });
  });
});
