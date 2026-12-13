// Mounts the Angular page in `entrypoints/iframe-ui/` in an iframe.
export default defineContentScript({
  matches: ['https://example.com/*'],

  main(ctx) {
    const ui = createIframeUi(ctx, {
      page: '/iframe-ui.html',
      position: 'inline',
      anchor: 'body',
      append: 'first',
      onMount: (wrapper, iframe) => {
        iframe.style.width = '100%';
        iframe.style.height = '160px';
        iframe.style.border = 'none';
      },
    });

    ui.mount();
  },
});
