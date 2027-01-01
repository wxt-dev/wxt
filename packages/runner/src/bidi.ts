import { runnerDebug } from './debug';
import { openWebSocket } from './web-socket';

const debug = runnerDebug.extend('bidi');

export interface BidiConnection extends Disposable {
  send<T>(method: string, params: any, timeout?: number): Promise<T>;
  close(): void;
}

export async function createBidiConnection(
  baseUrl: string,
): Promise<BidiConnection> {
  const url = new URL('/session', baseUrl);
  debug('Connecting to BiDi server @', url.href);

  const webSocket = await openWebSocket(url.href);
  debug('Connected');

  let requestId = 0;
  // Commands that haven't received a response yet
  const pendingCommands = new Set<(error: Error) => void>();

  let closed = false;
  const rejectPendingCommands = () => {
    if (closed) return;
    closed = true;
    webSocket.removeEventListener('close', rejectPendingCommands);
    for (const fail of pendingCommands) fail(Error('Connection closed'));
  };
  webSocket.addEventListener('close', rejectPendingCommands);

  return {
    send(method, params, timeout = 10e3) {
      if (closed) return Promise.reject(Error('Connection closed'));

      const id = ++requestId;
      const command = { id, method, params };
      debug('Sending command:', command);

      return new Promise((resolve, reject) => {
        const timeoutId = setTimeout(
          () =>
            fail(
              new Error(
                `Timed out after ${timeout}ms waiting for ${method} response`,
              ),
            ),
          timeout,
        );

        const onMessage = (event: MessageEvent) => {
          const data = JSON.parse(event.data);
          if (data.id === id) {
            debug('Received response:', data);
            cleanup();
            if (data.type === 'success') resolve(data.result);
            else reject(Error(data.message, { cause: data }));
          }
        };
        const onError = (error: any) => {
          fail(new Error('Error sending request', { cause: error }));
        };
        const cleanup = () => {
          clearTimeout(timeoutId);
          pendingCommands.delete(fail);
          webSocket.removeEventListener('message', onMessage);
          webSocket.removeEventListener('error', onError);
        };
        const fail = (error: Error) => {
          cleanup();
          reject(error);
        };
        pendingCommands.add(fail);

        webSocket.addEventListener('message', onMessage);
        webSocket.addEventListener('error', onError);

        webSocket.send(JSON.stringify(command));
      });
    },

    close() {
      debug('Closing connection...');
      rejectPendingCommands();
      webSocket.close();
      debug('Closed connection');
    },
    [Symbol.dispose]() {
      debug('Disposing connection...');
      rejectPendingCommands();
      webSocket.close();
      debug('Disposed connection');
    },
  };
}
