/**
 * Canonical printer for .mah source and for compiled email HTML.
 *
 * - Block content (only elements, directives, comments): one node per line,
 *   two-space indentation, one blank line kept where the author left any.
 * - Content with text or inline elements (`a`, `b`, `img`…) is printed exactly
 *   as written, so prose and Velocity inside it never move.
 * - In .mah source, what is between `#if` / `#foreach` / `#macro` / `#define` /
 *   `#@macro` and its `#end` is one step in, and so are the lines of a text
 *   that has Velocity lines. Compiled HTML stays flat: spaces are weight.
 * - Attributes keep their order; a tag wider than `lineWidth` puts one
 *   attribute per line.
 * - `<style>`, `<script>`, `<raw>`, `<title>`, comments: verbatim.
 *
 * `format(parse(format(x)))` equals `format(x)`.
 */
import { INLINE_TAGS, MahAttr, MahDocument, MahElement, MahNode, RAW_TEXT_TAGS, VOID_TAGS, isBlankText } from './ast';
import { parseMah } from './parse';
import { Mark, pairMarks, shiftStatement, velocityLines } from './velocityLines';

export interface FormatOptions {
  /** Tags wider than this break one attribute per line. Default 100. */
  lineWidth?: number;
  indent?: string;
  /** .mah source: a picture among blocks has its own line too (see `isBlockSource`). */
  source?: boolean;
}

function attrText(a: MahAttr): string {
  if (a.value === null) return a.name;
  const q = a.value.includes('"') && !a.value.includes("'") ? "'" : '"';
  return `${a.name}=${q}${a.value}${q}`;
}

const attrsInline = (attrs: MahAttr[]) => attrs.map((a) => ' ' + attrText(a)).join('');

/** The open tag on one line (inline content never wraps). */
function openTagInline(node: MahElement): string {
  return `<${node.name}${attrsInline(node.attrs)}${node.selfClosing && !node.children.length ? ' />' : '>'}`;
}

/**
 * Print nodes exactly as written (inline content). `source`: a directive has
 * to start a line to be read as one again; one put there by the editor gets it.
 */
export function printInline(nodes: MahNode[], source = false): string {
  let out = '';
  let comment = false;
  let glued = false;
  for (const n of nodes) {
    if (source && ((n.type === 'directive' && !/\n[ \t]*$/.test(out)) || (comment && !(n.type === 'text' && /^\r?\n/.test(n.value))))) out += '\n';
    // `#end` and a word would be one word.
    if (source && glued && n.type === 'text' && /^\w/.test(n.value)) out += '\n';
    glued = n.type === 'directive' && /\w$/.test(n.value);
    // `##` goes on to the end of its line.
    comment = n.type === 'directive' && n.value.startsWith('##');
    if (n.type !== 'element') {
      out += n.value;
      continue;
    }
    if (n.selfClosing && !n.children.length) {
      out += openTagInline(n);
      continue;
    }
    out += openTagInline(n);
    if (VOID_TAGS.has(n.name)) continue;
    out += printInline(n.children, source) + `</${n.name}>`;
  }
  return out;
}

/**
 * Compiled elements printed with nothing between their children (a fluid
 * row's inline-block columns, which whitespace would push apart).
 */
export const printTight = new WeakSet<MahElement>();

/** True when an element's children can be laid out one per line. */
export function isBlockContent(node: MahElement): boolean {
  if (RAW_TEXT_TAGS.has(node.name) || printTight.has(node)) return false;
  return node.children.every((c) => {
    if (c.type === 'text') return !c.value.trim();
    if (c.type === 'element') return !INLINE_TAGS.has(c.name);
    return true;
  });
}

/** `<img>`, or a link around one. */
export const isPicture = (n: MahNode): boolean =>
  n.type === 'element' && (n.name === 'img' || (n.name === 'a' && n.children.length === 1 && isPicture(n.children[0])));

/**
 * The same for .mah source, where a picture among blocks is a block. The
 * space between two pictures shows in the email: without any, they stay on one
 * line (`Printer.block`). So is one with only a condition around it.
 */
export function isBlockSource(node: MahElement): boolean {
  if (isBlockContent(node)) return true;
  if (RAW_TEXT_TAGS.has(node.name) || printTight.has(node)) return false;
  const list = node.children.filter((c) => !isBlankText(c));
  const isBlock = (c: MahNode | undefined) => !!c && c.type === 'element' && !INLINE_TAGS.has(c.name);
  return list.some((c) => isBlock(c) || c.type === 'directive') && list.every((c) => isPicture(c) || (c.type !== 'text' && (c.type !== 'element' || isBlock(c))));
}

/** Every space in them shows. */
const KEEPS_SPACE = new Set(['pre', 'textarea']);

