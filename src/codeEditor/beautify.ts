/**
 * Beautify (Studio's Format, Shift+Alt+F): lays out minified or messy email
 * HTML with one tag per line and two-space indents, safely for email and
 * Velocity.
 *
 * It only ever changes whitespace, and only where whitespace means nothing:
 * - Velocity stays whole: `#if(…)`/`#foreach`/`#else`/`#end` (braced too)
 *   indent like tags, `##` comments keep their line end, `$refs` and
 *   directives inside tags and attributes are left as they are.
 * - Outlook conditional comments (`<!--[if mso]>`, `<!--[if !mso]><!-->`)
 *   indent their content when it is whole; ghost-table halves
 *   (`<!--[if mso]><table><tr><td><![endif]-->`) stay on one line.
 * - An element with only text and inline tags in it stays on one line when
 *   it fits. A longer one is broken only where it had a space, so none is
 *   added inside cells, links or headings.
 * - A directive has a line of its own where it had spaces around it; long
 *   conditions break after `&&` and `||`, long tags after each attribute.
 * - No whitespace is added next to a `display:inline-block` column (a gap
 *   there would wrap hybrid columns).
 * - `<pre>`, `<textarea>` and `<script>` are kept as they are; `<style>` is
 *   laid out rule by rule (as it is if Velocity is in it).
 *
 * The result is checked: with all whitespace taken out it must equal the
 * input, or nothing is changed.
 */

export type BeautifyResult = { ok: true; text: string; changed: boolean } | { ok: false; error: string };

const INDENT = '  ';
/** HTML whitespace (not \s: a no-break space is text). */
const WS = /[ \t\n\r\f]/;
const WS_RUN = /[ \t\n\r\f]+/g;

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
/** Elements laid out on their own lines; anything else (span, a, img, unknown tags) flows with the text. */
const BLOCK = new Set([
  'html', 'head', 'body', 'title', 'meta', 'link', 'style', 'script', 'base', 'noscript',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'colgroup', 'col',
  'div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'center', 'blockquote', 'section', 'article', 'header', 'footer', 'nav', 'main', 'aside',
  'hr', 'form', 'fieldset', 'figure', 'figcaption', 'address', 'pre', 'xml',
]);
/** Kept exactly as they are, start tag to end tag. */
const RAW = new Set(['script', 'style', 'pre', 'textarea']);

type VtlKind = 'open' | 'mid' | 'end' | 'line' | 'lineComment' | 'comment';
type TokBody =
  | { t: 'open'; name: string; raw: string; ws: boolean; void: boolean; ib: boolean }
  | { t: 'close'; name: string; raw: string; ws: boolean }
  | { t: 'raw'; name: string; raw: string; ws: boolean }
  | { t: 'text'; raw: string; ws: boolean }
  | { t: 'comment'; raw: string; ws: boolean }
  | { t: 'condOpen'; raw: string; ws: boolean }
  | { t: 'condClose'; raw: string; ws: boolean }
  | { t: 'decl'; raw: string; ws: boolean }
  | { t: 'vtl'; kind: VtlKind; raw: string; ws: boolean };
/** A token, with where it is in the source (`end` exclusive). */
export type Tok = TokBody & { start: number; end: number };

export const isBlockName = (name: string) => BLOCK.has(name) || name.includes(':');

/* ---------------- scanning ---------------- */

/** The end (exclusive) of a quoted Velocity string starting at `i`, or -1. */
function skipString(s: string, i: number): number {
  const q = s[i];
  const end = s.indexOf(q, i + 1);
  return end < 0 ? -1 : end + 1;
}

/** `s[i]` is `(` or `[` or `{`: the end (exclusive) of the balanced group, strings skipped; -1 if open. */
function skipGroup(s: string, i: number): number {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '"' || c === "'") {
      const e = skipString(s, j);
      if (e < 0) return -1;
      j = e - 1;
    } else if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      depth--;
      if (depth === 0) return j + 1;
    }
  }
  return -1;
}

const DIRECTIVE = /^#(\{)?(elseif|else|end|if|foreach|macro|define|set|parse|include|evaluate|break|stop)(\})?/;
const KIND: Record<string, VtlKind> = {
  if: 'open', foreach: 'open', macro: 'open', define: 'open',
  elseif: 'mid', else: 'mid', end: 'end',
  set: 'line', parse: 'line', include: 'line', evaluate: 'line', break: 'line', stop: 'line',
};
const NEEDS_ARGS = new Set(['if', 'elseif', 'foreach', 'macro', 'define', 'set', 'parse', 'include', 'evaluate']);

