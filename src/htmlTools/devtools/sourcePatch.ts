/**
 * Writes an Inspector edit back into the email's source: pure functions that
 * take the source and its index (sourceTag.ts) and return one small edit
 * (`{ start, end, text }`) for Monaco to apply, so formatting, Velocity
 * (`$brandColor`, `#if`) and the undo history stay as they were.
 *
 * Styles are patched by difference: what the edit changed between the
 * element's style before and after (added, changed, removed, turned off), not
 * the whole style the preview shows, which carries CSS the client models, the
 * Inline CSS tool and Velocity's values put there.
 */
import { VELOCITY_SYNTAX_RE } from '../../templating/velocity';
import { EL_PATH_ATTR, SourceIndex, SourceTagRecord, recordFor, stripElPaths } from './sourceTag';

export interface SourceEdit {
  start: number;
  end: number;
  text: string;
}

export interface PatchResult {
  /** null: nothing to change. */
  edit: SourceEdit | null;
  /** Why (part of) the change wasn't written to the code. */
  skipped?: string;
}

const hasVelocity = (text: string) => VELOCITY_SYNTAX_RE.test(text);

/** The edit replacing `start`…`end` of `source` with `text`, trimmed to what differs. */
export function minimalEdit(source: string, start: number, end: number, text: string): SourceEdit | null {
  const old = source.slice(start, end);
  if (old === text) return null;
  let p = 0;
  const max = Math.min(old.length, text.length);
  while (p < max && old[p] === text[p]) p++;
  let s = 0;
  while (s < max - p && old[old.length - 1 - s] === text[text.length - 1 - s]) s++;
  return { start: start + p, end: end - s, text: text.slice(p, text.length - s) };
}

/** `source` with `edit` applied. */
export function applyEdit(source: string, edit: SourceEdit): string {
  return source.slice(0, edit.start) + edit.text + source.slice(edit.end);
}

/* ================= declarations (style="…" and rule bodies) ================= */

export interface Decl {
  /** Lowercase; '' for a comment or Velocity that isn't a declaration. */
  name: string;
  /** Without `!important`. */
  value: string;
  important: boolean;
  /** Turned off: inside a comment. */
  disabled: boolean;
  /** Velocity or a plain comment: kept, never edited. */
  opaque: boolean;
  /** The segment, without the whitespace in front of it; `end` is after its `;`. */
  start: number;
  end: number;
  hasSemicolon: boolean;
  /** The value with its `!important` (offsets in the text). */
  valueStart: number;
  valueEnd: number;
}

const DECL_RE = /^([-a-zA-Z_][-\w]*)\s*:\s*([\s\S]*?)\s*$/;
const IMPORTANT_RE = /\s*!\s*important\s*$/i;

/** End (exclusive) of the balanced `(` / `{` at `i`, honoring quotes; the text's end if unbalanced. */
function skipBalanced(text: string, i: number): number {
  const open = text[i];
  const close = open === '(' ? ')' : open === '[' ? ']' : '}';
  let depth = 0;
  let quote = '';
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (quote) {
      if (c === '\\') j++;
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return j + 1;
  }
  return text.length;
}

function skipString(text: string, i: number): number {
  const q = text[i];
  for (let j = i + 1; j < text.length; j++) {
    if (text[j] === '\\') j++;
    else if (text[j] === q) return j + 1;
  }
  return text.length;
}

