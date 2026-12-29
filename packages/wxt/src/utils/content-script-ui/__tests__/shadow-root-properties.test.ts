/** @vitest-environment happy-dom */
import { expect, it, vi } from 'vitest';

import { ContentScriptContext } from '../../content-script-context';
import { createShadowRootUi } from '../shadow-root';

const env = vi.hoisted(() => ({ hasBrowser: true, id: 'test-extension-id' }));
vi.mock('wxt/browser', () => ({
  get browser() {
    return env.hasBrowser ? { runtime: { id: env.id } } : undefined;
  },
}));

it('preserves a shadow UI with JS-driven registered properties and inline CSS', async () => {
  const ctx = new ContentScriptContext('test');
  const ui = await createShadowRootUi(ctx, {
    name: 'progress-ui',
    position: 'inline',
    css: `
      @property --progress { syntax: "<length>"; inherits: false; initial-value: 0px; }
      @property --x { syntax: "*"; inherits: true; }
      .badge--progress::before {
        content: "--progress";
        background-image: url(icon--progress.svg);
        color: var(--progress-muted);
      }
      .meter { width: var(--progress, 0px); }
    `,
    onMount(container) {
      container.className = 'meter';
      container.style.setProperty('--progress', '42px');
    },
  });

  ui.mount();
  try {
    const css = ui.shadow.querySelector('style')!.textContent;
    expect.soft(css).toContain('.badge--progress::before');
    expect.soft(css).toContain('content: "--progress"');
    expect.soft(css).toContain('url(icon--progress.svg)');
    expect.soft(css).toContain('var(--progress-muted)');
    expect.soft(getComputedStyle(ui.uiContainer).width).toBe('42px');

    const style = document.querySelector(
      'style[wxt-shadow-root-document-styles]',
    );
    expect.soft(style!.textContent).not.toContain(env.id);
  } finally {
    ui.remove();
  }

  // Inline CSS can also be used where extension APIs are unavailable.
  env.hasBrowser = false;
  try {
    await expect(
      createShadowRootUi(ctx, {
        name: 'inline-ui',
        position: 'inline',
        css: '.meter { width: 42px; }',
        onMount() {},
      }),
    ).resolves.toBeDefined();
  } finally {
    env.hasBrowser = true;
  }
});
