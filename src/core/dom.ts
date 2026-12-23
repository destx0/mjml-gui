/**
 * Shared DOM, formatting and platform helpers.
 * Leaf module: zero feature dependencies.
 */

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | undefined> = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.keys(attrs).forEach((key) => {
    const value = attrs[key];
    if (value === undefined || value === false) return;
    if (key === 'html') node.innerHTML = String(value);
    else node.setAttribute(key, value === true ? '' : String(value));
  });
  children.forEach((child) => child && node.append(child));
  return node;
}

const HTML_ESC: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};

/** Escape HTML special characters (`&`, `<`, `>`, `"`). */
export const esc = (text: string): string => text.replace(/[&<>"]/g, (c) => HTML_ESC[c]!);

/** Simple singular/plural formatter (`1 item`, `3 items`). */
export const plural = (n: number, word: string, pluralWord = `${word}s`): string =>
  `${n} ${n === 1 ? word : pluralWord}`;

/** Format a byte count in decimal KB (`4.2 KB`, `102 KB`). */
export const kb = (bytes: number): string => `${(bytes / 1000).toFixed(bytes < 10000 ? 1 : 0)} KB`;

export const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

/** Shortcut hint formatted for the current platform (`⌘S` on macOS, `Ctrl+S` elsewhere). */
export const keyHint = (key: string): string => (isMac ? `⌘${key}` : `Ctrl+${key}`);
/** The same with Alt (`⌥⌘K`, `Ctrl+Alt+K`). */
export const altKeyHint = (key: string): string => (isMac ? `⌥⌘${key}` : `Ctrl+Alt+${key}`);
