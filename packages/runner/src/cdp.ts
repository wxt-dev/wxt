import type { ChildProcess } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';

import { runnerDebug } from './debug';

const debug = runnerDebug.extend('cdp');

export interface CDPConnection extends Disposable {
  send<T>(method: string, params: any, timeout?: number): Promise<T>;
  close(): void;
}

export function createCdpConnection(
  browserProcess: ChildProcess,
): CDPConnection {
  const inputStream = browserProcess.stdio[3] as Writable;
  const outputStream = browserProcess.stdio[4] as Readable;

  let requestId = 0;
  // Commands that haven't received a response yet
  const pendingCommands = new Set<(error: Error) => void>();

  let closed = false;
  const rejectPendingCommands = () => {
    if (closed) return;
    closed = true;
    outputStream.off('end', rejectPendingCommands);
    outputStream.off('close', rejectPendingCommands);
    for (const fail of pendingCommands) fail(Error('CDP connection closed'));
  };
  outputStream.on('end', rejectPendingCommands);
  outputStream.on('close', rejectPendingCommands);

  return {
    send(method, params, timeout = 10e3) {
      if (closed) return Promise.reject(Error('CDP connection closed'));

      const id = ++requestId;
      const command = { id, method, params };
      debug('Sending command:', command);

      return new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => fail(new Error(`CDP command timed out: ${method}`)),
          timeout,
        );

        const onData = (data: Buffer) => {
          // Trim the trailing null character
          const text = data.toString().slice(0, -1);
          const res = JSON.parse(text);

          if (res.id !== id) return;

          debug('Received response:', res);
          cleanup();
          if ('error' in res) {
            reject(new Error(res.error.message, { cause: res.error }));
          } else {
            resolve(res.result);
          }
        };

        const cleanup = () => {
          clearTimeout(timer);
          pendingCommands.delete(fail);
          outputStream.removeListener('data', onData);
        };
        const fail = (error: Error) => {
          cleanup();
          reject(error);
        };
        pendingCommands.add(fail);

        outputStream.addListener('data', onData);

        inputStream.write(JSON.stringify(command) + '\0');
      });
    },
    close() {
      rejectPendingCommands();
    },
    [Symbol.dispose]() {
      rejectPendingCommands();
    },
  };
}
