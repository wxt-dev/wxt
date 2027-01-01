// oxlint-disable-next-line typescript/triple-slash-reference -- Include WXT's ambient types in the root TypeScript project.
/// <reference path="../../packages/wxt/src/internal/@types/modules.d.ts" />
import { execFileSync } from 'node:child_process';
import { cpus } from 'node:os';

import { parse } from '../../packages/wxt/src/internal-utils/css-ast';
import { cssPropertyNamespace } from '../../packages/wxt/src/internal-utils/css-property-namespace';
import {
  collectCssProperties,
  scopeCssProperties,
  scopeCssStylesheets,
} from '../../packages/wxt/src/internal-utils/scope-css-properties';
import { splitShadowRootCss } from '../../packages/wxt/src/utils/split-shadow-root-css';

// Fetch the PR commits before running this benchmark:
// git fetch origin 9dfd2448efc10790a3d66c2023ccd4ca6d595dfb 86c406ac7d94a5b42d83238059c196df227c5968
// bun run scripts/benchmarks/issue-1955.ts
const pr2005Ref = '9dfd2448efc10790a3d66c2023ccd4ca6d595dfb';
const pr2446Ref = '86c406ac7d94a5b42d83238059c196df227c5968';
function source(ref: string, file: string) {
  return execFileSync('git', ['show', `${ref}:${file}`], { encoding: 'utf8' });
}

async function load(text: string) {
  const js = new Bun.Transpiler({ loader: 'ts' }).transformSync(text);
  return import(
    `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`
  );
}

const root = 'packages/wxt/src/utils/';
const originalBench = source(
  pr2005Ref,
  `${root}__tests__/rename-css-custom-properties.bench.ts`,
);
const start =
  originalBench.indexOf('const TAILWIND_CSS = `') +
  'const TAILWIND_CSS = '.length;
const end = originalBench.indexOf('`;', start + 1);
const literal = originalBench.slice(start, end + 1);
if (
  !literal.startsWith('`') ||
  !literal.endsWith('`') ||
  literal.includes('${')
)
  throw Error('Could not safely read the PR Tailwind fixture.');
const tailwindCss: string = Function(`return ${literal}`)();

const pr2005 = await load(
  source(pr2005Ref, `${root}rename-css-custom-properties.ts`),
);
const pr2446 = await load(
  source(pr2446Ref, `${root}split-shadow-root-css.ts`) +
    '\nexport { scopeRegisteredProperties };',
);

const namespace = cssPropertyNamespace('a'.repeat(32));
const cases: Record<string, (css: string) => string> = {
  baseline: (css) => css,
  'PR #2005': (css) =>
    pr2005.renameCssCustomProperties(css, {
      fromPrefix: '--tw-',
      toPrefix: `--${namespace}-tw-`,
    }),
  'PR #2446': (css) => pr2446.scopeRegisteredProperties(css, namespace),
  'AST dynamic': (css) => scopeCssProperties(css, namespace).css,
};

function buildCss(css: string, marker: string) {
  const documentCss = splitShadowRootCss(css).documentCss;
  const names = collectCssProperties(documentCss);
  return scopeCssStylesheets([css], marker, names, false).stylesheets[0];
}

console.log(`Bun ${Bun.version}; ${process.platform}; ${cpus()[0]?.model}`);
console.log(
  'Tailwind v4 fixture from PR #2005; all variants use the current splitter.',
);
console.log(
  'Median of five batches; runtime times include splitting, not DOM setup.',
);
for (const [copies, iterations] of [
  [1, 200],
  [4, 50],
  [16, 12],
] as const) {
  const css = tailwindCss.repeat(copies);
  console.log(`\nInput: ${Buffer.byteLength(css)} bytes`);
  const marker = 'wxt-extension-id-placeholder';
  const built = buildCss(css, marker);
  const allCases: Record<string, (css: string) => string> = {
    ...cases,
    'AST static runtime': () => built.replaceAll(marker, namespace),
  };
  for (const [name, transform] of Object.entries(allCases)) {
    const run = () => splitShadowRootCss(transform(css));
    for (let i = 0; i < 5; i++) run();
    const samples: number[] = [];
    for (let batch = 0; batch < 5; batch++) {
      const start = performance.now();
      for (let i = 0; i < iterations; i++) run();
      samples.push((performance.now() - start) / iterations);
    }
    samples.sort((a, b) => a - b);
    const output = run();
    const bytes = Buffer.byteLength(output.documentCss + output.shadowCss);
    console.log(`${name}: ${samples[2].toFixed(3)} ms/op, ${bytes} bytes`);
  }
  const buildTimes: number[] = [];
  for (let batch = 0; batch < 5; batch++) {
    const start = performance.now();
    for (let i = 0; i < iterations; i++) buildCss(css, marker);
    buildTimes.push((performance.now() - start) / iterations);
  }
  buildTimes.sort((a, b) => a - b);
  console.log(`AST build transform: ${buildTimes[2].toFixed(3)} ms/op`);
  const parseTimes: number[] = [];
  for (let batch = 0; batch < 5; batch++) {
    const start = performance.now();
    for (let i = 0; i < iterations; i++)
      parse(css, { positions: true, parseCustomProperty: true });
    parseTimes.push((performance.now() - start) / iterations);
  }
  parseTimes.sort((a, b) => a - b);
  console.log(`AST parsing alone: ${parseTimes[2].toFixed(3)} ms/op`);
}
