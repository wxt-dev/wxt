import { levels } from '@suveshmoza/zlog/cli';

import { printHeader } from './log';
import { zlog } from './log/zlog';
import { formatDuration } from './time-utils';

export function defineCommand<TArgs extends any[]>(
  cb: (...args: TArgs) => void | boolean | Promise<void | boolean>,
  options?: {
    disableFinishedLog?: boolean;
  },
) {
  return async (...args: TArgs) => {
    if (args.some((arg) => arg?.debug)) {
      zlog.level = levels.debug;
    }

    const startTime = Date.now();
    try {
      printHeader();

      const ongoing = await cb(...args);

      if (!ongoing && !options?.disableFinishedLog)
        zlog.success(`Finished in ${formatDuration(Date.now() - startTime)}`);
    } catch (err) {
      zlog.fail(
        `Command failed after ${formatDuration(Date.now() - startTime)}`,
      );
      zlog.error(err);
      process.exit(1);
    }
  };
}