/** The declarations of a style attribute or rule body, with their offsets. */
export function parseDecls(text: string): Decl[] {
  const out: Decl[] = [];
  let segStart = 0;
  let opaque = false;
  const push = (start: number, end: number) => {
    let a = start;
    while (a < end && /\s/.test(text[a])) a++;
    if (a >= end) return;
    let b = end;
    const hasSemicolon = text[b - 1] === ';';
    const bodyEnd = hasSemicolon ? b - 1 : b;
    let e = bodyEnd;
    while (e > a && /\s/.test(text[e - 1])) e--;
    if (!hasSemicolon) b = e;
    const body = text.slice(a, e);
    const m = !opaque && DECL_RE.exec(body);
    if (!m) {
      out.push({ name: '', value: '', important: false, disabled: false, opaque: true, start: a, end: b, hasSemicolon, valueStart: a, valueEnd: e });
      return;
    }
    const valueStart = a + body.length - m[2].length;
    const imp = IMPORTANT_RE.exec(m[2]);
    out.push({
      name: m[1].toLowerCase(),
      value: imp ? m[2].slice(0, imp.index) : m[2],
      important: !!imp,
      disabled: false,
      opaque: false,
      start: a,
      end: b,
      hasSemicolon,
      valueStart,
      valueEnd: e,
    });
  };
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      const end = close < 0 ? text.length : close + 2;
      if (!text.slice(segStart, i).trim()) {
        // A comment of its own: a turned-off declaration (`/* color: red; */`), or a note.
        const inner = text.slice(i + 2, close < 0 ? text.length : close).trim().replace(/;\s*$/, '');
        const m = DECL_RE.exec(inner);
        if (m && !hasVelocity(inner)) {
          const imp = IMPORTANT_RE.exec(m[2]);
          const valueAt = text.indexOf(m[2], i);
          out.push({
            name: m[1].toLowerCase(),
            value: imp ? m[2].slice(0, imp.index) : m[2],
            important: !!imp,
            disabled: true,
            opaque: false,
            start: i,
            end,
            hasSemicolon: true,
            valueStart: valueAt,
            valueEnd: valueAt + m[2].length,
          });
        } else out.push({ name: '', value: '', important: false, disabled: false, opaque: true, start: i, end, hasSemicolon: false, valueStart: i, valueEnd: end });
        segStart = end;
      }
      i = end;
      continue;
    }
    if (c === '"' || c === "'") {
      i = skipString(text, i);
      continue;
    }
    if (c === '(') {
      i = skipBalanced(text, i);
      continue;
    }
    // ${ref} (its braces aren't a block).
    if (c === '$' && (text[i + 1] === '{' || (text[i + 1] === '!' && text[i + 2] === '{'))) {
      i = skipBalanced(text, text.indexOf('{', i));
      continue;
    }
    if (c === '#' && /^#\{?(if|elseif|else|end|foreach|set|macro|parse|include|evaluate|define|stop|break)\b/.test(text.slice(i, i + 12))) {
      opaque = true;
      const m = /^#\{?[a-zA-Z]+\}?\s*/.exec(text.slice(i, i + 20))!;
      i += m[0].length;
      if (text[i] === '(') i = skipBalanced(text, i);
      continue;
    }
    if (c === '#' && (text[i + 1] === '#' || text[i + 1] === '*')) opaque = true;
    if (c === ';') {
      push(segStart, i + 1);
      segStart = i + 1;
      opaque = false;
    }
    i++;
  }
  push(segStart, text.length);
  return out;
}

/** A style's declarations by name: the one that applies (the last turned-on one, else the last turned-off one). */
export function declMap(text: string): Record<string, { value: string; important: boolean; disabled: boolean }> {
  const out: Record<string, { value: string; important: boolean; disabled: boolean }> = {};
  parseDecls(text).forEach((d) => {
    if (d.opaque) return;
    const was = out[d.name];
    if (was && !was.disabled && d.disabled) return;
    out[d.name] = { value: d.value.trim(), important: d.important, disabled: d.disabled };
  });
  return out;
}

export type DeclChange =
  | { op: 'set'; name: string; value: string; important?: boolean }
  | { op: 'remove'; name: string }
  | { op: 'disable'; name: string }
  | { op: 'enable'; name: string; value?: string; important?: boolean };

