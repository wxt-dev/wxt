export default defineContentScript({
  matches: ['*://*/*'],
  world: 'MAIN',

  main() {
    console.log(`[WXT]: Hello from ${location.hostname}!`);
  },
});
