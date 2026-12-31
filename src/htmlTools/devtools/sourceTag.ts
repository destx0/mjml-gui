/**
 * Preview-only source tagging for the Inspector. Scans the email's own
 * source (HTML, or Velocity .vm) and gives every element in it a stable id
 * (`s0`, `s1`, …), written into a copy as `data-el-path="s42"`. The copy goes
 * through the tools, Velocity and the client models like the real email, so
 * an element of the preview names the tag of the source it came from (every
 * row a `#foreach` makes names the one template tag).
 *
 * The tagged copy only ever feeds the emulated preview: Copy, Download,
 * .eml, Send and real Outlook renders use the untagged output.
 *
 * Velocity-safe: `##` and `#* *#` comments, `#[[ ]]#` literals and the
 * arguments of directives and method calls (`#set($x = "<b>")`) are skipped;
 * a `>` inside `#if($a > 1)` or `$map.get("a>b")` in a tag doesn't end it.
 */

export interface SourceAttr {
  name: string;
  /** The whole attribute: `name="value"`. */
  start: number;
  end: number;
  /** The value inside its quotes (start === end and quote '' when there is no value). */
  valueStart: number;
  valueEnd: number;
  quote: '"' | "'" | '';
  rawValue: string;
  /** `name` alone, no `=value`. */
  bare?: boolean;
}

export interface SourceTagRecord {
  id: string;
  /** Lowercase. */
  tagName: string;
  /** Offset of `<`. */
  openStart: number;
  /** Offset right after `>`. */
  openEnd: number;
  /** Offset of `</tag>`, when it is closed. */
  closeStart?: number;
  /** Offset right after `</tag>`. */
  closeEnd?: number;
  selfClosing: boolean;
  /** 1-based. */
  line: number;
  /** 1-based. */
  col: number;
  /** By lowercase name (the first, if repeated). */
  attrs: Record<string, SourceAttr>;
  /** In source order. */
  attrList: SourceAttr[];
}

export interface SourceStyleBlock {
  /** The `<style>` tag. */
  openStart: number;
  /** The CSS between `<style …>` and `</style>`. */
  start: number;
  end: number;
}

export interface SourceIndex {
  /** The text the offsets are in. */
  source: string;
  tags: SourceTagRecord[];
  byId: Record<string, SourceTagRecord>;
  styles: SourceStyleBlock[];
  /** The next unused id number. */
  next: number;
}

export const EL_PATH_ATTR = 'data-el-path';

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'keygen', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
/** Elements whose content is text, not markup. */
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp']);
/** Not tagged: nothing of them is drawn (or Office XML in the head). */
const UNTAGGED = new Set(['head', 'meta', 'title', 'link', 'base', 'style', 'script', 'noscript', 'template']);

const NAME_START = /[a-zA-Z]/;
const SPACE = /\s/;

/** End (exclusive) of the balanced `(`…`)` (or `[`…`]`, `{`…`}`) at `open`, honoring quotes; -1 if unbalanced. */
function balanced(src: string, open: number): number {
  const openCh = src[open];
  const closeCh = openCh === '(' ? ')' : openCh === '[' ? ']' : '}';
  let depth = 0;
  let quote = '';
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === openCh) depth++;
    else if (c === closeCh && --depth === 0) return i + 1;
    // A runaway paren never spans a whole email: stop at a blank line.
    else if (c === '\n' && src[i + 1] === '\n') return -1;
  }
  return -1;
}

/**
 * At `$`: the end of a Velocity reference with its calls (`$a.b("x").c[0]`,
 * `${a}`, `$!{a.b()}`), or `i` when it isn't one.
 */
function skipReference(src: string, i: number): number {
  let j = i + 1;
  if (src[j] === '!') j++;
  if (src[j] === '{') {
    if (!/[a-zA-Z_]/.test(src[j + 1] || '')) return i;
    const end = balanced(src, j);
    return end < 0 ? i : end;
  }
  if (!/[a-zA-Z_]/.test(src[j] || '')) return i;
  while (j < src.length && /[\w-]/.test(src[j])) j++;
  for (;;) {
    if (src[j] === '(' || src[j] === '[') {
      const end = balanced(src, j);
      if (end < 0) break;
      j = end;
    } else if (src[j] === '.' && /[a-zA-Z_]/.test(src[j + 1] || '')) {
      j++;
      while (j < src.length && /\w/.test(src[j])) j++;
    } else break;
  }
  return j;
}

