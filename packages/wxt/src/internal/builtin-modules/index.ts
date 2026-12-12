import type { WxtModule } from '../../types';
import adb from './adb';
import autoIncludeSources from './auto-include-sources';
import escapeUnicode from './escape-unicode';
import faviconPermission from './favicon-permission';
import plugins from './plugins';
import unimport from './unimport';

export const builtinModules: WxtModule<any>[] = [
  unimport,
  faviconPermission,
  escapeUnicode,
  autoIncludeSources,
  plugins,
  adb,
];
