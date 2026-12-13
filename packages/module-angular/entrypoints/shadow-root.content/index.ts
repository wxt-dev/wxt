import './style.css';
import { createApplication } from '@angular/platform-browser';

import { App } from '@/components/app';

// Same setup as the Angular example for shadow root UIs in
// docs/guide/essentials/content-scripts.md.
export default defineContentScript({
  matches: ['https://example.com/*'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    const app = await createApplication();

    const ui = await createShadowRootUi(ctx, {
      name: 'angular-shadow-root-ui',
      position: 'inline',
      anchor: 'body',
      append: 'first',
      onMount: (container) => {
        const host = document.createElement('app-root');
        host.setAttribute('where', 'shadow root content script UI');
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
