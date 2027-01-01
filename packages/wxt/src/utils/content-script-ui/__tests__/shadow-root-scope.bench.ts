/** @vitest-environment happy-dom */
import { execFileSync } from 'node:child_process';

import { test, vi } from 'vitest';

import { scopeCssStylesheets } from '../../../internal-utils/scope-css-properties';
import { ContentScriptContext } from '../../content-script-context';
import { createShadowRootUi } from '../shadow-root';

const source = execFileSync(
  'git',
  [
    'show',
    '9dfd2448efc10790a3d66c2023ccd4ca6d595dfb:packages/wxt/src/utils/__tests__/rename-css-custom-properties.bench.ts',
  ],
  { encoding: 'utf8' },
);
const start =
  source.indexOf('const TAILWIND_CSS = `') + 'const TAILWIND_CSS = '.length;
const end = source.indexOf('`;', start + 1);
const literal = source.slice(start, end + 1);
if (
  !literal.startsWith('`') ||
  !literal.endsWith('`') ||
  literal.includes('${')
)
  throw Error('Could not safely read the PR Tailwind fixture.');
const css: string = Function(`return ${literal}`)();
const marker = 'wxt-extension-id-placeholder';
const built = scopeCssStylesheets([css], marker);
const header = `/*wxt-css-scope:${marker}:${Buffer.from(
  JSON.stringify({
    registered: [...built.registered],
    candidates: [...new Set(built.candidates.flatMap((names) => [...names]))],
  }),
).toString('base64')}*/\n`;
vi.stubGlobal('fetch', async () => ({
  text: async () => header + built.stylesheets[0],
}));

test('createShadowRootUi with Tailwind CSS', async ({ bench }) => {
  const results = await bench.compare(
    bench('static CSS transformed during build', async () => {
      const ctx = new ContentScriptContext('static', {
        matches: ['*://*/*'],
        cssInjectionMode: 'ui',
      });
      await createShadowRootUi(ctx, {
        name: 'benchmark-ui',
        position: 'inline',
        onMount() {},
      });
      ctx.abort();
    }),
    bench('dynamic CSS transformed at runtime', async () => {
      const ctx = new ContentScriptContext('dynamic');
      await createShadowRootUi(ctx, {
        name: 'benchmark-ui',
        position: 'inline',
        css,
        onMount() {},
      });
      ctx.abort();
    }),
  );
  for (const name of [
    'static CSS transformed during build',
    'dynamic CSS transformed at runtime',
  ] as const) {
    console.log(
      `${name}: ${results.get(name).latency.p50.toFixed(3)} ms median`,
    );
  }
});
