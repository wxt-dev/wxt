import type { CssNode, WalkContext } from 'css-tree';

import {
  Comment,
  Colon,
  decodeIdentifier,
  encodeIdentifier,
  FunctionToken,
  Ident,
  LeftParenthesis,
  parse,
  RightParenthesis,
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
  ) {
    let nextVarArgument = false;
    let queryName: { name: string; start: number; end: number } | undefined;
    let depth = 0;

    tokenize(raw, (type, start, end) => {
      if (type !== WhiteSpace && type !== Comment) {
        if (queryName && type === Colon) {
          rename(
            queryName.name,
            offset + queryName.start,
            offset + queryName.end,
          );
        }
        queryName =
          query && type === Ident
            ? { name: raw.slice(start, end), start, end }
            : undefined;
        if (nextVarArgument && type === Ident) {
          rename(raw.slice(start, end), offset + start, offset + end);
        } else if (transition && depth === 0 && type === Ident) {
          rename(raw.slice(start, end), offset + start, offset + end);
        }
        nextVarArgument = false;
      }
      if (type === FunctionToken) {
        nextVarArgument =
          decodeIdentifier(raw.slice(start, end - 1)).toLowerCase() === 'var';
        depth++;
      } else if (type === LeftParenthesis) {
        depth++;
      } else if (type === RightParenthesis && depth) {
        depth--;
      }
    });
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
