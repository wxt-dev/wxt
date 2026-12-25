/** @module wxt/utils/content-script-ui/integrated */
import type { ContentScriptContext } from '../content-script-context';
import { applyPosition, createMountFunctions, mountUi } from './shared';
import type { ContentScriptUi, ContentScriptUiOptions } from './types';

/**
 * Create a content script UI without any isolation.
 *
 * @param ctx - The content script context. See {@link ContentScriptContext} for
 *   details.
 * @param options - Integrated UI options. See {@link ContentScriptUiOptions}
 *   for shared positioning, anchoring, `append`, and removal options.
 * @see https://wxt.dev/guide/essentials/content-scripts.html#integrated
 */
export function createIntegratedUi<TMounted>(
  ctx: ContentScriptContext,
  options: IntegratedContentScriptUiOptions<TMounted>,
): IntegratedContentScriptUi<TMounted> {
  const wrapper = document.createElement(options.tag || 'div');

  let mounted: TMounted | undefined;
  const mount = () => {
    applyPosition(wrapper, undefined, options);
    mountUi(wrapper, options);
    mounted = options.onMount?.(wrapper);
  };
  const remove = () => {
    options.onRemove?.(mounted);
    wrapper.replaceChildren();
    wrapper.remove();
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
    get mounted() {
      return mounted;
    },
    wrapper,
    ...mountFunctions,
  };
}

/**
 * Shared types for the different `wxt/utils/content-script-ui/*` modules.
 *
 * @module wxt/utils/content-script-ui/types
 */
export interface IntegratedContentScriptUi<
  TMounted,
> extends ContentScriptUi<TMounted> {
  /** A wrapper div that assists in positioning. */
  wrapper: HTMLElement;
}

/**
 * {@inheritDoc wxt/utils/content-script-ui/types!ContentScriptUiOptions}
 *
 * @interface
 */
export type IntegratedContentScriptUiOptions<TMounted> =
  ContentScriptUiOptions<TMounted> & {
    /**
     * Tag used to create the wrapper element.
     *
     * @default 'div'
     */
    tag?: string;
    /**
     * Callback executed when mounting the UI. This function should create and
     * append the UI to the `wrapper` element. It is called every time
     * `ui.mount()` is called.
     *
     * Optionally return a value that can be accessed at `ui.mounted` or in the
     * `onRemove` callback.
     */
    onMount: (wrapper: HTMLElement) => TMounted;
  };
