/**
 * Compress class names: `hero-title` → `a`, in `<style>` and in every
 * `class=""` alike (Outlook conditionals too). The most used names get the
 * shortest ones.
 *
 * Only names that a rule styles and that are written out in a class attribute
 * change. A name stays when something else may use it: template code
 * (`card-$type`, `#set($look = "promo")`), `[class*="…"]` selectors, scripts,
 * and names inboxes or sending tools look for. When template code could put any name
 * in (`class="$data.look"`, `#parse`), the email is left as it is.
 */
import { VELOCITY_SYNTAX_RE, lexVelocity } from '../templating/velocity';
import { CSS_WHITELIST } from '../production';

/** Template code is blanked to these, at the same length, so places in the text stay the same. */
const VALUE = '\uE000';
const LOGIC = '\uE001';
const CODE_RE = /[\uE000\uE001]/;
const CODE_RUN_RE = /[\uE000\uE001]+/g;

/** Directives that write nothing themselves. */
const SILENT = new Set(['if', 'elseif', 'else', 'end', 'set', 'foreach', 'break', 'stop', 'macro']);

const TAG_RE = /<[a-z](?:"[^"]*"|'[^']*'|[^'">])*>/gi;
const ATTR_RE = /([^\s=>"'/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g;
const BLOCK_RE = /(<(style|script)\b[^>]*>)([\s\S]*?)<\/\2\s*>/gi;
const CSS_TOKEN_RE = /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[{};]/g;
const SELECTOR_RE = /\/\*[\s\S]*?\*\/|\[[^\]]*\]|"[^"]*"|'[^']*'|\.(?!\d)((?:[\w-]|[^\u0000-\u007F]|\\[0-9a-f]{1,6}\s?|\\[^\n])+)/gi; // eslint-disable-line no-control-regex
const WORD_RE = /[A-Za-z_][\w-]*/g;

const unescapeCss = (s: string) => s.replace(/\\(?:([0-9a-f]{1,6})\s?|([^\n]))/gi, (_m, hex?: string, c?: string) => (hex ? String.fromCodePoint(Math.min(0x10ffff, parseInt(hex, 16))) : c!));
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** `card-` and template code as what it can come to: `^card-.*$`. */
const patternOf = (token: string) => new RegExp(`^${token.split(CODE_RUN_RE).map(escapeRe).join('.*')}$`, 'i');

/** Names inboxes add or look for, and sending tools' own. */
const HOOKS = [
  ...CSS_WHITELIST.filter((s) => s.startsWith('.')).map((s) => new RegExp(`^${escapeRe(s.slice(1)).replace(/\\\*/g, '.*')}$`, 'i')),
  /^mkt/i,
];

/** a, b … z, a0 … zz, a00 …; never "ad…", which ad blockers hide. */
function* shortNames(): Generator<string> {
  const first = 'abcdefghijklmnopqrstuvwxyz';
  const rest = `${first}0123456789`;
  let list = first.split('');
  for (;;) {
    for (const n of list) if (!n.startsWith('ad')) yield n;
    list = list.flatMap((n) => rest.split('').map((c) => n + c));
  }
}