/**
 * At `#`: the end of a Velocity comment, literal or directive with its
 * arguments (`#if(…)`, `#{else}`, `#end`), or `i` when it isn't one.
 */
function skipDirective(src: string, i: number): number {
  const next = src[i + 1];
  if (next === '#') {
    const nl = src.indexOf('\n', i);
    return nl < 0 ? src.length : nl;
  }
  if (next === '*') {
    const end = src.indexOf('*#', i + 2);
    return end < 0 ? src.length : end + 2;
  }
  if (next === '[' && src[i + 2] === '[') {
    const end = src.indexOf(']]#', i + 3);
    return end < 0 ? src.length : end + 3;
  }
  const m = /^#\{?([a-zA-Z]\w*)\}?/.exec(src.slice(i, i + 40));
  if (!m) return i;
  const j = i + m[0].length;
  let k = j;
  while (src[k] === ' ' || src[k] === '\t') k++;
  if (src[k] === '(') {
    const end = balanced(src, k);
    return end < 0 ? j : end;
  }
  // #else, #end, #break, #stop (and other names without arguments: just text).
  if (/^(else|end|break|stop)$/.test(m[1])) return j;
  return i;
}

function lineCol(src: string, offset: number, from: { at: number; line: number; col: number }): { line: number; col: number } {
  let { line, col } = from;
  for (let i = from.at; i < offset; i++) {
    if (src.charCodeAt(i) === 10) {
      line++;
      col = 1;
    } else col++;
  }
  from.at = offset;
  from.line = line;
  from.col = col;
  return { line, col };
}

interface OpenTag {
  name: string;
  attrs: SourceAttr[];
  /** Offset right after `>`. */
  end: number;
  selfClosing: boolean;
  /** Where ` data-el-path="…"` goes: before `>`/`/>` and the spaces in front of them. */
  insertAt: number;
}

