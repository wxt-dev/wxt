/** @module wxt/utils/content-script-context */
import { browser } from 'wxt/browser';

import type { ContentScriptDefinition } from '../types';
import { getUniqueEventName } from './internal/custom-events';
import type { WxtLocationChangeEvent } from './internal/custom-events';
import { createLocationWatcher } from './internal/location-watcher';
import { logger } from './internal/logger';

export type { WxtLocationChangeEvent };

/**
 * Implements
 * [`AbortController`](https://developer.mozilla.org/en-US/docs/Web/API/AbortController).
 * Used to detect and stop content script code when the script is invalidated.
 *
 * It also provides several utilities like `ctx.setTimeout` and
 * `ctx.setInterval` that should be used in content scripts instead of
 * `window.setTimeout` or `window.setInterval`.
 *
 * To create context for testing, you can use the class's constructor:
 *
 * ```ts
 * import { ContentScriptContext } from 'wxt/utils/content-scripts-context';
 *
 * test('storage listener should be removed when context is invalidated', () => {
 *   const ctx = new ContentScriptContext('test');
 *   const item = storage.defineItem('local:count', { defaultValue: 0 });
 *   const watcher = vi.fn();
 *
 *   const unwatch = item.watch(watcher);
 *   ctx.onInvalidated(unwatch); // Listen for invalidate here
 *
 *   await item.setValue(1);
 *   expect(watcher).toHaveBeenCalledTimes(1);
 *   expect(watcher).toHaveBeenCalledWith(1, 0);
 *
 *   ctx.notifyInvalidated(); // Use this function to invalidate the context
 *   await item.setValue(2);
 *   expect(watcher).toHaveBeenCalledTimes(1);
 * });
 * ```
 */
export class ContentScriptContext implements AbortController {
  private static SCRIPT_STARTED_MESSAGE_TYPE = getUniqueEventName(
    'wxt:content-script-started',
  );

  private id: string;
  private abortController: AbortController;
  private locationWatcher = createLocationWatcher(this);

  constructor(
    private readonly contentScriptName: string,
    public readonly options?: Omit<ContentScriptDefinition, 'main'>,
  ) {
    this.id = Math.random().toString(36).slice(2);
    this.abortController = new AbortController();

    this.stopOldScripts();
    this.listenForNewerScripts();
  }

  get signal() {
    return this.abortController.signal;
  }

  abort(reason?: any): void {
    return this.abortController.abort(reason);
  }

  get isInvalid(): boolean {
    if (browser.runtime?.id == null) {
      this.notifyInvalidated(); // Sets `signal.aborted` to true
    }
    return this.signal.aborted;
  }

  get isValid(): boolean {
    return !this.isInvalid;
  }

  /**
   * Add a listener that is called when the content script's context is
   * invalidated.
   *
   * @example
   *   browser.runtime.onMessage.addListener(cb);
   *   const removeInvalidatedListener = ctx.onInvalidated(() => {
   *     browser.runtime.onMessage.removeListener(cb);
   *   });
   *   // ...
   *   removeInvalidatedListener();
   *
   * @returns A function to remove the listener.
   */
  onInvalidated(cb: () => void): () => void {
    this.signal.addEventListener('abort', cb);
    return () => this.signal.removeEventListener('abort', cb);
  }

  /**
   * Return a promise that never resolves. Useful if you have an async function
   * that shouldn't run after the context is expired.
   *
   * @example
   *   const getValueFromStorage = async () => {
   *     if (ctx.isInvalid) return ctx.block();
   *
   *     // ...
   *   };
   */
  block<T>(): Promise<T> {
    return new Promise(() => {
      // noop
    });
  }

  /**
   * Wrapper around `window.setInterval` that automatically clears the interval
   * when invalidated.
   *
   * Intervals can be cleared by calling the normal `clearInterval` function.
   */
  setInterval(handler: () => void, timeout?: number): number {
    const id = setInterval(() => {
      if (this.isValid) handler();
    }, timeout) as unknown as number;
    this.onInvalidated(() => clearInterval(id));
    return id;
  }

