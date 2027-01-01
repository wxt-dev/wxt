import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  generate,
  GENERATE_ENTRYPOINT_TYPES,
  getGenerateFormats,
  removeEntrypoints,
} from '../generate';

describe('generate', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'wxt-generate-'));
    await writeFile(path.join(root, 'tsconfig.json'), '{}');
    await mkdir(path.join(root, 'entrypoints'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const entrypoint = (...file: string[]) =>
    path.join(root, 'entrypoints', ...file);
  const read = (...file: string[]) => readFile(entrypoint(...file), 'utf-8');
  const exists = (...file: string[]) =>
    readdir(path.dirname(entrypoint(...file))).then((entries) =>
      entries.includes(path.basename(entrypoint(...file))),
    );

  describe('scripts', () => {
    it('should create a background entrypoint', async () => {
      const created = await generate({ type: 'background' }, { root });

      expect(created).toEqual([path.join('entrypoints', 'background.ts')]);
      expect(await read('background.ts')).toContain('defineBackground');
    });

    it('should name a content script after the given name', async () => {
      await generate({ type: 'content-script', name: 'github' }, { root });

      expect(await read('github.content.ts')).toContain('defineContentScript');
    });

    it('should use content.ts when a content script has no name', async () => {
      await generate({ type: 'content-script' }, { root });

      expect(await read('content.ts')).toContain('defineContentScript');
    });

    it('should create a content script folder for tsx', async () => {
      const created = await generate(
        { type: 'content-script', name: 'github', format: 'tsx' },
        { root },
      );

      expect(created).toEqual([
        path.join('entrypoints', 'github.content', 'index.tsx'),
        path.join('entrypoints', 'github.content', 'App.tsx'),
      ]);
      expect(await read('github.content', 'index.tsx')).toContain(
        'createIntegratedUi',
      );
    });

    it('should create an unlisted script from its name', async () => {
      await generate({ type: 'unlisted-script', name: 'injected' }, { root });

      expect(await read('injected.ts')).toContain('defineUnlistedScript');
    });
  });

  describe('pages', () => {
    it('should create a single html file by default', async () => {
      const created = await generate({ type: 'popup' }, { root });

      expect(created).toEqual([path.join('entrypoints', 'popup.html')]);
      expect(await read('popup.html')).toContain('<title>Popup</title>');
    });

    it('should create a folder with a script for ts', async () => {
      const created = await generate({ type: 'popup', format: 'ts' }, { root });

      expect(created).toEqual([
        path.join('entrypoints', 'popup', 'index.html'),
        path.join('entrypoints', 'popup', 'main.ts'),
      ]);
      expect(await read('popup', 'index.html')).toContain(
        '<script type="module" src="./main.ts"></script>',
      );
    });

    it('should create a folder with a react app for tsx', async () => {
      const created = await generate(
        { type: 'popup', format: 'tsx' },
        { root },
      );

      expect(created).toEqual([
        path.join('entrypoints', 'popup', 'index.html'),
        path.join('entrypoints', 'popup', 'main.tsx'),
        path.join('entrypoints', 'popup', 'App.tsx'),
        path.join('entrypoints', 'popup', 'style.css'),
      ]);
      expect(await read('popup', 'index.html')).toContain('./main.tsx');
      expect(await read('popup', 'main.tsx')).toContain("from './App.tsx'");
    });

    it('should name an unlisted page after the given name', async () => {
      await generate({ type: 'unlisted-page', name: 'welcome' }, { root });

      expect(await read('welcome.html')).toContain('<title>');
    });
  });

  it.each(
    GENERATE_ENTRYPOINT_TYPES.filter(
      (type) => type !== 'unlisted-script' && type !== 'unlisted-page',
    ),
  )('should create a %s entrypoint without a name', async (type) => {
    const created = await generate({ type }, { root });

    expect(created.length).toBeGreaterThan(0);
  });

  describe('formats', () => {
    it('should offer typescript formats to projects with a tsconfig', () => {
      expect(getGenerateFormats('popup', true)).toEqual(['html', 'ts', 'tsx']);
      expect(getGenerateFormats('content-script', true)).toEqual(['ts', 'tsx']);
      expect(getGenerateFormats('background', true)).toEqual(['ts']);
    });

    it('should offer javascript formats to projects without a tsconfig', () => {
      expect(getGenerateFormats('popup', false)).toEqual(['html', 'js', 'jsx']);
      expect(getGenerateFormats('content-script', false)).toEqual([
        'js',
        'jsx',
      ]);
      expect(getGenerateFormats('background', false)).toEqual(['js']);
    });

    it('should write javascript when the project has no tsconfig', async () => {
      await rm(path.join(root, 'tsconfig.json'));

      await generate({ type: 'background' }, { root });
      await generate({ type: 'options', format: 'jsx' }, { root });

      expect(await read('background.js')).toContain('defineBackground');
      expect(await read('options', 'main.jsx')).not.toContain(')!');
    });

    it.each(['ts', 'tsx'])(
      'should refuse %s when the project has no tsconfig',
      async (format) => {
        await rm(path.join(root, 'tsconfig.json'));

        await expect(
          generate({ type: 'popup', format }, { root }),
        ).rejects.toThrow('needs a tsconfig.json');
        await expect(read('popup', 'index.html')).rejects.toThrow();
      },
    );

    it('should refuse a format the entrypoint cannot be written in', async () => {
      await expect(
        generate({ type: 'background', format: 'html' }, { root }),
      ).rejects.toThrow('Available formats: ts');
    });
  });

  describe('existing entrypoints', () => {
    it.each([
      ['popup.html', 'tsx'],
      ['popup/index.html', 'html'],
      ['popup/index.tsx', 'html'],
      ['popup.ts', 'ts'],
    ])(
      'should not create a popup as %2$s when %1$s exists',
      async (existing, format) => {
        await mkdir(path.dirname(entrypoint(existing)), { recursive: true });
        await writeFile(entrypoint(existing), 'mine');

        await expect(
          generate({ type: 'popup', format }, { root }),
        ).rejects.toThrow('The "popup" entrypoint already exists');
        expect(await read(existing)).toBe('mine');
      },
    );

    it('should not create a named content script twice', async () => {
      await generate({ type: 'content-script', name: 'github' }, { root });

      await expect(
        generate(
          { type: 'content-script', name: 'github', format: 'tsx' },
          { root },
        ),
      ).rejects.toThrow('already exists');
    });

    it('should leave other entrypoints alone', async () => {
      await writeFile(entrypoint('popup.html'), 'mine');

      await generate({ type: 'options' }, { root });

      expect(await read('options.html')).toContain('<title>Options</title>');
    });
  });

  describe('arguments', () => {
    it('should reject a type it does not know', async () => {
      await expect(generate({ type: 'banana' }, { root })).rejects.toThrow(
        'Unknown entrypoint type "banana"',
      );
    });

    it.each(['unlisted-script', 'unlisted-page'])(
      'should require a name for %s',
      async (type) => {
        await expect(generate({ type }, { root })).rejects.toThrow(
          'A name is required',
        );
      },
    );

    it.each(['../evil', 'a/b', 'a\\b', '.hidden', 'a.b'])(
      'should reject the name "%s"',
      async (name) => {
        await expect(
          generate({ type: 'content-script', name }, { root }),
        ).rejects.toThrow('Invalid name');
      },
    );
  });

  describe('removeEntrypoints', () => {
    it('should delete entrypoints in any form', async () => {
      await generate({ type: 'popup', format: 'tsx' }, { root });
      await generate({ type: 'content-script', name: 'github' }, { root });
      await generate({ type: 'background' }, { root });

      const deleted = await removeEntrypoints(
        { names: ['popup', 'github'] },
        { root },
      );

      expect(deleted).toEqual([
        path.join('entrypoints', 'popup'),
        path.join('entrypoints', 'github.content.ts'),
      ]);
      expect(await exists('popup')).toBe(false);
      expect(await exists('github.content.ts')).toBe(false);
      expect(await exists('background.ts')).toBe(true);
    });

    it('should delete nothing when a name is not found', async () => {
      await generate({ type: 'popup' }, { root });

      await expect(
        removeEntrypoints({ names: ['popup', 'options'] }, { root }),
      ).rejects.toThrow('No "options" entrypoint');
      expect(await exists('popup.html')).toBe(true);
    });
  });
});
