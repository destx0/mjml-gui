/**
 * How Velocity nests, for the printer: which directives open a block, which
 * close or divide it, and which text is nothing but Velocity lines of its own
 * (`#row("x")`, `$name`, `#@card("x")`), which the parser leaves as text.
 */
import { MahNode } from './ast';
import { matchParen } from './parse';

export type Role = 'open' | 'branch' | 'close';
export interface Mark {
  role: Role;
  /** Its partner is among the same siblings; one without moves nothing. */
  paired: boolean;
}

const WORD = /##[^\n]*|#\*[\s\S]*?(?:\*#|$)|#\[\[[\s\S]*?(?:\]\]#|$)|#@\{?[A-Za-z][\w-]*|#(?:(if|foreach|macro|define|elseif|else|end)(?![\w-])|\{(if|foreach|macro|define|elseif|else|end)\})/g;

function marksIn(value: string): Mark[] {
  const out: Mark[] = [];
  for (const m of value.matchAll(WORD)) {
    const name = m[1] || m[2];
    if (!name && !m[0].startsWith('#@')) continue;
    out.push({ role: name === 'end' ? 'close' : name === 'else' || name === 'elseif' ? 'branch' : 'open', paired: false });
  }
  return out;
}

/** The marks of each text and directive among siblings, paired up. */
export function pairMarks(nodes: MahNode[]): Map<MahNode, Mark[]> {
  const found = new Map<MahNode, Mark[]>();
  const open: Mark[][] = [];
  for (const n of nodes) {
    if (n.type !== 'directive' && n.type !== 'text') continue;
    // A directive is one mark at most: its arguments may hold any words.
    const marks = n.type === 'directive' ? marksIn(n.value).slice(0, 1) : marksIn(n.value);
    found.set(n, marks);
    for (const m of marks) {
      if (m.role === 'open') open.push([m]);
      else if (open.length) {
        const block = open[open.length - 1];
        block.push(m);
        if (m.role === 'close') open.pop()!.forEach((x) => (x.paired = true));
      }
    }
  }
  return found;
}

/**
 * A statement over several lines, with its closing `)` or `*#` under its
 * start and the lines between moved along; one that ends otherwise stays.
 */
export function shiftStatement(value: string, pad: string): string {
  const last = /\n([ \t]*)[)\]}*][^\n]*$/.exec(value);
  if (!last || value.startsWith('#[[')) return value;
  const by = pad.length - last[1].length;
  if (!by) return value;
  return value.replace(/\n([ \t]*)(?=[^\s])/g, (_all, had: string) => '\n' + (by > 0 ? pad.slice(0, by) + had : had.slice(Math.min(-by, had.length))));
}

/** End of a macro call, a `$reference` or `#[[…]]#` starting at `i`, or -1. */
function matchStatement(src: string, i: number): number {
  const rest = src.slice(i);
  if (rest.startsWith('#[[')) {
    const close = src.indexOf(']]#', i);
    return close < 0 ? -1 : close + 3;
  }
  const word = /^#(?:@?[A-Za-z][\w-]*|@?\{[A-Za-z][\w-]*\})[ \t]*(?=\()|^#(?:end|else|stop|break|\{(?:end|else|stop|break)\})(?![\w-])/.exec(rest);
  if (word) return src[i + word[0].length] === '(' ? matchParen(src, i + word[0].length) : i + word[0].length;
  const ref = /^\$!?(?:\{[^{}\n]*\}|[A-Za-z][\w-]*)/.exec(rest);
  if (!ref) return -1;
  let at = i + ref[0].length;
  for (;;) {
    const more = /^\.[A-Za-z][\w-]*/.exec(src.slice(at));
    if (more) at += more[0].length;
    else if (src[at] === '(') {
      const end = matchParen(src, at);
      if (end < 0) return -1;
      at = end;
    } else return at;
  }
}

/**
 * The Velocity in a text that holds nothing else, each on its own line;
 * undefined for words, or when it shares a line with what is around it.
 */
export function velocityLines(text: string): { value: string; blank: boolean }[] | undefined {
  if (!/^[ \t]*\r?\n/.test(text) || !/\n[ \t]*$/.test(text)) return undefined;
  const out: { value: string; blank: boolean }[] = [];
  for (let i = 0; i < text.length; ) {
    const space = /^\s*/.exec(text.slice(i))![0];
    i += space.length;
    if (i >= text.length) break;
    if (!space.includes('\n')) return undefined;
    const end = matchStatement(text, i);
    if (end <= i) return undefined;
    out.push({ value: text.slice(i, end), blank: space.split('\n').length > 2 });
    i = end;
  }
  return out;
}
