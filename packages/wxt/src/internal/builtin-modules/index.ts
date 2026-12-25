import safari from '@wxt-dev/module-safari';

import type { WxtModule } from '../../types';
import adb from './adb';
import escapeUnicode from './escape-unicode';
import faviconPermission from './favicon-permission';
import plugins from './plugins';
import unimport from './unimport';

export const builtinModules: WxtModule<any>[] = [
  unimport,
  faviconPermission,
  escapeUnicode,
  plugins,
  adb,
  safari as unknown as WxtModule<any>,
];
