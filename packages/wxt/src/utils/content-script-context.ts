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
  private listenerAbortController: AbortController;
  private locationWatcher = createLocationWatcher(this);

  constructor(
    private readonly contentScriptName: string,
    public readonly options?: Omit<ContentScriptDefinition, 'main'>,
  ) {
    this.id = Math.random().toString(36).slice(2);
    this.abortController = new AbortController();
    this.listenerAbortController = new AbortController();

    this.stopOldScripts();
    this.listenForNewerScripts();
  }

  get signal() {
    return this.abortController.signal;
  }

  abort(reason?: any): void {
    // Abort listener signals before the public signal so listeners detach
    // before ctx.onInvalidated() callbacks run, even if a listener on
    // ctx.signal calls stopImmediatePropagation().
    this.listenerAbortController.abort(reason);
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
   * Wrapper around `window.setTimeout` that automatically clears the timeout
   * when invalidated.
   *
   * Timeouts can be cleared by calling the normal `clearTimeout` function.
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
      if (this.isValid) callback(...args);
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
    const isLocationChange = type === 'wxt:locationchange';
    // Preserve lazy runtime.id invalidation before reading options getters.
    if (isLocationChange && !this.isValid) return;

    const { options: resolvedOptions, userSignal } =
      snapshotAddEventListenerOptions(options);

    if (this.signal.aborted || userSignal?.aborted) return;

    if (isLocationChange) {
      // Start the location watcher when adding the event for the first time
      this.locationWatcher.run();
    }

    const eventType = type.startsWith('wxt:') ? getUniqueEventName(type) : type;
    const signal =
      userSignal === undefined ||
      userSignal === null ||
      userSignal === this.signal
        ? this.signal
        : combineAbortSignals(this.listenerAbortController.signal, userSignal);

    target.addEventListener?.(eventType, handler, {
      ...resolvedOptions,
      signal,
    });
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

function snapshotAddEventListenerOptions(
  options: AddEventListenerOptions | undefined,
): { options?: AddEventListenerOptions; userSignal?: AbortSignal } {
  if (
    options === undefined ||
    options === null ||
    (typeof options !== 'object' && typeof options !== 'function')
  ) {
    return {};
  }

  // Spread own enumerable fields (including custom EventTarget options) once,
  // then copy inherited or non-enumerable standard fields without re-reading.
  const snapshot: AddEventListenerOptions = { ...options };
  for (const key of ['capture', 'once', 'passive'] as const) {
    if (!Object.prototype.hasOwnProperty.call(snapshot, key)) {
      const value = options[key];
      if (value !== undefined) snapshot[key] = value;
    }
  }
  const userSignal = Object.prototype.hasOwnProperty.call(snapshot, 'signal')
    ? snapshot.signal
    : options.signal;

  return { options: snapshot, userSignal };
}

function combineAbortSignals(
  listenerSignal: AbortSignal,
  userSignal: AbortSignal,
): AbortSignal {
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([listenerSignal, userSignal]);
  }

  const controller = new AbortController();
  const onListenerAbort = () => {
    userSignal.removeEventListener('abort', onUserAbort);
    controller.abort(listenerSignal.reason);
  };
  const onUserAbort = () => {
    listenerSignal.removeEventListener('abort', onListenerAbort);
    controller.abort(userSignal.reason);
  };
  listenerSignal.addEventListener('abort', onListenerAbort, { once: true });
  userSignal.addEventListener('abort', onUserAbort, { once: true });
  return controller.signal;
}
