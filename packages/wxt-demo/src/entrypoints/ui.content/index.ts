import 'uno.css';
import './style.css';
import { getShadowRootCssPropertyName } from 'wxt/utils/content-script-ui/shadow-root';

import manualStyle from './manual-style.css?inline';

export default defineContentScript({
  matches: ['https://example.com/*'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    const style = document.createElement('style');
    style.textContent = manualStyle;
    document.head.append(style);

    const pageExample = document.createElement('div');
    pageExample.className = 'wxt-page-example';
    pageExample.textContent = 'Page: --wxt-color is a length (24px)';
    document.querySelector('p')?.before(pageExample);
    ctx.onInvalidated(() => {
      pageExample.remove();
      style.remove();
    });

    const ui = await createShadowRootUi(ctx, {
      name: 'demo-ui',
      position: 'inline',
      append: 'before',
      anchor: 'p',
      onMount: (container) => {
        const app = document.createElement('div');
        app.classList.add('m-4', 'text-red-500');
        app.textContent = i18n.t('prompt_for_name');
        const description = document.createElement('div');
        description.textContent = `Shadow UI: --wxt-color is a color (blue), scoped as ${getShadowRootCssPropertyName('--wxt-color')}`;
        container.append(app, description);
      },
    });
    ui.mount();

    setTimeout(ui.remove, 5000);
  },
});
