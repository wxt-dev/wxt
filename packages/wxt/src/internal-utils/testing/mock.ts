import { vi } from 'bun:test';

/** Lazily create spies for the methods a test uses on a WXT service. */
export function mock<T extends object>(overrides: Partial<T> = {}): T {
  return new Proxy(overrides as T, {
    get(target, key, receiver) {
      // Promise resolution probes for a thenable when a mock is returned.
      if (typeof key === 'string' && key !== 'then' && !(key in target)) {
        Reflect.set(target, key, vi.fn());
      }
      return Reflect.get(target, key, receiver);
    },
  });
}
