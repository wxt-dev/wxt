/** @module wxt/utils/split-shadow-root-css */
import {
  consumeEscaped,
  consumeName,
  findWhiteSpaceEnd,
  findWhiteSpaceStart,
  isIdentifierStart,
  isName,
  isNewline,
} from 'css-tree/tokenizer';
import { ident } from 'css-tree/utils';

const GROUP_RULES = new Set([
  '@media',
  '@supports',
  '@layer',
  '@container',
  '@scope',
  '@starting-style',
  '@document',
  '@-moz-document',
]);

// Stylesheet text is already decoded. String.trim() also strips valid
// identifier characters such as U+FEFF and non-breaking spaces.
function trimCss(css: string): string {
  return css.slice(
    findWhiteSpaceEnd(css, 0),
    findWhiteSpaceStart(css, css.length - 1),
  );
}

// Check just the first letter since any part of the name can be escaped.
// This bounds the scan even if the last match is inside a comment or string.
function lastCandidate(css: string): number {
  let last = -1;
  for (let i = css.indexOf('@'); i >= 0; i = css.indexOf('@', i + 1)) {
    if ('pPfF\\'.includes(css[i + 1])) last = i;
  }
  return last;
}

interface Group {
  layer: string;
  names: string[];
  unlayeredIndex: number;
  layerIndex: number;
  transparentStart?: number;
}

// Layer names only need identifiers and separators. Read them directly so
// content scripts can omit CSS-tree's general-purpose tokenizer.
function layerNames(prelude: string, parent: string): string[] {
  const names: string[] = [];
  let path = parent;
  let i = 0;
  while (i < prelude.length) {
    i = findWhiteSpaceEnd(prelude, i);
    if (i === prelude.length) break;
    if (prelude.startsWith('/*', i)) {
      const end = prelude.indexOf('*/', i + 2);
      if (end < 0) break;
      i = end + 2;
    } else if (prelude[i] === ',') {
      path = parent;
      i++;
    } else if (prelude[i] === '.') {
      i++;
    } else if (
      // CSS-tree expects zero for lookahead past the end of the input.
      isIdentifierStart(
        prelude.charCodeAt(i),
        prelude.charCodeAt(i + 1) || 0,
        prelude.charCodeAt(i + 2) || 0,
      )
    ) {
      const end = consumeName(prelude, i);
      // A function token cannot establish layer order.
      if (prelude[end] === '(') break;
      // NUL cannot occur in a CSS identifier. It keeps nested paths
      // distinct from case-sensitive names containing escaped dots.
      path += '\0' + ident.decode(prelude.slice(i, end));
      names.push(path);
      i = end;
    } else break;
  }
  return names;
}

/**
 * Given a CSS string that will be loaded into a shadow root, split it into two
 * parts:
 *
 * - `documentCss`: `@property` and `@font-face` rules with their conditions.
 *   Named layers share an anonymous parent to isolate them from page layers.
 * - `shadowCss`: CSS that needs to be applied to the shadow root
 */
export function splitShadowRootCss(css: string): {
  documentCss: string;
  shadowCss: string;
} {
  const last = lastCandidate(css);
  if (last === -1) return { documentCss: '', shadowCss: trimCss(css) };
  return splitRules(css, last);
}

