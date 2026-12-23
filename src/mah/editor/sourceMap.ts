/**
 * Code view ⇄ canvas for .mah: the code is the canvas serialized, so both
 * trees have the same shape. A component's path (child indexes from the
 * body) finds its node in the parsed code, and back.
 */
import type { Component, Editor } from 'grapesjs';
import { MahNode, isBlankText } from '../ast';
import { NodePos, nodePositions, parseMah } from '../parse';
import { T, includeSlotsOf } from './convert';

let cache: { src: string; content: MahNode[] } | null = null;

/** The nodes the canvas shows (body children, or what follows `<head>`). */
function contentOf(src: string): MahNode[] {
  if (cache?.src === src) return cache.content;
  const nodes = parseMah(src, { positions: true }).doc.children;
  const body = nodes.find((n) => n.type === 'element' && n.name === 'body');
  let content: MahNode[];
  if (body && body.type === 'element') content = body.children;
  else {
    const head = nodes.findIndex((n) => n.type === 'element' && n.name === 'head');
    content = nodes.slice(head + 1);
  }
  cache = { src, content };
  return content;
}

const countable = (list: MahNode[]) => list.filter((n) => !isBlankText(n));
const childComponents = (c: Component): Component[] => {
  if (c.get('type') === T.include) {
    const slots = includeSlotsOf(c);
    if (!slots.length) return [];
    return slots.flatMap((slot) =>
      slot
        .components()
        .models.filter(
          (x: Component) =>
            !x.get('mahFrozen') && !(x.get('type') === 'textnode' && !String(x.get('content') || '').trim()),
        ),
    );
  }
  return c
    .components()
    .models.filter(
      (x: Component) =>
        !x.get('mahFrozen') && !(x.get('type') === 'textnode' && !String(x.get('content') || '').trim()),
    );
};
/** Walk up to the nearest logical source parent (skipping `<content>` slots and frozen chrome). */
const logicalParent = (c: Component): Component | undefined => {
  let p = c.parent();
  while (p) {
    // Content put into a component: the component's, whatever is drawn around it.
    if (p.get('type') === T.slot) while (p && p.get('type') !== T.include) p = p.parent();
    else if (!p.get('mahFrozen')) return p;
    else p = p.parent();
    if (p?.get('type') === T.include && !p.get('mahFrozen')) return p;
  }
  return undefined;
};
/** Components whose children are written in the code (not inline text or a slotless include). */
const hasCodeChildren = (c: Component) => {
  const type = String(c.get('type'));
  if (type === T.include) return includeSlotsOf(c).length > 0;
  return !([T.text, T.btn, T.directive, T.comment] as string[]).includes(type) && !c.get('mahInline');
};

/** Source range of a canvas component in the code, or null. */
export function rangeOfComponent(editor: Editor, src: string, cmp: Component): NodePos | null {
  if (cmp.get('type') === T.slot) {
    const owner = logicalParent(cmp);
    return owner ? rangeOfComponent(editor, src, owner) : null;
  }
  const path: number[] = [];
  const wrapper = editor.getWrapper();
  let at: Component | undefined = cmp;
  while (at && at !== wrapper) {
    if (at.get('mahFrozen')) return null;
    const parent: Component | undefined = logicalParent(at);
    if (!parent) return null;
    const index = childComponents(parent).indexOf(at);
    if (index < 0) return null;
    path.unshift(index);
    at = parent;
  }
  if (at !== wrapper) return null;
  let nodes = contentOf(src);
  let node: MahNode | undefined;
  for (const index of path) {
    node = countable(nodes)[index];
    if (!node) return null;
    nodes = node.type === 'element' ? node.children : [];
  }
  return node ? nodePositions.get(node) || null : null;
}

/** The canvas component written at `offset` in the code (the deepest one). */
export function componentAtOffset(editor: Editor, src: string, offset: number): Component | null {
  let nodes = contentOf(src);
  let cmp: Component | undefined = editor.getWrapper() || undefined;
  let found: Component | null = null;
  while (cmp) {
    const list = countable(nodes);
    const index = list.findIndex((n) => {
      const pos = nodePositions.get(n);
      return pos && offset >= pos.start && offset < pos.end;
    });
    if (index < 0) break;
    const next: Component | undefined = childComponents(cmp)[index];
    if (!next) break;
    found = next;
    if (!hasCodeChildren(next)) break;
    const node = list[index];
    nodes = node.type === 'element' ? node.children : [];
    cmp = next;
  }
  return found;
}
