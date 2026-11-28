import { consola } from 'consola';

import { version } from '../version';
import { isAliasedCommand } from './cli-utils';
import cli from './commands';

// Prevent consola from logging the timestamp
consola.options.formatOptions.date = false;

// Grab the command that we're trying to run
cli.parse(process.argv, { run: false });

// If it's not an alias, add the help and version options, then parse again
if (!isAliasedCommand(cli.matchedCommand)) {
  cli.help();
  cli.version(version);
  cli.parse(process.argv, { run: false });
}

// Run the alias or command
await cli.runMatchedCommand();
