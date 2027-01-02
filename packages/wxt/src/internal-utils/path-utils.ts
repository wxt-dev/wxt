import systemPath from 'node:path';
import { pathToFileURL } from 'node:url';

import normalize from 'normalize-path';

/**
 * Converts system paths to normalized bundler path. On Windows, this returns
 * paths with `/` instead of `\`.
 */
export function normalizePath(path: string): string {
  return normalize(path);
}

/**
 * Format a Windows or Unix path for a JavaScript import. Absolute paths become
 * file URLs. Pass `true` to resolve relative paths from the working directory.
 *
 * @example
 *   formatImportPath("src/it's here.ts"); // "./src/it%27s%20here.ts"
 */
export function formatImportPath(
  filePath: string,
  isAbsolute = systemPath.isAbsolute(filePath),
): string {
  if (isAbsolute) {
    const windows = !filePath.startsWith('/') || filePath.startsWith('//');
    return pathToFileURL(filePath, { windows }).href.replaceAll("'", '%27');
  }

  const specifier = normalizePath(filePath)
    .split('/')
    .map(encodeURIComponent)
    .join('/')
    .replaceAll("'", '%27');

  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return specifier;
  }
  return './' + specifier;
}

/**
 * Given a normalized path, convert it to the system path style. On Windows,
 * switch to , otherwise use /.
 */
export function unnormalizePath(path: string): string {
  return systemPath.normalize(path);
}

export const CSS_EXTENSIONS = ['css', 'scss', 'sass', 'less', 'styl', 'stylus'];

// .module.css files are not supported because these are global CSS files, so using CSS modules doesn't make sense.
export const CSS_EXTENSIONS_PATTERN = `+(${CSS_EXTENSIONS.join('|')})`;
