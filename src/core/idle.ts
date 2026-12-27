/** Runs `run` when the page has nothing else to do, `timeout` ms from now at the latest. Returns how to call it off. */
export function whenIdle(run: () => void, timeout = 2000): () => void {
  if (typeof requestIdleCallback !== 'function') {
    const timer = setTimeout(run, 50);
    return () => clearTimeout(timer);
  }
  const id = requestIdleCallback(() => run(), { timeout });
  return () => cancelIdleCallback(id);
}

export const idle = (timeout?: number): Promise<void> => new Promise((done) => void whenIdle(done, timeout));
