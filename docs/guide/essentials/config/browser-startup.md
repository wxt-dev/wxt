---
outline: deep
---

# Browser Startup

During development, WXT will use any of the below packages to automatically open a browser with your extension installed.

- [`web-ext` by Mozilla](https://www.npmjs.com/package/web-ext)

Just install the dependency you want WXT to use to open the browser.

## `web-ext` Usage

> See the [API Reference](/api/reference/wxt/interfaces/WebExtConfig) for a full list of config.

### Config Files

You can configure browser startup in these places:

1. `<rootDir>/web-ext.config.ts`: Ignored from version control, this file lets you configure your own options for a specific project without affecting other developers

   ```ts [web-ext.config.ts]
   import { defineWebExtConfig } from 'wxt';

   export default defineWebExtConfig({
     // ...
   });
   ```

2. `<rootDir>/wxt.config.ts`: Via the [`webExt` config](/api/reference/wxt/interfaces/InlineConfig#webext), included in version control

3. `~/.webextrc`: A global RC file (key=value format) that provides default options for all WXT projects on your computer. This file is loaded with higher priority than the `webExt` option in `wxt.config.ts` for overlapping keys.

   ```text
   # ~/.webextrc
   disabled=true
   ```

   When `XDG_CONFIG_HOME` is set, WXT looks for the global file only at `$XDG_CONFIG_HOME/.webextrc`.

Note: `$HOME/web-ext.config.ts` is not loaded by WXT.

### Recipes

#### Set Browser Binaries

To set or customize the browser opened during development:

```ts [web-ext.config.ts]
import { defineWebExtConfig } from 'wxt';

export default defineWebExtConfig({
  binaries: {
    chrome: '/path/to/chrome-beta', // Use Chrome Beta instead of regular Chrome
    firefox: 'firefoxdeveloperedition', // Use Firefox Developer Edition instead of regular Firefox
    edge: '/path/to/edge', // Open MS Edge when running "wxt -b edge"
  },
});
```

```ts [wxt.config.ts]
export default defineConfig({
  webExt: {
    binaries: {
      chrome: '/path/to/chrome-beta', // Use Chrome Beta instead of regular Chrome
      firefox: 'firefoxdeveloperedition', // Use Firefox Developer Edition instead of regular Firefox
      edge: '/path/to/edge', // Open MS Edge when running "wxt -b edge"
    },
  },
});
```

By default, WXT will try to automatically discover where Chrome/Firefox are installed. However, if you have chrome installed in a non-standard location, you need to set it manually as shown above.

#### Persist Data

By default, to keep from modifying your browser's existing profiles, `web-ext` creates a brand new profile every time you run the `dev` script.

##### Chromium

Choose the configuration for your operating system.

:::code-group

```ts [Mac/Linux]
import { defineWebExtConfig } from 'wxt';

export default defineWebExtConfig({
  chromiumArgs: ['--user-data-dir=./.wxt/chrome-data'],
});
```

```ts [Windows]
import { resolve } from 'node:path';

import { defineWebExtConfig } from 'wxt';

export default defineWebExtConfig({
  // On Windows, the path must be absolute
  chromiumProfile: resolve('.wxt/chrome-data'),
  keepProfileChanges: true,
});
```

:::

Now, next time you run the `dev` script, a persistent profile will be created in `.wxt/chrome-data/{profile-name}`. With a persistent profile, you can install devtools extensions to help with development, allow the browser to remember logins, etc, without worrying about the profile being reset the next time you run the `dev` script.

:::tip
You can use any directory you'd like for `--user-data-dir`, the examples above create a persistent profile for each WXT project. To create a profile for all WXT projects, you can put the `chrome-data` directory inside your user's home directory.
:::

##### Firefox Desktop

Create a dedicated profile directory such as `.wxt/firefox-data` before starting WXT. Set `firefoxProfile` to that directory's absolute path and enable `keepProfileChanges` to reuse it across runs.

```ts [web-ext.config.ts]
import { resolve } from 'node:path';

import { defineWebExtConfig } from 'wxt';

export default defineWebExtConfig({
  firefoxProfile: resolve('.wxt/firefox-data'),
  keepProfileChanges: true,
});
```

Run `wxt -b firefox` to launch Firefox with this profile. If you omit `keepProfileChanges`, `web-ext` copies the profile to a temporary directory for each run.

#### Firefox for Android

Run the Firefox build on a connected Android device or emulator:

```sh
wxt -b firefox-android
```

Requirements:

- [`web-ext`](https://www.npmjs.com/package/web-ext) installed in the project
- [`adb`](https://developer.android.com/tools/adb) on your `PATH` (or set `adbBin`)
- Firefox for Android installed on the device

`-b firefox-android` still builds for `firefox` (`import.meta.env.BROWSER` is `"firefox"`), forces MV3, and opens the extension with web-ext's Android target. The dev server binds to `127.0.0.1` and WXT runs `adb reverse` so HMR and other `localhost` URLs work on the device.

When exactly one device is connected, WXT uses it automatically. With multiple devices, set `adbDevice`. Firefox for Android defaults to `org.mozilla.firefox`, override `firefoxApk` for Nightly or another package:

```ts [web-ext.config.ts]
import { defineWebExtConfig } from 'wxt';

export default defineWebExtConfig({
  adbDevice: 'emulator-5554',
  // firefoxApk: 'org.mozilla.fenix', // Nightly
  // adbBin: '/path/to/adb',
});
```

#### Disable Opening Browser

If you don't want to uninstall `web-ext`, like to test in your normal profile, you can do so via `disabled: true`:

```ts [web-ext.config.ts]
import { defineWebExtConfig } from 'wxt';

export default defineWebExtConfig({
  disabled: true,
});
```

:::tip

When running the dev server with `disabled: true`, restarting it will disconnect the HMR WebSocket, requiring an extension reload to resume HMR.

Press **`Alt + R`** (**`Option + R`** on Mac) on any page to quickly reload the extension without opening the extension management page.

:::

### Enabling Chrome Features

Some APIs are disabled in Chrome during development because of the default flags `web-ext` uses to launch Chrome, like the [Prompt API](https://developer.chrome.com/docs/ai/prompt-api).

If your extension depends on new features or services, you can enable them via `chromiumArgs`:

```ts
import { defineWebExtConfig } from 'wxt';

export default defineWebExtConfig({
  chromiumArgs: [
    // For example, this flag enables the Prompt API
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
  ],
});
```

There is no comprehensive list of what feature flags enable what APIs and services.

Alternatively, if you can't find a flag that enables a feature you're looking for, [disable the opening the browser during development](#disable-opening-browser) and use your regular chrome profile for development.

### WSL

On Windows, WXT can open a browser when you run it inside WSL, as long as the browser is installed inside WSL too and WSL can show GUI apps. Windows 11 does this out of the box with WSLg, see [Run Linux GUI apps on WSL](https://learn.microsoft.com/windows/wsl/tutorials/gui-apps). WXT checks for a display through the `DISPLAY` or `WAYLAND_DISPLAY` environment variables, so an X server you set up yourself works too.

- **Chrome**: Install it inside WSL. WXT looks for `google-chrome-stable`, `google-chrome`, `chromium-browser`, and `chromium` on your `PATH`, or [set the binary](#set-browser-binaries) yourself. A browser installed on Windows, like `/mnt/c/.../chrome.exe`, can't be opened from WSL.
- **Firefox**: Works with a non-Snap install. Ubuntu, the default WSL distro, installs Firefox and Chromium as Snaps, which can't read the temporary profile in `/tmp`. Either [install Firefox without Snap](https://support.mozilla.org/kb/install-firefox-linux) and [set the binary](#set-browser-binaries), or set `TMPDIR` to a directory inside your home directory.

To [persist data](#persist-data) with Chrome in WSL, use `--user-data-dir`, or set `chromiumProfile` together with `keepProfileChanges: true`. A `chromiumProfile` without `keepProfileChanges` is ignored.

If WXT can't open a browser, it logs why. Load the output directory as an unpacked extension manually instead.