/** The email with its template code blanked, and that code; null when it can bring in markup from elsewhere. */
function blank(html: string): { text: string; code: string[] } | null {
  if (!VELOCITY_SYNTAX_RE.test(html)) return { text: html, code: [] };
  const tokens = lexVelocity(html).filter((t) => t.kind !== 'text');
  const own = new Set(tokens.filter((t) => t.name === 'macro').map((t) => /^#\{?macro\}?\s*\(\s*([\w-]+)/.exec(t.text)?.[1]));
  let text = '';
  let at = 0;
  for (const t of tokens) {
    if (t.kind === 'directive' && !SILENT.has(t.name!) && !own.has(t.name)) return null;
    const silent = t.kind === 'comment' || (t.kind === 'directive' && SILENT.has(t.name!));
    text += html.slice(at, t.start) + (silent ? LOGIC : VALUE).repeat(t.end - t.start);
    at = t.end;
  }
  return { text: text + html.slice(at), code: tokens.map((t) => t.text) };
}

/** Is this code a variable the email itself only sets to plain texts? Its values are then known. */
function isKnown(ref: string, code: string[]): boolean {
  const name = /^\$!?\{?([A-Za-z_][\w-]*)\}?$/.exec(ref)?.[1];
  if (!name) return false;
  const sets = code.filter((c) => new RegExp(`^#\\{?set\\}?\\s*\\(\\s*\\$!?\\{?${escapeRe(name)}\\}?\\s*=`).test(c));
  return sets.length > 0 && sets.every((c) => /=\s*(?:"[^"$#]*"|'[^']*')\s*\)$/.test(c)) && !code.some((c) => new RegExp(`^#\\{?foreach\\}?\\s*\\(\\s*\\$!?\\{?${escapeRe(name)}\\b`).test(c));
}

interface Place {
  start: number;
  end: number;
  name: string;
}

export function compressClassNames(html: string): string {
  if (!html || !/<style\b/i.test(html)) return html;
  const blanked = blank(html);
  if (!blanked) return html;
  const { text, code } = blanked;

  const styled: Place[] = [];
  const worn: Place[] = [];
  /** Names to leave alone, and what others may come to. */
  const keep = new Set<string>();
  const patterns: RegExp[] = [];
  /** Parts of names `[class*="…"]` selectors look for. */
  const parts: string[] = [];
  let unknown = false;
  const keepWords = (s: string) => (s.match(WORD_RE) || []).forEach((w) => keep.add(w));
  // Only texts in the code can end up as a class name.
  code.forEach((c) => (c.startsWith('#[[') ? [c] : c.match(/"[^"]*"|'[^']*'/g) || []).forEach(keepWords));

  /* ---------- CSS ---------- */

  const selector = (css: string, from: number) => {
    for (const m of css.matchAll(SELECTOR_RE)) {
      if (m[0][0] === '[') {
        const value = /^\[\s*class\s*[~|^$*]?=\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]*))/i.exec(m[0]);
        if (!value) continue;
        const looked = value[1] ?? value[2] ?? value[3];
        if (CODE_RE.test(looked)) unknown = true;
        parts.push(...looked.toLowerCase().split(/\s+/).filter(Boolean));
      } else if (m[1]) {
        const start = from + m.index! + 1;
        if (CODE_RE.test(m[1])) patterns.push(patternOf(unescapeCss(m[1])));
        // The space that ends an escape (`.\31 0`) belongs to it.
        else styled.push({ start, end: start + m[1].length, name: unescapeCss(m[1]) });
      }
    }
  };
  const sheet = (css: string, from: number) => {
    let at = 0;
    for (const m of css.matchAll(CSS_TOKEN_RE)) {
      if (m[0].length > 1) continue;
      if (m[0] === '{') {
        const prelude = css.slice(at, m.index);
        if (/^(?:\s|[\uE000\uE001]|\/\*[\s\S]*?\*\/|<!--|-->)*@/.test(prelude)) (prelude.match(/\.[A-Za-z_-][\w-]*/g) || []).forEach((n) => keep.add(n.slice(1)));
        else selector(prelude, from + at);
      }
      at = m.index! + 1;
    }
  };

  /* ---------- markup ---------- */

  let markup = text.replace(BLOCK_RE, (whole, open: string, tag: string, inner: string, at: number) => {
    if (tag.toLowerCase() === 'style') sheet(inner, at + open.length);
    else keepWords(inner);
    return ' '.repeat(whole.length);
  });
  for (const tag of markup.matchAll(TAG_RE)) {
    const name = /^<[^\s/>]+/.exec(tag[0])![0].length;
    for (const a of tag[0].slice(name).matchAll(ATTR_RE)) {
      if (a[1].toLowerCase() !== 'class' || !a[2]) continue;
      const quoted = /^["']/.test(a[2]);
      const value = quoted ? a[2].slice(1, -1) : a[2];
      const from = tag.index! + name + a.index! + a[0].length - a[2].length + (quoted ? 1 : 0);
      for (const t of value.matchAll(/\S+/g)) {
        const start = from + t.index!;
        const end = start + t[0].length;
        // Written with entities: not the name the CSS has.
        if (t[0].includes('&')) unknown = true;
        else if (!CODE_RE.test(t[0])) worn.push({ start, end, name: t[0] });
        else if (t[0].replace(CODE_RUN_RE, '')) patterns.push(patternOf(t[0]));
        else if (t[0].includes(VALUE)) {
          const refs = lexVelocity(html.slice(start, end)).filter((r) => r.kind !== 'text' && !(r.kind === 'directive' && SILENT.has(r.name!)) && r.kind !== 'comment');
          // Two values side by side make a name neither of them is.
          if (refs.length !== 1 || !isKnown(refs[0].text, code)) unknown = true;
        }
      }
    }
  }
  markup = '';
  if (unknown || !styled.length || !worn.length) return html;

  /* ---------- new names ---------- */

  const spellings = new Map<string, Set<string>>();
  [...styled, ...worn].forEach(({ name }) => {
    const low = name.toLowerCase();
    (spellings.get(low) || spellings.set(low, new Set()).get(low)!).add(name);
  });
  const taken = new Set([...spellings.keys(), ...Array.from(keep, (k) => k.toLowerCase())]);
  const mayMatch = (name: string) => HOOKS.some((h) => h.test(name)) || patterns.some((p) => p.test(name)) || parts.some((p) => name.toLowerCase().includes(p));
  const inCss = new Set(styled.map((p) => p.name));
  const uses = new Map<string, number>();
  worn.forEach(({ name }) => inCss.has(name) && uses.set(name, (uses.get(name) || 0) + 1));
  const names = Array.from(uses.keys()).filter((n) => !keep.has(n) && spellings.get(n.toLowerCase())!.size === 1 && !mayMatch(n));
  if (!names.length) return html;
  styled.forEach(({ name }) => uses.has(name) && uses.set(name, uses.get(name)! + 1));
  // Array sort is stable: as often used, the first in the email comes first.
  names.sort((a, b) => uses.get(b)! - uses.get(a)!);

  const next = shortNames();
  const free = () => {
    for (;;) {
      const n = next.next().value as string;
      if (!taken.has(n) && !mayMatch(n)) return n;
    }
  };
  const renamed = new Map<string, string>();
  let short = free();
  names.forEach((n) => {
    if (short.length >= n.length) return;
    renamed.set(n, short);
    short = free();
  });
  if (!renamed.size) return html;

  let out = '';
  let at = 0;
  [...styled, ...worn]
    .filter((p) => renamed.has(p.name))
    .sort((a, b) => a.start - b.start)
    .forEach((p) => {
      out += html.slice(at, p.start) + renamed.get(p.name);
      at = p.end;
    });
  return out + html.slice(at);
}
