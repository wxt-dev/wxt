import { defineConfig } from 'wxt';

// Playground for testing the module. The module itself is loaded from
// `modules/angular.ts`.
export default defineConfig({
  angular: {
    vite: {
      tsconfig: 'tsconfig.playground.json',
    },
  },
  manifest: {
    web_accessible_resources: [
      {
        resources: ['iframe-ui.html'],
        matches: ['https://example.com/*'],
      },
    ],
  },
  webExt: {
    startUrls: ['https://example.com'],
  },
});
