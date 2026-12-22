/** The last colours picked, in any project (kept in this browser). */
const KEY = 'mjml-recent-colors';
const MAX = 12;

export function recentColors(): string[] {
  try {
    const list = JSON.parse(globalThis.localStorage?.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string').slice(0, MAX) : [];
  } catch {
    return [];
  }
}

/** `#abc` and `#AABBCC` are one colour. */
const same = (c: string) => {
  const v = c.trim().toLowerCase();
  return /^#[0-9a-f]{3}$/.test(v) ? `#${v.slice(1).split('').map((x) => x + x).join('')}` : v;
};

/** Remember a colour someone chose (not variables, `transparent` or half-typed values). */
export function rememberColor(color: string): void {
  const v = same(color || '');
  if (!/^(#[0-9a-f]{6}([0-9a-f]{2})?|(?:rgb|hsl)a?\([^)]+\)|[a-z]{3,20})$/.test(v) || ['transparent', 'inherit', 'none', 'initial', 'currentcolor'].includes(v)) return;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify([v, ...recentColors().filter((c) => same(c) !== v)].slice(0, MAX)));
  } catch {
    // storage unavailable
  }
}
