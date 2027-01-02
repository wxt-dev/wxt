export default defineContentScript({
  matches: ['*://*.example.com/*'],

  async main() {
    console.log(getAppConfig());
    console.log('[WXT]: Injecting...');
    await injectScript('/unlisted.js', {
      keepInDom: true,
    });
    console.log('[WXT]: After injection');
  },
});
