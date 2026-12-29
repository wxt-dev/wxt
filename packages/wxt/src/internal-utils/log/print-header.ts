import { styleText } from 'node:util';

import { version } from '../../version';
import { zlog } from './zlog';

export function printHeader() {
  zlog.log(
    `\n${styleText('gray', 'WXT')} ${styleText(['bold', 'gray'], version)}`,
  );
}