function splitRules(css: string, last: number) {
  // A condition can contain both layered and unlayered registrations.
  // Keep it in each part of the document CSS that needs it.
  const unlayeredParts: string[] = [];
  const layerParts: string[] = [];
  let shadowCss = '';

  const groups: Group[] = [];
  const lastUse = new Map<string, number>();
  const candidates: { start: number; end: number; names: string[] }[] = [];
  let offset = 0;
  let lastLayerRule = -1;
  let lastSeparator = -1;
  let isolateLayers = false;

  function closeGroup(end?: number) {
    const group = groups.pop();
    if (!group) return;
    const {
      layerIndex: start,
      unlayeredIndex,
      names,
      transparentStart,
    } = group;
    if (lastLayerRule < start) {
      // Empty layers can still establish the order of later document rules.
      candidates.push({ start, end: layerParts.length, names });
    } else {
      // An anonymous parent already isolates its nested layer names.
      if (names.length && !groups.at(-1)?.layer) isolateLayers = true;
      for (const name of names)
        lastUse.set(name, Math.max(lastUse.get(name) ?? -1, start));
    }
    const closing =
      end == null ? '}' : css.slice(findWhiteSpaceStart(css, end - 2), end);
    // A stray semicolon can change which rules browsers accept. Keep its
    // original context, including a semicolon just before the group itself.
    const unwrap = transparentStart != null && transparentStart > lastSeparator;
    if (unwrap) layerParts[start] = '';
    layerParts.push(unwrap ? '' : closing);
    if (!group.layer) {
      if (unlayeredParts.length === unlayeredIndex + 1) unlayeredParts.pop();
      else if (unwrap) unlayeredParts[unlayeredIndex] = '';
      else unlayeredParts.push(closing);
    }
  }

  // Only grouping rules can contain document rules. Walk other blocks
  // without tokenizing every value or selector.
  const nextRule = createRuleScanner(css);
  let cursor = 0;
  // Finish open groups to preserve trailing whitespace and closing braces.
  while (cursor < css.length && (cursor <= last || groups.length > 0)) {
    let start = findWhiteSpaceEnd(css, cursor);
    if (css.startsWith('/*', start)) {
      const end = css.indexOf('*/', start + 2);
      if (end < 0) break;
      cursor = end + 2;
      continue;
    }
    // Browsers disagree on stray semicolons inside groups. Keep them and
    // any intervening comments with the rule they affect.
    while (groups.length && css[start] === ';') {
      lastSeparator = start;
      start = findWhiteSpaceEnd(css, start + 1);
      while (css.startsWith('/*', start)) {
        const end = css.indexOf('*/', start + 2);
        start = end < 0 ? css.length : findWhiteSpaceEnd(css, end + 2);
      }
    }
    if (start >= css.length) break;
    if (
      !groups.length &&
      (css.startsWith('<!--', start) || css.startsWith('-->', start))
    ) {
      cursor = start + (css[start] === '<' ? 4 : 3);
      continue;
    }
    const at = css[start] === '@';
    const afterName = at ? consumeName(css, start + 1) : start;
    const boundary = nextRule(
      afterName,
      at ? readName(css, start, afterName) : '',
      groups.length > 0,
    );
    if (!boundary) break;
    const { kind, end, name } = boundary;
    if (kind === 'open' || (kind === 'statement' && name === '@layer')) {
      const parent = groups.at(-1)?.layer ?? '';
      const names =
        name === '@layer'
          ? layerNames(css.slice(afterName, end - 1), parent)
          : [];
      const index = layerParts.length;
      const opening = css.slice(cursor, end);
      if (kind === 'open') {
        // Anonymous layers introduce their own private namespace.
        const layer =
          name === '@layer'
            ? (names.at(-1) ?? parent + '\0\0' + index)
            : parent;
        const transparent =
          name === '@scope' ||
          name === '@container' ||
          name === '@starting-style';
        groups.push({
          layer,
          names,
          unlayeredIndex: unlayeredParts.length,
          layerIndex: index,
          transparentStart: transparent ? cursor : undefined,
        });
        if (!layer) unlayeredParts.push(opening);
      } else {
        candidates.push({ start: index, end: index, names });
      }
      layerParts.push(opening);
    } else if (kind === 'close') {
      closeGroup(end);
    } else if (
      kind === 'block' &&
      (name === '@font-face' || name === '@property')
    ) {
      if (cursor > offset) shadowCss += css.slice(offset, cursor);
      const rule = css.slice(cursor, end);
      if (groups.at(-1)?.layer) {
        lastLayerRule = layerParts.length;
        layerParts.push(rule);
      } else {
        unlayeredParts.push(rule);
      }
      offset = end;
    }
    cursor = end;
  }

  // At EOF only close the groups around complete registrations. An unfinished
  // registration itself stays in the untouched remainder of the shadow CSS.
  while (groups.length) closeGroup();

  // Children close before their parents. Keep a group if it establishes
  // the order of a later layer or wraps a retained order declaration.
  let lastKept = -1;
  for (const { start, end, names } of candidates) {
    if (
      start <= lastKept ||
      names.some((name) => (lastUse.get(name) ?? -1) > start)
    ) {
      lastKept = end;
    } else {
      layerParts[start] = layerParts[end] = '';
    }
  }

  shadowCss += css.slice(offset);
  // Isolate layer names from the page without lowering the priority of
  // unrelated, unlayered registrations.
  let layers = layerParts.join('');
  if (isolateLayers) layers = `@layer{${trimCss(layers)}}`;
  return {
    documentCss: trimCss(layers + unlayeredParts.join('')),
    shadowCss: trimCss(shadowCss),
  };
}

