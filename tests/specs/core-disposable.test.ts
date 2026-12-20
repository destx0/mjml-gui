import { describe, expect, test, vi } from 'vitest';
import { createScope } from '../../src/core/disposable';

describe('core/disposable', () => {
  test('disposes listeners, timers, cleanups and child scopes in LIFO order', () => {
    const scope = createScope();
    const order: string[] = [];

    scope.add(() => order.push('first'));
    scope.add({ dispose: () => order.push('second') });

    const btn = document.createElement('button');
    let clicks = 0;
    scope.on(btn, 'click', () => clicks++);
    btn.click();
    expect(clicks).toBe(1);

    const child = scope.child();
    child.add(() => order.push('child'));

    expect(scope.disposed).toBe(false);
    expect(scope.signal.aborted).toBe(false);

    scope.dispose();

    expect(scope.disposed).toBe(true);
    expect(scope.signal.aborted).toBe(true);
    expect(child.disposed).toBe(true);
    expect(order).toEqual(['child', 'second', 'first']);

    // Listener was removed
    btn.click();
    expect(clicks).toBe(1);

    // Dispose is idempotent
    scope.dispose();
    expect(order).toEqual(['child', 'second', 'first']);
  });

  test('cancels pending timeouts and intervals on dispose', () => {
    vi.useFakeTimers();
    try {
      const scope = createScope();
      const onTimeout = vi.fn();
      const onInterval = vi.fn();
      scope.timeout(onTimeout, 50);
      scope.interval(onInterval, 20);

      vi.advanceTimersByTime(45);
      expect(onInterval).toHaveBeenCalledTimes(2);
      expect(onTimeout).not.toHaveBeenCalled();

      scope.dispose();
      vi.advanceTimersByTime(200);
      expect(onInterval).toHaveBeenCalledTimes(2);
      expect(onTimeout).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  test('adding to an already-disposed scope runs cleanup immediately', () => {
    const scope = createScope();
    scope.dispose();
    const fn = vi.fn();
    scope.add(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