/** A Velocity directive or comment at `i`: its end and kind, or null when the `#` is just text. */
function scanDirective(s: string, i: number): { end: number; kind: VtlKind } | null {
  if (s.startsWith('##', i)) {
    const nl = s.slice(i).search(/[\r\n]/);
    return { end: nl < 0 ? s.length : i + nl, kind: 'lineComment' };
  }
  if (s.startsWith('#*', i)) {
    const e = s.indexOf('*#', i + 2);
    return e < 0 ? null : { end: e + 2, kind: 'comment' };
  }
  const m = DIRECTIVE.exec(s.slice(i, i + 12));
  if (!m) return null;
  const [all, lb, name, rb] = m;
  if (!!lb !== !!rb) return null;
  let end = i + all.length;
  // `#end` must not be the start of `#endless`.
  if (!lb && /[A-Za-z0-9_]/.test(s[end] || '')) return null;
  if (NEEDS_ARGS.has(name)) {
    let j = end;
    while (j < s.length && (s[j] === ' ' || s[j] === '\t')) j++;
    if (s[j] !== '(') return null;
    const e = skipGroup(s, j);
    if (e < 0) return null;
    end = e;
  }
  return { end, kind: KIND[name] };
}

/** A `$ref` at `i` (with any calls, indexes and braces): its end, or `i` when it is not one. */
function scanRef(s: string, i: number): number {
  let j = i + 1;
  if (s[j] === '!') j++;
  if (s[j] === '{') {
    const e = skipGroup(s, j);
    return e < 0 ? i : e;
  }
  if (!/[A-Za-z_]/.test(s[j] || '')) return i;
  for (;;) {
    while (/[\w-]/.test(s[j] || '')) j++;
    if (s[j] === '(' || s[j] === '[') {
      const e = skipGroup(s, j);
      if (e < 0) return j;
      j = e;
      continue;
    }
    if (s[j] === '.' && /[A-Za-z_]/.test(s[j + 1] || '')) {
      j++;
      continue;
    }
    return j;
  }
}

/** A start or end tag at `i` (`<` then a letter, or `</`): its end, or -1 when it isn't closed. */
function scanTag(s: string, i: number): number {
  let j = i + 1;
  let quote = '';
  while (j < s.length) {
    const c = s[j];
    if (quote) {
      if (c === quote) quote = '';
      else if (c === '$') {
        // href="$link.get("url")": the call's quotes aren't the attribute's.
        const e = scanRef(s, j);
        if (e > j) {
          j = e;
          continue;
        }
      } else if (c === '#') {
        const d = scanDirective(s, j);
        if (d && d.kind !== 'lineComment') {
          j = d.end;
          continue;
        }
      }
      j++;
      continue;
    }
    if (c === '>') return j + 1;
    if (c === '"' || c === "'") {
      // Only a value's opening quote: after `=` (spaces allowed).
      let k = j - 1;
      while (k > i && WS.test(s[k])) k--;
      if (s[k] === '=') quote = c;
    } else if (c === '#') {
      const d = scanDirective(s, j);
      if (d && d.kind !== 'lineComment') {
        j = d.end;
        continue;
      }
    } else if (c === '$') {
      const e = scanRef(s, j);
      if (e > j) {
        j = e;
        continue;
      }
    }
    j++;
  }
  return -1;
}

const COND_OPEN = /^<!--\[if[^\]]*\]>(<!-->)?/i;
const COND_CLOSE = /^(<!--)?<!\[endif\]-->/i;

