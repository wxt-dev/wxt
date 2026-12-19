import { createApplication } from '@angular/platform-browser';

import { App } from '@/components/app';

// Same setup as the Angular example for integrated UIs in
// docs/guide/essentials/content-scripts.md.
export default defineContentScript({
  matches: ['https://example.com/*'],

  async main(ctx) {
    const app = await createApplication();

    const ui = createIntegratedUi(ctx, {
      position: 'inline',
      anchor: 'body',
      append: 'first',
      onMount: (container) => {
        const host = document.createElement('app-root');
        host.setAttribute('where', 'integrated content script UI');
        container.append(host);
        return app.bootstrap(App, host);
      },
      onRemove: (componentRef) => {
        componentRef?.destroy();
      },
    });

    ui.mount();
  },
});
