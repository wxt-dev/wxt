import chokidar from 'chokidar';

import { unnormalizePath } from './internal-utils/path-utils';
import {
  createFileReloader,
  reloadContentScripts,
} from './internal/file-reloader';
import { internalBuild } from './internal/internal-build';
import { createKeyboardShortcuts } from './internal/keyboard-shortcuts';
import {
  isBabelSyntaxError,
  logBabelSyntaxError,
} from './internal/syntax-errors';
import {
  deinitWxtModules,
  initWxtModules,
  registerWxt,
  wxt,
} from './internal/wxt';
import type { InlineConfig, ServerInfo, WxtDevServer } from './types';

/**
 * Creates a dev server and pre-builds all the files that need to exist before
 * loading the extension.
 *
 * @example
 *   const server = await wxt.createServer({
 *     // Enter config...
 *   });
 *   await server.start();
 */
export async function createServer(
  inlineConfig?: InlineConfig,
): Promise<WxtDevServer> {
  await registerWxt('serve', inlineConfig);

  wxt.server = await createServerInternal();
  await wxt.hooks.callHook('server:created', wxt, wxt.server);
  return wxt.server;
}

async function createServerInternal(): Promise<WxtDevServer> {
  const getServerInfo = (): ServerInfo => {
    const { host, port, origin } = wxt.config.dev.server!;
    return { host, port, origin };
  };

  let builderServer = await wxt.builder.createServer(getServerInfo());

  // Used to track if modules need to be re-initialized
  let wasStopped = false;
  // Incremented by stop() so start() can tell if it was stopped while awaiting
  let stopGeneration = 0;
  let syntaxErrorWatcher: ReturnType<typeof chokidar.watch> | undefined;
  let cancelSyntaxErrorWait: (() => void) | undefined;
  // Watches for file changes while the builder server's watcher is closed
  let retryWatcher: ReturnType<typeof chokidar.watch> | undefined;

  // Server instance must be created first so its reference can be added to the internal config used
  // to pre-render entrypoints
  const server: WxtDevServer = {
    get host() {
      return getServerInfo().host;
    },
    get port() {
      return getServerInfo().port;
    },
    get origin() {
      return getServerInfo().origin;
    },
    get watcher() {
      return builderServer.watcher;
    },
    get ws() {
      return builderServer.ws;
    },
    currentOutput: undefined,
    async start() {
      if (wasStopped) {
        const generation = stopGeneration;
        await wxt.reloadConfig();
        if (generation !== stopGeneration) return;
        await initWxtModules();
        if (generation !== stopGeneration) return;
        const newBuilderServer =
          await wxt.builder.createServer(getServerInfo());
        if (generation !== stopGeneration) {
          await newBuilderServer.close();
          return;
        }
        builderServer = newBuilderServer;
      }

      await builderServer.listen();
      const hostInfo =
        server.host === 'localhost' ? '' : ` (listening on ${server.host})`;
      wxt.logger.success(`Started dev server @ ${server.origin}${hostInfo}`);
      await wxt.hooks.callHook('server:started', wxt, server);

      // Register content scripts for the first time after the background starts
      // up since they're not listed in the manifest.
      // Add listener before opening the browser to guarantee it is present when
      // the extension sends back the initialization message.
      server.ws.on('wxt:background-initialized', () => {
        if (server.currentOutput == null) return;
        reloadContentScripts(server.currentOutput.steps, server);
      });

      // False when the server was stopped while waiting for a syntax error to be fixed
      if (!(await buildAndOpenBrowser())) return;

      // Listen for file changes and reload different parts of the extension accordingly
      const reloadOnChange = createFileReloader(server);
      server.watcher.on('all', (...args) =>
        reloadOnChange(args[0], args[1]).catch((error) =>
          wxt.logger.error(error),
        ),
      );
    },

    async stop() {
      wasStopped = true;
      stopGeneration++;
      keyboardShortcuts.stop();
      await syntaxErrorWatcher?.close();
      await retryWatcher?.close();
      cancelSyntaxErrorWait?.();
      await wxt.runner.closeBrowser?.();
      await builderServer.close();
      await wxt.hooks.callHook('server:closed', wxt, server);

      deinitWxtModules();
      server.currentOutput = undefined;
    },
    async restart() {
      const oldBuilderServer = builderServer;
      await server.stop();
      try {
        await server.start();
      } catch (error) {
        // start() failed before the builder was replaced, so its watcher is closed
        const watcher =
          builderServer === oldBuilderServer
            ? (retryWatcher = chokidar.watch([wxt.config.root], {
                ...wxt.config.watchOptions,
                ignoreInitial: true,
              }))
            : builderServer.watcher;
        // The server is stopped, so retry on the next file change. Otherwise the
        // dev server would ignore every save until it's restarted manually
        watcher.once('all', () =>
          server.restart().catch((error) => wxt.logger.error(error)),
        );
        throw error;
      }
    },
    transformHtml(url, html, originalUrl) {
      return builderServer.transformHtml(url, html, originalUrl);
    },
    reloadContentScript(payload) {
      server.ws.send('wxt:reload-content-script', payload);
    },
    reloadPage(path) {
      server.ws.send('wxt:reload-page', path);
    },
    reloadExtension() {
      server.ws.send('wxt:reload-extension');
    },
    async restartBrowser() {
      await wxt.runner.closeBrowser?.();
      keyboardShortcuts.stop();
      await wxt.reloadConfig();
      await wxt.runner.openBrowser();
      keyboardShortcuts.start();
      keyboardShortcuts.printHelp({
        canReopenBrowser:
          !wxt.config.webExt.config.disabled && !!wxt.runner.canOpen?.(),
      });
    },
  };
  const keyboardShortcuts = createKeyboardShortcuts(server);

  const buildAndOpenBrowser = async () => {
    try {
      // Build after starting the dev server so it can be used to transform HTML files
      server.currentOutput = (await internalBuild()).output;
    } catch (err) {
      if (!isBabelSyntaxError(err)) {
        throw err;
      }
      logBabelSyntaxError(err);
      wxt.logger.info('Waiting for syntax error to be fixed...');
      const fixed = await new Promise<boolean>((resolve) => {
        const watcher = chokidar.watch(err.id, {
          ...wxt.config.watchOptions,
          ignoreInitial: true,
        });
        syntaxErrorWatcher = watcher;
        cancelSyntaxErrorWait = () => resolve(false);
        watcher.on('all', () => {
          watcher.close();
          wxt.logger.info('Syntax error resolved, rebuilding...');
          resolve(true);
        });
      });
      if (!fixed) return false;
      return buildAndOpenBrowser();
    }

    // Add file watchers for files not loaded by the dev server. See
    // https://github.com/wxt-dev/wxt/issues/428#issuecomment-1944731870
    try {
      server.watcher.add(getExternalOutputDependencies(server));
    } catch (err) {
      wxt.config.logger.warn('Failed to register additional file paths:', err);
    }

    // Open browser after everything is ready to go.
    await wxt.runner.openBrowser();
    keyboardShortcuts.start();
    keyboardShortcuts.printHelp({
      canReopenBrowser:
        !wxt.config.webExt.config.disabled && !!wxt.runner.canOpen?.(),
    });
    return true;
  };

  builderServer.on?.('close', () => keyboardShortcuts.stop());

  return server;
}

/**
 * Based on the current build output, return a list of files that are:
 *
 * 1. Not in node_modules
 * 2. Not inside project root
 */
function getExternalOutputDependencies(server: WxtDevServer) {
  return (
    server.currentOutput?.steps
      .flatMap((step, i) => {
        if (Array.isArray(step.entrypoints) && i === 0) {
          // Dev server is already watching all HTML/esm files
          return [];
        }

        return step.chunks.flatMap((chunk) => {
          if (chunk.type === 'asset') return [];
          return chunk.moduleIds;
        });
      })
      .filter(
        (file) => !file.includes('node_modules') && !file.startsWith('\x00'),
      )
      .map(unnormalizePath)
      .filter((file) => !file.startsWith(wxt.config.root)) ?? []
  );
}