/** Parses the start tag at `<` (`i`); null when it isn't one. */
function parseOpenTag(src: string, i: number): OpenTag | null {
  let j = i + 1;
  if (!NAME_START.test(src[j] || '')) return null;
  const nameStart = j;
  while (j < src.length && !SPACE.test(src[j]) && src[j] !== '>' && src[j] !== '/' && !(src[j] === '#' && j > nameStart && /[a-zA-Z{]/.test(src[j + 1] || ''))) j++;
  const name = src.slice(nameStart, j).toLowerCase();
  const attrs: SourceAttr[] = [];
  for (;;) {
    while (j < src.length && SPACE.test(src[j])) j++;
    if (j >= src.length) return null;
    const c = src[j];
    if (c === '>') {
      let k = j;
      while (k > i && SPACE.test(src[k - 1])) k--;
      return { name, attrs, end: j + 1, selfClosing: false, insertAt: k };
    }
    if (c === '/' && src[j + 1] === '>') {
      let k = j;
      while (k > i && SPACE.test(src[k - 1])) k--;
      return { name, attrs, end: j + 2, selfClosing: true, insertAt: k };
    }
    if (c === '<') return null; // a stray `<`: not a tag after all
    // Velocity between attributes (`#if($x)checked#end`, `$attrs`): skip it as a whole.
    if (c === '#') {
      const end = skipDirective(src, j);
      if (end > j) {
        j = end;
        continue;
      }
    }
    if (c === '$') {
      const end = skipReference(src, j);
      if (end > j) {
        j = end;
        continue;
      }
    }
    // An attribute name.
    const start = j;
    while (j < src.length && !SPACE.test(src[j]) && src[j] !== '>' && src[j] !== '=' && !(src[j] === '/' && src[j + 1] === '>')) {
      if (src[j] === '"' || src[j] === "'") break;
      j++;
    }
    if (j === start) {
      j++; // a lone quote or `/`
      continue;
    }
    const attrName = src.slice(start, j);
    let k = j;
    while (k < src.length && SPACE.test(src[k])) k++;
    if (src[k] !== '=') {
      attrs.push({ name: attrName, start, end: j, valueStart: j, valueEnd: j, quote: '', rawValue: '', bare: true });
      continue;
    }
    k++;
    while (k < src.length && SPACE.test(src[k])) k++;
    const q = src[k];
    if (q === '"' || q === "'") {
      // A quoted value; Velocity inside it may nest the same quote (`$m.get("a")`).
      let v = k + 1;
      while (v < src.length && src[v] !== q) {
        if (src[v] === '$') {
          const end = skipReference(src, v);
          if (end > v) {
            v = end;
            continue;
          }
        } else if (src[v] === '#') {
          const end = skipDirective(src, v);
          if (end > v && src[v + 1] !== '#') {
            v = end;
            continue;
          }
        }
        v++;
      }
      if (v >= src.length) return null;
      attrs.push({ name: attrName, start, end: v + 1, valueStart: k + 1, valueEnd: v, quote: q, rawValue: src.slice(k + 1, v) });
      j = v + 1;
    } else {
      let v = k;
      while (v < src.length && !SPACE.test(src[v]) && src[v] !== '>') {
        if (src[v] === '$') {
          const end = skipReference(src, v);
          if (end > v) {
            v = end;
            continue;
          }
        }
        v++;
      }
      attrs.push({ name: attrName, start, end: v, valueStart: k, valueEnd: v, quote: '', rawValue: src.slice(k, v) });
      j = v;
    }
  }
}

/** Every element of `source`, with offsets; ids start at `s0`. */
export function scanSource(source: string): SourceIndex {
  const tags: SourceTagRecord[] = [];
  const byId: Record<string, SourceTagRecord> = {};
  const styles: SourceStyleBlock[] = [];
  /** Open elements, for matching `</tag>`. */
  const stack: SourceTagRecord[] = [];
  const pos = { at: 0, line: 1, col: 1 };
  let inHead = false;
  let n = 0;
  let i = 0;
  const len = source.length;
  while (i < len) {
    const c = source[i];
    if (c === '#') {
      const end = skipDirective(source, i);
      if (end > i) {
        i = end;
        continue;
      }
      i++;
      continue;
    }
    if (c === '$') {
      const end = skipReference(source, i);
      i = end > i ? end : i + 1;
      continue;
    }
    if (c !== '<') {
      i++;
      continue;
    }
    // Comments: an Outlook conditional's own markers are skipped, the markup between them is scanned.
    if (source.startsWith('<!--', i)) {
      const cond = /^<!--\[if[^\]]*\]>(?:<!-->)?/i.exec(source.slice(i, i + 120));
      if (cond) {
        i += cond[0].length;
        continue;
      }
      const revealedEnd = /^<!--\s*<!\[endif\]-->/i.exec(source.slice(i, i + 40));
      if (revealedEnd) {
        i += revealedEnd[0].length;
        continue;
      }
      const end = source.indexOf('-->', i + 4);
      i = end < 0 ? len : end + 3;
      continue;
    }
    if (source.startsWith('<![endif]', i)) {
      const end = source.indexOf('>', i);
      i = end < 0 ? len : end + 1;
      if (source.startsWith('-->', i)) i += 3;
      continue;
    }
    if (source[i + 1] === '!' || source[i + 1] === '?') {
      const end = source.startsWith('<![CDATA[', i) ? source.indexOf(']]>', i) + 2 : source.indexOf('>', i);
      i = end < 0 ? len : end + 1;
      continue;
    }
    if (source[i + 1] === '/') {
      const m = /^<\/([a-zA-Z][^\s>/]*)\s*>/.exec(source.slice(i, i + 80));
      if (!m) {
        i++;
        continue;
      }
      const name = m[1].toLowerCase();
      if (name === 'head') inHead = false;
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].tagName !== name) continue;
        stack[s].closeStart = i;
        stack[s].closeEnd = i + m[0].length;
        stack.length = s;
        break;
      }
      i += m[0].length;
      continue;
    }
    const tag = parseOpenTag(source, i);
    if (!tag) {
      i++;
      continue;
    }
    if (tag.name === 'head') inHead = true;
    else if (tag.name === 'body') inHead = false;
    const { line, col } = lineCol(source, i, pos);
    const attrs: Record<string, SourceAttr> = {};
    tag.attrs.forEach((a) => {
      const key = a.name.toLowerCase();
      if (!(key in attrs)) attrs[key] = a;
    });
    const isVoid = VOID.has(tag.name);
    const rec: SourceTagRecord = {
      id: '',
      tagName: tag.name,
      openStart: i,
      openEnd: tag.end,
      selfClosing: tag.selfClosing || isVoid,
      line,
      col,
      attrs,
      attrList: tag.attrs,
    };
    if (!UNTAGGED.has(tag.name) && !inHead) {
      rec.id = `s${n++}`;
      byId[rec.id] = rec;
      tags.push(rec);
    }
    i = tag.end;
    if (RAW_TEXT.has(tag.name) && !tag.selfClosing) {
      const close = new RegExp(`</${tag.name}\\s*>`, 'ig');
      close.lastIndex = i;
      const m = close.exec(source);
      const end = m ? m.index : len;
      if (tag.name === 'style') styles.push({ openStart: rec.openStart, start: i, end });
      rec.closeStart = end;
      rec.closeEnd = m ? end + m[0].length : len;
      i = rec.closeEnd;
      continue;
    }
    if (!rec.selfClosing) stack.push(rec);
  }
  return { source, tags, byId, styles, next: n };
}

