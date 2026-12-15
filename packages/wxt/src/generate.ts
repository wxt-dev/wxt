import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { pathExists } from './internal-utils/fs-utils';
import { registerWxt, wxt } from './internal/wxt';
import type { InlineConfig } from './types';

/**
 * Entrypoint types that `wxt generate` knows how to scaffold. Each one is
 * written the way the [entrypoint
 * docs](https://wxt.dev/guide/essentials/entrypoints.html) describe it, so WXT
 * picks it up without any extra config.
 */
export const GENERATE_ENTRYPOINT_TYPES = [
  'background',
  'content-script',
  'unlisted-script',
  'popup',
  'options',
  'newtab',
  'sidepanel',
  'devtools',
  'bookmarks',
  'history',
  'sandbox',
  'unlisted-page',
] as const;

export type GenerateEntrypointType = (typeof GENERATE_ENTRYPOINT_TYPES)[number];

export interface GenerateOptions {
  /** The kind of entrypoint to create. */
  type: string;
  /**
   * Name of the entrypoint. Optional for entrypoints that only exist once
   * (`background`, `popup`, `options`, ...) and for `content-script`. Required
   * for `unlisted-script` and `unlisted-page`.
   */
  name?: string;
}

interface GeneratedFile {
  /** Path relative to the entrypoints directory. */
  path: string;
  contents: string;
}

type Generator = (
  name: string | undefined,
  ext: 'ts' | 'js',
) => GeneratedFile[];

const NAME_REQUIRED: GenerateEntrypointType[] = [
  'unlisted-script',
  'unlisted-page',
];

const HTML_PAGE_TITLES: Partial<Record<GenerateEntrypointType, string>> = {
  popup: 'Popup',
  options: 'Options',
  newtab: 'New Tab',
  sidepanel: 'Side Panel',
  devtools: 'Devtools',
  bookmarks: 'Bookmarks',
  history: 'History',
  sandbox: 'Sandbox',
  'unlisted-page': 'Page',
};

function htmlPage(
  directory: string,
  title: string,
  ext: 'ts' | 'js',
): GeneratedFile[] {
  return [
    {
      path: `${directory}/index.html`,
      contents: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="./main.${ext}"></script>
  </body>
</html>
`,
    },
    {
      path: `${directory}/main.${ext}`,
      contents: `document.querySelector${ext === 'ts' ? '<HTMLDivElement>' : ''}('#app')${ext === 'ts' ? '!' : ''}.textContent = '${title}';
`,
    },
  ];
}

const GENERATORS: Record<GenerateEntrypointType, Generator> = {
  background: (_, ext) => [
    {
      path: `background.${ext}`,
      contents: `export default defineBackground(() => {
  console.log('Hello background!', { id: browser.runtime.id });
});
`,
    },
  ],
  'content-script': (name, ext) => [
    {
      path: name ? `${name}.content.${ext}` : `content.${ext}`,
      contents: `export default defineContentScript({
  matches: ['https://example.com/*'],
  main() {
    console.log('Hello content.');
  },
});
`,
    },
  ],
  'unlisted-script': (name, ext) => [
    {
      path: `${name}.${ext}`,
      contents: `export default defineUnlistedScript(() => {
  console.log('Hello unlisted script.');
});
`,
    },
  ],
  popup: (_, ext) => htmlPage('popup', HTML_PAGE_TITLES.popup!, ext),
  options: (_, ext) => htmlPage('options', HTML_PAGE_TITLES.options!, ext),
  newtab: (_, ext) => htmlPage('newtab', HTML_PAGE_TITLES.newtab!, ext),
  sidepanel: (_, ext) =>
    htmlPage('sidepanel', HTML_PAGE_TITLES.sidepanel!, ext),
  devtools: (_, ext) => htmlPage('devtools', HTML_PAGE_TITLES.devtools!, ext),
  bookmarks: (_, ext) =>
    htmlPage('bookmarks', HTML_PAGE_TITLES.bookmarks!, ext),
  history: (_, ext) => htmlPage('history', HTML_PAGE_TITLES.history!, ext),
  sandbox: (_, ext) => htmlPage('sandbox', HTML_PAGE_TITLES.sandbox!, ext),
  'unlisted-page': (name, ext) =>
    htmlPage(name!, HTML_PAGE_TITLES['unlisted-page']!, ext),
};

function isEntrypointType(type: string): type is GenerateEntrypointType {
  return (GENERATE_ENTRYPOINT_TYPES as readonly string[]).includes(type);
}

/**
 * Create the files for a new entrypoint in your project's entrypoints
 * directory. Existing files are never overwritten.
 *
 * @example
 *   await generate({ type: 'popup' });
 *   await generate({ type: 'content-script', name: 'github' });
 *
 * @param options What to generate.
 * @param config Optional config that will override your `<root>/wxt.config.ts`.
 * @returns The paths of the files that were created.
 */
export async function generate(
  options: GenerateOptions,
  config?: InlineConfig,
): Promise<string[]> {
  const { type, name } = options;
  if (!isEntrypointType(type)) {
    throw Error(
      `Unknown entrypoint type "${type}". Available types: ${GENERATE_ENTRYPOINT_TYPES.join(', ')}`,
    );
  }
  if (NAME_REQUIRED.includes(type) && !name) {
    throw Error(
      `A name is required for "${type}": wxt generate ${type} <name>`,
    );
  }
  if (name != null && !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name)) {
    throw Error(
      `Invalid name "${name}". Use letters, numbers, ".", "-" and "_" only.`,
    );
  }

  await registerWxt('build', config);

  const ext = (await pathExists(path.join(wxt.config.root, 'tsconfig.json')))
    ? 'ts'
    : 'js';
  const files = GENERATORS[type](name, ext);

  const entrypointsDir = wxt.config.entrypointsDir;
  const targets = files.map((file) => ({
    ...file,
    absolute: path.join(entrypointsDir, file.path),
  }));

  for (const target of targets) {
    if (await pathExists(target.absolute)) {
      throw Error(
        `${path.relative(wxt.config.root, target.absolute)} already exists. Nothing was written.`,
      );
    }
  }

  const created: string[] = [];
  for (const target of targets) {
    await mkdir(path.dirname(target.absolute), { recursive: true });
    await writeFile(target.absolute, target.contents);
    const relative = path.relative(wxt.config.root, target.absolute);
    wxt.logger.success(`Created ${relative}`);
    created.push(relative);
  }
  return created;
}
