# `@wxt-dev/module-angular`

Enables the use of [Angular](https://angular.dev/) in your web extension, in HTML pages and content scripts.

This plugin makes a few changes:

1. Adds [`@push-based/vite-plugin-ngp`](https://push-based.github.io/vite-plugin-ngp/) to vite, which compiles components ahead-of-time, type-checks templates, and updates components in place during development (HMR)
2. Points the scripts ngp injects during development, like its type-check error overlay, at the dev server so they load in extension pages

Unlike the other framework modules, it does not add an auto-import preset: Angular templates can only use components and pipes listed in a component's `imports`.

## Usage

```sh
pnpm i @angular/core @angular/common @angular/platform-browser rxjs tslib
pnpm i -D @wxt-dev/module-angular @angular/compiler @angular/compiler-cli
```

> `vite-plugin-ngp` currently requires Angular `22.3.x`, and runs on macOS, Linux and Windows (x64). On Windows arm64, use WSL 2. It type-checks with its own bundled TypeScript 7, so you don't need to install TypeScript yourself. See the [compatibility page](https://push-based.github.io/vite-plugin-ngp/compatibility/) for details.

Then add the module to your config:

```ts
// wxt.config.ts
export default defineConfig({
  // Required
  modules: ['@wxt-dev/module-angular'],

  // Optional: Pass options to the module:
  angular: {
    vite: {
      // ...
    },
  },
});
```

The Angular compiler reads its options from your project's `tsconfig.json`:

```json
{
  "extends": "./.wxt/tsconfig.json",
  "compilerOptions": {
    "experimentalDecorators": true,
    "importHelpers": true
  },
  "angularCompilerOptions": {
    "strictInjectionParameters": true,
    "strictInputAccessModifiers": true,
    "strictTemplates": true
  }
}
```

Finally, bootstrap your app in an HTML entrypoint:

```ts
// entrypoints/popup/main.ts
import { bootstrapApplication } from '@angular/platform-browser';

import { App } from './app';

bootstrapApplication(App).catch((err) => console.error(err));
```

## Options

Everything under `angular.vite` is passed to `ngp()`. See [vite-plugin-ngp's configuration docs](https://push-based.github.io/vite-plugin-ngp/configuration) for all available options.

By default, this module sets `entryOnlyTsconfig: false`, since WXT projects have many entrypoints instead of a single `src/main.ts`. If you use ngp's `polyfills` or `i18n` options, also set `entries` to the entrypoints that should receive them.
