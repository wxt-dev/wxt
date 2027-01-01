/** @module wxt/utils/content-script-ui/shadow-root */
import { createIsolatedElement } from '@webext-core/isolated-element';
import { browser } from 'wxt/browser';

import {
  CSS_SCOPE_HEADER,
  cssPropertyNamespace,
  scopedCssProperty,
} from '../../internal-utils/css-property-namespace';
import type { ContentScriptContext } from '../content-script-context';
import { logger } from '../internal/logger';
import { splitShadowRootCss } from '../split-shadow-root-css';
import { applyPosition, createMountFunctions, mountUi } from './shared';
import type { ContentScriptUi, ContentScriptUiOptions } from './types';

/**
 * Create a content script UI inside a
 * [`ShadowRoot`](https://developer.mozilla.org/en-US/docs/Web/API/ShadowRoot).
 *
 * > This function is async because it has to load the CSS via a network call.
 *
 * @param options - Shadow root options. See {@link ContentScriptUiOptions} for
 *   shared positioning, anchoring, `append`, and removal options.
 * @see https://wxt.dev/guide/essentials/content-scripts.html#shadow-root
 */
export async function createShadowRootUi<TMounted>(
  ctx: ContentScriptContext,
  options: ShadowRootContentScriptUiOptions<TMounted>,
): Promise<ShadowRootContentScriptUi<TMounted>> {
  const instanceId = Math.random().toString(36).substring(2, 15);
  const css: string[] = [];
  let extraCss = options.css?.replace(/^\uFEFF/, '') ?? '';
  let entryCss = '';
  let registered = new Set<string>();
  const candidates = new Set<string>();

  if (!options.inheritStyles) {
    css.push(`/* WXT Shadow Root Reset */ :host{all:initial !important;}`);
  }
  if (ctx.options?.cssInjectionMode === 'ui') {
    entryCss = await loadCss();
    if (entryCss.startsWith(CSS_SCOPE_HEADER)) {
      const end = entryCss.indexOf('*/\n', CSS_SCOPE_HEADER.length);
      if (end < 0) throw Error('Invalid scoped shadow root CSS metadata.');
      const header = entryCss.slice(CSS_SCOPE_HEADER.length, end);
      const separator = header.indexOf(':');
      if (separator < 0)
        throw Error('Invalid scoped shadow root CSS metadata.');
      const marker = header.slice(0, separator);
      const data = atob(header.slice(separator + 1));
      const bytes = Uint8Array.from(data, (char) => char.charCodeAt(0));
      const metadata: unknown = JSON.parse(new TextDecoder().decode(bytes));
      if (
        !marker ||
        !metadata ||
        typeof metadata !== 'object' ||
        !('registered' in metadata) ||
        !Array.isArray(metadata.registered) ||
        !metadata.registered.every((name) => typeof name === 'string') ||
        !('candidates' in metadata) ||
        !Array.isArray(metadata.candidates) ||
        !metadata.candidates.every((name) => typeof name === 'string')
      ) {
        throw Error('Invalid scoped shadow root CSS metadata.');
      }
      registered = new Set(metadata.registered);
      for (const name of metadata.candidates) candidates.add(name);
      entryCss = entryCss.slice(end + 3);
      if (registered.size) {
        entryCss = entryCss.replaceAll(
          marker,
          cssPropertyNamespace(getExtensionId()),
        );
      }
    }
    // Replace :root selectors with :host since we're in a shadow root
    entryCss = entryCss.replaceAll(':root', ':host');
  }

  if (extraCss) {
    const { documentCss } = splitShadowRootCss(extraCss);
    if (documentCss || registered.size) {
      const { collectCssProperties, scopeCssStylesheets } =
        await import('../../internal-utils/scope-css-properties');
      const dynamicNames = documentCss
        ? collectCssProperties(documentCss)
        : new Set<string>();
      const newDynamicNames = new Set(
        [...dynamicNames].filter((name) => !registered.has(name)),
      );

      if (newDynamicNames.size && registered.size) {
        const id = getExtensionId();
        for (const name of registered) {
          const scoped = scopedCssProperty(name, id);
          if (newDynamicNames.has(scoped)) {
            throw Error(
              `CSS property collision: ${name} becomes ${scoped}, which is registered dynamically. Rename the dynamic property.`,
            );
          }
        }
      }

      for (const name of dynamicNames) registered.add(name);
      if (registered.size) {
        const namespace = cssPropertyNamespace(getExtensionId());

        if (newDynamicNames.size && entryCss) {
          [entryCss] = scopeCssStylesheets(
            [entryCss],
            namespace,
            newDynamicNames,
            false,
          ).stylesheets;
        }

        const dynamic = scopeCssStylesheets(
          [extraCss],
          namespace,
          registered,
          false,
        );
        [extraCss] = dynamic.stylesheets;

        for (const name of dynamic.candidates[0]) candidates.add(name);
      }
    }
  }

  if (registered.size && candidates.size) {
    const id = getExtensionId();

    for (const name of registered) {
      const scoped = scopedCssProperty(name, id);

      if (candidates.has(scoped) && !registered.has(scoped)) {
        throw Error(
          `CSS property collision: ${name} becomes ${scoped}, which is already used by an unregistered property. Rename the unregistered property.`,
        );
      }
    }
  }

  if (extraCss) css.push(extraCss);
  if (entryCss) css.push(entryCss);

  // Some rules must be applied outside the shadow root, so split the CSS apart
  const { shadowCss, documentCss } = splitShadowRootCss(css.join('\n'));

  const {
    isolatedElement: uiContainer,
    parentElement: shadowHost,
    shadow,
  } = await createIsolatedElement({
    name: options.name,
    css: {
      textContent: shadowCss,
    },
    mode: options.mode ?? 'open',
    isolateEvents: options.isolateEvents,
  });

  let mounted: TMounted | undefined;

  const mount = () => {
    // Add shadow root element to DOM
    mountUi(shadowHost, options);
    applyPosition(shadowHost, uiContainer, options);

    // Add document CSS
    if (
      documentCss &&
      !document.querySelector(
        `style[wxt-shadow-root-document-styles="${instanceId}"]`,
      )
    ) {
      const style = document.createElement('style');
      style.textContent = documentCss;
      style.setAttribute('wxt-shadow-root-document-styles', instanceId);
      (document.head ?? document.body).append(style);
    }

    // Mount UI inside shadow root
    mounted = options.onMount(uiContainer, shadow, shadowHost);
  };

  const remove = () => {
    // Cleanup mounted state
    options.onRemove?.(mounted);

    // Detach shadow root from DOM
    shadowHost.remove();

    // Remove document CSS
    const documentStyle = document.querySelector(
      `style[wxt-shadow-root-document-styles="${instanceId}"]`,
    );
    documentStyle?.remove();

    // Remove children from uiContainer
    while (uiContainer.lastChild)
      uiContainer.removeChild(uiContainer.lastChild);

    // Clear mounted value
    mounted = undefined;
  };

  const mountFunctions = createMountFunctions(
    {
      mount,
      remove,
    },
    options,
  );

  ctx.onInvalidated(mountFunctions.remove);

  return {
    shadow,
    shadowHost,
    uiContainer,
    ...mountFunctions,
    get mounted() {
      return mounted;
    },
  };
}

