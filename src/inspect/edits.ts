/** Changes to a block of declarations, as edits of the text it is in: everything around them stays as it was written. */
import type { IDecl, SourceEdit, Span } from './types';

const text = (name: string, value: string, important = false) => `${name}: ${value}${important ? ' !important' : ''}`;

export const setValue = (d: IDecl, value: string, important = d.important): SourceEdit => ({ start: d.at!.valueStart, end: d.at!.valueEnd, text: `${value}${important ? ' !important' : ''}` });

export const setName = (d: IDecl, name: string, src: string): SourceEdit => {
  const start = src.indexOf(d.off ? src.slice(d.at!.start, d.at!.valueStart).match(/[-\w]+(?=\s*:\s*$)/)![0] : src.slice(d.at!.start, d.at!.start + d.name.length), d.at!.start);
  return { start, end: start + d.name.length, text: name };
};

export function remove(d: IDecl, src: string, block: Span): SourceEdit {
  let { start, end } = d.at!;
  if (src[end - 1] !== ';' && src[end] === ';' && end < block.end) end++;
  // With its line, or the space before it.
  let a = start;
  while (a > block.start && /[ \t]/.test(src[a - 1])) a--;
  let b = end;
  while (b < block.end && /[ \t]/.test(src[b])) b++;
  const opens = a === block.start || src[a - 1] === '\n';
  const closes = b === block.end || src[b] === '\n' || src[b] === '\r';
  if (opens && closes && a > block.start) {
    start = a - 1;
    if (src[start - 1] === '\r') start--;
    end = b;
  } else if (opens) end = b;
  else start = a;
  return { start, end, text: '' };
}

/** Off: in a comment, where it can be turned on again. */
export function toggle(d: IDecl, src: string): SourceEdit {
  const { start, end, valueEnd } = d.at!;
  const own = src.slice(start, end);
  if (!d.off) return { start, end, text: `/* ${own.replace(/\s*;?$/, ';')} */` };
  const name = own.match(/^\/\*\s*([-\w]+)/)![1];
  return { start, end, text: `${text(name, src.slice(d.at!.valueStart, valueEnd))};` };
}

export interface NewDecl {
  name: string;
  value: string;
  important?: boolean;
}

/** After `after`, or as the last of the block's own. */
export function add(list: NewDecl[], src: string, block: Span, decls: IDecl[], after?: IDecl): SourceEdit {
  const own = decls.filter((d) => d.at);
  const prev = after?.at ? after : own[own.length - 1];
  const lines = list.map((d) => `${text(d.name, d.value, d.important)};`);
  if (!prev) {
    const body = src.slice(block.start, block.end);
    const line = /^[ \t]*\r?\n/.exec(body);
    const inBrackets = src[block.start - 1] === '{';
    if (!line) return { start: block.start, end: block.start, text: `${inBrackets ? ' ' : ''}${lines.join(' ')}${/^\s/.test(body) || (!body && !inBrackets) ? '' : ' '}` };
    const outer = /^[ \t]*/.exec(src.slice(src.lastIndexOf('\n', block.start - 1) + 1))![0];
    const at = block.start + line[0].length;
    return { start: at, end: at, text: lines.map((w) => `${outer}  ${w}\n`).join('') };
  }
  const { start, end } = prev.at!;
  const lineStart = src.lastIndexOf('\n', start - 1) + 1;
  const indent = src.slice(lineStart, start);
  const onOwnLine = lineStart > block.start && !indent.trim();
  const closed = src[end - 1] === ';' || prev.off || src[end] === ';';
  const at = src[end - 1] !== ';' && src[end] === ';' ? end + 1 : end;
  return { start: at, end: at, text: `${closed ? '' : ';'}${lines.map((w) => (onOwnLine ? `\n${indent}${w}` : ` ${w}`)).join('')}` };
}

/** `color: red; padding: 4px` pasted or typed: its declarations. Undefined: it isn't one. */
export function parseTyped(typed: string): NewDecl[] | undefined {
  const plain = typed.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[^{}]*\{|\}\s*$/g, '');
  const out: NewDecl[] = [];
  let depth = 0;
  let quote = '';
  let from = 0;
  const push = (end: number) => {
    const m = /^\s*([-\w]+)\s*:\s*([\s\S]*?)\s*$/.exec(plain.slice(from, end));
    if (m && m[2]) out.push({ name: m[1].toLowerCase(), ...splitImportant(m[2].replace(/\s+/g, ' ')) });
    from = end + 1;
  };
  for (let i = 0; i < plain.length; i++) {
    const c = plain[i];
    if (quote) c === quote && (quote = '');
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '{') depth++;
    else if (c === ')' || c === '}') depth--;
    else if (!depth && (c === ';' || (c === '\n' && /^\s*[-\w]+\s*:/.test(plain.slice(i + 1))))) push(i);
  }
  push(plain.length);
  return out.length ? out : undefined;
}

export function splitImportant(value: string): { value: string; important: boolean } {
  const m = /\s*!\s*important\s*;?\s*$/i.exec(value);
  return { value: (m ? value.slice(0, m.index) : value).replace(/\s*;\s*$/, '').trim(), important: !!m };
}

/* ---------- the four sides ---------- */

export type Side = 'top' | 'right' | 'bottom' | 'left';
export const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

/** The words of a value; what is in brackets is one. */
export function words(value: string): string[] {
  return value.match(/(?:[^\s(]*\((?:[^()]|\([^()]*\))*\)[^\s]*|\S+)/g) || [];
}

/** `8px 16px` with another left side: `8px 16px 8px 4px`. */
export function withSide(value: string, side: Side, next: string): string {
  const w = words(value);
  if (!w.length) w.push('0');
  const all = [w[0], w[1] ?? w[0], w[2] ?? w[0], w[3] ?? w[1] ?? w[0]];
  all[SIDES.indexOf(side)] = next;
  const [t, r, b, l] = all;
  return l !== r ? all.join(' ') : b !== t ? `${t} ${r} ${b}` : r !== t ? `${t} ${r}` : t;
}
export const sideOf = (value: string, side: Side): string | undefined => {
  const w = words(value);
  return [w[0], w[1] ?? w[0], w[2] ?? w[0], w[3] ?? w[1] ?? w[0]][SIDES.indexOf(side)];
};
