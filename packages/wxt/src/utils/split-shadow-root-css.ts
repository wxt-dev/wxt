/** @module wxt/utils/split-shadow-root-css */

const AT_RULE_BLOCKS =
  /(\/\*[\s\S]*?\*\/)|(\s*@(?:property|font-face)[\s\S]*?{[\s\S]*?})/gm;

/**
 * Given a CSS string that will be loaded into a shadow root, split it into two
 * parts:
 *
 * - `documentCss`: CSS that needs to be applied to the document (like
 *   `@property`)
 * - `shadowCss`: CSS that needs to be applied to the shadow root
 *
 * @param css
 */
export function splitShadowRootCss(css: string): {
  documentCss: string;
  shadowCss: string;
} {
  const documentCss = Array.from(css.matchAll(AT_RULE_BLOCKS), (m) =>
    // Skip comments, they are not at-rules even if they mention one
    m[1] ? '' : m[2],
  )
    .join('')
    .trim();
  const shadowCss = css
    .replace(AT_RULE_BLOCKS, (_match, comment) => comment ?? '')
    .trim();

  return {
    documentCss: documentCss,
    shadowCss: shadowCss,
  };
}
