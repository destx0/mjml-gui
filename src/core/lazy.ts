/**
 * A module loaded on first use and kept. A failed load (offline, or a new
 * build replaced the file) is tried again on the next call, not remembered.
 */
export function lazy<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | null = null;
  return () =>
    (loading ??= load().catch((err: unknown) => {
      loading = null;
      throw err;
    }));
}
