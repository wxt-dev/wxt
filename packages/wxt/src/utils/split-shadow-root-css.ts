/** @module wxt/utils/split-shadow-root-css */

// Comments are matched first so an at-rule name mentioned inside a comment is
// skipped instead of starting a match there. Only group 1 is an at-rule block.
const AT_RULE_BLOCKS =
  /\/\*[\s\S]*?\*\/|(\s*@(?:property|font-face)[\s\S]*?{[\s\S]*?})/gm;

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
  const documentCss = Array.from(
    css.matchAll(AT_RULE_BLOCKS),
    (m) => m[1] ?? '',
  )
    .join('')
    .trim();
  const shadowCss = css
    .replace(AT_RULE_BLOCKS, (match, atRule?: string) =>
      atRule === undefined ? match : '',
    )
    .trim();

  return {
    documentCss: documentCss,
    shadowCss: shadowCss,
  };
}