/** A picture, a block, Velocity or a comment on lines of their own: no words. */
const isVelocityBlock = (node: MahElement): boolean =>
  !RAW_TEXT_TAGS.has(node.name) &&
  !KEEPS_SPACE.has(node.name) &&
  !printTight.has(node) &&
  node.children.some((c) => c.type === 'text' && !!velocityLines(c.value)?.length) &&
  node.children.every((c) => (c.type === 'text' ? isBlankText(c) || !!velocityLines(c.value) : c.type !== 'element' || !INLINE_TAGS.has(c.name) || isPicture(c)));

/** A line of its own starts with Velocity. */
const hasVelocityLine = (nodes: MahNode[]): boolean =>
  nodes.some((n) => n.type === 'directive' || (n.type === 'text' && /\n[ \t]*(?:#[@{[A-Za-z]|\$!?[{A-Za-z])/.test(n.value)) || (n.type === 'element' && !RAW_TEXT_TAGS.has(n.name) && hasVelocityLine(n.children)));

/**
 * `printInline` for .mah source, with the lines that are there indented by
 * what they are in. No line is added or joined.
 */
class InlineIndenter {
  out = '';
  /** In `#[[ … ]]#`: as written. */
  private literal = false;
  constructor(private unit: string) {}

  /** What comes next starts its line at `depth`, if it starts one. */
  private align(depth: number): void {
    if (!this.literal) this.out = this.out.replace(/\n[ \t]*$/, () => '\n' + this.unit.repeat(depth));
  }

  /** Adds the text; the depth after it. */
  text(value: string, marks: Mark[], depth: number): number {
    const left = marks.slice();
    for (const [k, line] of value.split('\n').entries()) {
      if (k) this.out += '\n';
      const wasLiteral = this.literal;
      const lit = Math.max(line.lastIndexOf('#[['), -1);
      const end = line.lastIndexOf(']]#');
      if (lit >= 0 || end >= 0) this.literal = lit > end;
      const words = pairMarks([{ type: 'text', value: line }]).values().next().value || [];
      const mine = wasLiteral ? [] : left.splice(0, words.length);
      const first = /^\s*#(?:@|\{?(?:if|foreach|macro|define|elseif|else|end)\b)/.test(line) ? mine[0] : undefined;
      const back = first?.paired && first.role !== 'open' ? 1 : 0;
      // The first part goes on from what is before it.
      const own = k > 0 && !wasLiteral;
      this.out += own ? (line.trim() ? this.unit.repeat(depth - back) + line.trimStart() : line.replace(/^[ \t]+/, '')) : line;
      for (const m of mine) if (m.paired) depth += m.role === 'open' ? 1 : m.role === 'close' ? -1 : 0;
    }
    return depth;
  }

  nodes(nodes: MahNode[], depth: number): void {
    const marks = pairMarks(nodes);
    for (const n of nodes) {
      if (n.type === 'text') {
        depth = this.text(n.value, marks.get(n)!, depth);
        continue;
      }
      const mark = n.type === 'directive' ? marks.get(n)![0] : undefined;
      if (mark?.paired && mark.role === 'close') depth--;
      this.align(depth - (mark?.paired && mark.role === 'branch' ? 1 : 0));
      if (mark?.paired && mark.role === 'open') depth++;
      if (n.type !== 'element') this.out += n.value;
      else if (RAW_TEXT_TAGS.has(n.name) || KEEPS_SPACE.has(n.name) || VOID_TAGS.has(n.name) || !n.children.length) this.out += printInline([n], true);
      else {
        this.out += openTagInline(n);
        this.nodes(n.children, depth + 1);
        this.align(depth);
        this.out += `</${n.name}>`;
      }
    }
  }

  print(nodes: MahNode[], depth: number): string {
    this.nodes(nodes, depth + 1);
    this.align(depth);
    return this.out;
  }
}

class Printer {
  private lines: string[] = [];
  private isBlock: (node: MahElement) => boolean;
  constructor(private width: number, private unit: string, private source = false) {
    this.isBlock = source ? (n) => isBlockSource(n) || isVelocityBlock(n) : isBlockContent;
  }

  private openTag(node: MahElement, pad: string, closer: string): string[] {
    const one = `${pad}<${node.name}${attrsInline(node.attrs)}${closer}`;
    if (one.length <= this.width || node.attrs.length < 2) return [one];
    const inner = pad + this.unit;
    const out = [`${pad}<${node.name}`];
    node.attrs.forEach((a, k) => out.push(inner + attrText(a) + (k === node.attrs.length - 1 ? closer : '')));
    return out;
  }

  block(nodes: MahNode[], depth: number): void {
    const marks = this.source ? pairMarks(nodes) : undefined;
    let pad = this.unit.repeat(depth);
    const into = (by: number) => (pad = this.unit.repeat((depth += by)));
    /** A line of Velocity, and the step in or out it makes. */
    const velocity = (value: string, mark?: Mark) => {
      const role = mark?.paired ? mark.role : undefined;
      if (role === 'close' || role === 'branch') into(-1);
      this.lines.push(pad + (this.source ? shiftStatement(value, pad) : value));
      if (role === 'open' || role === 'branch') into(1);
    };
    let pendingBlank = false;
    let printed = false;
    let last: MahNode | undefined;
    for (const n of nodes) {
      const glued = this.source && !!last && isPicture(last) && isPicture(n);
      last = n;
      if (n.type === 'text') {
        if (!n.value.trim()) {
          if (printed && (n.value.match(/\n/g) || []).length >= 2) pendingBlank = true;
          continue;
        }
        // Here each node has its own line, whatever it stood beside.
        const own = this.source ? velocityLines(`\n${n.value.trim()}\n`) : undefined;
        if (own && /^[ \t]*\r?\n[ \t]*\r?\n/.test(n.value)) pendingBlank = true;
        if (own) {
          const left = marks!.get(n)!.slice();
          for (const { value, blank } of own) {
            if (printed && (blank || pendingBlank)) this.lines.push('');
            pendingBlank = false;
            velocity(value, pairMarks([{ type: 'text', value }]).values().next().value?.length ? left.shift() : undefined);
            printed = true;
          }
          if (/\n[ \t]*\r?\n[ \t]*$/.test(n.value)) pendingBlank = true;
          continue;
        }
        // Text at block level (only possible at the document root).
        if (pendingBlank) this.lines.push('');
        pendingBlank = false;
        if (this.source) {
          const text = new InlineIndenter(this.unit);
          into(text.text(`\n${n.value.trim()}`, marks!.get(n)!, depth) - depth);
          this.lines.push(...text.out.slice(1).split('\n'));
        } else this.lines.push(pad + n.value.trim());
        printed = true;
        continue;
      }
      if (pendingBlank) this.lines.push('');
      pendingBlank = false;
      printed = true;
      if (n.type !== 'element') {
        if (n.type === 'directive') velocity(n.value, marks?.get(n)?.[0]);
        else this.lines.push(pad + n.value);
        continue;
      }
      const at = this.lines.length;
      this.element(n, depth);
      if (glued) this.lines.splice(at - 1, 2, this.lines[at - 1] + this.lines[at].trimStart());
    }
  }

  element(node: MahElement, depth: number): void {
    const pad = this.unit.repeat(depth);
    const isVoid = VOID_TAGS.has(node.name);
    const hasContent = node.children.some((c) => !isBlankText(c)) || (RAW_TEXT_TAGS.has(node.name) && node.children.length > 0);

    if (isVoid || (node.selfClosing && !node.children.length)) {
      this.lines.push(...this.openTag(node, pad, node.selfClosing ? ' />' : '>'));
      return;
    }
    if (!hasContent) {
      const tag = this.openTag(node, pad, '>');
      tag[tag.length - 1] += `</${node.name}>`;
      this.lines.push(...tag);
      return;
    }
    if (this.isBlock(node)) {
      this.lines.push(...this.openTag(node, pad, '>'));
      this.block(node.children, depth + 1);
      this.lines.push(`${pad}</${node.name}>`);
      return;
    }
    // Inline or raw content: verbatim after the open tag.
    const tag = this.openTag(node, pad, '>');
    const written = printInline(node.children, this.source);
    const moves = this.source && !RAW_TEXT_TAGS.has(node.name) && !KEEPS_SPACE.has(node.name) && written.includes('\n') && hasVelocityLine(node.children);
    // Read again: a directive the editor put in the middle of a line has one of its own now.
    const body = (moves ? new InlineIndenter(this.unit).print(parseMah(written).doc.children, depth) : written) + `</${node.name}>`;
    const parts = body.split('\n');
    tag[tag.length - 1] += parts[0];
    this.lines.push(...tag, ...parts.slice(1));
  }

  toString(): string {
    return this.lines.join('\n') + '\n';
  }
}

/** Print a document (or a node list) canonically. */
export function printMah(doc: MahDocument | MahNode[], opts: FormatOptions = {}): string {
  const p = new Printer(opts.lineWidth ?? 100, opts.indent ?? '  ', opts.source);
  p.block(Array.isArray(doc) ? doc : doc.children, 0);
  return p.toString();
}

/** Parse and print: the canonical form of a .mah source. */
export function formatMah(src: string, opts: FormatOptions = {}): string {
  return printMah(parseMah(src).doc, { source: true, ...opts });
}