  /**
   * Wrapper around `window.setTimeout` that automatically clears the interval
   * when invalidated.
   *
   * Timeouts can be cleared by calling the normal `setTimeout` function.
   */
  setTimeout(handler: () => void, timeout?: number): number {
    const id = setTimeout(() => {
      if (this.isValid) handler();
    }, timeout) as unknown as number;
    this.onInvalidated(() => clearTimeout(id));
    return id;
  }

  /**
   * Wrapper around `window.requestAnimationFrame` that automatically cancels
   * the request when invalidated.
   *
   * Callbacks can be canceled by calling the normal `cancelAnimationFrame`
   * function.
   */
  requestAnimationFrame(callback: FrameRequestCallback): number {
    const id = requestAnimationFrame((...args) => {
      if (this.isValid) callback(...args);
    });

    this.onInvalidated(() => cancelAnimationFrame(id));
    return id;
  }

  /**
   * Wrapper around `window.requestIdleCallback` that automatically cancels the
   * request when invalidated.
   *
   * Callbacks can be canceled by calling the normal `cancelIdleCallback`
   * function.
   */
  requestIdleCallback(
    callback: IdleRequestCallback,
    options?: IdleRequestOptions,
  ): number {
    const id = requestIdleCallback((...args) => {
      if (!this.signal.aborted) callback(...args);
    }, options);

    this.onInvalidated(() => cancelIdleCallback(id));
    return id;
  }

  /**
   * Call `target.addEventListener` and remove the event listener when the
   * context is invalidated.
   *
   * Listeners can be canceled by calling the normal `removeEventListener`
   * function.
   *
   * Includes additional events useful for content scripts:
   *
   * - `"wxt:locationchange"` - Triggered when HTML5 history mode is used to
   *   change URL. Content scripts are not reloaded when navigating this way, so
   *   this can be used to reset the content script state on URL change, or run
   *   custom code.
   *
   * @example
   *   ctx.addEventListener(document, 'visibilitychange', () => {
   *     // ...
   *   });
   *   ctx.addEventListener(window, 'wxt:locationchange', () => {
   *     // ...
   *   });
   */
  addEventListener<TType extends keyof WxtWindowEventMap>(
    target: Window,
    type: TType,
    handler: (event: WxtWindowEventMap[TType]) => void,
    options?: AddEventListenerOptions,
  ): void;
  addEventListener<TType extends keyof DocumentEventMap>(
    target: Document,
    type: TType,
    handler: (event: DocumentEventMap[TType]) => void,
    options?: AddEventListenerOptions,
  ): void;
  addEventListener<TTarget extends EventTarget>(
    target: TTarget,
    ...params: Parameters<TTarget['addEventListener']>
  ): void;
  addEventListener(
    target: EventTarget,
    type: string,
    handler: (event: Event) => void,
    options?: AddEventListenerOptions,
  ): void {
    if (type === 'wxt:locationchange') {
      // Start the location watcher when adding the event for the first time
      if (this.isValid) this.locationWatcher.run();
    }

    target.addEventListener?.(
      type.startsWith('wxt:') ? getUniqueEventName(type) : type,
      handler,
      {
        ...options,
        signal: this.signal,
      },
    );
  }

  /** Set by `applyPatch` to store the restore function. */
  private restorePatch?: () => void;

