/**
 * Stylesheets as rules that know where they are written. The browser's CSS is
 * read for what applies; each rule and declaration is then found in the file
 * it was written in (Sass says where), so it can be shown and changed there.
 */
import { parseDecls, scanCssRules } from '../htmlTools/devtools/sourcePatch';
import type { CssOrigins } from '../mah/styles';
import type { IDecl, IRule, Place } from './types';

export interface Sheet {
  /** '' is the email itself. */
  path: string;
  /** What the browser gets. */
  css: string;
  /** Where `offset` of `css` was written; null: nowhere. */
  origin(offset: number): { path: string; offset: number } | null;
  /** How far into its file it begins, when it is written as the browser gets it. */
  plain?: number;
}

/** A sheet that is written as the browser gets it, `base` into its file. */
export const plainSheet = (path: string, css: string, base = 0): Sheet => ({ path, css, plain: base, origin: (offset) => ({ path, offset: base + offset }) });

const lineStarts = (text: string): number[] => {
  const out = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) out.push(i + 1);
  return out;
};
/** The last of `sorted` that isn't after `at`. */
function lastUpTo<T>(sorted: T[], at: number, of: (x: T) => number): number {
  let [lo, hi] = [0, sorted.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    of(sorted[mid]) <= at ? (lo = mid + 1) : (hi = mid);
  }
  return lo - 1;
}

export function sassSheet(path: string, { css, marks }: CssOrigins, read: (path: string) => string | undefined): Sheet {
  const lines = lineStarts(css);
  const sources = new Map<string, number[]>();
  const startsOf = (p: string) => {
    let s = sources.get(p);
    if (!s) sources.set(p, (s = lineStarts(read(p) || '')));
    return s;
  };
  const at = marks.map((m) => ({ offset: lines[m.line] + m.col, m }));
  return {
    path,
    css,
    origin(offset) {
      const i = lastUpTo(at, offset, (x) => x.offset);
      if (i < 0) return null;
      const { m } = at[i];
      const start = startsOf(m.path)[m.srcLine];
      return start === undefined ? null : { path: m.path, offset: start + m.srcCol };
    },
  };
}

/** After the string, comment, interpolation or bracket at `i`, or `i`. */
function skip(text: string, i: number, scss: boolean): number {
  const c = text[i];
  if (c === '/' && text[i + 1] === '*') {
    const end = text.indexOf('*/', i + 2);
    return end < 0 ? text.length : end + 2;
  }
  if (scss && c === '/' && text[i + 1] === '/') {
    const end = text.indexOf('\n', i);
    return end < 0 ? text.length : end;
  }
  if (c === '"' || c === "'") {
    for (let j = i + 1; j < text.length; j++) {
      if (text[j] === '\\') j++;
      else if (text[j] === c) return j + 1;
    }
    return text.length;
  }
  const ref = (c === '$' || c === '#') && /^[$#]!?\{/.exec(text.slice(i, i + 3));
  if (ref) return closing(text, i + ref[0].length - 1, scss);
  if (c === '(') return closing(text, i, scss);
  return i;
}
/** After the bracket that closes the one at `open`. */
function closing(text: string, open: number, scss: boolean): number {
  const close = text[open] === '(' ? ')' : '}';
  for (let i = open + 1; i < text.length; i++) {
    if (text[i] === close) return i + 1;
    // An address in brackets has `//` of its own.
    const next = text[open] === '(' && text[i] === '/' ? i : skip(text, i, scss);
    if (next > i) i = next - 1;
    else if (text[i] === '{') i = closing(text, i, scss) - 1;
  }
  return text.length;
}

interface Block {
  /** Between its brackets. */
  start: number;
  end: number;
  /** What stands before them, and where. */
  head: string;
  headAt: number;
  parent: Block | null;
}

/** Every block of a stylesheet, in the order they begin. */
function blocksIn(text: string, scss: boolean): Block[] {
  const out: Block[] = [];
  let top = null as Block | null;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const next = skip(text, i, scss);
    if (next > i) {
      if (text[i] === '/' && !text.slice(from, i).trim()) from = next;
      i = next - 1;
      continue;
    }
    if (text[i] === ';') from = i + 1;
    else if (text[i] === '}') {
      if (top) top.end = i;
      top = top?.parent ?? null;
      from = i + 1;
    } else if (text[i] === '{') {
      const lead = /^\s*/.exec(text.slice(from, i))![0].length;
      top = { start: i + 1, end: text.length, head: text.slice(from + lead, i).trim(), headAt: from + lead, parent: top };
      out.push(top);
      from = i + 1;
    }
  }
  return out;
}
const innermost = (blocks: Block[], at: number): Block | null => {
  for (let i = lastUpTo(blocks, at, (b) => b.start); i >= 0; i--) if (at <= blocks[i].end) return blocks[i];
  return null;
};

const blank = (s: string) => s.replace(/[^\n]/g, ' ');

