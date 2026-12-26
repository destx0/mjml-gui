/**
 * .mah parser: HTML with Velocity. Hand-written so that it never rewrites
 * what it doesn't understand: attribute values, entities, comments and
 * Velocity are all kept as written.
 *
 * - A Velocity directive that starts a line becomes a `directive` node;
 *   anywhere else it is ordinary text. Between blocks, where there is no
 *   other text, it is one wherever it stands (`splitDirectives`).
 * - `<style>`, `<script>`, `<raw>`, `<title>` hold text, never markup.
 * - HTML void tags (`img`, `br`, `meta`…) never take children; `col` does.
 * - Errors are reported with line and column, and parsing recovers.
 */
import { MahAttr, MahDiagnostic, MahDocument, MahElement, MahNode, RAW_TEXT_TAGS, VOID_TAGS, isComponentTag, lineCol } from './ast';

export interface ParseOptions {
  /** File name for diagnostics. */
  file?: string;
  /** Record source ranges on nodes (`pos`): the editor maps code ⇄ canvas with them. */
  positions?: boolean;
}

/** Source range of a node (with `positions`): `openEnd` is after an element's open tag. */
export interface NodePos {
  start: number;
  end: number;
  openEnd: number;
}

/** Ranges recorded by `parseMah(src, { positions: true })`. */
export const nodePositions = new WeakMap<object, NodePos>();

export interface ParseResult {
  doc: MahDocument;
  diagnostics: MahDiagnostic[];
}

const PAREN_DIRECTIVE = /^#\{?(if|elseif|foreach|set|macro|define|evaluate|parse|include)\}?[ \t]*\(/;
const BARE_DIRECTIVE = /^#\{?(else|end|break|stop)\}?(?![A-Za-z0-9_])/;