/** The source as tags, text words, comments, conditional comments and Velocity (offsets kept). */
export function tokenize(s: string): Tok[] {
  const toks: Tok[] = [];
  let ws = false;
  let i = 0;
  let word = '';
  let wordWs = false;
  let wordStart = 0;
  const flushWord = () => {
    if (word) toks.push({ t: 'text', raw: word, ws: wordWs, start: wordStart, end: wordStart + word.length });
    word = '';
  };
  const push = (tok: TokBody) => {
    flushWord();
    toks.push({ ...tok, start: i, end: i + tok.raw.length } as Tok);
    ws = false;
  };
  while (i < s.length) {
    const c = s[i];
    if (WS.test(c)) {
      flushWord();
      ws = true;
      i++;
      continue;
    }
    const startWord = () => {
      if (!word) {
        wordWs = ws;
        wordStart = i;
      }
      ws = false;
    };
    if (c === '<') {
      const rest = s.slice(i, i + 64);
      let m: RegExpExecArray | null;
      if ((m = COND_OPEN.exec(rest))) {
        push({ t: 'condOpen', raw: m[0], ws: word ? false : ws });
        i += m[0].length;
        continue;
      }
      if ((m = COND_CLOSE.exec(rest))) {
        push({ t: 'condClose', raw: m[0], ws: word ? false : ws });
        i += m[0].length;
        continue;
      }
      if (rest.startsWith('<!--')) {
        const e = s.indexOf('-->', i + 4);
        const end = e < 0 ? s.length : e + 3;
        push({ t: 'comment', raw: s.slice(i, end), ws: word ? false : ws });
        i = end;
        continue;
      }
      if (rest.startsWith('<!') || rest.startsWith('<?')) {
        const e = s.indexOf('>', i);
        const end = e < 0 ? s.length : e + 1;
        push({ t: 'decl', raw: s.slice(i, end), ws: word ? false : ws });
        i = end;
        continue;
      }
      const close = s[i + 1] === '/';
      const nm = /^[A-Za-z][\w:.-]*/.exec(s.slice(i + (close ? 2 : 1), i + 80));
      const end = nm ? scanTag(s, i) : -1;
      if (nm && end > 0) {
        const name = nm[0].toLowerCase();
        const raw = s.slice(i, end);
        const tws = word ? false : ws;
        if (close) {
          push({ t: 'close', name, raw, ws: tws });
          i = end;
          continue;
        }
        if (RAW.has(name) && !raw.endsWith('/>')) {
          const re = new RegExp(`</${name}[ \\t\\n\\r\\f]*>`, 'i');
          const m2 = re.exec(s.slice(end));
          const stop = m2 ? end + m2.index + m2[0].length : s.length;
          push({ t: 'raw', name, raw: s.slice(i, stop), ws: tws });
          i = stop;
          continue;
        }
        push({
          t: 'open',
          name,
          raw,
          ws: tws,
          void: VOID.has(name) || raw.endsWith('/>'),
          ib: /display[ \t\n\r\f]*:[ \t\n\r\f]*inline-block/i.test(raw),
        });
        i = end;
        continue;
      }
      startWord();
      word += c;
      i++;
      continue;
    }
    if (c === '#') {
      if (s.startsWith('#[[', i)) {
        // Unparsed content: text, kept whole.
        const e = s.indexOf(']]#', i + 3);
        const end = e < 0 ? s.length : e + 3;
        startWord();
        word += s.slice(i, end);
        i = end;
        continue;
      }
      const d = scanDirective(s, i);
      if (d) {
        push({ t: 'vtl', kind: d.kind, raw: s.slice(i, d.end), ws: word ? false : ws });
        i = d.end;
        continue;
      }
    }
    if (c === '$') {
      const e = scanRef(s, i);
      if (e > i) {
        startWord();
        word += s.slice(i, e);
        i = e;
        continue;
      }
    }
    startWord();
    word += c;
    i++;
  }
  flushWord();
  return toks;
}

/* ---------------- CSS in <style> ---------------- */

/** `<style>` content as lines with their depth, or null to keep it as it is. */
function formatCss(css: string): Array<[number, string]> | null {
  if (/#\{?(if|else|end|foreach|set|macro)\b|\$!?\{?[A-Za-z]/.test(css)) return null;
  const out: Array<[number, string]> = [];
  let depth = 0;
  let buf = '';
  let paren = 0;
  const squash = (t: string) => t.replace(WS_RUN, ' ').trim();
  const decl = (t: string) => {
    // `color:red` → `color: red` (declarations only; selectors keep their colons).
    const k = t.indexOf(':');
    return k > 0 && !/^@/.test(t) && !WS.test(t[k + 1] || ' ') ? `${t.slice(0, k + 1)} ${t.slice(k + 1)}` : t;
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") {
      const e = skipString(css, i);
      if (e < 0) return null;
      buf += css.slice(i, e);
      i = e - 1;
      continue;
    }
    if (c === '/' && css[i + 1] === '*') {
      const e = css.indexOf('*/', i + 2);
      if (e < 0) return null;
      if (squash(buf)) {
        buf += css.slice(i, e + 2);
      } else {
        out.push([depth, css.slice(i, e + 2)]);
        buf = '';
      }
      i = e + 1;
      continue;
    }
    if (c === '(') paren++;
    if (c === ')') paren = Math.max(0, paren - 1);
    if (paren) {
      buf += c;
      continue;
    }
    if (c === '{') {
      out.push([depth, `${squash(buf)} {`]);
      buf = '';
      depth++;
    } else if (c === ';') {
      const t = squash(buf);
      out.push([depth, depth ? `${decl(t)};` : `${t};`]);
      buf = '';
    } else if (c === '}') {
      const t = squash(buf);
      if (t) out.push([depth, decl(t)]);
      buf = '';
      depth--;
      if (depth < 0) return null;
      out.push([depth, '}']);
    } else buf += c;
  }
  const t = squash(buf);
  if (t) out.push([depth, t]);
  return depth === 0 ? out : null;
}

