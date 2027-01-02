import type * as vite from 'vite';

import type { ResolvedConfig, TargetBrowser } from '../../../../types';

const CSS_LANGS_RE =
  /\.(?:css|less|sass|scss|styl|stylus|pcss|postcss|sss)(?:$|\?)/;
const COMMONJS_PROXY_RE = /[?&]commonjs-proxy/;
const SPECIAL_QUERY_RE = /[?&](?:worker|sharedworker|raw|url)\b/;

const WXT_EXTENSION_PROTOCOL_RE = /(?<![a-z0-9-])wxt-extension:\/\//gi;
const WXT_EXTENSION_DEV_PREFIX_RE =
  /(?<![a-z0-9-])wxt-extension:\/\/__MSG_@@extension_id__/gi;
const EXTENSION_PROTOCOL_URL_RE =
  /^(?:wxt|chrome|moz|safari-web)-extension:\/\//i;
const EXTENSION_PROTOCOL_RE =
  /(?<![a-z0-9-])(wxt|chrome|moz|safari-web)-extension:\/\//gi;

const MASK_PREFIX = 'https://__wxt_extension_protocol__/';
const MASKED_PROTOCOL_RE =
  /https:\/\/__wxt_extension_protocol__\/(wxt|chrome|moz|safari-web)-extension\//gi;

const CSS_TRANSFORM_FILTER = {
  id: {
    include: CSS_LANGS_RE,
    exclude: [COMMONJS_PROXY_RE, SPECIAL_QUERY_RE],
  },
};

/**
 * Returns the extension URL protocol (including trailing `:`) for the given
 * target browser.
 */
export function getExtensionProtocol(browser: TargetBrowser): string {
  switch (browser) {
    case 'firefox':
      return 'moz-extension:';
    case 'safari':
      return 'safari-web-extension:';
    default:
      return 'chrome-extension:';
  }
}

/**
 * Masks `*-extension://` URLs as `https://__wxt_extension_protocol__/...`
 * before `vite:css` runs. Vite's built-in `isExternalUrl` regex does not allow
 * hyphens in URL schemes, which causes unresolved-asset warnings in Vite 6/7
 * and `ENOENT` build failures in Vite 8 when `vite:css` attempts to resolve
 * extension URLs as local files.
 */
function maskExtensionProtocols(code: string) {
  if (!EXTENSION_PROTOCOL_RE.test(code)) return;
  EXTENSION_PROTOCOL_RE.lastIndex = 0;

  return {
    code: code.replace(EXTENSION_PROTOCOL_RE, `${MASK_PREFIX}$1-extension/`),
    map: null,
  };
}

function unmaskBuildProtocols(code: string, protocol: string) {
  const hasMasked = code.includes(MASK_PREFIX);
  const hasWxtProtocol = WXT_EXTENSION_PROTOCOL_RE.test(code);
  WXT_EXTENSION_PROTOCOL_RE.lastIndex = 0;
  if (!hasMasked && !hasWxtProtocol) return;

  let transformed = code;
  if (hasMasked) {
    transformed = transformed.replace(MASKED_PROTOCOL_RE, (_, scheme: string) =>
      scheme.toLowerCase() === 'wxt'
        ? `${protocol}//`
        : `${scheme}-extension://`,
    );
  }
  if (hasWxtProtocol) {
    transformed = transformed.replace(
      WXT_EXTENSION_PROTOCOL_RE,
      `${protocol}//`,
    );
  }

  if (transformed === code) return;

  return {
    code: transformed,
    map: null,
  };
}

function transformDevPre(code: string) {
  if (!EXTENSION_PROTOCOL_RE.test(code)) return;
  EXTENSION_PROTOCOL_RE.lastIndex = 0;

  // Strip `wxt-extension://__MSG_@@extension_id__` before `vite:css` so Vite
  // resolves the resulting `/...` path against `public/` on the dev server,
  // and mask any remaining extension-protocol URLs so `vite:css` ignores them.
  const transformed = code
    .replace(WXT_EXTENSION_DEV_PREFIX_RE, '')
    .replace(EXTENSION_PROTOCOL_RE, `${MASK_PREFIX}$1-extension/`);

  if (transformed === code) return;

  return {
    code: transformed,
    map: null,
  };
}

