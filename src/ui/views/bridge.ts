/**
 * Lightweight runtime bridge for the active multi-view controller.
 * Keeps `AppHeader.svelte`, Space+Tab switcher callers, and Command Palette
 * sources decoupled without introducing circular imports.
 */
import type { ViewController } from '../../workspace/views/types';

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

export function getActiveViewController(): ViewController | null {
  return current;
}

export function onViewControllerChange(fn: (ctrl: ViewController | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
