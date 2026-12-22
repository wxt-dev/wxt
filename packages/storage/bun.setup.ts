import { vi } from 'bun:test';

import { fakeBrowser } from '@webext-core/fake-browser';

vi.stubGlobal('chrome', fakeBrowser);
