import readline from 'node:readline';
import { styleText } from 'node:util';

import type { WxtDevServer } from '../types';
import { wxt } from './wxt';

export interface KeyboardShortcutFlags {
  canReopenBrowser: boolean;
}

export interface KeyboardShortcutWatcher {
  start(flags?: KeyboardShortcutFlags): void;
  stop(): void;
  printHelp(): void;
}

interface KeyboardShortcut {
  key: string;
  description: string;
  action: () => void | Promise<void>;
}

/** Function that creates a keyboard shortcut handler for the extension. */
export function createKeyboardShortcuts(
  server: WxtDevServer,
): KeyboardShortcutWatcher {
  let rl: readline.Interface | undefined;
  let canReopenBrowser = true;
  let actionRunning = false;

  const getShortcuts = (): KeyboardShortcut[] => [
    {
      key: 'r',
      description: 'restart the server',
      async action() {
        wxt.logger.info('Restarting server...');
        await server.restart();
      },
    },
    {
      key: 'u',
      description: 'show server url',
      action() {
        const hostInfo =
          server.host === 'localhost' ? '' : ` (listening on ${server.host})`;
        wxt.logger.info(`Dev server @ ${server.origin}${hostInfo}`);
      },
    },
    ...(canReopenBrowser
      ? [
          {
            key: 'o',
            description: 'reopen the browser',
            async action() {
              await server.restartBrowser();
            },
          },
        ]
      : []),
    {
      key: 'c',
      description: 'clear console',
      action() {
        console.clear();
      },
    },
    {
      key: 'q',
      description: 'quit',
      async action() {
        try {
          await server.stop();
        } catch (err) {
          wxt.logger.error(err);
          process.exit(1);
          return;
        }
        process.exit(0);
      },
    },
  ];

  const printShortcuts = () => {
    wxt.logger.log(`\n  ${styleText('bold', 'Shortcuts')}`);
    for (const shortcut of getShortcuts()) {
      wxt.logger.log(
        `  ${styleText('dim', 'press')} ${styleText('bold', `${shortcut.key} + enter`)} ${styleText('dim', `to ${shortcut.description}`)}`,
      );
    }
  };

  const handleInput = async (line: string) => {
    if (actionRunning) return;

    const key = line.trim().toLowerCase();
    if (key === 'h') {
      printShortcuts();
      return;
    }

    const shortcut = getShortcuts().find((s) => s.key === key);
    if (!shortcut) return;

    actionRunning = true;
    try {
      await shortcut.action();
    } catch (err) {
      wxt.logger.error(err);
    } finally {
      actionRunning = false;
    }
  };

  return {
    start(flags = { canReopenBrowser: true }) {
      this.stop();
      canReopenBrowser = flags.canReopenBrowser;

      if (!process.stdin.isTTY) return;

      rl = readline.createInterface({
        input: process.stdin,
        terminal: false, // Don't intercept ctrl+C, ctrl+Z, etc
      });

      rl.on('line', handleInput);
    },

    stop() {
      rl?.removeListener('line', handleInput);
      rl?.close();
      rl = undefined;
    },

    printHelp() {
      if (!process.stdin.isTTY) return;

      wxt.logger.info(
        `${styleText('dim', 'Press')} ${styleText('bold', 'h + enter')} ${styleText('dim', 'to show help')}`,
      );
    },
  };
}
