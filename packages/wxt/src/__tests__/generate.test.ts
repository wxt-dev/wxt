import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { generate, GENERATE_ENTRYPOINT_TYPES } from '../generate';

describe('generate', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'wxt-generate-'));
    await writeFile(path.join(root, 'tsconfig.json'), '{}');
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const read = (...file: string[]) =>
    readFile(path.join(root, 'entrypoints', ...file), 'utf-8');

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

  it('should create an html page and its script for a popup', async () => {
    await generate({ type: 'popup' }, { root });

    expect(await read('popup', 'index.html')).toContain(
      '<script type="module" src="./main.ts"></script>',
    );
    expect(await read('popup', 'main.ts')).toContain('#app');
  });

  it('should write javascript files when the project has no tsconfig', async () => {
    await rm(path.join(root, 'tsconfig.json'));

    await generate({ type: 'options' }, { root });

    expect(await read('options', 'index.html')).toContain('./main.js');
    expect(await read('options', 'main.js')).not.toContain('HTMLDivElement');
  });

  it('should create an unlisted script from its name', async () => {
    await generate({ type: 'unlisted-script', name: 'injected' }, { root });

    expect(await read('injected.ts')).toContain('defineUnlistedScript');
  });

  it('should create an unlisted page in a folder named after it', async () => {
    await generate({ type: 'unlisted-page', name: 'welcome' }, { root });

    expect(await read('welcome', 'index.html')).toContain('<title>');
  });

  it.each(
    GENERATE_ENTRYPOINT_TYPES.filter(
      (type) => type !== 'unlisted-script' && type !== 'unlisted-page',
    ),
  )('should create a %s entrypoint without a name', async (type) => {
    const created = await generate({ type }, { root });

    expect(created.length).toBeGreaterThan(0);
  });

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

  it.each(['../evil', 'a/b', 'a\\b', '.hidden'])(
    'should reject the name "%s"',
    async (name) => {
      await expect(
        generate({ type: 'content-script', name }, { root }),
      ).rejects.toThrow('Invalid name');
    },
  );

  it('should not overwrite an existing entrypoint', async () => {
    await mkdir(path.join(root, 'entrypoints'), { recursive: true });
    await writeFile(path.join(root, 'entrypoints', 'background.ts'), 'mine');

    await expect(generate({ type: 'background' }, { root })).rejects.toThrow(
      'already exists',
    );
    expect(await read('background.ts')).toBe('mine');
  });

  it('should not write anything when one of several files already exists', async () => {
    await mkdir(path.join(root, 'entrypoints', 'popup'), { recursive: true });
    await writeFile(path.join(root, 'entrypoints', 'popup', 'main.ts'), 'mine');

    await expect(generate({ type: 'popup' }, { root })).rejects.toThrow(
      'already exists',
    );
    await expect(read('popup', 'index.html')).rejects.toThrow();
  });
});
