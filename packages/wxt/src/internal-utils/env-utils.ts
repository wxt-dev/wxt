import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

import dotenvExpand from 'dotenv-expand';

import type { TargetBrowser } from '../types';

/** Returns true when running in a CI environment. */
export function isCI(): boolean {
  return !!process.env.CI && process.env.CI !== 'false';
}

/** Load environment files based on the current mode and browser. */
export function loadEnv(mode: string, browser: TargetBrowser) {
  const envFiles = [
    // List is ordered with general files first, specific ones last, so the more
    // specific files override the more general ones in the loop below.
    `.env`,
    `.env.local`,
    `.env.${mode}`,
    `.env.${mode}.local`,
    `.env.${browser}`,
    `.env.${browser}.local`,
    `.env.${mode}.${browser}`,
    `.env.${mode}.${browser}.local`,
  ];

  const parsed = Object.fromEntries<string>(
    envFiles.flatMap((filePath) => {
      if (!existsSync(filePath)) return [];

      try {
        const content = readFileSync(filePath, 'utf-8');
        const parsedEnv = parseEnv(content);
        return Object.entries(parsedEnv) as [string, string][];
      } catch {
        return [];
      }
    }),
  );

  // Expand against the complete parsed set so references are independent of
  // parseEnv's key order. Existing non-empty process.env values still win.
  const processEnv = { ...parsed };
  for (const [key, value] of Object.entries(process.env)) {
    if (value) processEnv[key] = value;
  }
  dotenvExpand.expand({ parsed, processEnv });
  Object.assign(process.env, parsed);

  return parsed;
}
