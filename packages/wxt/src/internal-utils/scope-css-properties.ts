import type { CssNode, WalkContext } from 'css-tree';

import {
  Comment,
  Colon,
  decodeIdentifier,
  encodeIdentifier,
  FunctionToken,
  Ident,
  LeftCurlyBracket,
  LeftParenthesis,
  LeftSquareBracket,
  parse,
  RightCurlyBracket,
  RightParenthesis,
  RightSquareBracket,
  Semicolon,
  tokenize,
  walk,
  WhiteSpace,
} from '../internal-utils/css-ast';

type Edit = { start: number; end: number; text: string };

/** Scope registered custom properties without serializing unrelated CSS. */
export function scopeCssProperties(
  css: string,
  namespace: string,
  registered?: ReadonlySet<string>,
): { css: string; registered: Set<string> } {
  const result = scopeCssStylesheets([css], namespace, registered);
  return { css: result.stylesheets[0], registered: result.registered };
}

export function scopeCssStylesheets(
  stylesheets: string[],
  namespace: string,
  registered?: ReadonlySet<string>,
  collectRegistrations = true,
): {
  stylesheets: string[];
  registered: Set<string>;
  candidates: Set<string>[];
} {
  const asts = stylesheets.map((css) =>
    parse(css, { positions: true, parseCustomProperty: true }),
  );
  const names = new Set(registered);

  if (collectRegistrations) {
    for (const ast of asts) collectFromAst(ast, names);
  }
  const candidates = stylesheets.map(() => new Set<string>());
  const output = stylesheets.map((css, index) =>
    rewriteStylesheet(css, asts[index], names, namespace, candidates[index]),
  );
  return { stylesheets: output, registered: names, candidates };
}

export function collectCssProperties(css: string): Set<string> {
  const names = new Set<string>();
  const ast = parse(css, { positions: true, parseCustomProperty: true });
  collectFromAst(ast, names);
  return names;
}

function collectFromAst(ast: ReturnType<typeof parse>, names: Set<string>) {
  walk(ast, {
    visit: 'Atrule',
    enter(node) {
      if (decodeIdentifier(node.name).toLowerCase() !== 'property') return;
      if (!node.block || node.prelude?.type !== 'AtrulePrelude') return;
      const first = node.prelude.children.first;
      if (first?.type !== 'Identifier') return;
      const name = decodeIdentifier(first.name);
      if (name.startsWith('--')) names.add(name);
    },
  });
}

