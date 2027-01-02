import { readFile } from 'node:fs/promises';

import { expect, it } from 'vitest';

import { TestProject } from '../utils';

it('scopes registered properties consistently across content script builds', async () => {
  const project = new TestProject();
  for (const name of ['one', 'two']) {
    project.addFile(
      `entrypoints/${name}.content/index.ts`,
      `import './style.css';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
export default defineContentScript({
  matches: ['*://*/*'],
  cssInjectionMode: 'ui',
  async main(ctx) {
    await createShadowRootUi(ctx, { name: 'test-ui', onMount() {} });
  },
});`,
    );
  }
  project.addFile(
    'entrypoints/one.content/style.css',
    '@property --shared { syntax: "*"; inherits: true; } .one { --shared: red }',
  );
  project.addFile(
    'entrypoints/two.content/style.css',
    '.two { color: var(--shared); --wxt-3-abc-shared: red; content: "--shared" }',
  );
  await project.build();

  const [one, two] = await Promise.all(
    ['one', 'two'].map((name) =>
      readFile(
        project.resolvePath(
          '.output',
          'chrome-mv3',
          'content-scripts',
          `${name}.css`,
        ),
        'utf8',
      ),
    ),
  );
  expect(one).toContain('@property --wxt-extension-id-placeholder-shared');
  expect(one).toContain('--wxt-extension-id-placeholder-shared:red');
  expect(two).toContain('var(--wxt-extension-id-placeholder-shared)');
  expect(two).toContain('"--shared"');

  for (const css of [one, two]) {
    const header = css.slice(0, css.indexOf('*/'));
    const metadata = JSON.parse(
      Buffer.from(
        header.slice(header.lastIndexOf(':') + 1),
        'base64',
      ).toString(),
    );
    expect(metadata.registered).toContain('--shared');
    expect(metadata.candidates).toContain('--wxt-3-abc-shared');
  }
});
