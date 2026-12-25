import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { confirm, select } from '@topcli/prompts';

import { getEntrypointName } from './internal-utils/entrypoint-utils';
import { pathExists, readJson } from './internal-utils/fs-utils';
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

/**
 * What a generated entrypoint is written in.
 *
 * - `html`: a single HTML file, for pages only.
 * - `ts` / `js`: a script, or a page folder with an `index.html` and a script.
 * - `tsx` / `jsx`: the same with a React component.
 *
 * `ts` and `tsx` need a `tsconfig.json` in the project root. Projects without
 * one get `js` and `jsx` instead.
 */
export const GENERATE_FORMATS = ['html', 'ts', 'tsx', 'js', 'jsx'] as const;

export type GenerateFormat = (typeof GENERATE_FORMATS)[number];

export interface GenerateOptions {
  /** The kind of entrypoint to create. */
  type: string;
  /**
   * Name of the entrypoint. Optional for entrypoints that only exist once
   * (`background`, `popup`, `options`, ...) and for `content-script`. Required
   * for `unlisted-script` and `unlisted-page`.
   */
  name?: string;
  /**
   * What to write the entrypoint in. Defaults to `html` for pages and to a
   * plain script for everything else.
   */
  format?: string;
  /**
   * Ask which format to use when none is given and there is more than one to
   * choose from. The CLI sets this when it runs in a terminal.
   */
  interactive?: boolean;
}

interface GeneratedFile {
  /** Path relative to the entrypoints directory. */
  path: string;
  contents: string;
}

const SCRIPT_TYPES: GenerateEntrypointType[] = [
  'background',
  'content-script',
  'unlisted-script',
];

const NAME_REQUIRED: GenerateEntrypointType[] = [
  'unlisted-script',
  'unlisted-page',
];

