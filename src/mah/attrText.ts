/**
 * An attribute's value, to and from the source. What is written between its
 * quotes is kept as it is; only a quote that would end it early is escaped.
 */
import { closingQuote, velocityEnd } from './velocityText';

/** Read back between these quotes, is it all of the value? */
const fits = (value: string, quote: string) => !value.includes(quote) || closingQuote(value + quote, quote, 0) === value.length;

/** The value in pieces: Velocity (its quotes are its own) and what is around it. */
function pieces(value: string): { text: string; velocity: boolean }[] {
  const out: { text: string; velocity: boolean }[] = [];
  let from = 0;
  for (let i = 0; i < value.length; i++) {
    // `##` is a colour or a link here, not a note.
    const starts = value[i] === '$' || (value[i] === '#' && value[i + 1] !== '#' && value[i + 1] !== '*');
    const end = starts ? velocityEnd(value, i) : -1;
    if (end <= i) continue;
    if (i > from) out.push({ text: value.slice(from, i), velocity: false });
    out.push({ text: value.slice(i, end), velocity: true });
    from = end;
    i = end - 1;
  }
  if (from < value.length) out.push({ text: value.slice(from), velocity: false });
  return out;
}

/** The value with what isn't Velocity changed. */
export const outsideVelocity = (value: string, change: (text: string) => string) => pieces(value).map((p) => (p.velocity ? p.text : change(p.text))).join('');

/** `"` as `&quot;`, but not in Velocity, which would no longer run. */
export const escapeQuotes = (value: string): string => (value.includes('"') ? outsideVelocity(value, (s) => s.replace(/"/g, '&quot;')) : value);

/** CSS strings are the same in either quotes: `"A", 'B'` → `'A', 'B'`. */
const CSS_STRINGS = /^(?:[^"']|"[^"']*"|'[^"']*')*$/;
const singleQuoted = (style: string): string =>
  CSS_STRINGS.test(pieces(style).map((p) => (p.velocity ? '' : p.text)).join('')) ? outsideVelocity(style, (s) => s.replace(/"/g, "'")) : escapeQuotes(style);

/** `name="value"`, so that it reads back as the same value. */
export function printAttr(name: string, value: string | null): string {
  if (value === null) return name;
  const quote = value.includes('"') && !value.includes("'") ? "'" : '"';
  if (fits(value, quote)) return `${name}=${quote}${value}${quote}`;
  if (quote === '"' && fits(value, "'")) return `${name}='${value}'`;
  const safe = name === 'style' ? singleQuoted(value) : escapeQuotes(value);
  // Velocity that is never closed: every quote counts.
  return `${name}="${fits(safe, '"') ? safe : value.replace(/"/g, '&quot;')}"`;
}

const CHARS: Record<string, string> = { quot: '"', '#34': '"', '#x22': '"', apos: "'", '#39': "'", '#x27': "'", amp: '&', lt: '<', gt: '>' };

/**
 * A value as people read it: `It's 5&quot; wide` → `It's 5" wide`. Left as
 * written is what would mean something else once it is written back
 * (`&amp;nbsp;`, `&lt;b>`), and what can't be seen (`&nbsp;`).
 */
export function readableValue(raw: string): string {
  if (!raw.includes('&')) return raw;
  const markup = /&lt;(?=[a-z/!])/i.test(raw);
  return raw.replace(/&(quot|#34|#x22|apos|#39|#x27|amp|lt|gt);/gi, (code, name: string, at: number) => {
    const key = name.toLowerCase();
    if (key === 'amp' && /^#?\w+;/.test(raw.slice(at + code.length))) return code;
    if (markup && (key === 'lt' || key === 'gt')) return code;
    return CHARS[key];
  });
}
