/**
 * Where a piece of Velocity ends, for readers of something else around it (an
 * attribute's value, CSS): its quotes, braces and semicolons are its own.
 */

const PAREN_DIRECTIVE = /^#\{?(if|elseif|foreach|set|macro|define|evaluate|parse|include)\}?[ \t]*\(/;
const BARE_DIRECTIVE = /^#(?:\{(?:else|end|break|stop)\}|(?:else|end|break|stop)(?![A-Za-z0-9_]))/;

/** Index after the `)` matching the `(` at `open`, skipping quoted strings; -1 if unbalanced on this line set. */
export function matchParen(src: string, open: number): number {
  return matchPair(src, open, '(', ')');
}

function matchPair(src: string, open: number, from: string, to: string): number {
  let depth = 0;
  let quote = '';
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === from) depth++;
    else if (c === to) {
      depth--;
      if (!depth) return i + 1;
    }
  }
  return -1;
}

/** End offset of a Velocity directive starting at `i`, or -1. */
export function matchDirective(src: string, i: number): number {
  if (src[i] !== '#') return -1;
  if (src.startsWith('##', i)) {
    const nl = src.indexOf('\n', i);
    return nl < 0 ? src.length : nl;
  }
  if (src.startsWith('#*', i)) {
    const close = src.indexOf('*#', i + 2);
    return close < 0 ? -1 : close + 2;
  }
  const rest = src.slice(i, i + 40);
  const p = PAREN_DIRECTIVE.exec(rest);
  if (p) return matchParen(src, i + p[0].length - 1);
  const b = BARE_DIRECTIVE.exec(rest);
  return b ? i + b[0].length : -1;
}

const NAME = /[A-Za-z_]\w*/y;
const nameEnd = (src: string, i: number): number => {
  NAME.lastIndex = i;
  return NAME.test(src) ? NAME.lastIndex : -1;
};

/** End of `$name.prop.call("x")[0]` or `$!{…}` starting at `i`, or -1. */
export function matchReference(src: string, i: number): number {
  if (src[i] !== '$') return -1;
  let j = i + (src[i + 1] === '!' ? 2 : 1);
  if (src[j] === '{') return nameEnd(src, j + 1) < 0 ? -1 : matchPair(src, j, '{', '}');
  j = nameEnd(src, j);
  while (j > 0) {
    if (src[j] === '.') {
      const end = nameEnd(src, j + 1);
      if (end < 0) break;
      j = end;
      const call = src[j] === '(' ? matchParen(src, j) : -1;
      if (call > 0) j = call;
    } else if (src[j] === '[') {
      const end = matchPair(src, j, '[', ']');
      if (end < 0) break;
      j = end;
    } else break;
  }
  return j;
}

/** End of the reference or directive at `i`; -1 when there is none. */
export const velocityEnd = (src: string, i: number): number => (src[i] === '$' ? matchReference(src, i) : src[i] === '#' ? matchDirective(src, i) : -1);

const OPENS = /^#\{?(?:if|foreach|macro|define)\b/;
const ENDS = /^#\{?end\b/;

export interface VelocityBlock {
  /** After its `#end`. */
  end: number;
  /** Each branch: its directive (`#if(…)`, `#else`) and where what it holds is. */
  branches: { head: string; from: number; to: number }[];
  /** `#end`, as written. */
  close: string;
}

/** The `#if … #end` (or `#foreach`) that starts at `i`; undefined when it doesn't, or never ends. */
export function velocityBlock(src: string, i: number): VelocityBlock | undefined {
  if (!OPENS.test(src.slice(i, i + 12))) return undefined;
  const first = matchDirective(src, i);
  if (first < 0) return undefined;
  const branches = [{ head: src.slice(i, first), from: first, to: first }];
  let depth = 1;
  for (let j = first; j < src.length; ) {
    const end = src[j] === '\\' ? j + 2 : velocityEnd(src, j);
    if (end <= j) {
      j++;
      continue;
    }
    if (src[j] === '#') {
      const text = src.slice(j, end);
      if (OPENS.test(text)) depth++;
      else if (ENDS.test(text) && !--depth) {
        branches[branches.length - 1].to = j;
        return { end, branches, close: text };
      } else if (depth === 1 && /^#\{?else/.test(text)) {
        branches[branches.length - 1].to = j;
        branches.push({ head: text, from: end, to: end });
      }
    }
    j = end;
  }
  return undefined;
}

/**
 * The quote that closes an attribute's value (`from`: after the opening one),
 * or -1. One inside Velocity is not it: `class="#if($a == "x")on#end"`.
 */
export function closingQuote(src: string, quote: string, from: number): number {
  const plain = src.indexOf(quote, from);
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (c === quote) return i;
    // `##` is a colour or a link here, not a note.
    if (c !== '$' && (c !== '#' || src[i + 1] === '#' || src[i + 1] === '*')) continue;
    const end = velocityEnd(src, i);
    if (end <= i) continue;
    // On another line it was never closed: the plain reading is the better guess.
    if (end > plain && src.slice(i, end).includes('\n')) return plain;
    i = end - 1;
  }
  return plain;
}
