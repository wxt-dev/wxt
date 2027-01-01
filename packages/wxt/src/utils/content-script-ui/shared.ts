import { waitElement } from '@1natsu/wait-element';
import {
  isExist as mountDetector,
  isNotExist as removeDetector,
} from '@1natsu/wait-element/detectors';

import type { ContentScriptContext } from '../content-script-context';
import { logger } from '../internal/logger';
import type {
  ContentScriptAnchoredOptions,
  ContentScriptPositioningOptions,
  AutoMount,
  AutoMountOptions,
  BaseMountFunctions,
  ContentScriptUiOptions,
  MountFunctions,
} from './types';

export function applyPosition(
  root: HTMLElement,
  positionedElement: HTMLElement | undefined | null,
  options: ContentScriptPositioningOptions,
): void {
  // No positioning for inline UIs
  if (options.position === 'inline') return;

  if (options.zIndex != null) root.style.zIndex = String(options.zIndex);

  root.style.overflow = 'visible';
  root.style.position = 'relative';
  root.style.width = '0';
  root.style.height = '0';
  root.style.display = 'block';

  if (positionedElement) {
    if (options.position === 'overlay') {
      positionedElement.style.position = 'absolute';
      if (options.alignment?.startsWith('bottom-'))
        positionedElement.style.bottom = '0';
      else positionedElement.style.top = '0';

      if (options.alignment?.endsWith('-right'))
        positionedElement.style.right = '0';
      else positionedElement.style.left = '0';
    } else {
      positionedElement.style.position = 'fixed';
      positionedElement.style.top = '0';
      positionedElement.style.bottom = '0';
      positionedElement.style.left = '0';
      positionedElement.style.right = '0';
    }
  }
}

export function getAnchor(
  options: ContentScriptAnchoredOptions,
): Element | undefined {
  if (options.anchor == null) return document.body;

  let resolved =
    typeof options.anchor === 'function' ? options.anchor() : options.anchor;

  if (typeof resolved === 'string') {
    // If the string is an XPath expression (starts with '//' or '/')
    if (resolved.startsWith('/')) {
      // Evaluate the XPath and return the first ordered node
      const result = document.evaluate(
        resolved,
        document,
        null,
        XPathResult.FIRST_ORDERED_NODE_TYPE,
        null,
      );
      return (result.singleNodeValue as Element) ?? undefined;
    } else {
      // If the string is a CSS selector, query the document and return the element
      return document.querySelector<Element>(resolved) ?? undefined;
    }
  }

  return resolved ?? undefined;
}

export function mountUi(
  root: HTMLElement,
  options: ContentScriptAnchoredOptions,
): void {
  const anchor = getAnchor(options);
  if (anchor == null)
    throw Error(
      'Failed to mount content script UI: could not find anchor element',
    );

  // Not `parentElement`, it's null when the anchor is directly inside a shadow
  // root. The document is excluded, it can't have an element next to `<html>`.
  const parent =
    anchor.parentNode === anchor.ownerDocument ? null : anchor.parentNode;

  switch (options.append) {
    case undefined:
    case 'last':
      anchor.append(root);
      break;
    case 'first':
      anchor.prepend(root);
      break;
    case 'replace':
      anchor.replaceWith(root);
      break;
    case 'after':
      parent?.insertBefore(
        root,
        isFollowedByText(anchor)
          ? anchor.nextSibling
          : anchor.nextElementSibling,
      );
      break;
    case 'before':
      parent?.insertBefore(root, anchor);
      break;
    default:
      options.append(anchor, root);
  }
}

/**
 * Whether there is text between an element and the next one. Whitespace doesn't
 * count: adding the UI in front of it would shift the spacing on the page, and
 * put the UI inside blocks that frameworks replace when they re-render.
 */
function isFollowedByText(element: Element): boolean {
  const end = element.nextElementSibling;
  let node = element.nextSibling;
  while (node && node !== end) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
      return true;
    node = node.nextSibling;
  }
  return false;
}

export function createMountFunctions<TMounted>(
  baseFunctions: BaseMountFunctions,
  options: ContentScriptUiOptions<TMounted>,
  ctx?: ContentScriptContext,
): MountFunctions {
  let autoMountInstance: AutoMount | undefined;
  let isMounted = false;
  let removeInvalidatedListener: (() => void) | undefined;

  const ensureInvalidatedListener = () => {
    if (ctx && !removeInvalidatedListener) {
      removeInvalidatedListener = ctx.onInvalidated(remove);
    }
  };

  const clearInvalidatedListener = () => {
    removeInvalidatedListener?.();
    removeInvalidatedListener = undefined;
  };

  const stopAutoMount = () => {
    autoMountInstance?.stopAutoMount();
    autoMountInstance = undefined;
    if (!isMounted) {
      clearInvalidatedListener();
    }
  };

  const mount = () => {
    ensureInvalidatedListener();
    isMounted = true;
    baseFunctions.mount();
  };

  const unmount = () => {
    isMounted = false;
    baseFunctions.remove();
  };

  const remove = () => {
    isMounted = false;
    stopAutoMount();
    baseFunctions.remove();
    clearInvalidatedListener();
  };

  const autoMount = (autoMountOptions?: AutoMountOptions) => {
    if (autoMountInstance) {
      logger.warn('autoMount is already set.');
    }
    ensureInvalidatedListener();
    autoMountInstance = autoMountUi(
      { mount, unmount, stopAutoMount },
      {
        ...options,
        ...autoMountOptions,
      },
    );
  };

  return {
    mount,
    remove,
    autoMount,
  };
}

function autoMountUi(
  uiCallbacks: {
    mount: () => void;
    unmount: () => void;
    stopAutoMount: () => void;
  },
  options: ContentScriptAnchoredOptions & AutoMountOptions,
): AutoMount {
  const abortController = new AbortController();
  const EXPLICIT_STOP_REASON = 'explicit_stop_auto_mount';
  const _stopAutoMount = () => {
    abortController.abort(EXPLICIT_STOP_REASON);
    options.onStop?.();
  };

  let resolvedAnchor =
    typeof options.anchor === 'function' ? options.anchor() : options.anchor;
  if (resolvedAnchor instanceof Element) {
    throw Error(
      'autoMount and Element anchor option cannot be combined. Avoid passing `Element` directly or `() => Element` to the anchor.',
    );
  }

  async function observeElement(selector: string | null | undefined) {
    let isAnchorExist = !!getAnchor(options);

    // Mount if anchor exists at initialization.
    if (isAnchorExist) {
      uiCallbacks.mount();
    }

    while (!abortController.signal.aborted) {
      try {
        const changedAnchor = await waitElement(selector ?? 'body', {
          customMatcher: () => getAnchor(options) ?? null,
          detector: isAnchorExist ? removeDetector : mountDetector,
          signal: abortController.signal,
        });
        isAnchorExist = !!changedAnchor;
        if (isAnchorExist) {
          uiCallbacks.mount();
        } else {
          uiCallbacks.unmount();
          if (options.once) {
            uiCallbacks.stopAutoMount();
          }
        }
      } catch (error) {
        if (
          abortController.signal.aborted &&
          abortController.signal.reason === EXPLICIT_STOP_REASON
        ) {
          break;
        } else {
          throw error;
        }
      }
    }
  }
  void observeElement(resolvedAnchor);

  return { stopAutoMount: _stopAutoMount };
}
