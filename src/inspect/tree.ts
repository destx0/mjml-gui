/**
 * The tree as rows: the tables a layout is made of stand in one row
 * (`table › tr › td`), and only what is open is listed.
 */
import type { INode } from './types';

const CELLS = /^(table|tbody|thead|tr|td|th)$/;

export interface Row {
  /** What a click on the row picks: the innermost. */
  node: INode;
  /** The tables around it that hold nothing else, outermost first. */
  shell: INode[];
  depth: number;
  open: boolean;
  /** It has rows of its own. */
  more: boolean;
}

/** From `n` inwards as long as there is one cell in one row in one table. */
function innermost(n: INode): { node: INode; shell: INode[] } {
  const shell: INode[] = [];
  let at = n;
  while (at.kind === 'element' && at.children.length === 1 && /^(table|tbody|thead|tr)$/.test(at.tag) && at.children[0].kind === 'element' && CELLS.test(at.children[0].tag)) {
    shell.push(at);
    at = at.children[0];
  }
  return { node: at, shell };
}

/** Open by itself: the way down until there is something to choose from. */
export function openAtFirst(roots: INode[]): Set<string> {
  const open = new Set<string>();
  let [level, count] = [roots, 0];
  while (level.length && count < 40) {
    const next: INode[] = [];
    level.forEach((n) => {
      const { node } = innermost(n);
      if (!node.children.length || (node.kind === 'code' && /^\[if/.test(node.tag))) return;
      open.add(node.key);
      next.push(...node.children);
    });
    count += next.length;
    level = next;
  }
  return open;
}

export function rowsOf(roots: INode[], open: Set<string>): Row[] {
  const out: Row[] = [];
  const walk = (list: INode[], depth: number) =>
    list.forEach((n) => {
      const { node, shell } = innermost(n);
      const more = node.children.length > 0;
      const isOpen = more && open.has(node.key);
      out.push({ node, shell, depth, open: isOpen, more });
      if (isOpen) walk(node.children, depth + 1);
    });
  walk(roots, 0);
  return out;
}

/** What has to be open for `n` to have a row. */
export function pathTo(n: INode): string[] {
  const out: string[] = [];
  for (let p = n.parent; p; p = p.parent) out.push(p.key);
  return out;
}

export const attrOf = (n: INode, name: string) => n.attrs.find((a) => a.name.toLowerCase() === name)?.value ?? undefined;
export const classesOf = (n: INode) => (attrOf(n, 'class') || '').split(/\s+/).filter(Boolean);

/** `td.cta`, for a name in a line. */
export const labelOf = (n: INode) => {
  const c = classesOf(n).find((x) => !/[$#{]/.test(x));
  const id = attrOf(n, 'id');
  return n.kind === 'code' ? n.tag : `${n.tag}${id && !/[$#{]/.test(id) ? `#${id}` : ''}${c ? `.${c}` : ''}`;
};

/** What a search looks in. */
export const wordsOf = (n: INode) => `${n.tag} ${n.attrs.map((a) => `${a.name} ${a.name === 'style' ? '' : a.value || ''}`).join(' ')} ${n.text}`;
