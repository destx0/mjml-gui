/**
 * Deterministic resource cleanup for UI surfaces, controllers and listeners.
 *
 * Every mounted view or controller creates a `Scope`, registers its DOM
 * listeners, timers and child scopes on it, and tears everything down with a
 * single `scope.dispose()` call.
 */
export interface Disposable {
  dispose(): void;
}

export interface Scope extends Disposable {
  /** Aborted when `dispose()` runs (pass to `fetch`, `addEventListener`, etc.). */
  readonly signal: AbortSignal;
  /** True after `dispose()` has been called. */
  readonly disposed: boolean;
  /** Register an arbitrary cleanup callback (or another `Disposable`). */
  add(cleanup: (() => void) | Disposable | null | undefined): () => void;
  /** Attach an event listener that is automatically removed on `dispose()`. */
  on<K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    listener: (ev: WindowEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): () => void;
  on<K extends keyof DocumentEventMap>(
    target: Document,
    type: K,
    listener: (ev: DocumentEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): () => void;
  on<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    listener: (ev: HTMLElementEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): () => void;
  on(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): () => void;
  /** Schedule a `setTimeout` automatically cancelled on `dispose()`. */
  timeout(fn: () => void, ms: number): () => void;
  /** Schedule a `setInterval` automatically cancelled on `dispose()`. */
  interval(fn: () => void, ms: number): () => void;
  /** Create a child scope that is automatically disposed with this scope. */
  child(): Scope;
}

export function createScope(): Scope {
  const controller = new AbortController();
  const cleanups = new Set<() => void>();
  let isDisposed = false;

  const add = (cleanup: (() => void) | Disposable | null | undefined): (() => void) => {
    if (!cleanup) return () => undefined;
    const fn = typeof cleanup === 'function' ? cleanup : () => cleanup.dispose();
    if (isDisposed) {
      try {
        fn();
      } catch {
        // ignore cleanup errors on already-disposed scope
      }
      return () => undefined;
    }
    cleanups.add(fn);
    return () => {
      if (!cleanups.delete(fn)) return;
      try {
        fn();
      } catch {
        // ignore
      }
    };
  };

  const on = (
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): (() => void) => {
    if (isDisposed) return () => undefined;
    target.addEventListener(type, listener, options);
    return add(() => target.removeEventListener(type, listener, options));
  };

  const timeout = (fn: () => void, ms: number): (() => void) => {
    if (isDisposed) return () => undefined;
    let id: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      id = null;
      cleanups.delete(cancel);
      if (!isDisposed) fn();
    }, ms);
    const cancel = () => {
      if (id !== null) {
        clearTimeout(id);
        id = null;
      }
    };
    cleanups.add(cancel);
    return () => {
      cleanups.delete(cancel);
      cancel();
    };
  };

  const interval = (fn: () => void, ms: number): (() => void) => {
    if (isDisposed) return () => undefined;
    let id: ReturnType<typeof setInterval> | null = setInterval(() => {
      if (!isDisposed) fn();
    }, ms);
    const cancel = () => {
      if (id !== null) {
        clearInterval(id);
        id = null;
      }
    };
    cleanups.add(cancel);
    return () => {
      cleanups.delete(cancel);
      cancel();
    };
  };

  const dispose = () => {
    if (isDisposed) return;
    isDisposed = true;
    controller.abort();
    const list = Array.from(cleanups).reverse();
    cleanups.clear();
    for (const fn of list) {
      try {
        fn();
      } catch {
        // isolate cleanup failures so remaining resources still release
      }
    }
  };

  const child = (): Scope => {
    const sub = createScope();
    add(sub);
    return sub;
  };

  return {
    get signal() {
      return controller.signal;
    },
    get disposed() {
      return isDisposed;
    },
    add,
    on: on as Scope['on'],
    timeout,
    interval,
    child,
    dispose,
  };
}
