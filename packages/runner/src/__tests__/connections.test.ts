import type { ChildProcess } from 'node:child_process';
import { getEventListeners, once } from 'node:events';
import { PassThrough } from 'node:stream';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';

import { createBidiConnection } from '../bidi';
import { createCdpConnection } from '../cdp';
import { openWebSocket } from '../web-socket';

vi.mock('../web-socket');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

it('rejects all pending BiDi commands when Firefox closes the socket', async () => {
  const socket = Object.assign(new EventTarget(), {
    send: vi.fn(),
    close: vi.fn(),
  });
  vi.mocked(openWebSocket, { partial: true }).mockResolvedValue(socket);
  using connection = await createBidiConnection('ws://localhost');
  const result = Promise.allSettled([
    connection.send('session.status', {}),
    connection.send('session.status', {}),
  ]);

  socket.dispatchEvent(new Event('close'));

  expect(vi.getTimerCount()).toBe(0);
  for (const event of ['message', 'error', 'close']) {
    expect(getEventListeners(socket, event)).toHaveLength(0);
  }
  for (const command of await result) {
    expect(command).toMatchObject({
      status: 'rejected',
      reason: new Error('Connection closed'),
    });
  }
  await expect(connection.send('session.status', {})).rejects.toThrow(
    'Connection closed',
  );
  expect(socket.send).toHaveBeenCalledTimes(2);
});

it.each(['end', 'close'])(
  'rejects pending CDP commands on pipe %s',
  async (event) => {
    const input = new PassThrough();
    const output = new PassThrough({ autoDestroy: false });
    const browser = mock<ChildProcess>({
      stdio: [null, null, null, input, output],
    });
    using connection = createCdpConnection(browser);
    const result = Promise.allSettled([
      connection.send('Browser.getVersion', {}),
    ]);

    const disconnected = once(output, event);
    if (event === 'end') output.end();
    else output.destroy();
    await disconnected;

    expect(vi.getTimerCount()).toBe(0);
    expect(await result).toEqual([
      { status: 'rejected', reason: new Error('CDP connection closed') },
    ]);
    for (const name of ['data', 'end', 'close']) {
      expect(output.listenerCount(name)).toBe(0);
    }
    await expect(connection.send('Browser.getVersion', {})).rejects.toThrow(
      'CDP connection closed',
    );
  },
);