/** A `<style>` element's lines (relative depth), the tags on their own. */
function styleLines(raw: string): Array<[number, string]> | null {
  const open = /^<style[^>]*>/i.exec(raw);
  const close = /<\/style[ \t\n\r\f]*>$/i.exec(raw);
  if (!open || !close) return null;
  const inner = raw.slice(open[0].length, raw.length - close[0].length);
  if (!inner.trim()) return [[0, raw.replace(WS_RUN, ' ').replace(/> </, '><')]];
  const css = formatCss(inner);
  if (!css) return null;
  return [[0, open[0]], ...css.map(([d, t]): [number, string] => [d + 1, t]), [0, close[0]]];
}

/* ---------------- tags and conditions over several lines ---------------- */

/** Lines longer than this are broken; deep down, at least MIN_TEXT characters fit. */
const WIDTH = 140;
const MIN_TEXT = 80;
const widthAt = (indent: number) => Math.max(WIDTH, indent + MIN_TEXT);

/** Splits at `sep` outside quotes, brackets and Velocity; null when that can't be told. */
function splitStyle(value: string): string[] | null {
  const out: string[] = [];
  let from = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === '#' && scanDirective(value, i)) return null;
    if (c === '$') i = Math.max(i, scanRef(value, i) - 1);
    else if (c === '"' || c === "'" || c === '(') {
      const e = c === '(' ? skipGroup(value, i) : skipString(value, i);
      if (e < 0) return null;
      i = e - 1;
    } else if (c === '&') {
      // The `;` of `&quot;` ends no declaration.
      const entity = /^&#?\w+;/.exec(value.slice(i, i + 12));
      if (entity) i += entity[0].length - 1;
    } else if (c === ';') {
      out.push(value.slice(from, i + 1));
      from = i + 1;
    }
  }
  out.push(value.slice(from));
  return out.map((d) => (/["']/.test(d) ? d.trim() : d.replace(WS_RUN, ' ').trim())).filter(Boolean);
}

interface Attr {
  /** As it is written on one line. */
  text: string;
  /** A style's declarations, to put one per line. */
  decls?: string[];
}

/** A start tag's name and attributes; null: there is code between them, or something odd. */
function readTag(raw: string): { head: string; attrs: Attr[]; end: string } | null {
  const head = /^<[A-Za-z][\w:.-]*/.exec(raw)?.[0];
  if (!head) return null;
  const end = raw.endsWith('/>') ? '/>' : '>';
  const stop = raw.length - end.length;
  const attrs: Attr[] = [];
  let i = head.length;
  for (;;) {
    while (i < stop && WS.test(raw[i])) i++;
    if (i >= stop) return { head, attrs, end };
    const m = /^([^\s"'=<>#$]+)(?:=(["'])?)?/.exec(raw.slice(i, stop));
    if (!m) return null;
    const from = i;
    i += m[0].length;
    if (!m[2]) {
      while (m[0].endsWith('=') && i < stop && !WS.test(raw[i])) i = raw[i] === '$' ? Math.max(i + 1, scanRef(raw, i)) : i + 1;
      // `width = "1"`
      if (/^[ \t\n\r\f]*=/.test(raw.slice(i, stop)) || (m[0].endsWith('=') && WS.test(raw[from + m[0].length] || ' '))) return null;
      attrs.push({ text: raw.slice(from, i) });
      continue;
    }
    const open = i;
    while (i < stop && raw[i] !== m[2]) {
      const code = raw[i] === '$' ? scanRef(raw, i) : raw[i] === '#' ? scanDirective(raw, i)?.end ?? i : i;
      i = Math.max(i + 1, code);
    }
    if (i >= stop) return null;
    const value = raw.slice(open, i++);
    const decls = m[1].toLowerCase() === 'style' ? splitStyle(value) : null;
    const over = /[\r\n]/.test(value);
    const said = !over ? value : decls ? decls.join(' ') : m[1].toLowerCase() === 'class' && !/[#$]/.test(value) ? value.replace(WS_RUN, ' ').trim() : value;
    attrs.push({ text: `${m[1]}=${m[2]}${said}${m[2]}`, ...(decls && decls.length > 1 ? { decls } : null) });
  }
}

const oneLineTag = (raw: string) => {
  const tag = readTag(raw);
  if (!tag) return raw;
  const text = [tag.head, ...tag.attrs.map((x) => x.text)].join(' ');
  return text + (tag.end === '/>' && WS.test(raw[raw.length - 3]) ? ' />' : tag.end);
};
/** Its length with spaces after each `;`: what decides, so formatting twice changes nothing. */
const tagLength = (raw: string) => {
  const tag = readTag(raw);
  return tag ? tag.attrs.reduce((n, x) => n + 1 + (x.decls ? x.decls.join(' ').length + 8 : x.text.length), tag.head.length + 3) : raw.length;
};

/** A start tag with an attribute per line, and a long style with a declaration per line. */
function tallTag(raw: string, indent: number): string {
  const tag = readTag(raw);
  if (!tag) return raw;
  const pad = ' '.repeat(indent);
  const lines = tag.attrs.map(({ text, decls }) => {
    if (!decls || indent + 2 + decls.join(' ').length + 8 <= widthAt(indent)) return `${pad}  ${text}`;
    const quote = text[6];
    return `${pad}  style=${quote}\n${decls.map((d) => `${pad}    ${d}\n`).join('')}${pad}  ${quote}`;
  });
  return `${tag.head}\n${lines.join('\n')}\n${pad}${tag.end}`;
}

/** Where `&&` and `||` stand in `code`, `depth` brackets deep. */
function operators(code: string, depth: number): number[] {
  const at: number[] = [];
  let deep = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '"' || c === "'") {
      const e = skipString(code, i);
      if (e < 0) return [];
      i = e - 1;
    } else if ('([{'.includes(c)) deep++;
    else if (')]}'.includes(c)) deep--;
    else if (deep === depth && (code.startsWith('&&', i) || code.startsWith('||', i))) at.push(i++ + 2);
  }
  return at;
}

/** Spaces and line breaks outside texts in quotes as one space each. */
const squashCode = (code: string) =>
  code.replace(/"[^"]*"|'[^']*'|[ \t\r\n\f]+/g, (m) => (m[0] === '"' || m[0] === "'" ? m : ' ')).replace(/^(#\{?\w+\}?[ \t]*\() /, '$1').replace(/ \)$/, ')');

const cutAfter = (code: string, at: number[]) => [...at, code.length].map((e, i) => code.slice(i ? at[i - 1] : 0, e).trim()).filter(Boolean);

/**
 * A directive as it is laid out: a condition over several lines, or too long
 * for one, has each of its parts on a line; lists and maps over several
 * lines are only moved along.
 */
function directive(raw: string, indent: number): string {
  if (!/^#\{?(?:if|elseif|set|foreach)\b/.test(raw)) return raw;
  const tall = /[\r\n]/.test(raw.replace(/"[^"]*"|'[^']*'/g, ''));
  if (!tall && indent + raw.length <= widthAt(indent)) return raw;
  if (/^#\{?set\b/.test(raw) && /=\s*[[{]/.test(raw)) {
    const last = /\n([ \t]*)[^\n]*$/.exec(raw);
    const by = last ? indent - last[1].length : 0;
    return by && !/"[^"]*\n[^"]*"|'[^']*\n[^']*'/.test(raw) ? raw.replace(/\n([ \t]*)/g, (_m, had: string) => `\n${' '.repeat(Math.max(0, had.length + by))}`) : raw;
  }
  const code = squashCode(raw);
  const parts = cutAfter(code, operators(code, 1));
  const pad = '\n' + ' '.repeat(indent + 4);
  return parts
    .map((part, i) => {
      if (indent + 4 + part.length <= widthAt(indent)) return part;
      // The first part has the directive's own bracket in it.
      return cutAfter(part, operators(part, i ? 1 : 2)).join(`${pad}  `);
    })
    .join(pad);
}

/* ---------------- layout ---------------- */

type Entry =
  | { kind: 'tag'; name: string; ib: boolean }
  /** `inline`: how deep in links and spans it began; `before`, `after`: text without a space touches it (see `touch`). */
  | { kind: 'vtl'; block: boolean; inline: number; before: boolean; after: boolean; other: boolean }
  | { kind: 'cond' };

/** Tags that end an open one of these when they start (HTML's optional end tags). */
const AUTO_CLOSE: Record<string, string[]> = {
  td: ['td', 'th'],
  th: ['td', 'th'],
  tr: ['td', 'th', 'tr'],
  li: ['li'],
  p: ['p'],
  dt: ['dt', 'dd'],
  dd: ['dt', 'dd'],
};

const isInlineTok = (tok: Tok) =>
  tok.t === 'text' ||
  tok.t === 'comment' ||
  (tok.t === 'vtl' && tok.kind !== 'lineComment') ||
  ((tok.t === 'open' || tok.t === 'close') && !isBlockName(tok.name)) ||
  (tok.t === 'raw' && tok.name === 'textarea');

/**
 * From a block start tag (or `#if`), the index of its end when everything
 * between is inline: the whole element then fits on one line. Else -1.
 */
function inlineSpan(toks: Tok[], k: number): number {
  const first = toks[k];
  let depth = 0;
  for (let j = k + 1; j < toks.length; j++) {
    const tok = toks[j];
    if (first.t === 'open') {
      if (tok.t === 'open' && tok.name === first.name && !tok.void) depth++;
      else if (tok.t === 'close' && tok.name === first.name) {
        if (!depth) return j;
        depth--;
        continue;
      }
    } else if (tok.t === 'vtl') {
      if (tok.kind === 'open') depth++;
      else if (tok.kind === 'end') {
        if (!depth) return j;
        depth--;
        continue;
      }
    }
    if (!isInlineTok(tok)) return -1;
  }
  return -1;
}

/** A conditional comment from `k`: its closing index, and whether its tags balance. */
function condSpan(toks: Tok[], k: number): { end: number; balanced: boolean; inline: boolean } | null {
  const open: string[] = [];
  let balanced = true;
  let inline = true;
  for (let j = k + 1; j < toks.length; j++) {
    const tok = toks[j];
    if (tok.t === 'condOpen') return null;
    if (tok.t === 'condClose') return { end: j, balanced: balanced && !open.length, inline };
    if (!isInlineTok(tok)) inline = false;
    if (tok.t === 'vtl' && tok.kind === 'lineComment') balanced = false;
    if (tok.t === 'open' && !tok.void) open.push(tok.name);
    else if (tok.t === 'close') {
      if (open[open.length - 1] === tok.name) open.pop();
      else balanced = false;
    }
  }
  return null;
}

/** A tag or anything else as it is on one line: `</span⏎>` is `</span>`. */
const flat = (tok: Tok) => (tok.t === 'open' ? oneLineTag(tok.raw) : tok.t === 'close' ? tok.raw.replace(WS_RUN, '') : tok.raw);

/** Tokens on one line (one space where there was whitespace); null when they don't fit on one. */
function oneLine(toks: Tok[], indent: number): string | null {
  let out = '';
  let inIf = 0;
  let length = 0;
  for (let k = 0; k < toks.length; k++) {
    const tok = toks[k];
    if (tok.t === 'vtl') {
      if (tok.kind === 'open') inIf++;
      else if (tok.kind === 'end') inIf--;
      // What a condition sets reads better below it.
      else if (tok.kind === 'line' && inIf && toks.length > 1) return null;
    }
    const text = flat(tok);
    if (/[\r\n]/.test(text)) return null;
    out += (k && tok.ws ? ' ' : '') + text;
    length += (k && tok.ws ? 1 : 0) + (tok.t === 'open' ? tagLength(tok.raw) : text.length);
  }
  return indent + length <= widthAt(indent) ? out : null;
}

/** A short `#if … #end` in the middle of a text stays in it. */
const SHORT_IF = 60;

function layout(toks: Tok[]): string {
  const lines: string[] = [];
  const stack: Entry[] = [];
  let cur = '';
  let curIndent = 0;
  /** What the current line ends with: text flows on, a block starts a new line. */
  let curKind = '' as '' | 'inline' | 'block';
  /** Links and spans open around the text. */
  let inline = 0;
  /**
   * What the reader sees last is text (or a link, an image) with no space
   * after it: a line break here would show as one. Goes through Velocity.
   */
  let touch = false;

  const indentNow = () => INDENT.length * (stack.reduce((n, e) => n + (e.kind === 'tag' || e.kind === 'cond' || e.block ? 1 : 0), 0) + inline);
  const flush = () => {
    if (cur) lines.push(' '.repeat(curIndent) + cur);
    cur = '';
    curKind = '';
  };
  /** The column the current line has come to. */
  const column = () => {
    const nl = cur.lastIndexOf('\n');
    return nl < 0 ? curIndent + cur.length : cur.length - nl - 1;
  };
  /** `glue`: no whitespace may be added before this (an inline-block column's edge). */
  const put = (text: string | ((indent: number) => string), kind: 'inline' | 'block', tok: Tok, glue: boolean) => {
    const say = (indent: number) => (typeof text === 'string' ? text : text(indent));
    if (cur !== '' && !tok.ws && (glue || touch || (kind === 'inline' && curKind === 'inline'))) cur += say(curIndent);
    else if (cur !== '' && kind === 'inline' && curKind === 'inline') {
      const said = say(curIndent);
      const first = said.split('\n', 1)[0];
      if (said === first && column() + 1 + first.length <= widthAt(curIndent)) cur += ` ${said}`;
      else {
        flush();
        curIndent = indentNow();
        cur = say(curIndent);
      }
    } else {
      flush();
      curIndent = indentNow();
      cur = say(curIndent);
    }
    curKind = kind;
  };
  /** The next inline thing with a space before it starts a line. */
  const endLine = () => {
    if (curKind === 'inline') curKind = 'block';
  };
  const startTag = (tok: Extract<Tok, { t: 'open' }>) => (indent: number) =>
    indent + tagLength(tok.raw) <= widthAt(indent) && !/[\r\n]/.test(oneLineTag(tok.raw)) ? oneLineTag(tok.raw) : tallTag(tok.raw, indent);
  /** Flows with text when it comes in the middle of some; else on its own line. */
  const flowKind = (): 'inline' | 'block' => (curKind === 'inline' ? 'inline' : 'block');
  /** A link or a word right against an Outlook comment stays there: Outlook would show the space. */
  const leans = (t?: Tok) => !!t && !t.ws && t.t !== 'vtl' && t.t !== 'comment' && isInlineTok(t);
  const topVtl = () => {
    for (let i = stack.length - 1; i >= 0; i--) if (stack[i].kind === 'vtl') return i;
    return -1;
  };
  /** Ends the open `name` and the tags left open above it (Velocity and conditionals stay); its inline-block flag. */
  const closeTag = (name: string): boolean => {
    for (let i = stack.length - 1; i >= 0; i--) {
      const e = stack[i];
      if (e.kind === 'tag' && e.name === name) {
        for (let j = stack.length - 1; j >= i; j--) if (stack[j].kind === 'tag') stack.splice(j, 1);
        return e.ib;
      }
    }
    return false;
  };

  /** The last thing written ends an inline-block column: no whitespace may follow it. */
  let afterIb: boolean = false;
  for (let k = 0; k < toks.length; k++) {
    const tok = toks[k];
    const next: Tok | undefined = toks[k + 1];
    const was: boolean = afterIb;
    // Most things end a column's edge; the cases that carry it on say so.
    afterIb = false;
    if (tok.ws) touch = false;
    switch (tok.t) {
      case 'text':
        put(tok.raw, 'inline', tok, was);
        touch = true;
        break;
      case 'comment':
        put(tok.raw, flowKind(), tok, was);
        afterIb = was;
        break;
      case 'decl':
        put(tok.raw, 'block', tok, was);
        break;
      case 'raw': {
        if (tok.name === 'textarea') {
          put(tok.raw, 'inline', tok, was);
          touch = true;
          break;
        }
        touch = false;
        const rel = tok.name === 'style' ? styleLines(tok.raw) : null;
        put(rel ? rel[0][1] : tok.raw, 'block', tok, was);
        if (rel && rel.length > 1) {
          const base = curIndent;
          flush();
          rel.slice(1).forEach(([d, t]) => lines.push(' '.repeat(base) + INDENT.repeat(d) + t));
        }
        break;
      }
      case 'open': {
        if (!isBlockName(tok.name)) {
          const br = tok.name === 'br';
          const prev = toks[k - 1];
          // Breaks have a line of their own, together.
          if (br && !(prev?.t === 'open' && prev.name === 'br')) endLine();
          put(startTag(tok), 'inline', tok, was);
          if (br) {
            touch = false;
            if (next?.ws && !(next.t === 'open' && next.name === 'br')) endLine();
          } else if (tok.void) touch = true;
          else inline++;
          break;
        }
        touch = false;
        const ends = AUTO_CLOSE[tok.name];
        const top = stack[stack.length - 1];
        if (ends && top?.kind === 'tag' && ends.includes(top.name)) closeTag(top.name);
        const glue = was || tok.ib;
        const end = tok.void ? k : inlineSpan(toks, k);
        const line = end >= 0 ? oneLine(toks.slice(k, end + 1), indentNow()) : null;
        if (end >= 0 && (line !== null || tok.void)) {
          // Void, or only a little inline content: the whole element on one line.
          put(line ?? startTag(tok), 'block', tok, glue);
          afterIb = tok.ib;
          k = end;
          break;
        }
        put(startTag(tok), 'block', tok, glue);
        stack.push({ kind: 'tag', name: tok.name, ib: tok.ib });
        // Only text in it: no space is added at its edges.
        if (end >= 0) touch = !next?.ws;
        break;
      }
      case 'close': {
        if (!isBlockName(tok.name)) {
          inline = Math.max(0, inline - 1);
          put(flat(tok), 'inline', tok, was);
          break;
        }
        const ib = closeTag(tok.name);
        put(flat(tok), 'block', tok, false);
        touch = false;
        afterIb = ib;
        break;
      }
      case 'condOpen': {
        const span = condSpan(toks, k);
        if (span && (span.inline || !span.balanced)) {
          // Short, or half a ghost table: one line.
          const part = toks.slice(k, span.end + 1);
          const shown = tok.raw.endsWith('<!-->') && !span.balanced;
          // Half a table the other inboxes see: what follows is in it.
          if (shown) part.forEach((t) => t.t === 'close' && isBlockName(t.name) && closeTag(t.name));
          put(part.map((t, i) => (i && t.ws && part[i - 1].t !== 'condOpen' && t.t !== 'condClose' ? ' ' : '') + flat(t)).join(''), 'block', tok, was);
          if (shown) {
            const open: Extract<Tok, { t: 'open' }>[] = [];
            for (const t of part) {
              if (t.t === 'open' && !t.void && isBlockName(t.name)) open.push(t);
              else if (t.t === 'close') {
                const i = open.map((o) => o.name).lastIndexOf(t.name);
                if (i >= 0) open.length = i;
              }
            }
            open.forEach((t) => stack.push({ kind: 'tag', name: t.name, ib: t.ib }));
          }
          afterIb = was;
          k = span.end;
          touch = touch || leans(toks[k + 1]);
          break;
        }
        put(tok.raw, 'block', tok, was);
        stack.push({ kind: 'cond' });
        break;
      }
      case 'condClose': {
        for (let i = stack.length - 1; i >= 0; i--) {
          if (stack[i].kind === 'cond') {
            stack.length = i;
            break;
          }
        }
        put(tok.raw, 'block', tok, was);
        afterIb = was;
        touch = touch || leans(next);
        break;
      }
      case 'vtl': {
        const code = (indent: number) => directive(tok.raw, indent);
        if (tok.kind === 'lineComment') {
          put(tok.raw, flowKind(), tok, was);
          // Whatever follows a ## comment must start on the next line.
          flush();
          break;
        }
        // Spaces on both sides: it can have a line to itself.
        const roomy = curKind !== 'inline' || (tok.ws && (!next || next.ws || !isInlineTok(next)));
        if (tok.kind === 'line' || tok.kind === 'comment') {
          put(code, roomy ? 'block' : 'inline', tok, was);
          break;
        }
        if (tok.kind === 'open') {
          const end = inlineSpan(toks, k);
          const line = end > 0 ? oneLine(toks.slice(k, end + 1), indentNow()) : null;
          if (line !== null && (curKind !== 'inline' || line.length <= SHORT_IF)) {
            const last = toks[end - 1];
            put(line, flowKind(), tok, was);
            touch = touch || (!toks[end].ws && last.t !== 'vtl');
            k = end;
            break;
          }
          const entry: Entry = { kind: 'vtl', block: roomy, inline, before: touch, after: false, other: false };
          put(code, roomy ? 'block' : 'inline', tok, was);
          stack.push(entry);
          break;
        }
        const i = topVtl();
        const entry = i >= 0 ? (stack[i] as Extract<Entry, { kind: 'vtl' }>) : null;
        if (!entry) {
          // A stray #else/#end: as it comes.
          put(code, flowKind(), tok, was);
          break;
        }
        const kind = entry.block ? 'block' : 'inline';
        entry.after = entry.after || touch;
        if (tok.kind === 'mid') {
          // The next branch starts where this one did, at the #if's depth.
          stack.length = i;
          inline = entry.inline;
          put(code, kind, tok, was);
          stack.push(entry);
          if (/^#\{?else\b/.test(tok.raw)) entry.other = true;
          touch = entry.before;
        } else {
          // #end: tags the branch left open stay open after it.
          const left = stack.splice(i).slice(1);
          const deep = inline;
          inline = entry.inline;
          put(code, kind, tok, was);
          stack.push(...left);
          inline = deep;
          touch = entry.after || (!entry.other && entry.before);
        }
        break;
      }
    }
  }
  flush();
  return lines.join('\n');
}

const squeeze = (s: string) => s.replace(WS_RUN, '');

/** Formats email HTML (with Velocity); only whitespace changes, or nothing does. */
export function beautifyHtml(input: string): BeautifyResult {
  if (!input.trim()) return { ok: true, text: input, changed: false };
  const eol = /\r\n/.test(input) ? '\r\n' : '\n';
  let text: string;
  try {
    text = layout(tokenize(input));
  } catch (e) {
    return { ok: false, error: `Couldn’t read the HTML: ${(e as Error).message}` };
  }
  if (squeeze(text) !== squeeze(input)) return { ok: false, error: 'Formatting would change more than whitespace, so nothing was changed' };
  text = text.replace(/\r?\n/g, eol) + (/[\r\n]$/.test(input) ? eol : '');
  return { ok: true, text, changed: text !== input };
}
