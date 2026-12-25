import { describe, expect, it } from 'vitest';

import { defineConfig } from '../define-config';

describe('defineConfig', () => {
  it('accepts manifest objects, functions, and promises', () => {
    const manifest = { permissions: ['storage'], custom_property: true };
    const config = defineConfig({ manifest });
    expect(config.manifest).toBe(manifest);

    defineConfig({ manifest: ({ browser }) => ({ name: browser }) });
    defineConfig({ manifest: async () => manifest });
    defineConfig({ manifest: Promise.resolve(manifest) });
  });

  it('type checks manifest fields in every supported form', () => {
    // @ts-expect-error: permissions must be an array
    defineConfig({ manifest: { permissions: 5 } });
    // @ts-expect-error: permissions must be an array
    defineConfig({ manifest: () => ({ permissions: 5 }) });
    // @ts-expect-error: permissions must be an array
    defineConfig({ manifest: async () => ({ permissions: 5 }) });
    // @ts-expect-error: permissions must be an array
    defineConfig({ manifest: Promise.resolve({ permissions: 5 }) });
  });
});
