import cac from 'cac';

import {
  build,
  clean,
  createServer,
  generate,
  GENERATE_ENTRYPOINT_TYPES,
  GENERATE_FORMATS,
  initialize,
  prepare,
  removeEntrypoints,
  zip,
} from '../index';
import {
  createAliasedCommand,
  getArrayFromFlags,
  wrapAction,
} from './cli-utils';

const cli = cac('wxt');

cli.option('--debug', 'enable debug mode');
cli.option(
  '--level <level>',
  'specify log level ("silent" | "fatal" | "error" | "warn" | "log" | "info" | "success" | "fail" | "ready" | "start" | "box" | "debug" | "trace" | "verbose")',
);

// DEV
cli
  .command('[root]', 'start dev server')
  .option('-c, --config <file>', 'use specified config file')
  .option('-m, --mode <mode>', 'set env mode')
  .option('-b, --browser <browser>', 'specify a browser')
  .option('--host <host>', 'specify a host for the dev server to bind to')
  .option('-p, --port <port>', 'specify a port for the dev server to bind to')
  .option(
    '-e, --filter-entrypoint <entrypoint>',
    'only build specific entrypoints',
    {
      type: [],
    },
  )
  .option('--mv3', 'target manifest v3')
  .option('--mv2', 'target manifest v2')
  .action(
    wrapAction(async (root, flags) => {
      const serverOptions: NonNullable<
        NonNullable<Parameters<typeof createServer>[0]>['dev']
      >['server'] = {};
      if (flags.host) serverOptions.host = flags.host;
      if (flags.port) serverOptions.port = parseInt(flags.port);

      const server = await createServer({
        root,
        mode: flags.mode,
        browser: flags.browser,
        manifestVersion: flags.mv3 ? 3 : flags.mv2 ? 2 : undefined,
        configFile: flags.config,
        debug: flags.debug,
        filterEntrypoints: getArrayFromFlags(flags, 'filterEntrypoint'),
        dev:
          Object.keys(serverOptions).length === 0
            ? undefined
            : { server: serverOptions },
      });
      await server.start();
      return { isOngoing: true };
    }),
  );

// BUILD
cli
  .command('build [root]', 'build for production')
  .option('-c, --config <file>', 'use specified config file')
  .option('-m, --mode <mode>', 'set env mode')
  .option('-b, --browser <browser>', 'specify a browser')
  .option(
    '-e, --filter-entrypoint <entrypoint>',
    'only build specific entrypoints',
    {
      type: [],
    },
  )
  .option('--mv3', 'target manifest v3')
  .option('--mv2', 'target manifest v2')
  .option('--analyze', 'visualize extension bundle')
  .option('--analyze-open', 'automatically open stats.html in browser')
  .action(
    wrapAction(async (root, flags) => {
      await build({
        root,
        mode: flags.mode,
        browser: flags.browser,
        manifestVersion: flags.mv3 ? 3 : flags.mv2 ? 2 : undefined,
        configFile: flags.config,
        debug: flags.debug,
        analysis: flags.analyze
          ? {
              enabled: true,
              open: flags.analyzeOpen,
            }
          : undefined,
        filterEntrypoints: getArrayFromFlags(flags, 'filterEntrypoint'),
      });
    }),
  );

// ZIP
cli
  .command('zip [root]', 'build for production and zip output')
  .option('-c, --config <file>', 'use specified config file')
  .option('-m, --mode <mode>', 'set env mode')
  .option('-b, --browser <browser>', 'specify a browser')
  .option('--mv3', 'target manifest v3')
  .option('--mv2', 'target manifest v2')
  .option('--sources', 'always create sources zip')
  .action(
    wrapAction(async (root, flags) => {
      await zip({
        root,
        mode: flags.mode,
        browser: flags.browser,
        manifestVersion: flags.mv3 ? 3 : flags.mv2 ? 2 : undefined,
        configFile: flags.config,
        debug: flags.debug,
        zip: {
          zipSources: flags.sources,
        },
      });
    }),
  );

// #region prepare
// PREPARE
cli
  .command('prepare [root]', 'prepare typescript project')
  .option('-c, --config <file>', 'use specified config file')
  .action(
    wrapAction(async (root, flags) => {
      await prepare({
        root,
        configFile: flags.config,
        debug: flags.debug,
      });
    }),
  );
// #endregion prepare

// CLEAN
cli
  .command('clean [root]', 'clean generated files and caches')
  .alias('cleanup')
  .option('-c, --config <file>', 'use specified config file')
  .action(
    wrapAction(async (root, flags) => {
      await clean({ root, configFile: flags.config, debug: flags.debug });
    }),
  );

// INIT
cli
  .command('init [directory]', 'initialize a new project')
  .option('-t, --template <template>', 'template to use')
  .option('--pm <packageManager>', 'which package manager to use')
  .option('--git', 'initialize git repository without confirmation')
  .action(
    wrapAction(
      async (directory, flags) => {
        await initialize({
          directory,
          template: flags.template,
          packageManager: flags.pm,
          requireGit: flags.git,
        });
      },
      { disableFinishedLog: true },
    ),
  );

// GENERATE
cli
  .command(
    'generate [type] [name]',
    `create a new entrypoint (${GENERATE_ENTRYPOINT_TYPES.join(', ')})`,
  )
  .option(
    '-d, --delete <entrypoint>',
    'delete entrypoints by name instead (comma-separated or repeated)',
  )
  .option(
    '-f, --format <format>',
    `what to write it in (${GENERATE_FORMATS.join(', ')})`,
  )
  .option('-c, --config <file>', 'use specified config file')
  .option('--root <root>', 'project root directory')
  .action(
    wrapAction(async (type, name, flags) => {
      // Prompt in a terminal, never in scripts or CI.
      const interactive = !!process.stdin.isTTY && !process.env.CI;
      const config = {
        root: flags.root,
        configFile: flags.config,
        debug: flags.debug,
      };
      const toDelete = getArrayFromFlags<string>(flags, 'delete')
        ?.flatMap((value) => String(value).split(','))
        .filter(Boolean);
      if (toDelete) {
        if (type) throw Error('Pass either an entrypoint type or --delete.');
        await removeEntrypoints({ names: toDelete, interactive }, config);
        return;
      }
      if (!type) throw Error('Missing entrypoint type: wxt generate <type>');
      await generate({ type, name, format: flags.format, interactive }, config);
    }),
  );

// SUBMIT
createAliasedCommand(
  cli,
  'submit',
  'publish-extension',
  'wxt-publish-extension',
  'https://www.npmjs.com/publish-browser-extension',
);

export default cli;