/** What changed from style `before` to style `after` (the element's, as the preview had them). */
export function diffDecls(before: string, after: string): DeclChange[] {
  const a = declMap(before);
  const b = declMap(after);
  const out: DeclChange[] = [];
  Object.keys(b).forEach((name) => {
    const was = a[name];
    const now = b[name];
    if (!was) {
      if (!now.disabled) out.push({ op: 'set', name, value: now.value, important: now.important });
      return;
    }
    if (was.disabled && !now.disabled) out.push({ op: 'enable', name, value: now.value, important: now.important });
    else if (!was.disabled && now.disabled) out.push({ op: 'disable', name });
    else if (!now.disabled && (was.value !== now.value || was.important !== now.important)) out.push({ op: 'set', name, value: now.value, important: now.important });
  });
  Object.keys(a).forEach((name) => {
    if (!b[name] && !a[name].disabled) out.push({ op: 'remove', name });
  });
  return out;
}

interface DeclOptions {
  /** A rule body (one declaration per line when it is written so); otherwise a style attribute. */
  block?: boolean;
  /** The attribute's quote: values get `"` escaped for it. */
  quote?: '"' | "'" | '';
}

const quoteValue = (value: string, quote: '"' | "'" | '' | undefined) =>
  quote === '"' ? value.replace(/"/g, '&quot;') : quote === "'" ? value.replace(/'/g, '&#39;') : value;

function declText(name: string, value: string, important: boolean | undefined, sep: string, quote: DeclOptions['quote']): string {
  return `${name}${sep}${quoteValue(value, quote)}${important ? ' !important' : ''}`;
}

/** `: ` or `:` as the text writes them. */
function separatorOf(text: string, decls: Decl[]): string {
  let spaced = 0;
  let tight = 0;
  decls.forEach((d) => {
    if (d.opaque || d.disabled) return;
    const colon = text.indexOf(':', d.start);
    if (colon < 0) return;
    /\s/.test(text[colon + 1] || '') ? spaced++ : tight++;
  });
  return tight > spaced ? ':' : ': ';
}

/** `text` without the segment at `start`…`end`, and the whitespace that went with it. */
function cut(text: string, start: number, end: number, block: boolean): string {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const nl = text.indexOf('\n', end);
  const lineEnd = nl < 0 ? text.length : nl;
  if (block && !text.slice(lineStart, start).trim() && !text.slice(end, lineEnd).trim() && nl >= 0) {
    return text.slice(0, lineStart) + text.slice(nl + 1);
  }
  let b = end;
  while (b < text.length && /[ \t]/.test(text[b])) b++;
  if (b >= text.length || !text.slice(b).trim()) {
    // The last one: drop the spaces before it instead, and a now-dangling `;` from the one before.
    let a = start;
    while (a > 0 && /\s/.test(text[a - 1])) a--;
    return text.slice(0, a) + text.slice(end);
  }
  return text.slice(0, start) + text.slice(b);
}

/** One change applied to `text`; `skipped` says why it couldn't be. */
function applyOne(text: string, change: DeclChange, opts: DeclOptions): { text: string; skipped?: string } {
  const decls = parseDecls(text);
  const name = change.name.toLowerCase();
  const active = decls.filter((d) => !d.opaque && !d.disabled && d.name === name);
  const off = decls.filter((d) => !d.opaque && d.disabled && d.name === name);
  const inVelocity = decls.some((d) => d.opaque && new RegExp(`(^|[^-\\w])${name.replace(/[-]/g, '\\-')}\\s*:`, 'i').test(text.slice(d.start, d.end)));
  const last = active[active.length - 1];
  const sep = separatorOf(text, decls);
  if (change.op === 'set' || (change.op === 'enable' && !off.length)) {
    if (change.op === 'enable' && change.value === undefined) return { text };
    const value = change.value!;
    if (last) {
      const current = text.slice(last.valueStart, last.valueEnd);
      if (hasVelocity(current)) return { text, skipped: `${name} uses Velocity (${current.trim()})` };
      return { text: text.slice(0, last.valueStart) + quoteValue(value, opts.quote) + (change.important ? ' !important' : '') + text.slice(last.valueEnd) };
    }
    if (inVelocity) return { text, skipped: `${name} is set inside Velocity` };
    if (off.length) {
      const d = off[off.length - 1];
      return { text: text.slice(0, d.start) + declText(name, value, change.important, sep, opts.quote) + ';' + text.slice(d.end) };
    }
    return { text: insertDecl(text, decls, declText(name, value, change.important, sep, opts.quote), opts) };
  }
  if (change.op === 'enable') {
    const d = off[off.length - 1];
    const value = change.value ?? d.value;
    return { text: text.slice(0, d.start) + declText(name, value, change.value === undefined ? d.important : change.important, sep, opts.quote) + ';' + text.slice(d.end) };
  }
  if (change.op === 'disable') {
    if (!last) return { text, skipped: inVelocity ? `${name} is set inside Velocity` : undefined };
    if (hasVelocity(text.slice(last.valueStart, last.valueEnd))) return { text, skipped: `${name} uses Velocity` };
    const body = text.slice(last.start, last.hasSemicolon ? last.end - 1 : last.end).trim();
    return { text: text.slice(0, last.start) + `/* ${body}; */` + text.slice(last.end) };
  }
  // remove
  if (!active.length) return { text, skipped: inVelocity ? `${name} is set inside Velocity` : undefined };
  if (active.some((d) => hasVelocity(text.slice(d.valueStart, d.valueEnd)))) return { text, skipped: `${name} uses Velocity` };
  let next = text;
  for (let k = active.length - 1; k >= 0; k--) next = cut(next, active[k].start, active[k].end, !!opts.block);
  return { text: next };
}

