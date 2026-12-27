/**
 * Velocity in CSS: `.btn-$size { … }`, `padding: ${pad}px`, a condition around
 * declarations or rules. It is kept as written, in its place; what the
 * compiler reads or moves is only the CSS around it.
 */
import { velocityBlock, velocityEnd } from './velocityText';

/** A `#` that names something in CSS: `#end { … }`, `#else, a { … }`. */
const isId = (css: string, end: number) => /^\s*[{,]/.test(css.slice(end, end + 20));

/** After the Velocity at `i`, a condition with all it holds; `i` when there is none. */
export function skipVelocity(css: string, i: number): number {
  const c = css[i];
  if (c !== '$' && c !== '#') return i;
  const end = velocityBlock(css, i)?.end ?? velocityEnd(css, i);
  return end > i ? end : i;
}

export const hasVelocity = (css: string): boolean => {
  for (let i = 0; i < css.length; i++) if (skipVelocity(css, i) > i) return true;
  return false;
};

/** The `:` between a property and its value, or -1. */
export function colonIn(part: string): number {
  for (let i = 0; i < part.length; i++) {
    const end = skipVelocity(part, i);
    if (end > i) i = end - 1;
    else if (part[i] === ':') return i;
  }
  return -1;
}

export interface Piece {
  /** What it is, as written; empty for a note. */
  text: string;
  end: number;
}

/**
 * Velocity that stands where a declaration would: a whole condition
 * (`#if($a) color: red; #end`), `#set(…)`, or `$styles`. Undefined when it is
 * the start of a property's name (`$side-color: red`).
 */
export function declarationVelocity(css: string, i: number): Piece | undefined {
  const end = skipVelocity(css, i);
  if (end <= i) return undefined;
  if (/^#[#*]/.test(css.slice(i, i + 2))) return { text: '', end };
  const next = /^\s*/.exec(css.slice(end))![0].length + end;
  if (css[next] === ':') return undefined;
  if (css[i] === '$' && next === end && end < css.length && css[end] !== ';' && css[end] !== '}') return undefined;
  return { text: css.slice(i, end), end: css[next] === ';' ? next + 1 : end };
}

/** Velocity that stands where a rule would, one directive at a time: `#if($wide)`, `#end`, `$css`. */
export function ruleVelocity(css: string, i: number, open: number): (Piece & { opens: number }) | undefined {
  const end = velocityEnd(css, i);
  if (end <= i) return undefined;
  const text = css.slice(i, end);
  if (/^#[#*]/.test(text)) return { text: '', end, opens: 0 };
  if (css[i] === '#') {
    const closes = /^#\{?end\b/.test(text);
    if (!open && (closes || /^#\{?else\b/.test(text)) && isId(css, end)) return undefined;
    return { text, end, opens: closes ? -1 : /^#\{?(?:if|foreach|macro|define)\b/.test(text) ? 1 : 0 };
  }
  // On a line of its own; else it begins a selector.
  const gap = /^\s*/.exec(css.slice(end))![0];
  const next = css[end + gap.length];
  if (next !== undefined && next !== ';' && (!gap.includes('\n') || next === '{' || next === ',')) return undefined;
  return { text, end: next === ';' ? end + gap.length + 1 : end, opens: 0 };
}

/** What `change` makes of the declarations of each branch; the conditions stay as they are. */
export function inBranches(text: string, change: (decls: string) => string): string {
  const block = velocityBlock(text, 0);
  if (!block || block.end !== text.length) return text;
  return block.branches.map((b) => `${b.head} ${change(text.slice(b.from, b.to))} `).join('') + block.close;
}

/** What follows it needs a `;` first: `$styles`, or a condition with a branch that doesn't end in one. */
export function needsStop(text: string): boolean {
  if (text[0] === '$') return true;
  const block = velocityBlock(text, 0);
  return !!block && block.branches.some((b) => /[^\s;}]\s*$/.test(text.slice(b.from, b.to)) && !/#\{?end\}?\s*$/.test(text.slice(b.from, b.to)));
}

/** The words of a value (`0 $side 8px`), or undefined when a condition is in it. */
export function valueWords(value: string): string[] | undefined {
  const out = [''];
  for (let i = 0; i < value.length; i++) {
    const end = skipVelocity(value, i);
    if (end > i) {
      if (value[i] === '#') return undefined;
      out[out.length - 1] += value.slice(i, end);
      i = end - 1;
    } else if (!/\s/.test(value[i])) out[out.length - 1] += value[i];
    else if (out[out.length - 1]) out.push('');
  }
  return out.filter(Boolean);
}

/** The CSS with the first branch of each condition only: what one page can show. */
export function firstBranches(css: string): string {
  let out = '';
  for (let i = 0; i < css.length; ) {
    const block = css[i] === '#' ? velocityBlock(css, i) : undefined;
    if (block) {
      out += firstBranches(css.slice(block.branches[0].from, block.branches[0].to));
      i = block.end;
      continue;
    }
    const end = css[i] === '#' ? velocityEnd(css, i) : -1;
    if (end > i && !(/^#\{?(?:end|else)/.test(css.slice(i, end)) && isId(css, end))) i = end;
    else out += css[i++];
  }
  return out;
}

/**
 * The whole names in a `class="…"`: those of each branch, and not Velocity's
 * own words or half a name (`btn-$size`, `btn#if($a)-big#end`).
 */
export function classWords(value: string): { name: string; start: number }[] {
  const out: { name: string; start: number }[] = [];
  /** `left`, `right`: something is written against that end. */
  const read = (from: number, to: number, left: boolean, right: boolean) => {
    /** What stands together, up to the next space. */
    let run: { from: number; to: number; code: boolean }[] = [];
    let first = true;
    const flush = (last: boolean) => {
      const alone = run.length === 1 && !(first && left && run[0].from === from) && !(last && right);
      run.forEach((p, i) => {
        const block = p.code ? velocityBlock(value, p.from) : undefined;
        if (block) block.branches.forEach((b) => read(b.from, b.to, !alone, !alone));
        else if (!p.code && alone && i === 0) out.push({ name: value.slice(p.from, p.to), start: p.from });
      });
      run = [];
      first = false;
    };
    for (let i = from; i < to; ) {
      if (/\s/.test(value[i])) {
        flush(false);
        i++;
        continue;
      }
      const end = skipVelocity(value, i);
      if (end > i) {
        // `#set(…)` prints nothing.
        if (value[i] === '$' || velocityBlock(value, i)) run.push({ from: i, to: end, code: true });
        else flush(false);
        i = end;
        continue;
      }
      const at = run[run.length - 1];
      if (at && !at.code) at.to = i + 1;
      else run.push({ from: i, to: i + 1, code: false });
      i++;
    }
    flush(true);
  };
  read(0, value.length, false, false);
  return out;
}
