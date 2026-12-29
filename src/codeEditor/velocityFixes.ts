/**
 * Small Velocity mistakes that can only mean one thing, and how to put them
 * right:
 *
 *   #if($a &amp;&amp; $n &gt; 1)    signs written as entities
 *   #if($a = “x”)              a sign Velocity doesn't know, curly quotes
 *   #else if($b)  #elsif($b)   another language's #elseif
 *   #IF($a) … #END  #endif     Velocity's names are small letters
 *   #set(a = 1)                a variable without its $
 *   ${ name }                  spaces inside the braces
 *   #⏎if($a)                   a # cut from its name
 *
 * Nothing here changes code by itself: Studio lists them and the user says
 * so, or turns on the tool "Fix Velocity (VM)" for the output (tools.ts). What needs a guess (a missing #end, bracket or quote; `a == "x"`) is
 * never in the list. A directive is repaired whole or not at all: what comes
 * out must be something Velocity can read (vmExpression.ts).
 *
 * Pure: no Monaco.
 */
import type { Diagnostic } from './diagnostics';
import { velocityProblems } from './vmBlocks';
import { expressionProblem } from './vmExpression';

export interface VelocityFix {
  /** Offsets of what is replaced: the directive with its brackets, or the reference. */
  start: number;
  end: number;
  text: string;
  message: string;
}

type Args = 'if' | 'elseif' | 'foreach' | 'set';
interface Found extends VelocityFix {
  /** An #end or #else: right only if a block is waiting for it. */
  loose?: boolean;
}