/** Adds a declaration after the last one, written the way the text writes them. */
function insertDecl(text: string, decls: Decl[], decl: string, opts: DeclOptions): string {
  const lastSeg = decls[decls.length - 1];
  if (!lastSeg) {
    if (opts.block && text.indexOf('\n') >= 0) {
      const indent = /\n([ \t]*)\S/.exec(text)?.[1] ?? '  ';
      return `\n${indent || '  '}${decl};${text.replace(/^[ \t]*\n?/, '\n')}`.replace(/\n\n$/, '\n');
    }
    if (opts.block) return ` ${decl}; `;
    return `${decl};`;
  }
  let head = text.slice(0, lastSeg.end);
  const tail = text.slice(lastSeg.end);
  const needsSemi = !lastSeg.hasSemicolon && !(lastSeg.opaque && /\*\/$/.test(head));
  if (needsSemi) head += ';';
  const multiline = opts.block && text.slice(0, lastSeg.start).indexOf('\n') >= 0;
  if (multiline) {
    const lineStart = text.lastIndexOf('\n', lastSeg.start - 1) + 1;
    const indent = /^[ \t]*/.exec(text.slice(lineStart))![0];
    return `${head}\n${indent}${decl};${tail}`;
  }
  // On one line: the new one ends with `;` when the last one did (always in a rule body).
  return `${head} ${decl}${lastSeg.hasSemicolon || opts.block ? ';' : ''}${tail}`;
}

/** `text` (a style attribute's value or a rule body) with `changes`; unchanged parts are kept byte for byte. */
export function applyDeclChanges(text: string, changes: DeclChange[], opts: DeclOptions = {}): { text: string; skipped: string[] } {
  const skipped: string[] = [];
  let out = text;
  changes.forEach((change) => {
    const r = applyOne(out, change, opts);
    out = r.text;
    if (r.skipped) skipped.push(r.skipped);
  });
  return { text: out, skipped };
}

/* ================= attributes ================= */

/** Where a new attribute goes: before `>` / `/>` and the spaces in front of them. */
function attrInsertAt(source: string, rec: SourceTagRecord): number {
  let k = rec.openEnd - 1;
  if (source[k - 1] === '/') k--;
  while (k > rec.openStart && /\s/.test(source[k - 1])) k--;
  return k;
}

/** Removing `attr`: from the whitespace before it to its end. */
function attrCutStart(source: string, start: number): number {
  let a = start;
  while (a > 0 && /\s/.test(source[a - 1])) a--;
  return a;
}

