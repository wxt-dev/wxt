import { vi } from 'bun:test';

import { fakeBrowser } from '@webext-core/fake-browser';

globalThis.__ENTRYPOINT__ = 'test';
vi.stubGlobal('chrome', fakeBrowser);
vi.stubGlobal('browser', fakeBrowser);
