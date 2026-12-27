/**
 * The tags of a `.mah` (or HTML) source with where each part is written:
 * names, attributes, values, and which closing tag belongs to which. Reads
 * half-typed code too. For hovers, code actions and renaming a pair.
 *
 * Pure: offsets in, offsets out.
 */
import { VOID_TAGS } from '../mah/ast';
import { closingQuote } from '../mah/velocityText';

export interface SourceAttr {
  name: string;
  from: number;
  to: number;
  /** Undefined for a bare one (`no-stack`). */
  value?: string;
  valueFrom?: number;
  valueTo?: number;
}

export interface SourceTag {
  name: string;
  nameFrom: number;
  nameTo: number;
  /** `<` to just after `>` (or as far as it is written). */
  start: number;
  end: number;
  closing: boolean;
  /** `<img />`, or a void one: nothing goes in it. */
  alone: boolean;
  attrs: SourceAttr[];
  /** Its closing (or opening) tag. */
  mate?: SourceTag;
  /** The open tag it is in. */
  parent?: SourceTag;
}

const NAME = /[\w:.@-]/;
const RAW = new Set(['style', 'script', 'raw', 'title', 'textarea']);

export function sourceTags(src: string): SourceTag[] {
  const out: SourceTag[] = [];
  const stack: SourceTag[] = [];
  const size = src.length;
  let i = 0;
  while (i < size) {
    const lt = src.indexOf('<', i);
    if (lt < 0) break;
    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    const closing = src[lt + 1] === '/';
    const nameFrom = lt + (closing ? 2 : 1);
    if (!/[A-Za-z]/.test(src[nameFrom] || '')) {
      i = lt + 1;
      continue;
    }
    let j = nameFrom;
    while (j < size && NAME.test(src[j])) j++;
    const tag: SourceTag = { name: src.slice(nameFrom, j), nameFrom, nameTo: j, start: lt, end: j, closing, alone: false, attrs: [] };
    while (j < size && src[j] !== '>' && src[j] !== '<') {
      if (!NAME.test(src[j])) {
        j++;
        continue;
      }
      const from = j;
      while (j < size && NAME.test(src[j])) j++;
      const attr: SourceAttr = { name: src.slice(from, j), from, to: j };
      tag.attrs.push(attr);
      let k = j;
      while (/\s/.test(src[k] || '')) k++;
      if (src[k] !== '=') continue;
      k++;
      while (/\s/.test(src[k] || '')) k++;
      const quote = src[k];
      if (quote === '"' || quote === "'") {
        const close = closingQuote(src, quote, k + 1);
        const stop = close < 0 ? size : close;
        Object.assign(attr, { value: src.slice(k + 1, stop), valueFrom: k + 1, valueTo: stop, to: Math.min(size, stop + 1) });
      } else {
        let e = k;
        while (e < size && !/[\s>]/.test(src[e])) e++;
        Object.assign(attr, { value: src.slice(k, e), valueFrom: k, valueTo: e, to: e });
      }
      j = attr.to;
    }
    const whole = src[j] === '>';
    tag.end = whole ? j + 1 : j;
    tag.alone = !closing && (VOID_TAGS.has(tag.name) || (whole && src[j - 1] === '/'));
    out.push(tag);
    i = Math.max(tag.end, lt + 1);
    if (closing) {
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].name !== tag.name) continue;
        tag.mate = stack[s];
        stack[s].mate = tag;
        stack.length = s;
        break;
      }
      tag.parent = stack[stack.length - 1];
      continue;
    }
    tag.parent = stack[stack.length - 1];
    if (tag.alone) continue;
    stack.push(tag);
    if (whole && RAW.has(tag.name)) {
      const end = src.indexOf(`</${tag.name}`, i);
      i = end < 0 ? size : end;
    }
  }
  return out;
}

/** The tag written at `offset` (its `<` to its `>`). */
export const tagAt = (tags: SourceTag[], offset: number): SourceTag | undefined => tags.find((t) => offset >= t.start && offset <= t.end && (offset < t.end || t.end === t.nameTo || offset === t.nameTo));

/** The open tag at `offset`, or the closest one around it. */
export function tagAround(tags: SourceTag[], offset: number): SourceTag | undefined {
  const at = tagAt(tags, offset);
  if (at) return at.closing ? at.mate : at;
  let found: SourceTag | undefined;
  for (const t of tags) if (!t.closing && !t.alone && t.end <= offset && (!t.mate || t.mate.start >= offset)) found = t;
  return found;
}

export const attrOf = (tag: SourceTag, name: string): SourceAttr | undefined => tag.attrs.find((a) => a.name === name);

/** Where the whole element ends: after its closing tag, or after itself. */
export const elementEnd = (tag: SourceTag): number => tag.mate?.end ?? tag.end;

/* ---------- changes ---------- */

export interface TextChange {
  start: number;
  end: number;
  text: string;
}

/** A change to the code: what is written, then what is selected (offsets in the new code). */
export interface CodeChange {
  changes: TextChange[];
  select?: [number, number];
  /** Shows what can go there. */
  suggest?: boolean;
}

/** Puts an attribute in an open tag, laid out like those it has. No `value`: a bare one; '' leaves the cursor in the quotes. */
export function addAttr(src: string, tag: SourceTag, name: string, value?: string): CodeChange {
  const last = tag.attrs[tag.attrs.length - 1];
  const at = last ? last.to : tag.nameTo;
  const before = last ? src.slice(tag.attrs[tag.attrs.length - 2]?.to ?? tag.nameTo, last.from) : ' ';
  const gap = /^\s*\n\s*$/.test(before) ? before : ' ';
  const text = `${gap}${name}${value === undefined ? '' : `="${value}"`}`;
  const end = at + text.length;
  const caret = value === '' ? end - 1 : end;
  return { changes: [{ start: at, end: at, text }], select: [caret, caret], suggest: value === '' };
}

/** Gives an attribute another value. */
export function setAttr(src: string, attr: SourceAttr, value: string): CodeChange {
  const text = `${attr.name}="${value}"`;
  // Only what is between the quotes, when there are any.
  const quoted = attr.valueFrom !== undefined && /["']/.test(src[attr.valueFrom - 1]);
  const change = quoted ? { start: attr.valueFrom!, end: attr.valueTo!, text: value } : { start: attr.from, end: attr.to, text };
  const caret = change.start + change.text.length;
  return { changes: [change], select: [caret, caret] };
}

/** Takes an attribute out, with the space before it. */
export function removeAttr(src: string, attr: SourceAttr): CodeChange {
  let start = attr.from;
  while (start > 0 && /\s/.test(src[start - 1])) start--;
  return { changes: [{ start, end: attr.to, text: '' }], select: [start, start] };
}

/** The code after `changes` (offsets of the code before). */
export function applyChanges(src: string, changes: TextChange[]): string {
  return [...changes].sort((a, b) => b.start - a.start).reduce((s, c) => s.slice(0, c.start) + c.text + s.slice(c.end), src);
}
