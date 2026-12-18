/** @module wxt/utils/split-shadow-root-css */

const AT_RULE_KEYWORD = /^@(?:property|font-face)(?=[\s{]|\/\*)/;

function isWhitespace(char: string): boolean {
  return (
    char === ' ' ||
    char === '\t' ||
    char === '\n' ||
    char === '\r' ||
    char === '\f'
  );
}

function skipComment(css: string, start: number): number {
  const end = css.indexOf('*/', start + 2);
  return end === -1 ? css.length : end + 2;
}

function skipString(css: string, start: number): number {
  const quote = css[start];
  let i = start + 1;
  while (i < css.length) {
    if (css[i] === '\\') {
      i += 2;
      continue;
    }
    if (css[i] === quote) return i + 1;
    i++;
  }
  return css.length;
}

function findAtRuleEnd(css: string, atIndex: number): number {
  const match = AT_RULE_KEYWORD.exec(css.slice(atIndex));
  if (!match) return -1;

  let i = atIndex + match[0].length;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      i = skipComment(css, i);
    } else if (ch === '"' || ch === "'") {
      i = skipString(css, i);
    } else if (ch === '{') {
      break;
    } else if (ch === ';' || ch === '}') {
      return -1;
    } else {
      i++;
    }
  }
  if (i >= css.length || css[i] !== '{') return -1;

  let depth = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      i = skipComment(css, i);
    } else if (ch === '"' || ch === "'") {
      i = skipString(css, i);
    } else if (ch === '{') {
      depth++;
      i++;
    } else if (ch === '}') {
      depth--;
      i++;
      if (depth === 0) return i;
    } else {
      i++;
    }
  }
  return -1;
}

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
  let documentCss = '';
  let shadowCss = '';
  let lastIndex = 0;
  let i = 0;

  while (i < css.length) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      i = skipComment(css, i);
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipString(css, i);
      continue;
    }
    if (ch === '@') {
      const end = findAtRuleEnd(css, i);
      if (end !== -1) {
        let blockStart = i;
        while (blockStart > lastIndex && isWhitespace(css[blockStart - 1])) {
          blockStart--;
        }
        shadowCss += css.slice(lastIndex, blockStart);
        documentCss += css.slice(blockStart, end);
        lastIndex = end;
        i = end;
        continue;
      }
    }
    i++;
  }

  shadowCss += css.slice(lastIndex);

  return {
    documentCss: documentCss.trim(),
    shadowCss: shadowCss.trim(),
  };
}
