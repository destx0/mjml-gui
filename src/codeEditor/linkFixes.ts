/**
 * Addresses an email program may cut or refuse, made whole: spaces, line
 * breaks, accents and lone % signs in href="" (and in http(s) images) are
 * written as an address has them. Only what has one clear fix: Velocity, and
 * the placeholders of sending tools (`{{link}}`, `%%link%%`, `*|LINK|*`,
 * `[link]`), stay as written, and so do cid:, data: and #anchors.
 */
import { templateRanges } from '../outputMode';

/** Stand-ins for template code while the rest is read: D before one with a directive in it. */
const [OPEN, CLOSE] = ['\uE000', '\uE001'];
const CODE = new RegExp(`${OPEN}D?(\\d+)${CLOSE}`, 'g');
const TAG = /<!--(?!\[if|<!|>)[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1\s*>|<[a-z][\w:-]*(?:"[^"]*"|'[^']*'|[^"'<>])*>/gi;
const ADDRESS = /(\s(href|src|background|action|poster)\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi;
const SPACE = '(?:[ \\t\\r\\n\\f\\u00A0]|&nbsp;|&#160;|&#xA0;|&#32;|&#x20;)';
const SPACES = new RegExp(`${SPACE}+`, 'gi');
const EDGES = new RegExp(`^${SPACE}+|${SPACE}+$`, 'gi');
/** What a sending tool fills in. */
const FILLED = String.raw`\{\{[\s\S]*?\}\}|\{[^{}]*\}|<%[\s\S]*?%>|\[\[[\s\S]*?\]\]|\[[^\]]*\]|%%[^%]*%%|\*\|[\s\S]*?\|\*|\|\|[^|]*\|\||%[a-z_][\w .-]*%`;
const PART = new RegExp(`(${OPEN}[^${CLOSE}]*${CLOSE}|${FILLED})|(${SPACE})|%(?![0-9a-f]{2}|${OPEN})|[^\\u0000-\\u007F]`, 'giu');

const encode = (text: string) =>
  text.replace(PART, (m, kept?: string, space?: string) => {
    if (kept) return m;
    if (space) return '%20';
    if (m === '%') return '%25';
    return /^[\uD800-\uDFFF\uE000-\uE001]$/.test(m) ? m : encodeURIComponent(m);
  });

function whole(raw: string): string {
  const starts = raw.replace(EDGES, '');
  if (!starts || /^(#|cid:|data:|javascript:|file:|blob:)/i.test(starts)) return raw;
  // Conditions in an address: a space beside one may belong to the code.
  if (raw.includes(`${OPEN}D`)) return raw.replace(new RegExp(`([^\\s${CLOSE}]) +(?=[^\\s${OPEN}])`, 'g'), '$1%20');
  if (/^(tel|sms):/i.test(starts)) return starts.replace(/^[^?]*/, (n) => n.replace(SPACES, '')).replace(/\?[\s\S]*$/, encode);
  if (/^mailto:/i.test(starts)) return encode(starts.replace(/\s*[\r\n]+\s*/g, ' '));
  // Wrapped by a formatter: browsers leave the break out too.
  const line = starts.replace(/[ \t]*[\r\n\t\f]+[ \t]*/g, '').replace(/^(https?)\s*:\s*\/\s*\/\s*/i, '$1://');
  const host = /^https?:\/\/[^/?#\uE000{[%*|<]*/i.exec(line)?.[0] ?? '';
  return host.replace(SPACES, '') + encode(line.slice(host.length));
}

/** The email with its addresses made whole, and how many needed it. */
export function repairLinks(src: string): { text: string; count: number } {
  const kept: string[] = [];
  let masked = '';
  let at = 0;
  for (const [a, b] of templateRanges(src)) {
    const code = src.slice(a, b);
    masked += `${src.slice(at, a)}${OPEN}${code[0] === '#' ? 'D' : ''}${kept.push(code) - 1}${CLOSE}`;
    at = b;
  }
  masked += src.slice(at);
  let count = 0;
  const text = masked.replace(TAG, (tag) =>
    /^<(!--|style|script)/i.test(tag)
      ? tag
      : tag.replace(ADDRESS, (m, before: string, name: string, double?: string, single?: string) => {
          const value = double ?? single ?? '';
          // An image of the folder is found by its name, as it is written.
          if (name.toLowerCase() !== 'href' && !/^\s*https?\s*:/i.test(value)) return m;
          const now = whole(value);
          if (now === value) return m;
          count++;
          const quote = double === undefined ? "'" : '"';
          return `${before}${quote}${now}${quote}`;
        }),
  );
  return { text: text.replace(CODE, (_, i: string) => kept[Number(i)]), count };
}