function rewriteStylesheet(
  css: string,
  ast: ReturnType<typeof parse>,
  names: ReadonlySet<string>,
  namespace: string,
  candidates: Set<string>,
): string {
  const edits: Edit[] = [];
  function rename(name: string, start: number, end: number) {
    const decoded = decodeIdentifier(name);
    if (decoded.startsWith('--wxt-')) candidates.add(decoded);
    if (!names.has(decoded)) return;
    edits.push({
      start,
      end,
      text: encodeIdentifier(`--${namespace}-${decoded.slice(2)}`),
    });
  }

  function renameRaw(
    raw: string,
    offset: number,
    transition: boolean,
    query: boolean,
    bareStyleQuery = false,
  ) {
    let nextVarArgument = false;
    let queryName:
      | { name: string; start: number; end: number; bare: boolean }
      | undefined;
    let bareQueryStart = bareStyleQuery;
    let depth = 0;
    const contexts: {
      isIf: boolean;
      inIf: boolean;
      inStyle: boolean;
      inValue: boolean;
    }[] = [];
    tokenize(raw, (type, start, end) => {
      const context = contexts.at(-1);
      if (type !== WhiteSpace && type !== Comment) {
        if (queryName) {
          const isBareQueryEnd = queryName.bare && type === RightParenthesis;

          if (type === Colon || isBareQueryEnd) {
            rename(
              queryName.name,
              offset + queryName.start,
              offset + queryName.end,
            );
          }
          if (type === Colon && context?.inStyle) context.inValue = true;
        }
        // Only the condition of an if() branch contains style queries.
        if (context?.isIf) {
          if (type === Colon) context.inIf = false;
          else if (type === Semicolon) context.inIf = true;
        }
        queryName =
          (query || (context?.inStyle && !context.inValue)) &&
          type === Ident &&
          !nextVarArgument
            ? { name: raw.slice(start, end), start, end, bare: bareQueryStart }
            : undefined;
        if (nextVarArgument && type === Ident) {
          rename(raw.slice(start, end), offset + start, offset + end);
        } else if (transition && depth === 0 && type === Ident) {
          rename(raw.slice(start, end), offset + start, offset + end);
        }
        nextVarArgument = false;
        bareQueryStart =
          type === LeftParenthesis ||
          (type === FunctionToken &&
            decodeIdentifier(raw.slice(start, end - 1)).toLowerCase() ===
              'style');
      }
      if (type === FunctionToken) {
        const name = decodeIdentifier(raw.slice(start, end - 1)).toLowerCase();
        nextVarArgument = name === 'var';
        const startsStyle =
          name === 'style' && context?.inIf && !context.inValue;
        contexts.push({
          isIf: name === 'if',
          inIf: name === 'if' || !!context?.inIf,
          inStyle: name !== 'if' && (!!startsStyle || !!context?.inStyle),
          inValue: name === 'if' || startsStyle ? false : !!context?.inValue,
        });
        depth++;
      } else if (
        type === LeftParenthesis ||
        type === LeftSquareBracket ||
        type === LeftCurlyBracket
      ) {
        contexts.push({
          isIf: false,
          inIf: !!context?.inIf,
          inStyle: !!context?.inStyle,
          inValue: !!context?.inValue,
        });
        depth++;
      } else if (
        depth &&
        (type === RightParenthesis ||
          type === RightSquareBracket ||
          type === RightCurlyBracket)
      ) {
        contexts.pop();
        depth--;
      }
    });
    if (queryName?.bare && bareStyleQuery) {
      rename(queryName.name, offset + queryName.start, offset + queryName.end);
    }
  }

  function renameRawStyleQuery(node: CssNode): boolean {
    if (node.type !== 'Raw' || !node.loc) return false;
    renameRaw(node.value, node.loc.start.offset, false, true, true);
    return true;
  }

  walk(ast, {
    enter(this: WalkContext, node: CssNode) {
      if (node.type === 'Atrule') {
        if (decodeIdentifier(node.name).toLowerCase() !== 'property') return;
        if (!node.block || node.prelude?.type !== 'AtrulePrelude') return;
        const first = node.prelude.children.first;
        if (first?.type === 'Identifier' && first.loc) {
          rename(first.name, first.loc.start.offset, first.loc.end.offset);
        }
      } else if (
        node.type === 'FeatureFunction' &&
        decodeIdentifier(node.feature).toLowerCase() === 'style' &&
        renameRawStyleQuery(node.value)
      ) {
        return this.skip;
      } else if (node.type === 'Declaration') {
        if (node.loc) {
          rename(
            node.property,
            node.loc.start.offset,
            node.loc.start.offset + node.property.length,
          );
        }
        const transition = [
          'transition',
          'transition-property',
          '-webkit-transition',
          '-webkit-transition-property',
        ].includes(decodeIdentifier(node.property).toLowerCase());
        if (transition && node.value.type === 'Value') {
          node.value.children.forEach((value) => {
            if (value.type === 'Identifier' && value.loc) {
              rename(value.name, value.loc.start.offset, value.loc.end.offset);
            }
          });
        }
        if (node.value.type === 'Raw' && node.value.loc) {
          renameRaw(
            node.value.value,
            node.value.loc.start.offset,
            transition,
            false,
          );
        }
      } else if (node.type === 'Function') {
        if (decodeIdentifier(node.name).toLowerCase() !== 'var') return;
        const first = node.children.first;
        if (first?.type === 'Identifier' && first.loc) {
          rename(first.name, first.loc.start.offset, first.loc.end.offset);
        }
      } else if (
        node.type === 'Raw' &&
        node.loc &&
        this.atrulePrelude &&
        !this.declaration
      ) {
        const name =
          this.atrule && decodeIdentifier(this.atrule.name).toLowerCase();
        if (name === 'container' || name === 'supports') {
          renameRaw(node.value, node.loc.start.offset, false, true);
        }
      }
    },
  });

  if (!edits.length) return css;
  edits.sort((a, b) => a.start - b.start);
  const parts: string[] = [];
  let end = 0;
  for (const edit of edits) {
    parts.push(css.slice(end, edit.start), edit.text);
    end = edit.end;
  }
  parts.push(css.slice(end));
  return parts.join('');
}
