import readline from 'node:readline';
import { styleText } from 'node:util';

import type { WxtDevServer } from '../types';
import { wxt } from './wxt';

export interface KeyboardShortcutWatcher {
  start(): void;
  stop(): void;
  printHelp(flags: { canReopenBrowser: boolean }): void;
}

/** Function that creates a keyboard shortcut handler for the extension. */
export function createKeyboardShortcuts(
  server: WxtDevServer,
): KeyboardShortcutWatcher {
  let rl: readline.Interface | undefined;

  const handleInput = (line: string) => {
    // Only handle our specific command
    if (line.trim() === 'o') {
      // `restartBrowser` is typed as returning void, so wrap it to catch errors
      Promise.resolve(server.restartBrowser()).catch((error) =>
        wxt.logger.error(error),
      );
    }
  };

  return {
    start() {
      this.stop();

      if (!process.stdin.isTTY) return;

      rl ??= readline.createInterface({
        input: process.stdin,
        terminal: false, // Don't intercept ctrl+C, ctrl+Z, etc
      });

      rl.on('line', handleInput);
    },

    stop() {
      rl?.removeListener('line', handleInput);
    },

    printHelp(flags) {
      if (flags.canReopenBrowser) {
        wxt.logger.info(
          `${styleText('dim', 'Press')} ${styleText('bold', 'o + enter')} ${styleText('dim', 'to reopen the browser')}`,
        );
      }
    },
  };
}