  /**
   * Patches `target`'s timer and event listener APIs (`setTimeout`,
   * `setInterval`, `requestAnimationFrame`, `requestIdleCallback`,
   * `addEventListener`) so plain calls behave like their `ctx`-aware
   * counterparts, automatically cleaning up when this context is invalidated.
   *
   * @example
   *   ctx.applyPatch(otherWindow);
   *
   * @param target - The `window` to patch. Defaults to the global `window`.
   * @returns A function that restores the original, unpatched functions.
   */
  applyPatch(target: Window = window): () => void {
    if (this.restorePatch) {
      return this.restorePatch;
    }

    const originals = {
      setInterval: target.setInterval,
      clearInterval: target.clearInterval,
      setTimeout: target.setTimeout,
      clearTimeout: target.clearTimeout,
      requestAnimationFrame: target.requestAnimationFrame,
      cancelAnimationFrame: target.cancelAnimationFrame,
      requestIdleCallback: target.requestIdleCallback,
      cancelIdleCallback: target.cancelIdleCallback,
      addEventListener: target.addEventListener,
    };

    target.setInterval = (handler: () => void, timeout?: number): number => {
      const id = originals.setInterval.call(
        target,
        () => {
          if (this.isValid) handler();
        },
        timeout,
      ) as unknown as number;
      this.onInvalidated(() => originals.clearInterval.call(target, id));
      return id;
    };

    target.setTimeout = (handler: () => void, timeout?: number): number => {
      const id = originals.setTimeout.call(
        target,
        () => {
          if (this.isValid) handler();
        },
        timeout,
      );
      this.onInvalidated(() => originals.clearTimeout.call(target, id));
      return id;
    };

    target.requestAnimationFrame = (callback: FrameRequestCallback): number => {
      const id = originals.requestAnimationFrame.call(target, (...args) => {
        if (this.isValid) callback(...args);
      });
      this.onInvalidated(() => originals.cancelAnimationFrame.call(target, id));
      return id;
    };

    target.requestIdleCallback = (
      callback: IdleRequestCallback,
      options?: IdleRequestOptions,
    ): number => {
      const id = originals.requestIdleCallback.call(
        target,
        (...args) => {
          if (this.isValid) callback(...args);
        },
        options,
      );
      this.onInvalidated(() => originals.cancelIdleCallback.call(target, id));
      return id;
    };

    target.addEventListener = (
      type: string,
      handler: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ): void => {
      if (type === 'wxt:locationchange') {
        if (this.isValid) this.locationWatcher.run();
      }
      originals.addEventListener.call(
        target,
        type.startsWith('wxt:') ? getUniqueEventName(type) : type,
        handler,
        typeof options === 'boolean'
          ? { capture: options, signal: this.signal }
          : { ...options, signal: this.signal },
      );
    };

    const restore = () => {
      Object.assign(target, originals);
      this.restorePatch = undefined;
    };
    this.restorePatch = restore;
    this.onInvalidated(restore);
    return restore;
  }

  /**
   * @internal
   * Abort the abort controller and execute all `onInvalidated` listeners.
   */
  notifyInvalidated() {
    this.abort('Content script context invalidated');
    logger.debug(
      `Content script "${this.contentScriptName}" context invalidated`,
    );
  }

  stopOldScripts() {
    document.dispatchEvent(
      new CustomEvent(ContentScriptContext.SCRIPT_STARTED_MESSAGE_TYPE, {
        detail: {
          contentScriptName: this.contentScriptName,
          messageId: this.id,
        },
      }),
    );

    if (!this.options?.noScriptStartedPostMessage) {
      // Send message using `window.postMessage` for backwards compatibility to invalidate old versions before WXT changed to `document.dispatchEvent`
      // TODO: Remove this once WXT version using `document.dispatchEvent` has been released for a while
      window.postMessage(
        {
          type: ContentScriptContext.SCRIPT_STARTED_MESSAGE_TYPE,
          contentScriptName: this.contentScriptName,
          messageId: this.id,
        },
        '*',
      );
    }
  }

  verifyScriptStartedEvent(event: CustomEvent) {
    const isSameContentScript =
      event.detail?.contentScriptName === this.contentScriptName;
    // Handle case where website dispatches the event again for some reason
    const isFromSelf = event.detail?.messageId === this.id;
    return isSameContentScript && !isFromSelf;
  }

  listenForNewerScripts() {
    const cb: EventListener = (event) => {
      if (
        !(event instanceof CustomEvent) ||
        !this.verifyScriptStartedEvent(event)
      ) {
        return;
      }
      this.notifyInvalidated();
    };

    document.addEventListener(
      ContentScriptContext.SCRIPT_STARTED_MESSAGE_TYPE,
      cb,
    );
    this.onInvalidated(() =>
      document.removeEventListener(
        ContentScriptContext.SCRIPT_STARTED_MESSAGE_TYPE,
        cb,
      ),
    );
  }
}

export interface WxtWindowEventMap extends WindowEventMap {
  'wxt:locationchange': WxtLocationChangeEvent;
}