const escapeAttr = (value: string, quote: '"' | "'") => value.replace(/&(?=[a-zA-Z#][\w#]*;)/g, '&amp;').replace(quote === '"' ? /"/g : /'/g, quote === '"' ? '&quot;' : '&#39;');

/**
 * The element's style attribute changed in the preview from `before` to
 * `after`: the same changes, made to its tag in the source.
 */
export function patchInlineStyle(source: string, index: SourceIndex, tagId: string, changes: DeclChange[] | { before: string; after: string }): PatchResult {
  const rec = recordFor(index, tagId);
  if (!rec) return { edit: null, skipped: 'this element isn’t in your code' };
  const list = Array.isArray(changes) ? changes : diffDecls(changes.before, changes.after);
  if (!list.length) return { edit: null };
  const attr = rec.attrs.style;
  if (!attr || attr.bare) {
    const sets = list.filter((c) => c.op === 'set' || (c.op === 'enable' && c.value !== undefined));
    if (!sets.length) return { edit: null };
    const { text, skipped } = applyDeclChanges('', sets, { quote: '"' });
    if (attr) return { edit: minimalEdit(source, attr.start, attr.end, `style="${text}"`), skipped: skipped.join('; ') || undefined };
    const at = attrInsertAt(source, rec);
    return { edit: { start: at, end: at, text: ` style="${text}"` }, skipped: skipped.join('; ') || undefined };
  }
  const { text, skipped } = applyDeclChanges(attr.rawValue, list, { quote: attr.quote || '"' });
  const why = skipped.join('; ') || undefined;
  if (!text.trim()) return { edit: { start: attrCutStart(source, attr.start), end: attr.end, text: '' }, skipped: why };
  if (!attr.quote && /[\s"'=<>`]/.test(text)) return { edit: minimalEdit(source, attr.valueStart, attr.valueEnd, `"${text.replace(/"/g, '&quot;')}"`), skipped: why };
  return { edit: minimalEdit(source, attr.valueStart, attr.valueEnd, text), skipped: why };
}

/**
 * An attribute set to `value` (null: removed). `oldValue` is what the preview
 * had before: when the source's value reads the same, only the changed
 * characters are written (its entities stay); when it doesn't (Velocity, a
 * cid: image the preview swapped, a client's rewrite), nothing is.
 */
export function patchAttribute(source: string, index: SourceIndex, tagId: string, name: string, value: string | null, oldValue?: string | null): PatchResult {
  const key = name.toLowerCase();
  if (key === EL_PATH_ATTR) return { edit: null };
  const rec = recordFor(index, tagId);
  if (!rec) return { edit: null, skipped: 'this element isn’t in your code' };
  const attr = rec.attrs[key];
  if (key === 'class' && value !== null && oldValue != null && attr && !attr.bare) return patchClass(source, rec, oldValue, value);
  if (value === null) {
    if (!attr) return { edit: null };
    if (hasVelocity(attr.rawValue)) return { edit: null, skipped: `${name} uses Velocity` };
    return { edit: { start: attrCutStart(source, attr.start), end: attr.end, text: '' } };
  }
  if (!attr) {
    const at = attrInsertAt(source, rec);
    return { edit: { start: at, end: at, text: ` ${name}="${escapeAttr(value, '"')}"` } };
  }
  if (attr.bare) return { edit: { start: attr.start, end: attr.end, text: `${source.slice(attr.start, attr.end)}="${escapeAttr(value, '"')}"` } };
  if (hasVelocity(attr.rawValue)) return { edit: null, skipped: `${name} uses Velocity (${attr.rawValue})` };
  const quote = attr.quote || '"';
  if (oldValue != null) {
    const spliced = spliceDecoded(attr.rawValue, oldValue, value, (t) => escapeAttr(t, quote));
    if (spliced === null) return { edit: null, skipped: `${name} in the preview isn’t what the code says (the client or the preview changed it)` };
    if (!attr.quote && /[\s"'=<>`]|^$/.test(spliced)) return { edit: minimalEdit(source, attr.valueStart, attr.valueEnd, `"${spliced.replace(/"/g, '&quot;')}"`) };
    return { edit: minimalEdit(source, attr.valueStart, attr.valueEnd, spliced) };
  }
  const text = escapeAttr(value, quote);
  if (!attr.quote) return { edit: minimalEdit(source, attr.valueStart, attr.valueEnd, `"${text}"`) };
  return { edit: minimalEdit(source, attr.valueStart, attr.valueEnd, text) };
}

/** A class list changed: the classes added and removed, made to the source's list. */
function patchClass(source: string, rec: SourceTagRecord, before: string, after: string): PatchResult {
  const attr = rec.attrs.class;
  const was = before.split(/\s+/).filter(Boolean);
  const now = after.split(/\s+/).filter(Boolean);
  const added = now.filter((c) => was.indexOf(c) < 0);
  const removed = was.filter((c) => now.indexOf(c) < 0);
  let raw = attr.rawValue;
  const skipped: string[] = [];
  removed.forEach((c) => {
    const re = new RegExp(`(^|\\s)${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`);
    if (re.test(raw)) raw = raw.replace(re, '$1').replace(/\s{2,}/g, ' ').trim();
    else skipped.push(`class ${c} isn’t in the code`);
  });
  added.forEach((c) => {
    if (raw.split(/\s+/).indexOf(c) < 0) raw = raw.trim() ? `${raw.replace(/\s+$/, '')} ${c}` : c;
  });
  if (!raw.trim()) return { edit: { start: attrCutStart(source, attr.start), end: attr.end, text: '' }, skipped: skipped.join('; ') || undefined };
  const text = attr.quote ? raw : `"${raw}"`;
  return { edit: minimalEdit(source, attr.valueStart, attr.valueEnd, text), skipped: skipped.join('; ') || undefined };
}

/* ================= text ================= */

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', sbquo: '‚', bdquo: '„', bull: '•', middot: '·', euro: '€', pound: '£', yen: '¥', cent: '¢',
  deg: '°', times: '×', divide: '÷', laquo: '«', raquo: '»', zwnj: '\u200c', zwj: '\u200d', shy: '\u00ad', thinsp: '\u2009', ensp: '\u2002', emsp: '\u2003',
  auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', egrave: 'è', aacute: 'á', agrave: 'à', ccedil: 'ç',
};

/** `raw` HTML text decoded, with where each decoded character came from (`map[k]`, and `map[text.length]` = raw's end). */
export function decodeWithMap(raw: string): { text: string; map: number[] } {
  let text = '';
  const map: number[] = [];
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '&') {
      const m = /^&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/.exec(raw.slice(i, i + 40));
      if (m) {
        const body = m[1];
        let ch: string | undefined;
        if (body[0] === '#') {
          const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
          if (isFinite(code) && code > 0 && code < 0x110000) ch = String.fromCodePoint ? String.fromCodePoint(code) : String.fromCharCode(code);
        } else ch = ENTITIES[body];
        if (ch !== undefined) {
          for (let k = 0; k < ch.length; k++) map.push(i);
          text += ch;
          i += m[0].length;
          continue;
        }
      }
    }
    map.push(i);
    text += raw[i];
    i++;
  }
  map.push(raw.length);
  return { text, map };
}

/** Characters the Fix characters tool swaps one for one: read as the same. */
const fold = (text: string) =>
  text.replace(/[\u00a0\u2002\u2003\u2009]/g, ' ').replace(/[\u2018\u2019\u201a]/g, "'").replace(/[\u201c\u201d\u201e]/g, '"').replace(/[\u2013\u2014]/g, '-');

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');

/**
 * `raw` (source text) changed the way the preview's `before` changed into
 * `after`: only the changed characters are rewritten. null when `raw`
 * doesn't read as `before`.
 */
export function spliceDecoded(raw: string, before: string, after: string, escape: (text: string) => string = escapeText): string | null {
  const { text, map } = decodeWithMap(raw);
  if (fold(text) !== fold(before)) return null;
  if (before === after) return raw;
  let p = 0;
  const max = Math.min(before.length, after.length);
  while (p < max && before[p] === after[p]) p++;
  let s = 0;
  while (s < max - p && before[before.length - 1 - s] === after[after.length - 1 - s]) s++;
  const a = map[p];
  const b = map[before.length - s];
  return raw.slice(0, a) + escape(after.slice(p, after.length - s)) + raw.slice(b);
}

/**
 * The element's text changed in the preview from `before` to `after`. Written
 * back only when its content in the source is plain text (no tags, no
 * Velocity) that reads as `before`.
 */
export function patchTextContent(source: string, index: SourceIndex, tagId: string, after: string, before?: string): PatchResult {
  const rec = recordFor(index, tagId);
  if (!rec) return { edit: null, skipped: 'this element isn’t in your code' };
  if (rec.closeStart === undefined) return { edit: null, skipped: 'the element has no closing tag' };
  const inner = source.slice(rec.openEnd, rec.closeStart);
  if (/<|>/.test(inner) || hasVelocity(inner)) return { edit: null, skipped: 'the element contains Velocity/HTML markup' };
  const lead = /^\s*/.exec(inner)![0].length;
  const trail = /\s*$/.exec(inner)![0].length;
  const coreStart = rec.openEnd + lead;
  const coreEnd = rec.closeStart - trail;
  const core = source.slice(coreStart, coreEnd);
  const was = (before ?? decodeWithMap(core).text).trim();
  const now = after.trim();
  const spliced = spliceDecoded(core, was, now);
  if (spliced !== null) return { edit: minimalEdit(source, coreStart, coreEnd, spliced) };
  const squash = (t: string) => fold(t).replace(/\s+/g, ' ');
  if (squash(decodeWithMap(core).text) === squash(was)) return { edit: minimalEdit(source, coreStart, coreEnd, escapeText(now)) };
  return { edit: null, skipped: 'the tools changed this text (Fix characters, widows)' };
}

/* ================= whole elements ================= */

/** The element and its content, gone (with its line, when it had one to itself). */
export function patchRemoveNode(source: string, index: SourceIndex, tagId: string): PatchResult {
  const rec = recordFor(index, tagId);
  if (!rec) return { edit: null, skipped: 'this element isn’t in your code' };
  if (!rec.selfClosing && rec.closeEnd === undefined) return { edit: null, skipped: 'the element has no closing tag' };
  let start = rec.openStart;
  let end = rec.selfClosing ? rec.openEnd : rec.closeEnd!;
  const lineStart = source.lastIndexOf('\n', start - 1) + 1;
  const nl = source.indexOf('\n', end);
  if (!source.slice(lineStart, start).trim() && !source.slice(end, nl < 0 ? source.length : nl).trim()) {
    start = lineStart;
    end = nl < 0 ? source.length : nl + 1;
  }
  return { edit: { start, end, text: '' } };
}

/** Edit as HTML: written back only when the source of the element is exactly what the preview had. */
export function patchOuterHTML(source: string, index: SourceIndex, tagId: string, before: string, after: string): PatchResult {
  const rec = recordFor(index, tagId);
  if (!rec) return { edit: null, skipped: 'this element isn’t in your code' };
  const end = rec.selfClosing ? rec.openEnd : rec.closeEnd;
  if (end === undefined) return { edit: null, skipped: 'the element has no closing tag' };
  if (source.slice(rec.openStart, end) !== stripElPaths(before)) return { edit: null, skipped: 'the preview’s HTML isn’t the code’s (tools, Velocity or the client changed it): edit the code instead' };
  return { edit: minimalEdit(source, rec.openStart, end, stripElPaths(after)) };
}

/* ================= <style> rules ================= */

export interface SourceCssRule {
  /** As written. */
  selector: string;
  /** The enclosing at-rules' preludes, outermost first (`@media screen and (max-width:600px)`). */
  media: string[];
  /** The body between `{` and `}` (absolute offsets in the source). */
  declStart: number;
  declEnd: number;
}

/** Every style rule in `css` (at `base` in the source), inside @media/@supports too. */
export function scanCssRules(css: string, base = 0): SourceCssRule[] {
  const out: SourceCssRule[] = [];
  const context: string[] = [];
  let start = 0;
  let i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2);
      i = close < 0 ? css.length : close + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      i = skipString(css, i);
      continue;
    }
    if (c === '$' && (css[i + 1] === '{' || (css[i + 1] === '!' && css[i + 2] === '{'))) {
      i = skipBalanced(css, css.indexOf('{', i));
      continue;
    }
    if (c === '#' && /^#\{?(if|elseif|foreach|set|macro)\s*\(/.test(css.slice(i, i + 14))) {
      i = skipBalanced(css, css.indexOf('(', i));
      continue;
    }
    if (c === ';') {
      start = i + 1;
      i++;
      continue;
    }
    if (c === '}') {
      context.pop();
      start = i + 1;
      i++;
      continue;
    }
    if (c === '{') {
      const prelude = cleanPrelude(css.slice(start, i));
      if (/^@(media|supports|document|layer|container)\b/i.test(prelude)) {
        context.push(prelude);
        start = i + 1;
        i++;
        continue;
      }
      const end = skipBalanced(css, i);
      if (!/^@/.test(prelude) && prelude) out.push({ selector: prelude, media: context.slice(), declStart: base + i + 1, declEnd: base + end - 1 });
      start = end;
      i = end;
      continue;
    }
    i++;
  }
  return out;
}

/** A prelude without comments, HTML comment markers and Velocity directives. */
function cleanPrelude(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/<!--|-->/g, ' ')
    .replace(/##[^\n]*/g, ' ')
    .replace(/#\{?(?:else|end)\}?/g, ' ')
    .trim();
}

/** A selector as both sides compare it: no extra spaces, no quotes in [attr=…], any case. */
export function normSelector(selector: string): string {
  return cleanPrelude(selector)
    .replace(/\s+/g, ' ')
    .replace(/\s*([>+~,()])\s*/g, '$1')
    .replace(/\[\s*([^\]=\s]+)\s*([~|^$*]?=)\s*["']?([^"'\]]*)["']?\s*\]/g, '[$1$2$3]')
    .toLowerCase()
    .trim();
}

/** An at-rule prelude as both sides compare it. */
export const normMedia = (prelude: string) => cleanPrelude(prelude).replace(/\s+/g, '').toLowerCase();

/** Which rule of the source's `<style>` blocks a rule of the preview is. */
export interface RuleTarget {
  selector: string;
  /** The enclosing at-rules' preludes (`@media …`), outermost first. */
  media: string[];
  /** Among rules with the same selector and at-rules, the n-th (from 0). */
  occurrence: number;
}

/** Every style rule of the source's `<style>` blocks. */
export function sourceCssRules(index: SourceIndex): SourceCssRule[] {
  const out: SourceCssRule[] = [];
  index.styles.forEach((s) => out.push(...scanCssRules(index.source.slice(s.start, s.end), s.start)));
  return out;
}

export function findSourceRule(index: SourceIndex, target: RuleTarget): SourceCssRule | null {
  const sel = normSelector(target.selector);
  const media = target.media.map(normMedia).join('|');
  const same = sourceCssRules(index).filter((r) => normSelector(r.selector) === sel && r.media.map(normMedia).join('|') === media);
  return same[target.occurrence] || null;
}

/** A rule of the source's `<style>` blocks, its declarations changed by `changes`. */
export function patchStyleRule(source: string, index: SourceIndex, target: RuleTarget, changes: DeclChange[] | { before: string; after: string }): PatchResult {
  const list = Array.isArray(changes) ? changes : diffDecls(changes.before, changes.after);
  if (!list.length) return { edit: null };
  const rule = findSourceRule(index, target);
  if (!rule) return { edit: null, skipped: `the rule ${target.selector} isn’t in the code’s <style> (the client or the tools changed it)` };
  const body = source.slice(rule.declStart, rule.declEnd);
  const { text, skipped } = applyDeclChanges(body, list, { block: true });
  return { edit: minimalEdit(source, rule.declStart, rule.declEnd, text), skipped: skipped.join('; ') || undefined };
}
