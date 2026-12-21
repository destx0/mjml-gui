/**
 * Canonical printer for .mah source and for compiled email HTML.
 *
 * - Block content (only elements, directives, comments): one node per line,
 *   two-space indentation, one blank line kept where the author left any.
 * - Content with text or inline elements (`a`, `b`, `img`…) is printed exactly
 *   as written, so prose and Velocity inside it never move.
 * - Attributes keep their order; a tag wider than `lineWidth` puts one
 *   attribute per line.
 * - `<style>`, `<script>`, `<raw>`, `<title>`, comments: verbatim.
 *
 * `format(parse(format(x)))` equals `format(x)`.
 */
import { INLINE_TAGS, MahAttr, MahDocument, MahElement, MahNode, RAW_TEXT_TAGS, VOID_TAGS, isBlankText } from './ast';
import { parseMah } from './parse';

export interface FormatOptions {
  /** Tags wider than this break one attribute per line. Default 100. */
  lineWidth?: number;
  indent?: string;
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

/** Print nodes exactly as written (inline content). */
export function printInline(nodes: MahNode[]): string {
  let out = '';
  for (const n of nodes) {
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
    out += printInline(n.children) + `</${n.name}>`;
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

class Printer {
  private lines: string[] = [];
  constructor(private width: number, private unit: string) {}

  private openTag(node: MahElement, pad: string, closer: string): string[] {
    const one = `${pad}<${node.name}${attrsInline(node.attrs)}${closer}`;
    if (one.length <= this.width || node.attrs.length < 2) return [one];
    const inner = pad + this.unit;
    const out = [`${pad}<${node.name}`];
    node.attrs.forEach((a, k) => out.push(inner + attrText(a) + (k === node.attrs.length - 1 ? closer : '')));
    return out;
  }

  block(nodes: MahNode[], depth: number): void {
    const pad = this.unit.repeat(depth);
    let pendingBlank = false;
    let printed = false;
    for (const n of nodes) {
      if (n.type === 'text') {
        if (!n.value.trim()) {
          if (printed && (n.value.match(/\n/g) || []).length >= 2) pendingBlank = true;
          continue;
        }
        // Text at block level (only possible at the document root).
        if (pendingBlank) this.lines.push('');
        pendingBlank = false;
        this.lines.push(pad + n.value.trim());
        printed = true;
        continue;
      }
      if (pendingBlank) this.lines.push('');
      pendingBlank = false;
      printed = true;
      if (n.type !== 'element') {
        this.lines.push(pad + n.value);
        continue;
      }
      this.element(n, depth);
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
    if (isBlockContent(node)) {
      this.lines.push(...this.openTag(node, pad, '>'));
      this.block(node.children, depth + 1);
      this.lines.push(`${pad}</${node.name}>`);
      return;
    }
    // Inline or raw content: verbatim after the open tag.
    const tag = this.openTag(node, pad, '>');
    const body = printInline(node.children) + `</${node.name}>`;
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
  const p = new Printer(opts.lineWidth ?? 100, opts.indent ?? '  ');
  p.block(Array.isArray(doc) ? doc : doc.children, 0);
  return p.toString();
}

/** Parse and print: the canonical form of a .mah source. */
export function formatMah(src: string, opts: FormatOptions = {}): string {
  return printMah(parseMah(src).doc, opts);
}
