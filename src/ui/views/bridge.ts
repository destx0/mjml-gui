/**
 * Lightweight runtime bridge for the active multi-view controller.
 * Keeps `AppHeader.svelte`, Space+Tab switcher callers, and Command Palette
 * sources decoupled without introducing circular imports.
 */
import type { ViewController } from '../../workspace/views/types';

export type BarRoom = { left: number; right: number } | null;

export interface ViewStripOptions {
  /** Positioned in the center slot of the GrapesJS editor topbar. */
  inTopbar?: boolean;
  /** The room the strip has in the bar, between what stands before and after it (screen pixels). */
  room?: () => BarRoom;
  /** What stands there: the room changes when they do. */
  around?: (Element | undefined)[];
  /** Called whenever tab count changes between compact (<=1) and multi-tab (>=2). */
  onMultiChange?: (multi: boolean) => void;
}

export interface MountedViewStrip {
  el: HTMLElement;
  paint(): void;
  destroy(): void;
}

let current: ViewController | null = null;
const listeners = new Set<(ctrl: ViewController | null) => void>();

export function setActiveViewController(ctrl: ViewController | null): void {
  current = ctrl;
  listeners.forEach((fn) => {
    try {
      fn(current);
    } catch {
      // ignore subscriber failure
    }
  });
}

/**
 * The tabs of the header. `ViewStrip.ts` hands itself over when it loads: a
 * page that stands alone (/install) has the header without them, and without
 * the editor their menus bring along.
 */
type MountViewStrip = (ctrl: ViewController, opts?: ViewStripOptions) => MountedViewStrip;
let mountStrip: MountViewStrip | null = null;

export const provideViewStrip = (mount: MountViewStrip): void => {
  mountStrip = mount;
};

/** The tabs of the active controller; nothing where there is none. */
export const mountActiveViewStrip = (opts?: ViewStripOptions): MountedViewStrip | null =>
  current && mountStrip ? mountStrip(current, opts) : null;

export function getActiveViewController(): ViewController | null {
  return current;
}

export function onViewControllerChange(fn: (ctrl: ViewController | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
