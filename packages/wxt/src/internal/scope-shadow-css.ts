import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { toArray } from '../internal-utils/array-utils';
import { CSS_SCOPE_HEADER } from '../internal-utils/css-property-namespace';
import {
  collectCssProperties,
  scopeCssStylesheets,
} from '../internal-utils/scope-css-properties';
import type { BuildStepOutput, OutputAsset } from '../types';
import { splitShadowRootCss } from '../utils/split-shadow-root-css';

const originalCss = new WeakMap<
  OutputAsset,
  { input: string; output: string }
>();

export async function scopeShadowCss(
  steps: BuildStepOutput[],
  outDir: string,
): Promise<void> {
  const assets = new Map<string, OutputAsset>();

  for (const step of steps) {
    const uiCssFiles = new Set(
      toArray(step.entrypoints)
        .filter(
          (entry) =>
            entry.type === 'content-script' &&
            entry.options.cssInjectionMode === 'ui',
        )
        .map((entry) => `content-scripts/${entry.name}.css`),
    );

    for (const chunk of step.chunks) {
      if (chunk.type === 'asset' && uiCssFiles.has(chunk.fileName)) {
        assets.set(chunk.fileName, chunk);
      }
    }
  }

  const entries = Array.from(assets.values());
  const files = await Promise.all(
    entries.map(async (asset) => {
      const current = await readFile(resolve(outDir, asset.fileName), 'utf8');
      const cached = originalCss.get(asset);

      return {
        current,
        input: cached?.output === current ? cached.input : current,
      };
    }),
  );
  const input = files.map((file) => file.input);
  const registered = new Set<string>();

  for (const css of input) {
    const { documentCss } = splitShadowRootCss(css);
    if (!documentCss) continue;
    for (const name of collectCssProperties(documentCss)) registered.add(name);
  }

  let marker = 'wxt-extension-id-placeholder';

  while (input.some((css) => css.includes(marker))) marker += 'x';

  const needsInspection =
    registered.size > 0 ||
    input.some((css) => css.includes('--wxt-') || css.includes('\\'));
  const result = needsInspection
    ? scopeCssStylesheets(input, marker, registered, false)
    : undefined;
  const candidates = new Set(result?.candidates.flatMap((names) => [...names]));
  const output = result?.stylesheets ?? input;
  const header =
    registered.size || candidates.size
      ? `${CSS_SCOPE_HEADER}${marker}:${Buffer.from(
          JSON.stringify({
            registered: [...registered],
            candidates: [...candidates],
          }),
        ).toString('base64')}*/\n`
      : '';

  await Promise.all(
    entries.map(async (asset, index) => {
      const css = header + output[index];
      if (css !== files[index].current) {
        await writeFile(resolve(outDir, asset.fileName), css, 'utf8');
      }
      originalCss.set(asset, { input: input[index], output: css });
    }),
  );
}
