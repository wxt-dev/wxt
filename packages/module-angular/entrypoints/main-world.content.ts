import { createApplication } from '@angular/platform-browser';

import { App } from '@/components/app';

// Runs in the page's own JavaScript context, where there's no content script
// context or extension APIs, so the app is added to the page directly.
export default defineContentScript({
  matches: ['https://example.com/*'],
  world: 'MAIN',

  async main() {
    const app = await createApplication();
    const host = document.createElement('app-root');
    host.setAttribute('where', 'main world content script');
    document.body.prepend(host);
    app.bootstrap(App, host);
  },
});
