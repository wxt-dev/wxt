# WXT Demo

The demo includes examples of the [entrypoint types](https://wxt.dev/guide/essentials/entrypoints.html#entrypoint-types). The existing `injected.content/index.css`, `iframe-src/index.html`, and `unlisted.ts` demonstrate unlisted CSS, pages, and scripts respectively.

Chrome allows an extension to override only one browser page. The demo defaults to the new tab page; select another override when starting or building the demo:

```sh
WXT_DEMO_OVERRIDE=bookmarks bun run dev
WXT_DEMO_OVERRIDE=history bun run dev
```

Firefox only supports the new tab override; the bookmarks and history pages are still built but are not registered there.

Open your browser's developer tools and select the **WXT Demo** tab to see the DevTools panel.
