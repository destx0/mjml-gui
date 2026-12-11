/**
 * Template blocks as containers: `mah-if` (holding its own content, then
 * `mah-elseif` / `mah-else` branches) and `mah-each`. They only exist in the
 * editor: files and exports carry the directives (`#if(…)` … `#end`), see
 * `nestMarkers` (import) and templating/logicBlocks.ts (the components).
 *
 * Layout code sees through them: an element inside `mah-if` inside a column
 * is laid out as the column's child.
 */
import type { Component } from 'grapesjs';
import { LOGIC_HOST_TAGS, LOGIC_TAGS } from './transform';

export { LOGIC_HOST_TAGS, LOGIC_TAGS };
export const LOGIC_TYPES: string[] = Object.values(LOGIC_TAGS);
export const BRANCH_TYPES: string[] = [LOGIC_TAGS.elseif, LOGIC_TAGS.else];
/** Blocks that open and close (`#if` … `#end`, `#foreach` … `#end`). */
export const BLOCK_TYPES: string[] = [LOGIC_TAGS.if, LOGIC_TAGS.each];

const typeOf = (cmp?: Component | null) => String(cmp?.get?.('type') || '');
export const isLogic = (cmp?: Component | null) => LOGIC_TYPES.includes(typeOf(cmp));
export const isBranch = (cmp?: Component | null) => BRANCH_TYPES.includes(typeOf(cmp));
export const isLogicBlock = (cmp?: Component | null) => BLOCK_TYPES.includes(typeOf(cmp));

/** The element `cmp` is laid out in: its parent, past any template containers. */
export function layoutParent(cmp?: Component | null): Component | undefined {
  let node = cmp?.parent?.();
  while (node && isLogic(node)) node = node.parent();
  return node || undefined;
}

/** Children as laid out: template containers replaced by their content. */
export function layoutChildren(cmp?: Component | null): Component[] {
  const out: Component[] = [];
  (cmp?.components?.().models || []).forEach((child: Component) => {
    if (isLogic(child)) out.push(...layoutChildren(child));
    else out.push(child);
  });
  return out;
}

/** The `mah-if` a branch belongs to, or the block itself. */
export const blockOf = (cmp: Component): Component | undefined => (isBranch(cmp) ? cmp.parent() : isLogicBlock(cmp) ? cmp : undefined);

/** A condition's parts in order: the `mah-if`, then its branches. */
export function blockParts(block: Component): Component[] {
  return [block, ...(block.components().models as Component[]).filter(isBranch)];
}
