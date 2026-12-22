/** "A setting changed", for the ones not kept in the app preferences. */
const listeners: (() => void)[] = [];

export const touchSettings = () => listeners.slice().forEach((fn) => fn());

export function onEvent(fn: () => void): () => void {
  listeners.push(fn);
  return () => {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}
