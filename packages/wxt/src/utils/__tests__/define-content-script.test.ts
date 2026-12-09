import { describe, expect, it, vi } from 'vite-plus/test';

import type { ContentScriptDefinition } from '../../types';
import { defineContentScript } from '../define-content-script';

describe('defineContentScript', () => {
  it('should return the object passed in', () => {
    const definition: ContentScriptDefinition = {
      matches: [],
      include: [''],
      main: vi.fn(),
    };

    const actual = defineContentScript(definition);

    expect(actual).toEqual(definition);
  });
});
