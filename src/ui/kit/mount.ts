/**
 * Mount a Svelte page or widget from the vanilla code, and take it down again.
 * Importing this module brings the kit's CSS (tokens + Tailwind utilities).
 */
import { flushSync, mount, unmount, type Component } from 'svelte';
import type { LegacyComponentType } from 'svelte/legacy';
import './kit.css';

export interface Mounted<E extends Record<string, any> = Record<string, any>> {
  /** The component's exports (Svelte 5 `export function …`). */
  exports: E;
  destroy: () => void;
}

export function mountComponent<P extends Record<string, any>, E extends Record<string, any> = Record<string, any>>(
  /** `LegacyComponentType` is what a plain TypeScript check sees in every `.svelte` import. */
  component: Component<P, E> | LegacyComponentType,
  props: P,
  target: Element = document.body,
  opts: { anchor?: Node; sync?: boolean } = {},
): Mounted<E> {
  const exports = mount(component as Component<P, E>, { target, props, anchor: opts.anchor }) as E;
  // Run effects now, so callers (and tests) see the finished DOM.
  if (opts.sync !== false) flushSync();
  let done = false;
  return {
    exports,
    destroy: () => {
      if (done) return;
      done = true;
      void unmount(exports);
    },
  };
}
