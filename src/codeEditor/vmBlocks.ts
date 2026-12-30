/**
 * Velocity in the source and the blocks it forms: #if → #elseif/#else → #end,
 * #foreach → #end. Both ways of writing it are read, also in one block: as it
 * is (`#if($a)`), and in a comment (`<!--[vm #if($a)]-->`). Pure (no Monaco)
 * so highlighting, hover, folding and checks share one tested reading.
 */
import { lexVelocity, matchParen, matchReference } from '../templating/velocity';
import type { Diagnostic } from './diagnostics';
import { expressionProblem, referenceProblem } from './vmExpression';

export type VmRole = 'open' | 'mid' | 'close' | 'line';

export interface VmDirective {
  /** Offsets of all of it (the whole comment, `<!--[vm` … `]-->`). */
  start: number;
  end: number;
  /** In a comment, or as it is. */
  form: 'comment' | 'plain';
  /** The Velocity code, trimmed. */
  code: string;
  /** Leading directive name (`if`, `foreach`, `end`…), `##` for a note, `$` for output. */
  keyword: string;
  role: VmRole;
  /** Where the code starts. */
  codeStart: number;
  /** Its `(` was never closed, or isn't there. */
  broken?: 'open' | 'missing';
}

export interface VmBlock {
  /** Indexes into `directives`. */
  open: number;
  mids: number[];
  /** null: never closed. */
  close: number | null;
}

export interface VmScan {
  directives: VmDirective[];
  blocks: VmBlock[];
  /** #else / #elseif / #end with no block to belong to, or after its #else. */
  stray: number[];
  /** Each `${…}` in the text: its start and end. */
  braced?: [number, number][];
}

const VM_END = ']-->';
const OPENERS = new Set(['if', 'foreach', 'macro', 'define']);
const MIDS = new Set(['elseif', 'else']);
/** Strings out of the way before counting directives. */
const stripStrings = (code: string) => code.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');

