import { describe, it, expect } from 'vitest';

import { TestProject } from '../utils';

describe('Manifest Content', () => {
  it.each([
    { browser: undefined, outDir: 'chrome-mv3', expected: undefined },
    { browser: 'chrome', outDir: 'chrome-mv3', expected: undefined },
    { browser: 'firefox', outDir: 'firefox-mv2', expected: true },
    { browser: 'safari', outDir: 'safari-mv2', expected: false },
  ])(
    'should respect the per-browser entrypoint option with %j',
    async ({ browser, expected, outDir }) => {
      const project = new TestProject();

      project.addFile(
        'entrypoints/background.ts',
        `export default defineBackground({
          persistent: {
            firefox: true,
            safari: false,
          },
          main: () => {},
        })`,
      );
      await project.build({ browser });

      const safariManifest = await project.getOutputManifest(
        `.output/${outDir}/manifest.json`,
      );
      expect(safariManifest.background.persistent).toBe(expected);
    },
  );

  it.each([2, 3] as const)(
    'should generate identical MV%i manifests for ios and safari',
    async (manifestVersion) => {
      const createProject = () => {
        const project = new TestProject();
        project.addFile(
          'entrypoints/options/index.html',
          '<html><body>Options</body></html>',
        );
        project.addFile(
          'entrypoints/content.ts',
          `import './style.css';
          export default defineContentScript({
            matches: ['https://example.com/*'],
            cssInjectionMode: 'ui',
            main: () => {},
          });`,
        );
        project.addFile('entrypoints/style.css', 'body { color: red; }');
        return project;
      };

      const safariProject = createProject();
      await safariProject.build({ browser: 'safari', manifestVersion });
      const safariManifest = await safariProject.getOutputManifest(
        `.output/safari-mv${manifestVersion}/manifest.json`,
      );

      const iosProject = createProject();
      await iosProject.build({ browser: 'ios', manifestVersion });
      const iosManifest = await iosProject.getOutputManifest(
        `.output/ios-mv${manifestVersion}/manifest.json`,
      );

      expect(iosManifest).toEqual(safariManifest);
      expect(iosManifest.options_ui?.open_in_tab).toBeUndefined();
      expect(
        JSON.stringify(iosManifest.web_accessible_resources),
      ).not.toContain('use_dynamic_url');
    },
  );

  it('should generate matching manifests for custom targetBrowserMap entries', async () => {
    const project = new TestProject();
    project.addFile(
      'entrypoints/options/index.html',
      '<html><body>Options</body></html>',
    );
    project.addFile(
      'entrypoints/sidepanel/index.html',
      '<html><body>Panel</body></html>',
    );

    await project.build({
      browser: 'my-firefox',
      targetBrowserMap: { 'my-firefox': 'firefox' },
    });
    const customFf = await project.getOutputManifest(
      '.output/my-firefox-mv2/manifest.json',
    );

    await project.build({ browser: 'firefox' });
    const ff = await project.getOutputManifest(
      '.output/firefox-mv2/manifest.json',
    );

    expect(customFf).toEqual(ff);
    expect(customFf.sidebar_action).toBeDefined();
  });
});
