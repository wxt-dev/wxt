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

function isIdentChar(char: string): boolean {
  const code = char.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    char === '_' ||
    char === '-' ||
    char === '\\' ||
    code >= 0x80
  );
}

function skipComment(css: string, start: number): number {
  const end = css.indexOf('*/', start + 2);
  return end === -1 ? css.length : end + 2;
}

function skipEscape(css: string, start: number): number {
  const next = css[start + 1];
  if (!next || next === '\n' || next === '\r' || next === '\f') {
    return start + 1;
  }
  return start + 2;
}

function skipString(css: string, start: number): number {
  const quote = css[start];
  let i = start + 1;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '\\') {
      if (css[i + 1] === '\r' && css[i + 2] === '\n') {
        i += 3;
      } else {
        i += 2;
      }
      continue;
    }
    if (ch === quote) return i + 1;
    if (ch === '\n' || ch === '\r' || ch === '\f') return i;
    i++;
  }
  return css.length;
}

function trySkipUnquotedUrl(css: string, start: number): number {
  if (start > 0 && isIdentChar(css[start - 1])) return -1;
  if (
    (css[start + 1] !== 'r' && css[start + 1] !== 'R') ||
    (css[start + 2] !== 'l' && css[start + 2] !== 'L') ||
    css[start + 3] !== '('
  ) {
    return -1;
  }

  let i = start + 4;
  while (i < css.length && isWhitespace(css[i])) {
    i++;
  }
  if (i < css.length && (css[i] === '"' || css[i] === "'")) {
    return -1;
  }

  while (i < css.length) {
    const ch = css[i];
    if (ch === '\\') {
      i = skipEscape(css, i);
      continue;
    }
    if (ch === ')') return i + 1;
    i++;
  }
  return css.length;
}

function skipNonStructuralToken(css: string, i: number): number {
  const ch = css[i];
  if (ch === '/' && css[i + 1] === '*') {
    return skipComment(css, i);
  }
  if (ch === '\\') {
    return skipEscape(css, i);
  }
  if (ch === '"' || ch === "'") {
    return skipString(css, i);
  }
  if (ch === 'u' || ch === 'U') {
    return trySkipUnquotedUrl(css, i);
  }
  return -1;
}

function findAtRuleEnd(css: string, atIndex: number): number {
  const match = AT_RULE_KEYWORD.exec(css.slice(atIndex));
  if (!match) return -1;

  let i = atIndex + match[0].length;
  while (i < css.length) {
    const skipped = skipNonStructuralToken(css, i);
    if (skipped !== -1) {
      i = skipped;
      continue;
    }
    const ch = css[i];
    if (ch === '{') {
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
    const skipped = skipNonStructuralToken(css, i);
    if (skipped !== -1) {
      i = skipped;
      continue;
    }
    const ch = css[i];
    if (ch === '{') {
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
    const skipped = skipNonStructuralToken(css, i);
    if (skipped !== -1) {
      i = skipped;
      continue;
    }
    if (css[i] === '@') {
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
