import { defineConfig } from 'wxt';

// Playground for testing the module. The module itself is loaded from
// `modules/angular.ts`.
export default defineConfig({
  angular: {
    vite: {
      tsconfig: 'tsconfig.playground.json',
    },
  },
  webExt: {
    startUrls: ['https://example.com'],
  },
});
