import type { ActualBrowser, TargetBrowser, TargetBrowserMap } from '../types';

export const DEFAULT_TARGET_BROWSER_MAP: Record<string, ActualBrowser> = {
  chrome: 'chromium',
  edge: 'chromium',
  opera: 'chromium',
  brave: 'chromium',
  firefox: 'firefox',
  'firefox-android': 'firefox',
  safari: 'safari',
  ios: 'safari',
};

export const DEFAULT_ACTUAL_BROWSER: ActualBrowser = 'chromium';

/**
 * Resolve a build target label (e.g. `ios`, `brave`, `my-firefox`) to the
 * underlying browser engine (`chromium`, `firefox`, or `safari`).
 */
export function resolveActualBrowser(
  browser: TargetBrowser,
  targetBrowserMap?: TargetBrowserMap,
): ActualBrowser {
  if (targetBrowserMap && Object.hasOwn(targetBrowserMap, browser)) {
    const mapped = targetBrowserMap[browser];
    if (mapped === 'chromium' || mapped === 'firefox' || mapped === 'safari') {
      return mapped;
    }
  }

  if (Object.hasOwn(DEFAULT_TARGET_BROWSER_MAP, browser)) {
    return DEFAULT_TARGET_BROWSER_MAP[browser];
  }

  return DEFAULT_ACTUAL_BROWSER;
}