function classify(code: string): Pick<VmDirective, 'keyword' | 'role'> {
  if (code.startsWith('##') || code.startsWith('#*')) return { keyword: '##', role: 'line' };
  const lead = /^#\{?([a-zA-Z]+)\}?/.exec(code);
  if (!lead) return { keyword: code.startsWith('$') ? '$' : '', role: 'line' };
  const keyword = lead[1];
  const bare = stripStrings(code);
  const opens = (bare.match(/#\{?(?:if|foreach|macro|define)\b/g) || []).length;
  const ends = (bare.match(/#\{?end\b\}?/g) || []).length;
  // `#if(…)…#end` in one comment is complete on its own.
  if (opens && opens === ends) return { keyword, role: 'line' };
  if (OPENERS.has(keyword)) return { keyword, role: 'open' };
  if (MIDS.has(keyword)) return { keyword, role: 'mid' };
  if (keyword === 'end') return { keyword, role: 'close' };
  return { keyword, role: 'line' };
}

const NAME = /#(\{?)(@?[A-Za-z]\w*)(\}?)/y;
/** Read as directives (other names are macro calls, colours, links…). */
const DIRECTIVES = new Set(['if', 'elseif', 'else', 'end', 'foreach', 'set', 'macro', 'define', 'parse', 'include', 'evaluate', 'stop', 'break']);
const WITH_ARGS = new Set(['if', 'elseif', 'foreach', 'set', 'macro', 'define', 'parse', 'include', 'evaluate']);
/** A tag or a directive on a later line of the brackets: they were never closed. */
const RUNS_ON = /\n[ \t]*(?:<[/!A-Za-z]|#\{?(?:if|elseif|else|end|foreach|set)\b)/;

/** The directive written at `i` (a `#`), or null. */
function plainAt(src: string, i: number): VmDirective | null {
  const make = (end: number, keyword: string, role: VmRole, broken?: VmDirective['broken']): VmDirective => ({ start: i, end, form: 'plain', code: src.slice(i, end), keyword, role, codeStart: i, ...(broken ? { broken } : {}) });
  const lineEnd = () => {
    const nl = src.indexOf('\n', i);
    return nl < 0 ? src.length : nl;
  };
  if (src[i + 1] === '#') return make(lineEnd(), '##', 'line');
  if (src[i + 1] === '*') {
    const close = src.indexOf('*#', i + 2);
    return make(close < 0 ? src.length : close + 2, '##', 'line');
  }
  NAME.lastIndex = i;
  const m = NAME.exec(src);
  if (!m) return null;
  const block = m[2][0] === '@';
  const name = block ? m[2].slice(1) : m[2];
  if (!!m[1] !== !!m[3]) return null;
  let j = i + m[0].length;
  const role: VmRole = block || OPENERS.has(name) ? 'open' : MIDS.has(name) ? 'mid' : name === 'end' ? 'close' : 'line';
  if (!block && DIRECTIVES.has(name) && !WITH_ARGS.has(name)) return make(j, name, role);
  const nameEnd = j;
  while (src[j] === ' ' || src[j] === '\t') j++;
  if (src[j] === '(') {
    const close = matchParen(src, j);
    if (close > 0 && !RUNS_ON.test(src.slice(j, close))) return block || DIRECTIVES.has(name) ? make(close + 1, name, role) : null;
    if (!block && !DIRECTIVES.has(name)) return null;
    // As far as it can be meant: the line, without the tag after it.
    const line = src.slice(j, lineEnd());
    const tag = line.search(/<[/!A-Za-z]/);
    return make(j + (tag < 0 ? line : line.slice(0, tag)).trimEnd().length, name, role, 'open');
  }
  if (block || !['if', 'elseif', 'foreach', 'set'].includes(name)) return null;
  // `#if $a`, or `#if` alone on its line; "#if you like" is text.
  const rest = src.slice(j, lineEnd());
  const alone = !rest.trim() && !src.slice(src.lastIndexOf('\n', i - 1) + 1, i).trim();
  return alone || /^!?\$/.test(rest) ? make(nameEnd, name, role, 'missing') : null;
}

let last: { src: string; scan: VmScan } | undefined;

/** The last source is remembered: colours, folds, hover and checks each ask. */
export function scanVm(src: string): VmScan {
  if (last?.src !== src) last = { src, scan: read(src) };
  return last.scan;
}

function read(src: string): VmScan {
  const directives: VmDirective[] = [];
  const blocks: VmBlock[] = [];
  const stray: number[] = [];
  const stack: VmBlock[] = [];
  const braced: [number, number][] = [];
  const add =(d: VmDirective) => {
    const index = directives.push(d) - 1;
    if (d.role === 'open') {
      const block = { open: index, mids: [], close: null };
      blocks.push(block);
      stack.push(block);
    } else if (d.role === 'mid') {
      const top = stack[stack.length - 1];
      const opener = top && directives[top.open].keyword;
      const ended = top?.mids.some((k) => directives[k].keyword === 'else');
      // A #foreach may have an #else: for an empty list.
      if (top && !ended && (opener === 'if' || (opener === 'foreach' && d.keyword === 'else'))) top.mids.push(index);
      else stray.push(index);
    } else if (d.role === 'close') {
      const top = stack.pop();
      if (top) top.close = index;
      else stray.push(index);
    }
  };
  const next = /[\\#$]|<!--/g;
  for (let m = next.exec(src); m; m = next.exec(src)) {
    const i = m.index;
    if (m[0] === '\\') next.lastIndex = i + 2;
    else if (m[0] === '$') {
      next.lastIndex = Math.max(i + 1, matchReference(src, i));
      if (next.lastIndex > i + 1 && /^!?\{/.test(src.slice(i + 1, i + 3))) braced.push([i, next.lastIndex]);
    }
    else if (m[0] === '<!--') {
      if (/^\[vm\s/.test(src.slice(i + 4, i + 8))) {
        const close = src.indexOf(VM_END, i);
        if (close < 0) continue;
        const inside = src.slice(i + 8, close);
        const code = inside.trim();
        next.lastIndex = close + VM_END.length;
        add({ start: i, end: next.lastIndex, form: 'comment', code, ...classify(code), codeStart: i + 8 + inside.indexOf(code) });
      } else if (!/^\s*(?:\[if|<!)/i.test(src.slice(i + 4, i + 12))) {
        // A plain comment: what is in it is switched off.
        const close = src.indexOf('-->', i + 4);
        if (close < 0) break;
        next.lastIndex = close + 3;
      }
    } else if (src.startsWith('#[[', i)) {
      const close = src.indexOf(']]#', i + 3);
      if (close < 0) break;
      next.lastIndex = close + 3;
    } else {
      const d = plainAt(src, i);
      if (!d) continue;
      // `href="#end"` and `#end { … }` in a stylesheet, with no block to close.
      if (!stack.length && (d.keyword === 'end' || d.keyword === 'else') && (/["'(]/.test(src[i - 1] ?? '') ? /["')]/.test(src[d.end] ?? '') : /^\s*[{,]/.test(src.slice(d.end, d.end + 8)))) continue;
      add(d);
      next.lastIndex = d.end;
    }
  }
  return { directives, blocks, stray, braced };
}

/** How `#end` is written where `d` is. */
export const endLike = (d: VmDirective): string => (d.form === 'comment' ? '<!--[vm #end]-->' : '#end');

/** Only a condition stands after its `(`: the `)` belongs at the end of it, not after the text that follows. */
const closesHere = ({ code, keyword }: VmDirective): boolean => (keyword === 'if' || keyword === 'elseif' || keyword === 'foreach' || keyword === 'set') && !expressionProblem(code.slice(code.indexOf('(') + 1), keyword);

/** What Velocity would stop at: blocks that aren't closed or opened, and conditions it can't read. */
export function velocityProblems(src: string): Diagnostic[] {
  const { directives, blocks, stray, braced = [] } = scanVm(src);
  const out: Diagnostic[] = [];
  const report = (at: { start: number; end: number }, code: string, message: string, fix?: Diagnostic['fix']) =>
    out.push({ severity: 'error', message, code: `velocity/${code}`, start: at.start, end: at.end, source: 'Velocity', ...(fix ? { fix } : {}) });
  for (const b of blocks) {
    if (b.close !== null) continue;
    const d = directives[b.open];
    report(d, 'unclosed', `#${d.keyword} is never closed: add ${endLike(d)} where it should stop`);
  }
  for (const i of stray) {
    const d = directives[i];
    const around = blocks.filter((b) => b.open < i && (b.close === null || b.close > i)).pop();
    const after = around?.mids.some((k) => k < i && directives[k].keyword === 'else');
    report(d, 'stray', d.role === 'close' ? '#end closes nothing: every #if and #foreach before it is already closed' : after ? `#${d.keyword} comes after the #else of its #if: #else is the last branch` : `#${d.keyword} has no #if to belong to`);
  }
  for (const d of directives) {
    const { keyword } = d;
    if (d.broken === 'open') {
      const quotes = (d.code.match(/"/g) ?? []).length % 2 ? '"' : (d.code.match(/'/g) ?? []).length % 2 ? "'" : '';
      report(d, 'malformed', `#${keyword}( is never closed: add ${quotes ? `the missing ${quotes} and ` : ''})`, quotes || !closesHere(d) ? undefined : { title: 'Add )', text: `${d.code})` });
      continue;
    }
    if (keyword !== 'if' && keyword !== 'elseif' && keyword !== 'foreach' && keyword !== 'set') continue;
    if (d.broken) {
      report(d, 'empty', `#${keyword} needs brackets: ${keyword === 'foreach' ? '#foreach($item in $items)' : keyword === 'set' ? '#set($name = "value")' : `#${keyword}($name)`}`);
      continue;
    }
    const open = d.code.indexOf('(');
    const close = open < 0 ? -1 : matchParen(d.code, open);
    if (close < 0) {
      report(d, open < 0 ? 'empty' : 'malformed', open < 0 ? `#${keyword} needs a condition in brackets` : `#${keyword}( is never closed: add )`);
      continue;
    }
    const text = d.code.slice(open + 1, close);
    const p = expressionProblem(text, keyword);
    if (!p) continue;
    const from = d.codeStart + open + 1;
    if (!text.trim()) report(d, 'empty', p.message);
    else report({ start: from + p.start, end: from + p.end }, 'malformed', p.message, p.fix ? { title: `Change to ${p.fix}`, text: p.fix } : undefined);
  }
  for (const [start, end] of braced) {
    const p = referenceProblem(src, start, end);
    if (p) report(p, 'malformed', p.message, p.fix ? { title: `Change to ${p.fix}`, text: p.fix } : undefined);
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * What runs, but not as written: a `##` in double quotes. Velocity reads code
 * in double quotes, so the rest of the text is a comment:
 * `$number.format("#,##0.00", $x)` asks for the pattern `#,`, which Java
 * refuses. In single quotes text is text.
 */
export function velocityWarnings(src: string): Diagnostic[] {
  if (!/"[^"\n]*##/.test(src)) return [];
  const out: Diagnostic[] = [];
  for (const t of lexVelocity(src)) {
    if (t.kind !== 'directive' && t.kind !== 'reference') continue;
    for (const m of t.text.matchAll(/'[^']*'|"([^"]*)"/g)) {
      const text = m[1];
      if (!text || !/(?<!\\)##/.test(text)) continue;
      const start = t.start + m.index;
      // With a value in it, or an apostrophe, single quotes would change what it says.
      const plain = !/[$']|#\{?[a-z]/i.test(text);
      out.push({
        severity: 'warning',
        message: `## starts a comment inside double quotes, so this is read as "${text.slice(0, text.indexOf('##'))}"${plain ? ': use single quotes' : ''}`,
        code: 'velocity/comment-in-string',
        start,
        end: start + m[0].length,
        source: 'Velocity',
        ...(plain ? { fix: { title: 'Use single quotes', text: `'${text}'` } } : {}),
      });
    }
  }
  return out;
}

/** The block a directive opens, continues or closes. */
export function blockOf(scan: VmScan, index: number): VmBlock | null {
  return scan.blocks.find((b) => b.open === index || b.close === index || b.mids.includes(index)) || null;
}

/** How many blocks are around each one: 0 for the outermost (its colour, depthColors.ts). */
export function blockDepths(scan: VmScan): number[] {
  const around: VmBlock[] = [];
  return scan.blocks.map((b) => {
    while (around.length && (around[around.length - 1].close ?? Infinity) < b.open) around.pop();
    return around.push(b) - 1;
  });
}

/** The parts of a directive in its block's colour: `#if`, `(` and `)`, as offsets in the source. */
export function directiveMarks(d: VmDirective): { start: number; end: number }[] {
  const name = /^#\{?@?\w+\}?/.exec(d.code)?.[0].length ?? 0;
  if (!name) return [];
  const at = (from: number, length: number) => ({ start: d.codeStart + from, end: d.codeStart + from + length });
  const open = /^[ \t]*\(/.exec(d.code.slice(name));
  if (!open) return [at(0, name)];
  const paren = name + open[0].length - 1;
  const close = matchParen(d.code, paren);
  return [at(0, name), at(paren, 1), ...(close > 0 ? [at(close, 1)] : [])];
}

/** Short label for a block's opener (end-of-block hints): `#if($lead.Tier == "Gold")`. */
export const blockLabel = (code: string, max = 48) => {
  const first = code.split('\n')[0].trim();
  return first.length > max ? `${first.slice(0, max - 1)}…` : first;
};
