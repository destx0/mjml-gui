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
 * - An element with only text and inline tags in it stays on one line, so
 *   no whitespace is added inside cells, links or headings.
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

const isBlockName = (name: string) => BLOCK.has(name) || name.includes(':');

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

/* ---------------- layout ---------------- */

type Entry = { kind: 'tag'; name: string; ib: boolean } | { kind: 'vtl'; block: boolean } | { kind: 'cond' };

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

/** Joins tokens as they were (one space where there was whitespace). */
const joinToks = (toks: Tok[]) => toks.map((t, k) => (k && t.ws ? ' ' : '') + t.raw).join('');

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

function layout(toks: Tok[]): string {
  const lines: string[] = [];
  const stack: Entry[] = [];
  let cur = '';
  let curDepth = 0;
  /** What the current line ends with: text flows on, a block starts a new line. */
  let curKind = '' as '' | 'inline' | 'block';

  const depth = () => stack.reduce((n, e) => n + (e.kind === 'tag' || e.kind === 'cond' || e.block ? 1 : 0), 0);
  const flush = () => {
    if (cur) lines.push(INDENT.repeat(curDepth) + cur);
    cur = '';
    curKind = '';
  };
  /** `glue`: no whitespace may be added before this (an inline-block column's edge). */
  const put = (text: string, kind: 'inline' | 'block', tok: Tok, glue: boolean) => {
    if ((glue && !tok.ws && cur !== '') || (kind === 'inline' && curKind === 'inline')) {
      cur += (tok.ws ? ' ' : '') + text;
    } else {
      flush();
      curDepth = depth();
      cur = text;
    }
    curKind = kind;
  };
  /** Flows with text when it comes in the middle of some; else on its own line. */
  const flowKind = (): 'inline' | 'block' => (curKind === 'inline' ? 'inline' : 'block');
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
    const was: boolean = afterIb;
    // Most things end a column's edge; the cases that carry it on say so.
    afterIb = false;
    switch (tok.t) {
      case 'text':
        put(tok.raw, 'inline', tok, was);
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
          break;
        }
        const rel = tok.name === 'style' ? styleLines(tok.raw) : null;
        put(rel ? rel[0][1] : tok.raw, 'block', tok, was);
        if (rel && rel.length > 1) {
          const base = curDepth;
          flush();
          rel.slice(1).forEach(([d, t]) => lines.push(INDENT.repeat(base + d) + t));
        }
        break;
      }
      case 'open': {
        if (!isBlockName(tok.name)) {
          put(tok.raw, 'inline', tok, was);
          break;
        }
        const ends = AUTO_CLOSE[tok.name];
        const top = stack[stack.length - 1];
        if (ends && top?.kind === 'tag' && ends.includes(top.name)) closeTag(top.name);
        const glue = was || tok.ib;
        const end = tok.void ? k : inlineSpan(toks, k);
        if (end >= 0) {
          // Void, or only inline content: the whole element on one line.
          put(joinToks(toks.slice(k, end + 1)), 'block', tok, glue);
          afterIb = tok.ib;
          k = end;
          break;
        }
        put(tok.raw, 'block', tok, glue);
        stack.push({ kind: 'tag', name: tok.name, ib: tok.ib });
        break;
      }
      case 'close': {
        if (!isBlockName(tok.name)) {
          put(tok.raw, 'inline', tok, was);
          break;
        }
        const ib = closeTag(tok.name);
        put(tok.raw, 'block', tok, false);
        afterIb = ib;
        break;
      }
      case 'condOpen': {
        const span = condSpan(toks, k);
        if (span && (span.inline || !span.balanced)) {
          // Short, or half a ghost table: one line, as it was.
          put(joinToks(toks.slice(k, span.end + 1)), 'block', tok, was);
          afterIb = was;
          k = span.end;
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
        break;
      }
      case 'vtl': {
        if (tok.kind === 'lineComment') {
          put(tok.raw, flowKind(), tok, was);
          // Whatever follows a ## comment must start on the next line.
          flush();
          break;
        }
        if (tok.kind === 'line' || tok.kind === 'comment') {
          put(tok.raw, flowKind(), tok, was);
          break;
        }
        if (tok.kind === 'open') {
          const block = curKind !== 'inline';
          const end = block ? inlineSpan(toks, k) : -1;
          if (end > 0) {
            put(joinToks(toks.slice(k, end + 1)), 'block', tok, was);
            k = end;
            break;
          }
          put(tok.raw, block ? 'block' : 'inline', tok, was);
          stack.push({ kind: 'vtl', block });
          break;
        }
        const i = topVtl();
        const entry = i >= 0 ? (stack[i] as Extract<Entry, { kind: 'vtl' }>) : null;
        if (!entry) {
          // A stray #else/#end: as it comes.
          put(tok.raw, flowKind(), tok, was);
          break;
        }
        const kind = entry.block ? 'block' : 'inline';
        if (tok.kind === 'mid') {
          // The next branch starts where this one did, at the #if's depth.
          stack.length = i;
          put(tok.raw, kind, tok, was);
          stack.push(entry);
        } else {
          // #end: tags the branch left open stay open after it.
          const left = stack.splice(i).slice(1);
          put(tok.raw, kind, tok, was);
          stack.push(...left);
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
