/**
 * Svelte views of the app's vanilla stores: read `.current` in a component or
 * `$derived`, and it re-renders when the store changes (from this page, another
 * page, or another tab).
 */
import { createSubscriber } from 'svelte/reactivity';

export interface Readable<T> {
  readonly current: T;
}

/** Any store with a getter and a subscribe that returns its unsubscribe. */
export function fromStore<T>(get: () => T, subscribe: (listener: () => void) => () => void): Readable<T> {
  const track = createSubscriber((update) => subscribe(update));
  return {
    get current() {
      track();
      return get();
    },
  };
}
