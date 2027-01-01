import { resolve } from 'node:path';

import { beforeEach, expect, it, vi } from 'vitest';

import { fakeContentScriptEntrypoint } from '../../internal-utils/testing/fake-objects';
import type { BuildStepOutput } from '../../types';
import { scopeShadowCss } from '../scope-shadow-css';

const files = vi.hoisted(() => new Map<string, string>());
vi.mock('node:fs/promises', () => ({
  async readFile(path: string) {
    const value = files.get(path);
    if (value == null) throw Error(`Missing test file: ${path}`);
    return value;
  },
  async writeFile(path: string, value: string) {
    files.set(path, value);
  },
}));

beforeEach(() => files.clear());

it('preserves original input across rebuilds and recognizes changed assets', async () => {
  const outDir = resolve('output');
  const path = resolve(outDir, 'content-scripts/ui.css');
  const asset = { type: 'asset' as const, fileName: 'content-scripts/ui.css' };
  const step: BuildStepOutput = {
    entrypoints: fakeContentScriptEntrypoint({
      name: 'ui',
      options: { cssInjectionMode: 'ui' },
    }),
    chunks: [asset],
  };
  files.set(path, '@property --x{syntax:"*";inherits:true}.x{color:var(--x)}');
  await scopeShadowCss([step], outDir);
  const first = files.get(path);
  expect(first).toContain('var(--wxt-extension-id-placeholder-x)');

  await scopeShadowCss([step], outDir);
  expect(files.get(path)).toBe(first);

  files.set(path, '@property --y{syntax:"*";inherits:true}.x{color:var(--y)}');
  await scopeShadowCss([step], outDir);
  expect(files.get(path)).toContain('var(--wxt-extension-id-placeholder-y)');
  expect(files.get(path)).not.toContain('placeholder-x');
});

it('leaves CSS unchanged when no properties are registered', async () => {
  const outDir = resolve('output');
  const path = resolve(outDir, 'content-scripts/ui.css');
  const css = '.x{--color:red;color:var(--color)}';

  files.set(path, css);
  await scopeShadowCss(
    [
      {
        entrypoints: fakeContentScriptEntrypoint({
          name: 'ui',
          options: { cssInjectionMode: 'ui' },
        }),
        chunks: [{ type: 'asset', fileName: 'content-scripts/ui.css' }],
      },
    ],
    outDir,
  );
  expect(files.get(path)).toBe(css);
});

it('does not alter separate CSS assets that are not loaded by the UI', async () => {
  const outDir = resolve('output');
  const uiPath = resolve(outDir, 'content-scripts/ui.css');
  const assetPath = resolve(outDir, 'assets/external.css');
  const css = '@property --x{syntax:"*";inherits:true}.x{color:var(--x)}';

  files.set(uiPath, css);
  files.set(assetPath, css);
  await scopeShadowCss(
    [
      {
        entrypoints: fakeContentScriptEntrypoint({
          name: 'ui',
          options: { cssInjectionMode: 'ui' },
        }),
        chunks: [
          { type: 'asset', fileName: 'content-scripts/ui.css' },
          { type: 'asset', fileName: 'assets/external.css' },
        ],
      },
    ],
    outDir,
  );
  expect(files.get(uiPath)).toContain('--wxt-extension-id-placeholder-x');
  expect(files.get(assetPath)).toBe(css);
});

it('records collision candidates across UI assets even without registrations', async () => {
  const outDir = resolve('output');
  const path = resolve(outDir, 'content-scripts/ui.css');
  const css = String.raw`.x{--\77 xt-3-abc-color:red;color:var(--wxt-3-abc-other)}`;
  files.set(path, css);

  await scopeShadowCss(
    [
      {
        entrypoints: fakeContentScriptEntrypoint({
          name: 'ui',
          options: { cssInjectionMode: 'ui' },
        }),
        chunks: [{ type: 'asset', fileName: 'content-scripts/ui.css' }],
      },
    ],
    outDir,
  );

  const output = files.get(path)!;
  const header = output.slice(0, output.indexOf('*/'));
  const metadata = JSON.parse(
    Buffer.from(header.slice(header.lastIndexOf(':') + 1), 'base64').toString(),
  );

  expect(metadata).toEqual({
    registered: [],
    candidates: ['--wxt-3-abc-color', '--wxt-3-abc-other'],
  });
  expect(output).toContain(css);
});
