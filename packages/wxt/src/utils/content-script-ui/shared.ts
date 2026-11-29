import { waitElement } from '@1natsu/wait-element';
import {
  isExist as mountDetector,
  isNotExist as removeDetector,
} from '@1natsu/wait-element/detectors';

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

/** Minimum time between remounts caused by the page removing the UI. */
const REMOUNT_INTERVAL_MS = 1000;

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
  /** The element `mount` adds to the page. */
  uiElement: Element,
): MountFunctions {
  let autoMountInstance: ReturnType<typeof autoMountUi> | undefined;

  const stopAutoMount = () => {
    autoMountInstance?.stopAutoMount();
    autoMountInstance = undefined;
  };

  const mount = () => {
    baseFunctions.mount();
  };

  const unmount = baseFunctions.remove;

  const remove = () => {
    stopAutoMount();
    baseFunctions.remove();
  };

  const autoMount = (autoMountOptions?: AutoMountOptions) => {
    if (autoMountInstance) {
      logger.warn('autoMount is already set.');
      // Left running, it would mount the UI again after `remove`.
      autoMountInstance.abort();
    }
    autoMountInstance = autoMountUi(
      uiElement,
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
  uiElement: Element,
  uiCallbacks: {
    mount: () => void;
    unmount: () => void;
    stopAutoMount: () => void;
  },
  options: ContentScriptAnchoredOptions & AutoMountOptions,
): AutoMount & { abort: () => void } {
  const abortController = new AbortController();
  const EXPLICIT_STOP_REASON = 'explicit_stop_auto_mount';
  const abort = () => abortController.abort(EXPLICIT_STOP_REASON);
  const _stopAutoMount = () => {
    abort();
    options.onStop?.();
  };

  let resolvedAnchor =
    typeof options.anchor === 'function' ? options.anchor() : options.anchor;
  if (resolvedAnchor instanceof Element) {
    throw Error(
      'autoMount and Element anchor option cannot be combined. Avoid passing `Element` directly or `() => Element` to the anchor.',
    );
  }

  // Fires when the anchor is gone, or when the page removed the UI and left an
  // anchor behind.
  const anchorOrUiRemovedDetector = (anchor: Element | null) =>
    anchor === null || !uiElement.isConnected
      ? { isDetected: true as const, result: anchor }
      : { isDetected: false as const };

  async function observeElement(selector: string | null | undefined) {
    let isMounted = false;
    // Some `append` options don't add the UI to the document during `mount`.
    // Its absence means nothing then, so only the anchor can be watched.
    let wasUiAdded = false;
    let lastRemountTime = 0;

    const mount = () => {
      uiCallbacks.mount();
      isMounted = true;
      wasUiAdded = uiElement.isConnected;
    };

    // Mount if anchor exists at initialization.
    if (getAnchor(options)) {
      mount();
    }

    while (!abortController.signal.aborted) {
      try {
        const anchor = await waitElement(selector ?? 'body', {
          customMatcher: () => getAnchor(options) ?? null,
          detector: !isMounted
            ? mountDetector
            : wasUiAdded
              ? anchorOrUiRemovedDetector
              : removeDetector,
          signal: abortController.signal,
        });
        if (!isMounted) {
          mount();
          continue;
        }

        uiCallbacks.unmount();
        isMounted = false;
        if (options.once) {
          uiCallbacks.stopAutoMount();
        } else if (anchor) {
          // The anchor is still there, so the next iteration mounts again. Wait
          // first so a page that keeps removing the UI can't lock up the tab.
          const delay = Math.max(
            0,
            lastRemountTime + REMOUNT_INTERVAL_MS - Date.now(),
          );
          await new Promise((resolve) => setTimeout(resolve, delay));
          lastRemountTime = Date.now();
          // `ui.mount` may have been called while waiting.
          isMounted = wasUiAdded = uiElement.isConnected;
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

  return { stopAutoMount: _stopAutoMount, abort };
}
