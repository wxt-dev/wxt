import type { Plugin } from 'vite';

import type { ResolvedConfig, WxtDevServer } from '../../../../types';

const HTTP_PROTOCOL_RE = /^http(s?):/;

/**
 * Defines global constants about the dev server. Helps scripts connect to the
 * server's web socket.
 */
export function devServerGlobals(
  config: ResolvedConfig,
  server: WxtDevServer | undefined,
): Plugin {
  return {
    name: 'wxt:dev-server-globals',
    config() {
      if (server == null || config.command == 'build') return;

      return {
        define: {
          __DEV_SERVER_ORIGIN__: JSON.stringify(
            server.origin.replace(HTTP_PROTOCOL_RE, 'ws$1:'),
          ),
        },
      };
    },
  };
}