function unmaskDevProtocols(code: string, protocol: string) {
  const hasMasked = code.includes(MASK_PREFIX);
  const hasWxtProtocol = WXT_EXTENSION_PROTOCOL_RE.test(code);
  WXT_EXTENSION_PROTOCOL_RE.lastIndex = 0;
  if (!hasMasked && !hasWxtProtocol) return;

  let transformed = code;
  if (hasMasked) {
    transformed = transformed.replace(MASKED_PROTOCOL_RE, (_, scheme: string) =>
      scheme.toLowerCase() === 'wxt'
        ? `${protocol}//`
        : `${scheme}-extension://`,
    );
  }
  if (hasWxtProtocol) {
    transformed = transformed
      .replace(WXT_EXTENSION_DEV_PREFIX_RE, '')
      .replace(WXT_EXTENSION_PROTOCOL_RE, `${protocol}//`);
  }

  if (transformed === code) return;

  return {
    code: transformed,
    map: null,
  };
}

function appendExternalExtensionProtocols(userConfig: vite.UserConfig) {
  const build = (userConfig.build ??= {});
  const bundlerOptions =
    ('rolldownOptions' in build && build.rolldownOptions) ||
    (build.rollupOptions ??= {});
  const existingExternal = bundlerOptions.external;

  if (typeof existingExternal === 'function') {
    bundlerOptions.external = (
      source: string,
      importer: string | undefined,
      isResolved: boolean,
    ) =>
      EXTENSION_PROTOCOL_URL_RE.test(source) ||
      existingExternal(source, importer, isResolved);
  } else if (Array.isArray(existingExternal)) {
    bundlerOptions.external = [...existingExternal, EXTENSION_PROTOCOL_URL_RE];
  } else if (existingExternal != null) {
    bundlerOptions.external = [existingExternal, EXTENSION_PROTOCOL_URL_RE];
  } else {
    bundlerOptions.external = [EXTENSION_PROTOCOL_URL_RE];
  }
}

/**
 * Supports the `wxt-extension:` URL protocol in CSS files and prevents Vite
 * from failing or emitting unresolved-asset warnings for extension-protocol
 * URLs (`wxt-extension://`, `chrome-extension://`, `moz-extension://`,
 * `safari-web-extension://`).
 *
 * - During builds (`apply: 'build'`), replaces `wxt-extension://` with the target
 *   browser's protocol (`chrome-extension://`, `moz-extension://`, or
 *   `safari-web-extension://`).
 * - During dev server serving (`apply: 'serve'`), strips
 *   `wxt-extension://__MSG_@@extension_id__` so assets (such as custom fonts in
 *   `public/`) are served from the dev server as absolute paths.
 */
export function extensionProtocol(config: ResolvedConfig): vite.PluginOption {
  const protocol = getExtensionProtocol(config.browser);

  return [
    {
      name: 'wxt:extension-protocol-build-pre',
      apply: 'build',
      enforce: 'pre',
      transform: {
        filter: CSS_TRANSFORM_FILTER,
        handler(code) {
          return maskExtensionProtocols(code);
        },
      },
    },
    {
      name: 'wxt:extension-protocol-build',
      apply: 'build',
      config(userConfig) {
        appendExternalExtensionProtocols(userConfig);
      },
      transform: {
        filter: CSS_TRANSFORM_FILTER,
        handler(code) {
          return unmaskBuildProtocols(code, protocol);
        },
      },
    },
    {
      name: 'wxt:extension-protocol-dev-pre',
      apply: 'serve',
      enforce: 'pre',
      transform: {
        filter: CSS_TRANSFORM_FILTER,
        handler(code) {
          return transformDevPre(code);
        },
      },
    },
    {
      name: 'wxt:extension-protocol-dev',
      apply: 'serve',
      transform: {
        filter: CSS_TRANSFORM_FILTER,
        handler(code) {
          return unmaskDevProtocols(code, protocol);
        },
      },
    },
  ];
}
