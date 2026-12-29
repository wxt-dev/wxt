/** @vitest-environment happy-dom */

import { fakeBrowser } from '@webext-core/fake-browser';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { ContentScriptContext } from '../content-script-context';
import { getUniqueEventName } from '../internal/custom-events';

/**
 * When dispatching events on document/window/etc, they are fired on the next
 * tick of the event loop. So waiting a timeout of 0 will ensure they've been
 * fired.
 */
function waitForEventsToFire() {
  return new Promise((res) => setTimeout(res));
}

describe('Content Script Context', () => {
  beforeEach(() => {
    vi.useRealTimers();
    fakeBrowser.runtime.id = 'anything';
  });

  it("should recognize when the content script has lost it's connection to the extension API", () => {
    const ctx = new ContentScriptContext('test');
    const onInvalidated = vi.fn();

    ctx.onInvalidated(onInvalidated);
    // @ts-expect-error Deleting `runtime.id` to simulate disconnection
    delete fakeBrowser.runtime.id;
    const isValid = ctx.isValid;

    expect(onInvalidated).toHaveBeenCalled();
    expect(isValid).toBe(false);
  });

  it('should not throw when browser.runtime is undefined (extension context fully invalidated)', () => {
    const ctx = new ContentScriptContext('test');
    const onInvalidated = vi.fn();

    ctx.onInvalidated(onInvalidated);
    // Simulate complete extension context invalidation where browser.runtime becomes undefined
    const originalRuntime = fakeBrowser.runtime;
    // @ts-ignore
    fakeBrowser.runtime = undefined;

    // Should not throw, and should mark as invalid
    expect(() => ctx.isInvalid).not.toThrow();
    expect(ctx.isInvalid).toBe(true);
    expect(onInvalidated).toHaveBeenCalled();

    // Restore for other tests
    fakeBrowser.runtime = originalRuntime;
  });

  it('should invalidate the current content script when a new context is created', async () => {
    const name = 'test';
    const onInvalidated = vi.fn();
    const ctx = new ContentScriptContext(name);
    ctx.onInvalidated(onInvalidated);

    // Wait for events to run before next tick next tick
    await waitForEventsToFire();

    // Create a new context after first is initialized, and wait for it to initialize
    new ContentScriptContext(name);
    await waitForEventsToFire();

    expect(onInvalidated).toHaveBeenCalled();
    expect(ctx.isValid).toBe(false);
  });

  it('should not invalidate the current content script when a new context is created with a different name', async () => {
    const onInvalidated = vi.fn();
    const ctx = new ContentScriptContext('test1');
    ctx.onInvalidated(onInvalidated);

    // Wait for events to run before next tick next tick
    await waitForEventsToFire();

    // Create a new context after first is initialized, and wait for it to initialize
    new ContentScriptContext('test2');
    await waitForEventsToFire();

    expect(onInvalidated).not.toHaveBeenCalled();
    expect(ctx.isValid).toBe(true);
  });

  describe('requestIdleCallback', () => {
    let ctx: ContentScriptContext | undefined;

    afterEach(() => {
      // Invalidate while cancelIdleCallback is still stubbed so a failing test doesn't leak its idle callback
      void ctx?.isValid;
      ctx = undefined;
      vi.unstubAllGlobals();
    });

    it('should not call the callback when the context is invalidated', () => {
      ctx = new ContentScriptContext('test');
      const callback = vi.fn();
      let idleCallback: IdleRequestCallback | undefined;
      const requestIdleCallbackMock = vi.fn((cb: IdleRequestCallback) => {
        idleCallback = cb;
        return 1;
      });
      const cancelIdleCallbackMock = vi.fn();
      vi.stubGlobal('requestIdleCallback', requestIdleCallbackMock);
      vi.stubGlobal('cancelIdleCallback', cancelIdleCallbackMock);

      // @ts-expect-error Deleting `runtime.id` to simulate disconnection
      delete fakeBrowser.runtime.id;
      // Invalidation is only detected lazily, so the signal is not aborted yet
      expect(ctx.signal.aborted).toBe(false);

      const id = ctx.requestIdleCallback(callback);
      expect(requestIdleCallbackMock).toHaveBeenCalledOnce();
      idleCallback?.({ didTimeout: false, timeRemaining: () => 0 });

      expect(callback).not.toHaveBeenCalled();
      expect(cancelIdleCallbackMock).toHaveBeenCalledExactlyOnceWith(id);
    });
  });

  describe('noScriptStartedPostMessage', () => {
    it('should send window.postMessage by default', async () => {
      const postMessageSpy = vi.spyOn(window, 'postMessage');
      new ContentScriptContext('test');
      expect(postMessageSpy).toHaveBeenCalledOnce();
      postMessageSpy.mockRestore();
    });

    it('should not send window.postMessage when noScriptStartedPostMessage is true', async () => {
      const postMessageSpy = vi.spyOn(window, 'postMessage');
      new ContentScriptContext('test', { noScriptStartedPostMessage: true });
      expect(postMessageSpy).not.toHaveBeenCalled();
      postMessageSpy.mockRestore();
    });
  });

  describe('addEventListener', () => {
    const context = new ContentScriptContext('test');
    it('should infer types correctly for the window target', () => {
      context.addEventListener(window, 'DOMContentLoaded', (_) => {});
      context.addEventListener(window, 'orientationchange', (_) => {});
      context.addEventListener(window, 'wxt:locationchange', (_) => {});
      context.addEventListener(window, 'visibilitychange', (_) => {});
    });

    it('should infer types correctly for the document target', () => {
      context.addEventListener(document, 'visibilitychange', (_) => {});
      context.addEventListener(document, 'readystatechange', (_) => {});
    });

    it('should infer types correctly for HTML element targets', () => {
      const button = document.createElement('button');
      context.addEventListener(button, 'click', (_) => {});
      context.addEventListener(button, 'mouseover', (_) => {});
    });

    it('should remove the listener when the caller AbortSignal aborts', () => {
      const ctx = new ContentScriptContext('test-signal-caller');
      const target = document.createElement('button');
      const controller = new AbortController();
      const callerHandler = vi.fn();
      const otherHandler = vi.fn();

      ctx.addEventListener(target, 'click', callerHandler, {
        signal: controller.signal,
      });
      ctx.addEventListener(target, 'click', otherHandler);

      target.dispatchEvent(new Event('click'));
      expect(callerHandler).toHaveBeenCalledTimes(1);
      expect(otherHandler).toHaveBeenCalledTimes(1);

      controller.abort();
      target.dispatchEvent(new Event('click'));

      expect(callerHandler).toHaveBeenCalledTimes(1);
      expect(otherHandler).toHaveBeenCalledTimes(2);
      expect(ctx.isValid).toBe(true);
    });

    it('should still remove the listener when the context is invalidated without aborting caller signal', () => {
      const ctx = new ContentScriptContext('test-signal-ctx');
      const target = document.createElement('button');
      const controller = new AbortController();
      const handler = vi.fn();

      ctx.addEventListener(target, 'click', handler, {
        capture: true,
        signal: controller.signal,
      });

      target.dispatchEvent(new Event('click'));
      expect(handler).toHaveBeenCalledTimes(1);

      ctx.notifyInvalidated();
      target.dispatchEvent(new Event('click'));

      expect(handler).toHaveBeenCalledTimes(1);
      expect(controller.signal.aborted).toBe(false);
    });

    it('should remove listeners before onInvalidated callbacks run and resist stopImmediatePropagation on ctx.signal', () => {
      for (const order of ['before', 'after'] as const) {
        const ctx = new ContentScriptContext(`test-reentry-${order}`);
        const target = document.createElement('button');
        const controller = new AbortController();
        const handler = vi.fn();

        const trigger = (event: Event) => {
          event.stopImmediatePropagation();
          target.dispatchEvent(new Event('click'));
        };
        if (order === 'before') {
          ctx.signal.addEventListener('abort', trigger);
        }
        ctx.addEventListener(target, 'click', handler, {
          signal: controller.signal,
        });
        if (order === 'after') {
          ctx.signal.addEventListener('abort', trigger);
        }

        ctx.notifyInvalidated();
        target.dispatchEvent(new Event('click'));
        expect(handler).not.toHaveBeenCalled();
      }
    });

    it('should not invoke the listener when the caller AbortSignal or context is already aborted', () => {
      const ctx = new ContentScriptContext('test-signal-preaborted');
      const target = document.createElement('button');
      const controller = new AbortController();
      controller.abort();
      const callerAbortedHandler = vi.fn();

      ctx.addEventListener(target, 'click', callerAbortedHandler, {
        signal: controller.signal,
      });
      target.dispatchEvent(new Event('click'));
      expect(callerAbortedHandler).not.toHaveBeenCalled();

      ctx.notifyInvalidated();
      const ctxAbortedHandler = vi.fn();
      ctx.addEventListener(target, 'click', ctxAbortedHandler, {
        signal: new AbortController().signal,
      });
      target.dispatchEvent(new Event('click'));
      expect(ctxAbortedHandler).not.toHaveBeenCalled();
    });

    it('should preserve inherited, non-enumerable, and getter options while evaluating getters once', () => {
      const target = document.createElement('button');

      // Prototype getter on a class instance
      const ctxProto = new ContentScriptContext('test-signal-proto');
      const protoController = new AbortController();
      let protoReads = 0;
      class SignalOptions {
        get signal() {
          protoReads++;
          return protoController.signal;
        }
      }
      const protoHandler = vi.fn();
      ctxProto.addEventListener(
        target,
        'click',
        protoHandler,
        new SignalOptions(),
      );
      expect(protoReads).toBe(1);
      protoController.abort();
      target.dispatchEvent(new Event('click'));
      expect(protoHandler).not.toHaveBeenCalled();

      // Non-enumerable signal property
      const ctxNonEnum = new ContentScriptContext('test-signal-nonenum');
      const nonEnumController = new AbortController();
      const nonEnumOpts = {} as AddEventListenerOptions;
      Object.defineProperty(nonEnumOpts, 'signal', {
        value: nonEnumController.signal,
        enumerable: false,
      });
      const nonEnumHandler = vi.fn();
      ctxNonEnum.addEventListener(target, 'click', nonEnumHandler, nonEnumOpts);
      nonEnumController.abort();
      target.dispatchEvent(new Event('click'));
      expect(nonEnumHandler).not.toHaveBeenCalled();

      // Own getter aborting caller signal synchronously
      const ctx = new ContentScriptContext('test-signal-getter');
      const controller = new AbortController();
      let signalReads = 0;
      const handler = vi.fn();
      ctx.addEventListener(target, 'click', handler, {
        get signal() {
          signalReads++;
          return controller.signal;
        },
        get passive() {
          controller.abort();
          return false;
        },
      });
      target.dispatchEvent(new Event('click'));
      expect(signalReads).toBe(1);
      expect(handler).not.toHaveBeenCalled();

      // Own getter aborting ctx synchronously
      const ctx2 = new ContentScriptContext('test-signal-getter-ctx');
      const handler2 = vi.fn();
      ctx2.addEventListener(target, 'click', handler2, {
        signal: new AbortController().signal,
        get passive() {
          ctx2.abort();
          return false;
        },
      });
      target.dispatchEvent(new Event('click'));
      expect(handler2).not.toHaveBeenCalled();
    });

    it('should preserve other listener options, reuse ctx.signal when no extra signal is given, and respect native listener ownership', () => {
      const ctx = new ContentScriptContext('test-signal-options');
      const target = document.createElement('button');
      const spy = vi.spyOn(target, 'addEventListener');
      const onceHandler = vi.fn();
      const controller = new AbortController();

      ctx.addEventListener(target, 'click', onceHandler, {
        once: true,
        passive: true,
        signal: controller.signal,
      });
      expect(spy).toHaveBeenLastCalledWith(
        'click',
        onceHandler,
        expect.objectContaining({ once: true, passive: true }),
      );
      target.dispatchEvent(new Event('click'));
      target.dispatchEvent(new Event('click'));
      expect(onceHandler).toHaveBeenCalledTimes(1);

      // Passing no signal or ctx.signal directly reuses ctx.signal without wrapping
      const plainHandler = vi.fn();
      ctx.addEventListener(target, 'click', plainHandler);
      expect(spy).toHaveBeenLastCalledWith('click', plainHandler, {
        signal: ctx.signal,
      });

      const sameSignalHandler = vi.fn();
      ctx.addEventListener(target, 'click', sameSignalHandler, {
        signal: ctx.signal,
      });
      expect(spy).toHaveBeenLastCalledWith('click', sameSignalHandler, {
        signal: ctx.signal,
      });

      // Manual removeEventListener still cancels listeners registered with a caller signal
      const manualHandler = vi.fn();
      ctx.addEventListener(target, 'click', manualHandler, {
        signal: new AbortController().signal,
      });
      target.removeEventListener('click', manualHandler);
      target.dispatchEvent(new Event('click'));
      expect(manualHandler).not.toHaveBeenCalled();

      // Pre-existing native listener is not removed when a duplicate ctx registration invalidates
      const nativeHandler = vi.fn();
      const dupCtx = new ContentScriptContext('test-native-ownership');
      target.addEventListener('click', nativeHandler);
      dupCtx.addEventListener(target, 'click', nativeHandler, {
        signal: new AbortController().signal,
      });
      dupCtx.notifyInvalidated();
      target.dispatchEvent(new Event('click'));
      expect(nativeHandler).toHaveBeenCalledTimes(1);
      target.removeEventListener('click', nativeHandler);
    });

    it('should fall back when AbortSignal.any is unavailable without leaking listeners on abort', () => {
      const originalAny = AbortSignal.any;
      Object.defineProperty(AbortSignal, 'any', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      try {
        // Case 1: caller aborts first
        const ctx1 = new ContentScriptContext('test-fallback-caller');
        const target1 = document.createElement('button');
        const controller1 = new AbortController();
        const handler1 = vi.fn();

        ctx1.addEventListener(target1, 'click', handler1, {
          signal: controller1.signal,
        });
        target1.dispatchEvent(new Event('click'));
        expect(handler1).toHaveBeenCalledTimes(1);

        controller1.abort();
        target1.dispatchEvent(new Event('click'));
        expect(handler1).toHaveBeenCalledTimes(1);

        // Case 2: context invalidates first — removes listener before onInvalidated, immune to stopImmediatePropagation, and removes exact callback from caller signal
        const ctx2 = new ContentScriptContext('test-fallback-ctx');
        const target2 = document.createElement('button');
        const controller2 = new AbortController();
        const addUserSpy = vi.spyOn(controller2.signal, 'addEventListener');
        const removeUserSpy = vi.spyOn(
          controller2.signal,
          'removeEventListener',
        );
        const handler2 = vi.fn();

        ctx2.signal.addEventListener('abort', (event) => {
          event.stopImmediatePropagation();
          target2.dispatchEvent(new Event('click'));
        });
        ctx2.addEventListener(target2, 'click', handler2, {
          signal: controller2.signal,
        });
        const registeredAbortCb = addUserSpy.mock.calls[0]?.[1];
        expect(registeredAbortCb).toBeTypeOf('function');

        ctx2.notifyInvalidated();
        target2.dispatchEvent(new Event('click'));
        expect(handler2).not.toHaveBeenCalled();
        expect(controller2.signal.aborted).toBe(false);
        expect(removeUserSpy).toHaveBeenCalledWith('abort', registeredAbortCb);
      } finally {
        Object.defineProperty(AbortSignal, 'any', {
          value: originalAny,
          configurable: true,
          writable: true,
        });
      }
    });

    it('should respect caller AbortSignal for wxt:locationchange and preserve lazy invalidation order', () => {
      const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
      const ctx = new ContentScriptContext('test-signal-locationchange');
      const eventName = getUniqueEventName('wxt:locationchange');
      const preAborted = new AbortController();
      preAborted.abort();
      const deadHandler = vi.fn();

      ctx.addEventListener(window, 'wxt:locationchange', deadHandler, {
        signal: preAborted.signal,
      });
      expect(setIntervalSpy).not.toHaveBeenCalled();

      const liveController = new AbortController();
      const liveHandler = vi.fn();
      const persistentHandler = vi.fn();
      ctx.addEventListener(window, 'wxt:locationchange', liveHandler, {
        signal: liveController.signal,
      });
      expect(setIntervalSpy).toHaveBeenCalledTimes(1);

      ctx.addEventListener(window, 'wxt:locationchange', persistentHandler);
      expect(setIntervalSpy).toHaveBeenCalledTimes(1);

      window.dispatchEvent(new Event(eventName));
      expect(deadHandler).not.toHaveBeenCalled();
      expect(liveHandler).toHaveBeenCalledTimes(1);
      expect(persistentHandler).toHaveBeenCalledTimes(1);

      liveController.abort();
      window.dispatchEvent(new Event(eventName));
      expect(liveHandler).toHaveBeenCalledTimes(1);
      expect(persistentHandler).toHaveBeenCalledTimes(2);

      ctx.notifyInvalidated();

      // Lazy runtime.id invalidation runs before reading options getters
      const lazyCtx = new ContentScriptContext(
        'test-signal-locationchange-lazy',
      );
      const existingTarget = document.createElement('button');
      const existingHandler = vi.fn();
      lazyCtx.addEventListener(existingTarget, 'click', existingHandler);
      // @ts-expect-error Deleting `runtime.id` to simulate disconnection
      delete fakeBrowser.runtime.id;
      const passiveGetter = vi.fn(() => {
        existingTarget.dispatchEvent(new Event('click'));
        return false;
      });
      lazyCtx.addEventListener(window, 'wxt:locationchange', vi.fn(), {
        signal: preAborted.signal,
        get passive() {
          return passiveGetter();
        },
      });
      expect(lazyCtx.signal.aborted).toBe(true);
      expect(passiveGetter).not.toHaveBeenCalled();
      existingTarget.dispatchEvent(new Event('click'));
      expect(existingHandler).not.toHaveBeenCalled();

      setIntervalSpy.mockRestore();
    });
  });
});