/** Index after the `)` matching the `(` at `open`, skipping quoted strings; -1 if unbalanced on this line set. */
export function matchParen(src: string, open: number): number {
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
    else if (c === '(') depth++;
    else if (c === ')') {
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

/** True when only spaces/tabs separate `i` from the previous newline (or the file start). */
function atLineStart(src: string, i: number): boolean {
  for (let j = i - 1; j >= 0; j--) {
    const c = src[j];
    if (c === '\n') return true;
    if (c !== ' ' && c !== '\t') return false;
  }
  return true;
}

/** Hold blocks, not words. */
const HOLDERS = new Set(['body', 'box', 'row', 'col', 'content', 'div', 'blockquote', 'ul', 'ol', 'table', 'thead', 'tbody', 'tfoot', 'tr']);

/** `#if($a)#end` in one go, as directives; undefined when there is anything else in it. */
function onlyDirectives(text: string): { value: string; at: number; directive: boolean }[] | undefined {
  const out: { value: string; at: number; directive: boolean }[] = [];
  for (let i = 0; i < text.length; ) {
    const space = /^\s+/.exec(text.slice(i))?.[0];
    const end = space ? i + space.length : matchDirective(text, i);
    if (end <= i) return undefined;
    out.push({ value: text.slice(i, end), at: i, directive: !space });
    i = end;
  }
  return out;
}

const NAME_START = /[A-Za-z]/;
const TAG_NAME = /^[A-Za-z][A-Za-z0-9:_-]*/;
/** HTML tags are case-insensitive; component tags (`<IconCard>`) keep their proper name. */
/** `<section>` was a container of its own once: it reads as a `<box>`, and is written as one. */
const tagName = (raw: string) => (isComponentTag(raw) ? raw : raw.toLowerCase().replace(/^section$/, 'box'));

export function parseMah(src: string, opts: ParseOptions = {}): ParseResult {
  const diagnostics: MahDiagnostic[] = [];
  const doc: MahDocument = { type: 'document', children: [] };
  const stack: MahElement[] = [];
  const children = () => (stack.length ? stack[stack.length - 1].children : doc.children);

  const report = (level: MahDiagnostic['level'], code: string, message: string, offset: number) => {
    diagnostics.push({ level, code, message, file: opts.file, ...lineCol(src, offset) });
  };

  const textAt = new Map<MahNode, number>();
  const pushText = (value: string, at: number) => {
    if (!value) return;
    const list = children();
    const last = list[list.length - 1];
    if (last && last.type === 'text') last.value += value;
    else {
      const node: MahNode = { type: 'text', value };
      textAt.set(node, at);
      list.push(node);
    }
  };

  const add = (node: MahNode) => children().push(node);
  const mark = (node: object, start: number, end: number, openEnd = end) => opts.positions && nodePositions.set(node, { start, end, openEnd });
  const closeAt = (node: MahElement, end: number) => {
    const pos = opts.positions && nodePositions.get(node);
    if (pos) pos.end = end;
    splitDirectives(node);
  };
  /** Conditions written on one line with the blocks around them: lines of their own, unless words stand between them. */
  const splitDirectives = (node: MahElement) => {
    if (!HOLDERS.has(node.name) && !isComponentTag(node.name)) return;
    if (!node.children.some((c) => c.type === 'text' && c.value.includes('#'))) return;
    const parts = node.children.map((c) => (c.type === 'text' ? onlyDirectives(c.value) : undefined));
    if (node.children.some((c, k) => c.type === 'text' && !parts[k])) return;
    node.children = node.children.flatMap((c, k) => {
      const from = textAt.get(c) ?? 0;
      return (parts[k] ?? []).length
        ? parts[k]!.map((p): MahNode => {
            const made: MahNode = { type: p.directive ? 'directive' : 'text', value: p.value };
            if (p.directive) mark(made, from + p.at, from + p.at + p.value.length);
            return made;
          })
        : [c];
    });
  };

  let i = 0;
  let textStart = 0;
  const flush = (end: number) => {
    pushText(src.slice(textStart, end), textStart);
  };

  while (i < src.length) {
    const c = src[i];

    if (c === '#' && atLineStart(src, i)) {
      const end = matchDirective(src, i);
      if (end > i) {
        flush(i);
        const node: MahNode = { type: 'directive', value: src.slice(i, end) };
        mark(node, i, end);
        add(node);
        i = textStart = end;
        continue;
      }
    }

    if (c !== '<') {
      i++;
      continue;
    }

    // Comment (conditional comments included).
    if (src.startsWith('<!--', i)) {
      const close = src.indexOf('-->', i + 4);
      flush(i);
      if (close < 0) {
        report('error', 'mah/unclosed-comment', 'Comment is never closed (missing -->).', i);
        add({ type: 'comment', value: src.slice(i) });
        i = textStart = src.length;
      } else {
        const node: MahNode = { type: 'comment', value: src.slice(i, close + 3) };
        mark(node, i, close + 3);
        add(node);
        i = textStart = close + 3;
      }
      continue;
    }

    // <!doctype …>
    if (src[i + 1] === '!') {
      const close = src.indexOf('>', i);
      flush(i);
      const end = close < 0 ? src.length : close + 1;
      add({ type: 'declaration', value: src.slice(i, end) });
      i = textStart = end;
      continue;
    }

    // Closing tag.
    if (src[i + 1] === '/') {
      const m = TAG_NAME.exec(src.slice(i + 2, i + 66));
      if (!m) {
        i++;
        continue;
      }
      const close = src.indexOf('>', i);
      flush(i);
      const name = tagName(m[0]);
      const at = i;
      i = textStart = close < 0 ? src.length : close + 1;
      let k = stack.length - 1;
      while (k >= 0 && stack[k].name !== name) k--;
      if (k < 0) {
        report('error', 'mah/stray-close', `</${name}> has no matching <${name}>.`, at);
        continue;
      }
      while (stack.length - 1 > k) {
        const open = stack.pop()!;
        closeAt(open, at);
        report('error', 'mah/unclosed', `<${open.name}> is not closed before </${name}>.`, open.start ?? at);
      }
      closeAt(stack.pop()!, i);
      continue;
    }

    // Opening tag.
    if (!NAME_START.test(src[i + 1] || '')) {
      i++;
      continue;
    }
    const m = TAG_NAME.exec(src.slice(i + 1, i + 65))!;
    const name = tagName(m[0]);
    const at = i;
    let j = i + 1 + m[0].length;
    const attrs: MahAttr[] = [];
    let selfClosing = false;
    let closed = false;
    while (j < src.length) {
      while (j < src.length && /\s/.test(src[j])) j++;
      if (src[j] === '>') {
        j++;
        closed = true;
        break;
      }
      if (src[j] === '/' && src[j + 1] === '>') {
        j += 2;
        selfClosing = closed = true;
        break;
      }
      const an = /^[^\s=/>"']+/.exec(src.slice(j, j + 200));
      if (!an) {
        // A stray quote or slash: skip it.
        j++;
        continue;
      }
      j += an[0].length;
      let k = j;
      while (k < src.length && /\s/.test(src[k])) k++;
      if (src[k] === '=') {
        k++;
        while (k < src.length && /\s/.test(src[k])) k++;
        const q = src[k];
        if (q === '"' || q === "'") {
          const endQ = src.indexOf(q, k + 1);
          if (endQ < 0) {
            report('error', 'mah/unclosed-attr', `Attribute ${an[0]} on <${name}> has no closing quote.`, k);
            attrs.push({ name: an[0], value: src.slice(k + 1) });
            j = src.length;
            break;
          }
          attrs.push({ name: an[0], value: src.slice(k + 1, endQ) });
          j = endQ + 1;
        } else {
          const uv = /^[^\s>]*/.exec(src.slice(k))![0];
          attrs.push({ name: an[0], value: uv });
          j = k + uv.length;
        }
      } else {
        attrs.push({ name: an[0], value: null });
      }
    }
    if (!closed) {
      report('error', 'mah/unclosed-tag', `<${name}> is missing its closing >.`, at);
    }
    flush(at);
    const node: MahElement = { type: 'element', name, attrs, children: [], start: at };
    if (selfClosing) node.selfClosing = true;
    mark(node, at, j, j);
    add(node);
    i = textStart = j;

    if (selfClosing || VOID_TAGS.has(name)) continue;

    if (RAW_TEXT_TAGS.has(name)) {
      const re = new RegExp(`</${name}\\s*>`, 'i');
      const rest = src.slice(i);
      const mm = re.exec(rest);
      const end = mm ? i + mm.index : src.length;
      if (end > i) node.children.push({ type: 'text', value: src.slice(i, end) });
      if (!mm) report('error', 'mah/unclosed', `<${name}> is never closed.`, at);
      i = textStart = mm ? end + mm[0].length : src.length;
      closeAt(node, i);
      continue;
    }

    stack.push(node);
  }
  flush(src.length);

  for (const open of stack) {
    closeAt(open, src.length);
    report('error', 'mah/unclosed', `<${open.name}> is never closed.`, open.start ?? src.length);
  }

  return { doc, diagnostics };
}