function readName(css: string, start: number, end: number): string {
  const name = css.slice(start, end);
  return (name.includes('\\') ? ident.decode(name) : name).toLowerCase();
}

interface RuleBoundary {
  kind: 'open' | 'close' | 'statement' | 'block';
  name: string;
  end: number;
}

function createRuleScanner(css: string) {
  // In an unquoted URL only an unescaped ")" ends the token. A literal
  // brace or "/*" inside it must not change the surrounding block.
  function urlEnd(open: number) {
    let i = findWhiteSpaceEnd(css, open + 1);
    if (css[i] === '"' || css[i] === "'") return;
    while (i < css.length && css[i] !== ')') {
      i = css[i] === '\\' ? consumeEscaped(css, i) : i + 1;
    }
    return i;
  }

  // Jump to the next character that can affect a boundary. Only an at-rule
  // prelude needs to stop at semicolons. U, u and escapes can start a URL.
  const atRuleMarker = /[{}()[\]"'\\;/uU]/g;
  const blockMarker = /[{}()[\]"'\\/uU]/g;
  const closers: number[] = [];
  return function nextRule(
    start: number,
    name: string,
    inGroup: boolean,
  ): RuleBoundary | undefined {
    let marker = name ? atRuleMarker : blockMarker;
    marker.lastIndex = start;
    while (marker.test(css)) {
      let i = marker.lastIndex - 1;
      const code = css.charCodeAt(i);
      switch (code) {
        case 47: // /
          if (css.charCodeAt(i + 1) === 42) {
            i = css.indexOf('*/', i + 2);
            if (i < 0) return;
            marker.lastIndex = i + 2;
          }
          break;
        case 85: // U
        case 117: // u
        case 92: {
          // Backslash
          // Consume the whole name so that escaped spellings such as
          // u\72l(...) work, but custom-url(...) stays a normal function.
          const prev = css[i - 1];
          if (isName(css.charCodeAt(i - 1)) || prev === '#' || prev === '@') {
            if (code === 92) marker.lastIndex = consumeEscaped(css, i);
            break;
          }
          const end = consumeName(css, i);
          if (end === i) break;
          if (css[end] === '(' && readName(css, i, end) === 'url') {
            const close = urlEnd(end);
            if (close != null) {
              marker.lastIndex = close + 1;
              break;
            }
          }
          marker.lastIndex = end;
          break;
        }
        case 34: // double or single quote
        case 39: {
          while (css.charCodeAt(++i) !== code) {
            if (i >= css.length) return;
            if (css.charCodeAt(i) === 92) {
              if (css[i + 1] === '\r' && css[i + 2] === '\n') i += 2;
              else i = consumeEscaped(css, i) - 1;
            } else if (isNewline(css.charCodeAt(i))) {
              // An unescaped newline terminates a bad string.
              break;
            }
          }
          marker.lastIndex = i + 1;
          break;
        }
        case 40: // (
          closers.push(41);
          break;
        case 123: // {
          if (marker === atRuleMarker && !closers.length) {
            if (GROUP_RULES.has(name))
              return { kind: 'open', name, end: i + 1 };
            marker = blockMarker;
            marker.lastIndex = i + 1;
          }
          closers.push(125);
          break;
        case 91: // [
          closers.push(93);
          break;
        case 41: // )
        case 93: // ]
        case 125: // }
          if (!closers.length && code === 125) {
            if (inGroup) return { kind: 'close', name, end: i + 1 };
            // At the top level a stray brace invalidates the current rule.
            // Consume its block or terminating semicolon before resuming.
            name = '';
            break;
          }
          if (closers[closers.length - 1] !== code) break;
          closers.pop();
          if (code === 125 && !closers.length)
            return { kind: 'block', name, end: i + 1 };
          break;
        case 59: // ;
          if (!closers.length) return { kind: 'statement', name, end: i + 1 };
      }
    }
  };
}