/** A block with the rules nested in it and `//` notes as spaces: what is left stands where it was. */
export function ownText(body: string, scss: boolean): string {
  if (!scss) return body;
  let out = '';
  let from = 0;
  let i = 0;
  const cut = (start: number, end: number) => {
    out += body.slice(from, start) + blank(body.slice(start, end));
    from = end;
  };
  let part = 0;
  while (i < body.length) {
    if (body[i] === '/' && body[i + 1] === '/') {
      const end = skip(body, i, scss);
      if (!body.slice(part, i).trim()) part = end;
      cut(i, end);
      i = end;
      continue;
    }
    const next = skip(body, i, scss);
    if (next > i) {
      // A note of its own isn't part of what is nested after it.
      if (body[i] === '/' && !body.slice(part, i).trim()) part = next;
      i = next;
      continue;
    }
    if (body[i] === ';') part = i + 1;
    if (body[i] === '{') {
      const end = closing(body, i, scss);
      cut(Math.max(part, from), end);
      part = end;
      i = end;
      continue;
    }
    i++;
  }
  return out + body.slice(from);
}

/** The declarations of a block, their offsets `base` further. Velocity and notes between them are left out. */
export function readDecls(body: string, base = 0, scss = false): IDecl[] {
  return parseDecls(ownText(body, scss))
    .filter((d) => !d.opaque)
    .map((d) => ({ name: d.name, value: d.value.trim(), important: d.important, off: d.disabled, at: { start: base + d.start, end: base + d.end, valueStart: base + d.valueStart, valueEnd: base + d.valueEnd } }));
}

const isScss = (path: string) => /\.s[ac]ss$/i.test(path);

export function readRules(sheets: Sheet[], file: (path: string) => string): IRule[] {
  const out: IRule[] = [];
  const seen = new Map<string, number>();
  const files = new Map<string, { text: string; lines: number[]; blocks: Block[] }>();
  const read = (path: string) => {
    let f = files.get(path);
    if (!f) {
      const text = file(path);
      files.set(path, (f = { text, lines: lineStarts(text), blocks: blocksIn(text, isScss(path)) }));
    }
    return f;
  };
  const place = (path: string, start: number, end: number): Place => ({ path, start, end, line: lastUpTo(read(path).lines, start, (x) => x) + 1 });

  sheets.forEach((sheet) => {
    // One that is written as the browser gets it: the same blocks.
    const plain = sheet.plain;
    scanCssRules(sheet.css).forEach((r) => {
      const id = `${sheet.path}|${r.media.join('|')}|${r.selector}`;
      const made = readDecls(sheet.css.slice(r.declStart, r.declEnd), r.declStart).map((d) => ({ d, from: d.off ? null : sheet.origin(d.at!.start) }));
      const at = sheet.origin(sheet.css.slice(0, r.declStart - 1).trimEnd().length - 1);
      let path = at?.path ?? '';
      let block: { start: number; end: number; headAt?: number; parent?: Block | null } | null = null;
      if (plain !== undefined) block = { start: plain + r.declStart, end: plain + r.declEnd };
      else if (at) {
        // Its selector's block, or an @media in that.
        const { blocks } = read(at.path);
        const own = blocks[lastUpTo(blocks, at.offset, (b) => b.headAt)];
        const within = (b: Block | null): boolean => b === own || (!!b && b.head.startsWith('@') && within(b.parent));
        const homes = made.flatMap(({ from }) => (from?.path === at.path ? [innermost(blocks, from.offset)] : [])).filter((b) => b && within(b));
        block = homes[homes.length - 1] || (r.media.length ? null : own) || null;
        path = at.path;
      }
      const same = block && plain === undefined && out.find((x) => x.block?.start === block.start && x.block.path === path && x.selector === r.selector.replace(/\s+/g, ' ') && x.media.join('|') === r.media.join('|'));
      let rule: IRule;
      if (same) rule = same;
      else {
        const nth = seen.get(id) || 0;
        seen.set(id, nth + 1);
        rule = { key: `${id}|${nth}`, selector: r.selector.replace(/\s+/g, ' '), media: r.media, decls: [], order: 0 };
        if (block) {
          rule.block = { start: block.start, end: block.end, path };
          const { text } = read(path);
          rule.decls = readDecls(text.slice(block.start, block.end), block.start, isScss(path));
          const head = plain === undefined ? block.headAt! : Math.max(0, text.slice(0, block.start - 1).lastIndexOf(r.selector.split('\n')[0]));
          rule.place = place(path, head, block.end + 1);
        }
        out.push(rule);
      }
      made.forEach(({ d, from }) => {
        if (d.off) return;
        const own = from && rule.block && from.path === path && rule.decls.find((x) => x.at && !x.off && x.at.start === from.offset);
        if (own) own.final = d.value;
        else rule.decls.push({ ...d, final: d.value, at: undefined, from: from ? place(from.path, from.offset, from.offset + d.name.length) : undefined });
      });
    });
  });
  // Last in its place in the sheet, where Sass wrote it in several parts.
  out.forEach((r, i) => (r.order = i));
  return out;
}