const PAGE_TITLES: Partial<Record<GenerateEntrypointType, string>> = {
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

function isEntrypointType(type: string): type is GenerateEntrypointType {
  return (GENERATE_ENTRYPOINT_TYPES as readonly string[]).includes(type);
}

/**
 * The formats an entrypoint type can be generated in, most basic first.
 * TypeScript formats are only offered to projects with a `tsconfig.json`.
 */
export function getGenerateFormats(
  type: GenerateEntrypointType,
  hasTsconfig: boolean,
): GenerateFormat[] {
  const script: GenerateFormat = hasTsconfig ? 'ts' : 'js';
  const component: GenerateFormat = hasTsconfig ? 'tsx' : 'jsx';
  if (type === 'background' || type === 'unlisted-script') return [script];
  if (type === 'content-script') return [script, component];
  return ['html', script, component];
}

function htmlDocument(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
  </head>
  <body>
${body}
  </body>
</html>
`;
}

function reactApp(title: string): string {
  return `function App() {
  return <h1>${title}</h1>;
}

export default App;
`;
}

function pageFiles(
  name: string,
  title: string,
  format: GenerateFormat,
): GeneratedFile[] {
  if (format === 'html') {
    return [
      {
        path: `${name}.html`,
        contents: htmlDocument(title, `    <h1>${title}</h1>`),
      },
    ];
  }

  if (format === 'ts' || format === 'js') {
    return [
      {
        path: `${name}/index.html`,
        contents: htmlDocument(
          title,
          `    <div id="app"></div>
    <script type="module" src="./main.${format}"></script>`,
        ),
      },
      {
        path: `${name}/main.${format}`,
        contents:
          format === 'ts'
            ? `document.querySelector<HTMLDivElement>('#app')!.textContent = '${title}';\n`
            : `document.querySelector('#app').textContent = '${title}';\n`,
      },
    ];
  }

  return [
    {
      path: `${name}/index.html`,
      contents: htmlDocument(
        title,
        `    <div id="root"></div>
    <script type="module" src="./main.${format}"></script>`,
      ),
    },
    {
      path: `${name}/main.${format}`,
      contents: `import React from 'react';
import ReactDOM from 'react-dom/client';

import App from './App.${format}';

import './style.css';

ReactDOM.createRoot(document.getElementById('root')${format === 'tsx' ? '!' : ''}).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
`,
    },
    { path: `${name}/App.${format}`, contents: reactApp(title) },
    {
      path: `${name}/style.css`,
      contents: `body {
  margin: 0;
  padding: 1rem;
  font-family: system-ui, sans-serif;
}
`,
    },
  ];
}

function scriptFiles(
  type: GenerateEntrypointType,
  name: string | undefined,
  format: GenerateFormat,
): GeneratedFile[] {
  if (type === 'background') {
    return [
      {
        path: `background.${format}`,
        contents: `export default defineBackground(() => {
  console.log('Hello background!', { id: browser.runtime.id });
});
`,
      },
    ];
  }

  if (type === 'unlisted-script') {
    return [
      {
        path: `${name}.${format}`,
        contents: `export default defineUnlistedScript(() => {
  console.log('Hello unlisted script.');
});
`,
      },
    ];
  }

  const base = name ? `${name}.content` : 'content';
  if (format === 'ts' || format === 'js') {
    return [
      {
        path: `${base}.${format}`,
        contents: `export default defineContentScript({
  matches: ['https://example.com/*'],
  main() {
    console.log('Hello content.');
  },
});
`,
      },
    ];
  }

  return [
    {
      path: `${base}/index.${format}`,
      contents: `import ReactDOM from 'react-dom/client';

import App from './App.${format}';

export default defineContentScript({
  matches: ['https://example.com/*'],
  main(ctx) {
    const ui = createIntegratedUi(ctx, {
      position: 'inline',
      anchor: 'body',
      onMount: (container) => {
        const root = ReactDOM.createRoot(container);
        root.render(<App />);
        return root;
      },
      onRemove: (root) => {
        root?.unmount();
      },
    });

    ui.mount();
  },
});
`,
    },
    { path: `${base}/App.${format}`, contents: reactApp('Content Script') },
  ];
}

/**
 * Find the files and folders in the entrypoints directory that WXT treats as
 * the entrypoint `name`, whatever form they take: `popup.html` and
 * `popup/index.tsx` are the same entrypoint.
 */
async function findExistingEntrypoint(
  entrypointsDir: string,
  name: string,
): Promise<string[]> {
  const entries = await readdir(entrypointsDir).catch(() => [] as string[]);
  return entries.filter(
    (entry) =>
      getEntrypointName(entrypointsDir, path.join(entrypointsDir, entry)) ===
      name,
  );
}

async function usesReact(root: string): Promise<boolean> {
  const pkg = await readJson(path.join(root, 'package.json')).catch(() => ({}));
  return !!(pkg.dependencies?.react ?? pkg.devDependencies?.react);
}

/**
 * Create the files for a new entrypoint in your project's entrypoints
 * directory. Nothing is written when the entrypoint already exists in any
 * form.
 *
 * @example
 *   await generate({ type: 'popup' });
 *   await generate({ type: 'popup', format: 'tsx' });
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
  if (name != null && !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(name)) {
    throw Error(
      `Invalid name "${name}". Use letters, numbers, "-" and "_" only.`,
    );
  }

  await registerWxt('build', config);
  const { root, entrypointsDir } = wxt.config;

  const hasTsconfig = await pathExists(path.join(root, 'tsconfig.json'));
  const formats = getGenerateFormats(type, hasTsconfig);
  let format = options.format as GenerateFormat | undefined;
  if (format == null && options.interactive && formats.length > 1) {
    format = await select(`Format for ${type}`, {
      choices: formats.map((value) => ({ label: value, value })),
    });
  }
  format ??= formats[0];
  if (!formats.includes(format)) {
    const reason =
      !hasTsconfig && (format === 'ts' || format === 'tsx')
        ? ` "${format}" needs a tsconfig.json in ${root}.`
        : '';
    throw Error(
      `Cannot generate "${type}" as "${format}".${reason} Available formats: ${formats.join(', ')}`,
    );
  }

  const files = SCRIPT_TYPES.includes(type)
    ? scriptFiles(type, name, format)
    : pageFiles(
        type === 'unlisted-page' ? name! : type,
        PAGE_TITLES[type]!,
        format,
      );

  const entrypointName = getEntrypointName(
    entrypointsDir,
    path.join(entrypointsDir, files[0].path),
  );
  const [existing] = await findExistingEntrypoint(
    entrypointsDir,
    entrypointName,
  );
  if (existing) {
    throw Error(
      `The "${entrypointName}" entrypoint already exists: ${path.relative(root, path.join(entrypointsDir, existing))}. Nothing was written.`,
    );
  }

  if ((format === 'tsx' || format === 'jsx') && !(await usesReact(root))) {
    wxt.logger.warn(
      `The ${format} files use React, but "react" is not in your package.json. See https://wxt.dev/guide/essentials/frontend-frameworks.html`,
    );
  }

  const created: string[] = [];
  for (const file of files) {
    const absolute = path.join(entrypointsDir, file.path);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, file.contents);
    const relative = path.relative(root, absolute);
    wxt.logger.success(`Created ${relative}`);
    created.push(relative);
  }
  return created;
}

export interface RemoveEntrypointsOptions {
  /** Entrypoint names, like `popup` or `github` for `github.content.ts`. */
  names: string[];
  /** Ask before deleting. The CLI sets this when it runs in a terminal. */
  interactive?: boolean;
}

/**
 * Delete entrypoints from your project's entrypoints directory, in whatever
 * form they exist. Nothing is deleted when one of the names is not found.
 *
 * @example
 *   await removeEntrypoints({ names: ['popup', 'github'] });
 *
 * @param options What to delete.
 * @param config Optional config that will override your `<root>/wxt.config.ts`.
 * @returns The paths of the files and folders that were deleted.
 */
export async function removeEntrypoints(
  options: RemoveEntrypointsOptions,
  config?: InlineConfig,
): Promise<string[]> {
  await registerWxt('build', config);
  const { root, entrypointsDir } = wxt.config;

  const paths: string[] = [];
  for (const name of options.names) {
    const entries = await findExistingEntrypoint(entrypointsDir, name);
    if (entries.length === 0) {
      throw Error(
        `No "${name}" entrypoint in ${path.relative(root, entrypointsDir) || '.'}. Nothing was deleted.`,
      );
    }
    paths.push(...entries.map((entry) => path.join(entrypointsDir, entry)));
  }

  const relative = paths.map((file) => path.relative(root, file));
  if (
    options.interactive &&
    !(await confirm(`Delete ${relative.join(', ')}?`, { initial: false }))
  ) {
    return [];
  }

  for (let i = 0; i < paths.length; i++) {
    await rm(paths[i], { recursive: true, force: true });
    wxt.logger.success(`Deleted ${relative[i]}`);
  }
  return relative;
}
