/** @module wxt/utils/content-script-ui/iframe */
import { browser } from 'wxt/browser';

import type { ContentScriptContext } from '../content-script-context';
import { applyPosition, createMountFunctions, mountUi } from './shared';
import type { ContentScriptUi, ContentScriptUiOptions } from './types';

/**
 * Create a content script UI using an iframe.
 *
 * @param options - Iframe options. See {@link ContentScriptUiOptions} for
 *   shared positioning, anchoring, `append`, and removal options.
 * @see https://wxt.dev/guide/essentials/content-scripts.html#iframe
 */
export function createIframeUi<TMounted>(
  ctx: ContentScriptContext,
  options: IframeContentScriptUiOptions<TMounted>,
): IframeContentScriptUi<TMounted> {
  const wrapper = document.createElement('div');
  const iframe = document.createElement('iframe');
  // @ts-expect-error: getURL is defined per-project, but not inside the package
  iframe.src = browser.runtime.getURL(options.page);
  wrapper.appendChild(iframe);

  let mounted: TMounted | undefined;
  const mount = () => {
    applyPosition(wrapper, iframe, options);
    options.onBeforeMount?.(wrapper, iframe);
    mountUi(wrapper, options);
    mounted = options.onMount?.(wrapper, iframe);
  };
  const remove = () => {
    options.onRemove?.(mounted);
    wrapper.remove();
    mounted = undefined;
  };

  const mountFunctions = createMountFunctions(
    { mount, remove },
    options,
    wrapper,
  );

  // Also stops `autoMount`, which would otherwise mount the UI again.
  ctx.onInvalidated(mountFunctions.remove);

  return {
    get mounted() {
      return mounted;
    },
    iframe,
    wrapper,
    ...mountFunctions,
  };
}

export interface IframeContentScriptUi<
  TMounted,
> extends ContentScriptUi<TMounted> {
  /** The iframe added to the DOM. */
  iframe: HTMLIFrameElement;
  /** A wrapper div that assists in positioning. */
  wrapper: HTMLDivElement;
}

/**
 * {@inheritDoc wxt/utils/content-script-ui/types!ContentScriptUiOptions}
 *
 * @interface
 */
export type IframeContentScriptUiOptions<TMounted> =
  ContentScriptUiOptions<TMounted> & {
    /**
     * The path to the HTML page that will be shown in the iframe. This string
     * is passed into `browser.runtime.getURL`.
     */
    // @ts-expect-error: HtmlPublicPath is generated per-project
    page: import('wxt/browser').HtmlPublicPath;
    /**
     * Callback executed when mounting the UI. Use this function to customize
     * the iframe or wrapper element's appearance. It is called every time
     * `ui.mount()` is called.
     *
     * Optionally return a value that can be accessed at `ui.mounted` or in the
     * `onRemove` callback.
     */
    onMount?: (wrapper: HTMLElement, iframe: HTMLIFrameElement) => TMounted;
    /**
     * Callback executed before mounting the UI. Use this function to customize
     * the iframe or wrapper elements before they are injected into the DOM. It
     * is called every time `ui.mount()` is called.
     */
    onBeforeMount?: (wrapper: HTMLElement, iframe: HTMLIFrameElement) => void;
  };
