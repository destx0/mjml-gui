/**
 * Tiny, forgiving MJML source scanner: finds `<mjml>` / `<mj-*>` elements
 * and their exact source ranges, without touching the HTML inside ending
 * tags (`mj-text`, `mj-button`, `mj-raw`…).
 *
 * Used to expand custom components before compiling (`iconCardMjml.ts`) and
 * to map between the code editor and canvas components (`selectionSync.ts`).
 * It never throws: unclosed tags end where their parent (or the source) ends.
 */

export interface MjmlNode {
  /** Lower-case tag name, e.g. `mj-text`. */
  tag: string;
  attrs: Record<string, string>;
  /** Offset of `<`. */
  start: number;
  /** Offset right after the open tag's `>`. */
  openEnd: number;
  /** Offset of the closing tag's `<` (= `openEnd` when self-closing). */
  closeStart: number;
  /** Offset right after the element (closing `>`). */
  end: number;
  selfClosing: boolean;
  children: MjmlNode[];
  parent: MjmlNode | null;
}

/** Tags whose content is raw HTML/text (never scanned for children). */
export const ENDING_TAGS = new Set([
  'mj-text',
  'mj-button',
  'mj-raw',
  'mj-table',
  'mj-style',
  'mj-title',
  'mj-preview',
  'mj-navbar-link',
  'mj-accordion-title',
  'mj-accordion-text',
  'mj-social-element',
]);

const TAG_RE = /<!--[\s\S]*?-->|<(\/?)(mjml|(?:mj|mah)-[a-z0-9-]+)\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/gi;
const ATTR_RE = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;

export function parseAttrs(src: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let match: RegExpExecArray | null;
  ATTR_RE.lastIndex = 0;
  while ((match = ATTR_RE.exec(src))) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attrs;
}

/** Scan `src`; returns the top-level elements (usually one `<mjml>`). */
export function scanMjml(src: string): MjmlNode[] {
  const roots: MjmlNode[] = [];
  const stack: MjmlNode[] = [];
  const re = new RegExp(TAG_RE.source, 'gi');
  let match: RegExpExecArray | null;

  const closeNode = (node: MjmlNode, closeStart: number, end: number) => {
    node.closeStart = closeStart;
    node.end = end;
  };

  while ((match = re.exec(src))) {
    if (match[0].startsWith('<!--')) continue;
    const [full, slash, rawTag, rawAttrs, selfSlash] = match;
    const tag = rawTag.toLowerCase();
    const start = match.index;
    const after = start + full.length;

    if (slash) {
      // Close the nearest open element with this tag (and anything left open inside it).
      const idx = stack.map((n) => n.tag).lastIndexOf(tag);
      if (idx < 0) continue;
      while (stack.length > idx + 1) {
        const orphan = stack.pop()!;
        closeNode(orphan, start, start);
      }
      closeNode(stack.pop()!, start, after);
      continue;
    }

    const parent = stack[stack.length - 1] || null;
    const node: MjmlNode = {
      tag,
      attrs: parseAttrs(rawAttrs || ''),
      start,
      openEnd: after,
      closeStart: after,
      end: after,
      selfClosing: !!selfSlash,
      children: [],
      parent,
    };
    (parent ? parent.children : roots).push(node);
    if (node.selfClosing) continue;

    if (ENDING_TAGS.has(tag)) {
      // Raw content: jump straight to the closing tag.
      const closeRe = new RegExp(`</${tag}\\s*>`, 'ig');
      closeRe.lastIndex = after;
      const close = closeRe.exec(src);
      if (close) {
        closeNode(node, close.index, close.index + close[0].length);
        re.lastIndex = node.end;
      } else {
        closeNode(node, src.length, src.length);
        re.lastIndex = src.length;
      }
      continue;
    }
    stack.push(node);
  }

  // Unclosed elements run to the end of the source.
  while (stack.length) closeNode(stack.pop()!, src.length, src.length);
  return roots;
}

/** Depth-first walk (pre-order). Return `false` to skip a node's children. */
export function walkMjml(nodes: MjmlNode[], fn: (node: MjmlNode) => boolean | void) {
  nodes.forEach((node) => {
    if (fn(node) === false) return;
    walkMjml(node.children, fn);
  });
}

export function findMjml(nodes: MjmlNode[], test: (node: MjmlNode) => boolean): MjmlNode[] {
  const found: MjmlNode[] = [];
  walkMjml(nodes, (node) => {
    test(node) && found.push(node);
  });
  return found;
}

/** Deepest element whose range contains `offset`. */
export function nodeAtOffset(nodes: MjmlNode[], offset: number): MjmlNode | null {
  for (const node of nodes) {
    if (offset >= node.start && offset < node.end) {
      return nodeAtOffset(node.children, offset) || node;
    }
  }
  return null;
}

/** `<mj-image src="a"/>` → `<mj-image src="a"></mj-image>` (HTML parsers don't self-close custom tags). */
export function expandSelfClosing(src: string): string {
  if (src.indexOf('/>') < 0) return src;
  return src.replace(/<((?:mj|mah)-[\w-]+|mjml)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/>/g, '<$1$2></$1>');
}
