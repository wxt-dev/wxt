/** @vitest-environment happy-dom */

import { describe, it, expect, vi, beforeEach, afterEach } from 'bun:test';

import { fakeBrowser } from '@webext-core/fake-browser';

import { ContentScriptContext } from '../content-script-context';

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
  });
});