function getExtensionId(): string {
  const id = browser?.runtime?.id;
  if (!id) throw Error('Cannot scope shadow root CSS without an extension ID.');
  return id;
}

/**
 * Get the scoped name of a custom property registered in a shadow UI
 * stylesheet.
 *
 * Use this name when accessing that property through JavaScript.
 */
export function getShadowRootCssPropertyName(name: string): string {
  return scopedCssProperty(name, getExtensionId());
}

/** Load the CSS for the current entrypoint. */
async function loadCss(): Promise<string> {
  const url = browser.runtime
    // @ts-expect-error: getURL is defined per-project, but not inside the package
    .getURL(`/content-scripts/${import.meta.env.ENTRYPOINT}.css`);
  try {
    const res = await fetch(url);
    return await res.text();
  } catch (err) {
    logger.warn(
      `Failed to load styles @ ${url}. Did you forget to import the stylesheet in your entrypoint?`,
      err,
    );
    return '';
  }
}

export interface ShadowRootContentScriptUi<
  TMounted,
> extends ContentScriptUi<TMounted> {
  /**
   * The `HTMLElement` hosting the shadow root used to isolate the UI's styles.
   * This is the element that gets added to the DOM. This element's style is not
   * isolated from the webpage.
   */
  shadowHost: HTMLElement;
  /**
   * The container element inside the `ShadowRoot` whose styles are isolated.
   * The UI is mounted inside this `HTMLElement`.
   */
  uiContainer: HTMLElement;
  /** The shadow root performing the isolation. */
  shadow: ShadowRoot;
}

/**
 * {@inheritDoc wxt/utils/content-script-ui/types!ContentScriptUiOptions}
 *
 * @interface
 */
export type ShadowRootContentScriptUiOptions<TMounted> =
  ContentScriptUiOptions<TMounted> & {
    /**
     * The name of the custom component used to host the ShadowRoot. Must be
     * kebab-case.
     */
    name: string;
    /**
     * Custom CSS text to apply to the UI. If your content script
     * imports/generates CSS and you've set `cssInjectionMode: "ui"`, the
     * imported CSS will be included automatically. You do not need to pass
     * those styles in here. This is for any additional styles not in the
     * imported CSS. A single leading byte order mark is ignored.
     */
    css?: string;
    /**
     * ShadowRoot's mode.
     *
     * @default 'open'
     * @see https://developer.mozilla.org/en-US/docs/Web/API/ShadowRoot/mode
     */
    mode?: 'open' | 'closed';
    /**
     * When enabled, `event.stopPropagation` will be called on events trying to
     * bubble out of the shadow root.
     *
     * - Set to `true` to stop the propagation of a default set of events,
     *   `["keyup", "keydown", "keypress"]`
     * - Set to an array of event names to stop the propagation of a custom list
     *   of events
     */
    isolateEvents?: boolean | string[];
    /**
     * By default, WXT adds `all: initial` to the shadow root before the rest of
     * your CSS. This resets any inheritable CSS styles that [normally pierce
     * the Shadow
     * DOM](https://open-wc.org/guides/knowledge/styling/styles-piercing-shadow-dom/).
     *
     * WXT resets everything but:
     *
     * - **`rem` Units**: they continue to scale based off the webpage's HTML
     *   `font-size`.
     * - **CSS Variables/Custom Properties**: CSS variables defined outside the
     *   shadow root can be accessed inside it.
     * - **`@font-face` Definitions**: Fonts defined outside the shadow root can
     *   be used inside it.
     *
     * To disable this behavior and inherit styles from the webpage, set
     * `inheritStyles: true`.
     *
     * @default false
     */
    inheritStyles?: boolean;
    /**
     * Callback executed when mounting the UI. This function should create and
     * append the UI to the `uiContainer` element. It is called every time
     * `ui.mount()` is called.
     *
     * Optionally return a value that can be accessed at `ui.mounted` or in the
     * `onRemove` callback.
     */
    onMount: (
      uiContainer: HTMLElement,
      shadow: ShadowRoot,
      shadowHost: HTMLElement,
    ) => TMounted;
  };