/** `source` with ` data-el-path="sN"` on every tagged element, and its index. */
export function tagSourceForPreview(source: string): { taggedHtml: string; index: SourceIndex } {
  const index = scanSource(source);
  const parts: string[] = [];
  let at = 0;
  for (const rec of index.tags) {
    const tag = parseOpenTag(source, rec.openStart);
    if (!tag) continue;
    parts.push(source.slice(at, tag.insertAt), ` ${EL_PATH_ATTR}="${rec.id}"`);
    at = tag.insertAt;
  }
  parts.push(source.slice(at));
  return { taggedHtml: parts.join(''), index };
}

const EL_PATH_RE = /\s+data-el-path=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

/** `html` without any `data-el-path` attribute (a safety net for anything leaving the preview). */
export function stripElPaths(html: string): string {
  return html.indexOf(EL_PATH_ATTR) < 0 ? html : html.replace(EL_PATH_RE, '');
}

/** The record for an element's `data-el-path`, if it names one. */
export function recordFor(index: SourceIndex, id: string | null | undefined): SourceTagRecord | null {
  return (id && index.byId[id]) || null;
}

/** Where what stood at `offset` of `before` stands in `after`; null: it was in the part that changed. */
export function movedOffset(before: string, after: string, offset: number): number | null {
  if (before === after) return offset;
  const max = Math.min(before.length, after.length);
  let same = 0;
  while (same < max && before.charCodeAt(same) === after.charCodeAt(same)) same++;
  if (offset < same) return offset;
  let tail = 0;
  while (tail < max - same && before.charCodeAt(before.length - 1 - tail) === after.charCodeAt(after.length - 1 - tail)) tail++;
  return offset >= before.length - tail ? offset + after.length - before.length : null;
}

/**
 * After `edit` changed `index.source` into `next`: the index of `next` that
 * keeps the old ids (the live preview still carries them). Elements the edit
 * removed lose their id; new ones get fresh ids.
 */
export function reindex(index: SourceIndex, next: string, edit: { start: number; end: number; text: string }): SourceIndex {
  const fresh = scanSource(next);
  const delta = edit.text.length - (edit.end - edit.start);
  const byStart = new Map<number, SourceTagRecord>();
  fresh.tags.forEach((t) => byStart.set(t.openStart, t));
  const byId: Record<string, SourceTagRecord> = {};
  const tags: SourceTagRecord[] = [];
  const taken = new Set<SourceTagRecord>();
  index.tags.forEach((old) => {
    let at: number;
    if (old.openStart < edit.start) at = old.openStart;
    else if (old.openStart >= edit.end) at = old.openStart + delta;
    else return; // inside the replaced text
    const rec = byStart.get(at);
    if (!rec || rec.tagName !== old.tagName || taken.has(rec)) return;
    taken.add(rec);
    rec.id = old.id;
    byId[old.id] = rec;
  });
  let n = index.next;
  fresh.tags.forEach((rec) => {
    if (!taken.has(rec)) {
      rec.id = `s${n++}`;
      byId[rec.id] = rec;
    }
    tags.push(rec);
  });
  return { source: next, tags, byId, styles: fresh.styles, next: n };
}
