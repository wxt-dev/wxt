import type { Wxt } from '../types';

// Keep the shared instance independent of the builder and runner used to register it.
export let wxt: Wxt;

export function setWxt(instance: Wxt) {
  wxt = instance;
}
