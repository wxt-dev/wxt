import { resolve } from 'node:path';

import { parseHTML } from 'linkedom';
import { describe, expect, it } from 'vitest';

import { normalizePath } from '../../../../../internal-utils/path-utils';
import {
  fakeDevServer,
  fakeResolvedConfig,
} from '../../../../../internal-utils/testing/fake-objects';
import { pointToDevServer } from '../dev-html-prerender';

describe('Dev HTML Prerender Plugin', () => {
  describe('pointToDevServer', () => {
    it.each([
      // File paths should be resolved
      ['style.css', 'http://localhost:5173/entrypoints/popup/style.css'],
      ['./style.css', 'http://localhost:5173/entrypoints/popup/style.css'],
      ['../style.css', 'http://localhost:5173/entrypoints/style.css'],
      ['~/assets/style.css', 'http://localhost:5173/assets/style.css'],
      ['~~/assets/style.css', 'http://localhost:5173/assets/style.css'],
      ['@/assets/style.css', 'http://localhost:5173/assets/style.css'],
      ['@@/assets/style.css', 'http://localhost:5173/assets/style.css'],
      ['~local/style.css', 'http://localhost:5173/style.css'],
      ['~absolute/style.css', 'http://localhost:5173/assets/style.css'],
      ['~file', 'http://localhost:5173/example.css'],
      [
        '~file?revision=1#dark',
        'http://localhost:5173/example.css?revision=1#dark',
      ],
      ['~file#dark', 'http://localhost:5173/example.css#dark'],
      // Paths outside the project root are loaded with the `/@fs/` base path
      [
        '~outside/test.css',
        `http://localhost:5173/@fs${
          process.platform === 'win32'
            ? '/' + normalizePath(resolve('/some/non-root/test.css')) // "/D:/some/non-root/test.css"
            : '/some/non-root/test.css'
        }`,
      ],
      // URLs should not be changed
      ['https://example.com/style.css', 'https://example.com/style.css'],
    ])('should transform "%s" into "%s"', (input, expected) => {
      const { document } = parseHTML('<html></html>');
      const root = '/some/root';
      const config = fakeResolvedConfig({
        root,
        alias: {
          // Shorter aliases first, so prefix-only matching would pick them
          '~': root,
          '~~': root,
          '@': root,
          '@@': root,
          '~local': '.',
          '~absolute': `${root}/assets`,
          '~file': `${root}/example.css`,
          '~outside': `${root}/../non-root`,
        },
      });
      const server = fakeDevServer({
        host: 'localhost',
        port: 5173,
        origin: 'http://localhost:5173',
      });
      const id = root + '/entrypoints/popup/index.html';

      document.head.innerHTML = `<link rel="stylesheet" href="${input}" />`;
      pointToDevServer(config, server, id, document, 'link', 'href');

      const actual = document.querySelector('link')!;
      expect(actual.getAttribute('href')).toBe(expected);
    });
  });
});
