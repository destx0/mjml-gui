/** Tags of an email's HTML with their places, without a DOM: what is found is marked and cut in the source itself. */
export interface Tag {
  name: string;
  start: number;
  end: number;
  attrs: Record<string, string>;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', '#38': '&', '#x26': '&' };
export const unescape = (s: string) => s.replace(/&(#?\w+);/g, (m, e: string) => NAMED[e.toLowerCase()] ?? (/^#\d+$/.test(e) ? String.fromCodePoint(Number(e.slice(1))) : /^#x[\da-f]+$/i.test(e) ? String.fromCodePoint(parseInt(e.slice(2), 16)) : m));
export const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export function tagsOf(html: string, names: string): Tag[] {
  const re = new RegExp(`<(${names})\\b((?:"[^"]*"|'[^']*'|[^'">])*)>`, 'gi');
  const out: Tag[] = [];
  for (const m of html.matchAll(re)) {
    const attrs: Record<string, string> = {};
    for (const a of m[2].matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attrs[a[1].toLowerCase()] ??= unescape(a[2] ?? a[3] ?? a[4] ?? '').trim();
    out.push({ name: m[1].toLowerCase(), start: m.index, end: m.index + m[0].length, attrs });
  }
  return out;
}

/** What shows between `from` and its closing tag. */
export function textAfter(html: string, tag: Tag): string {
  const close = html.slice(tag.end).search(new RegExp(`</${tag.name}\\s*>`, 'i'));
  const inside = close < 0 ? '' : html.slice(tag.end, tag.end + close);
  const text = unescape(inside.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ')).replace(/(?:[\s\u00a0]|\u200b|\u200c|\u200d|\u034f)+/g, ' ').trim();
  return text || tagsOf(inside, 'img').map((i) => i.attrs.alt).find(Boolean) || '';
}