const HEAD = /#([ \t]*\r?\n[ \t]*|[ \t]+)?(else\s*if|elsif|elif|else|endif|end|if|foreach|set)(?![\w-])/iy;
const OTHER_NAMES: Record<string, string> = { elsif: 'elseif', elif: 'elseif', endif: 'end' };
const WITH_ARGS = new Set(['if', 'elseif', 'foreach', 'set']);
/** A tag or a directive on a later line of the brackets: they were never closed. */
const RUNS_ON = /\n[ \t]*(?:<[/!A-Za-z]|#\{?(?:if|elseif|else|end|foreach|set)\b)/;

/** Each way a text in a condition may start and end, and the quote it should have. */
const QUOTES: [open: RegExp, close: RegExp, quote: string][] = [
  [/"/y, /"/g, '"'],
  [/'/y, /'/g, "'"],
  [/[“”„]/y, /[“”]/g, '"'],
  [/[‘’‚]/y, /[‘’]/g, "'"],
  [/&(?:amp;)*(?:quot|#34|ldquo|rdquo);/y, /&(?:amp;)*(?:quot|#34|ldquo|rdquo);/g, '"'],
  [/&(?:amp;)*(?:apos|#0?39|lsquo|rsquo);/y, /&(?:amp;)*(?:apos|#0?39|lsquo|rsquo);/g, "'"],
];
const SIGN = /&(?:amp;)*(lt|gt|nbsp|#160);|&(?:amp;)+|\u00a0/y;
const SIGNS: Record<string, string> = { lt: '<', gt: '>', nbsp: ' ', '#160': ' ' };
const SHOUTED = /(?:and|or|not|eq|ne|lt|gt|le|ge|true|false|null)(?![\w-])/iy;
const REFERENCE = /(\$!?)\{(\s*)([A-Za-z_][\w-]*(?:\.[A-Za-z_]\w*(?:\([^(){}<>]*\))?)*)(\s*)\}/y;
const UNCLOSED = /\$!?\{[A-Za-z_][\w-]*(?:\.[A-Za-z_]\w*)*(?![\w(|[}-])/y;

const at = (re: RegExp, s: string, i: number): RegExpExecArray | null => {
  re.lastIndex = i;
  return re.exec(s);
};

/** The quoted text starting at `i`: what is in it, and where it ends (-1: it doesn't). */
function quoted(s: string, i: number): { inside: string; end: number; quote: string } | null {
  for (const [open, close, quote] of QUOTES) {
    const from = at(open, s, i);
    if (!from) continue;
    const to = at(close, s, i + from[0].length);
    return to ? { inside: s.slice(i + from[0].length, to.index), end: to.index + to[0].length, quote } : { inside: '', end: -1, quote };
  }
  return null;
}

/** Where the brackets opening at `open` close, quotes of any kind skipped; -1 when they don't. */
function closing(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const q = quoted(s, i);
    if (q) {
      if (q.end < 0) return -1;
      i = q.end - 1;
    } else if (s[i] === '(') depth++;
    else if (s[i] === ')' && !--depth) return RUNS_ON.test(s.slice(open, i)) ? -1 : i;
  }
  return -1;
}

/** The inside of the brackets as Velocity reads it, and what was wrong; null: it can't be told. */
function repairArgs(inside: string, keyword: Args): { text: string; wrong: string[] } | null {
  const wrong: string[] = [];
  let text = '';
  for (let i = 0; i < inside.length; ) {
    const q = quoted(inside, i);
    if (q) {
      if (q.end < 0) return null;
      const typed = inside.slice(i, q.end);
      const right = q.quote + q.inside + q.quote;
      if (typed !== right) {
        if (q.inside.includes(q.quote)) return null;
        wrong.push(typed);
      }
      text += right;
      i = q.end;
      continue;
    }
    const sign = at(SIGN, inside, i);
    if (sign) {
      wrong.push(sign[0] === '\u00a0' ? 'a no-break space' : sign[0]);
      text += sign[0] === '\u00a0' ? ' ' : sign[1] ? SIGNS[sign[1]] : '&';
      i += sign[0].length;
      continue;
    }
    const word = keyword !== 'set' && !/[\w$.{-]$|\$!$/.test(text) ? at(SHOUTED, inside, i) : null;
    if (word) {
      if (word[0] !== word[0].toLowerCase()) wrong.push(word[0]);
      text += word[0].toLowerCase();
      i += word[0].length;
      continue;
    }
    text += inside[i++];
  }
  const swap = (re: RegExp, right: string, say: string) => {
    const next = text.replace(re, right);
    if (next === text) return;
    text = next;
    wrong.push(say);
  };
  if (keyword === 'set') swap(/^(\s*)([A-Za-z_]\w*(?:\.\w+)*\s*[=:])/, '$1$$$2', 'a name without $');
  if (keyword === 'foreach') {
    swap(/^(\s*)([A-Za-z_]\w*\s+(?:in|of)\s)/i, '$1$$$2', 'a name without $');
    swap(/^(\s*\$!?\{?\w+\}?\s+)(?:of|In|IN|OF|Of)(?=\s)/, '$1in', 'of');
    swap(/^(\s*\$!?\{?\w+\}?\s+in\s+)([A-Za-z_]\w*\s*)$/, '$1$$$2', 'a list without $');
  }
  // The signs, one at a time. A fix in quotes is a guess: `a` may be $a.
  for (let n = 0; n < 40; n++) {
    const p = expressionProblem(text, keyword);
    if (!p) return { text, wrong };
    if (!p.fix || /^["']/.test(p.fix)) return null;
    wrong.push(text.slice(p.start, p.end));
    text = text.slice(0, p.start) + p.fix + text.slice(p.end);
  }
  return null;
}

const short = (s: string) => (s.length > 60 ? `${s.slice(0, 59)}…` : s).replace(/\s+/g, ' ');
const list = (wrong: string[]) => Array.from(new Set(wrong.map(short))).join(', ');

function find(src: string): Found[] {
  const out: Found[] = [];
  /** #if and #foreach waiting for their #end. */
  let depth = 0;
  /** `${ x }` in a script is JavaScript's. */
  let script = -1;
  const own = new Set(Array.from(src.matchAll(/#\{?macro\}?\s*\(\s*(\w+)/g), (m) => m[1]));

  /** What stands at a `#`; returns where to go on. */
  const directive = (i: number): number => {
    const m = at(HEAD, src, i);
    if (!m || own.has(m[2])) return i + 1;
    const gap = m[1] ?? '';
    const typed = m[2];
    const word = typed.toLowerCase().replace(/\s+/g, '');
    const name = OTHER_NAMES[word] ?? word;
    const misspelt = typed !== name;
    let j = i + m[0].length;

    if (WITH_ARGS.has(name)) {
      let open = j;
      while (src[open] === ' ' || src[open] === '\t') open++;
      const close = src[open] === '(' ? closing(src, open) : -1;
      if (close < 0) {
        // `#else if you like`: an #else and text.
        if (/^else\s+if$/.test(typed)) j = i + gap.length + 5;
        else if (!misspelt && !gap && (name === 'if' || name === 'foreach') && /^[ \t]*(?:\(|!?\$)/.test(src.slice(j, j + 40))) depth++;
        return j;
      }
      const inside = src.slice(open + 1, close);
      // "# if (you like)" is text.
      if ((misspelt || gap) && !inside.includes('$')) return j;
      if (name === 'if' || name === 'foreach') depth++;
      const r = repairArgs(inside, name as Args);
      if (r && (misspelt || gap || r.wrong.length)) {
        const text = `#${name}${misspelt || gap ? '' : src.slice(j, open)}(${r.text})`;
        const message = [misspelt ? `Velocity writes #${short(typed)} as #${name}` : gap ? `#${name} is cut in two` : '', r.wrong.length ? `Velocity can’t read ${list(r.wrong)} here` : ''].filter(Boolean).join('. ');
        out.push({ start: i, end: close + 1, text, message });
      }
      return close + 1;
    }

    if (misspelt || gap) {
      const after = src.slice(j, j + 40);
      // A link to `#End`, a style for it, or a sentence.
      if (!depth || /["'(=]/.test(src[i - 1] ?? '') || /^\s*[{,]/.test(after)) return j;
      if (gap && !gap.includes('\n') && !(/(?:^|[>\n])[ \t]*$/.test(src.slice(Math.max(0, i - 40), i)) && /^[ \t]*(?:[<#$\r\n]|$)/.test(after))) return j;
      out.push({ start: i, end: j, text: `#${name}`, message: misspelt ? `Velocity writes #${short(typed)} as #${name}` : `#${name} is cut in two`, loose: true });
    }
    if (name === 'end' && depth) depth--;
    return j;
  };

  const next = /[\\#$]|<!--|<script\b/gi;
  for (let m = next.exec(src); m; m = next.exec(src)) {
    const i = m.index;
    const skipTo = (end: string, from: number) => {
      const close = src.indexOf(end, from);
      next.lastIndex = close < 0 ? src.length : close + end.length;
    };
    if (m[0] === '\\') next.lastIndex = i + 2;
    else if (m[0][1] === 's' || m[0][1] === 'S') {
      const close = src.slice(i).search(/<\/script/i);
      script = close < 0 ? src.length : i + close;
    } else if (m[0] === '<!--') {
      // A plain comment: what is in it is switched off. Outlook's are code.
      if (!/^\s*(?:\[if|<!|>)/i.test(src.slice(i + 4, i + 14))) skipTo('-->', i + 4);
    } else if (m[0] === '$') {
      if (i < script) continue;
      const r = at(REFERENCE, src, i);
      if (!r) continue;
      next.lastIndex = i + r[0].length;
      if (r[2] || r[4]) out.push({ start: i, end: i + r[0].length, text: `${r[1]}{${r[3]}}`, message: 'Velocity prints this as it is: no spaces inside the braces' });
    } else if (src[i + 1] === '#') skipTo('\n', i);
    else if (src[i + 1] === '*') skipTo('*#', i + 2);
    else if (src.startsWith('#[[', i)) skipTo(']]#', i + 3);
    else next.lastIndex = directive(i);
  }
  return out;
}

export function applyVelocityFixes(src: string, fixes: VelocityFix[]): string {
  let out = '';
  let from = 0;
  for (const f of fixes) {
    out += src.slice(from, f.start) + f.text;
    from = f.end;
  }
  return out + src.slice(from);
}

/** Blocks that don't add up. */
const loose = (src: string) => velocityProblems(src).filter((d) => d.code === 'velocity/unclosed' || d.code === 'velocity/stray').length;

let last: { src: string; fixes: VelocityFix[] } | undefined;

/** The mistakes with one possible meaning, in the order of the code. */
export function velocityFixes(src: string): VelocityFix[] {
  if (last?.src === src) return last.fixes;
  let found = find(src);
  if (found.some((f) => f.loose)) {
    // "#End of the month" inside an #if is text: the block has its own #end.
    const without = found.filter((f) => !f.loose);
    if (loose(applyVelocityFixes(src, found)) > loose(applyVelocityFixes(src, without))) found = without;
  }
  const fixes = found.map(({ start, end, text, message }) => ({ start, end, text, message }));
  last = { src, fixes };
  return fixes;
}

/** Each of them for the code view, and a `${name` that never closes (its end is likely, not certain). */
export function velocityFixDiagnostics(src: string): Diagnostic[] {
  const fixes = velocityFixes(src);
  const out: Diagnostic[] = fixes.map((f) => ({ severity: 'error', message: f.message, start: f.start, end: f.end, source: 'Velocity', code: 'velocity/fixable', fix: { title: `Change to ${short(f.text)}`, text: f.text } }));
  for (const m of src.matchAll(/\$!?\{/g)) {
    const r = src[m.index - 1] === '\\' ? null : at(UNCLOSED, src, m.index);
    if (!r) continue;
    const end = m.index + r[0].length;
    if (/^[^\n<$"]*\}/.test(src.slice(end, end + 200))) continue;
    out.push({ severity: 'error', message: `${short(r[0])} is never closed: add }`, start: m.index, end, source: 'Velocity', code: 'velocity/unclosed-reference', fix: { title: `Change to ${short(r[0])}}`, text: `${r[0]}}` } });
  }
  return out;
}

/** Problems without those a fix is offered for: that one says it better. */
export function withoutFixable<T extends { start?: number; code?: string }>(src: string, problems: T[]): T[] {
  const fixes = velocityFixes(src);
  return fixes.length ? problems.filter((p) => !(p.code?.startsWith('velocity/') && fixes.some((f) => p.start !== undefined && p.start >= f.start && p.start < f.end))) : problems;
}
