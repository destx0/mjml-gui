/**
 * One drop: what goes where, run for real or as a preview. The same for the
 * mouse, the keyboard, new elements and files.
 */
import { isBand } from '../container';
import type { Component, Editor } from 'grapesjs';
import { Choice, canRepeat, combineChoices } from './combine';
import { BranchPart, copyBranch, moveBranch, takeBranch } from './branch';
import { losesBlocks } from '../boardGuard';
import { Item, atPath, closest, isComponent, kids, kindOf, pathFrom, shapeOf, typeOf } from './kinds';
import { Load, copyOf, placeBeside, placeIn } from './place';
import type { Spot } from './spots';

/** A spot decided on: with the result chosen when it's on another block. */
export interface Plan {
  spot: Spot;
  choices: Choice[];
  /** Which of `choices` (none: just placed there). */
  pick?: number;
}

/** What it takes to do a drop. */
export type Making = Omit<Load, 'items'> & {
  take: () => Item[];
  /** What is dragged is one branch of a condition. */
  part?: BranchPart;
  copy?: boolean;
};

/**
 * What can come of this spot, in the email as it is now. A block nothing
 * combines with: next to it. Nothing where it would not be kept (`losesBlocks`).
 */
export function planFor(editor: Editor, items: Item[], spot: Spot, fallback: Spot | undefined): Plan | undefined {
  const near = spot.mode === 'on' ? spot.target : spot.near;
  const choices = near ? combineChoices(editor, items, near) : [];
  const place = (to: Spot | undefined): Plan | undefined => (!to || losesBlocks(editor, to.mode === 'inside' ? to.target : to.target.parent()) ? undefined : { spot: to, choices: to === spot ? choices : [] });
  if (spot.mode !== 'on') return place(spot);
  return choices.length ? { spot, choices, pick: 0 } : place(fallback);
}

/** Do it. The result, and the blocks that were placed (to select). */
export function perform(making: Making, plan: Plan): { result?: Component; placed: Component[] } {
  const { take, part, copy, ...rest } = making;
  const { spot, pick, choices } = plan;
  if (part && spot.branch !== undefined) {
    const placed = moveBranch(part, spot.branch);
    return { result: placed[0], placed };
  }
  const load: Load = { ...rest, items: part ? (copy ? copyBranch(part) : takeBranch(part)) : take() };
  if (pick !== undefined) {
    const target = spot.mode === 'on' ? spot.target : spot.near!;
    const result = choices[pick].run(load, target);
    return { result, placed: result ? [result] : [] };
  }
  const { target, mode } = spot;
  let placed: Component[];
  if (mode === 'inside') placed = placeIn(load, target, target.components().length);
  else if (mode === 'left' || mode === 'right') placed = placeBeside(load, target, mode);
  else placed = placeIn(load, target.parent()!, target.index() + (mode === 'after' ? 1 : 0));
  // In a new column: the blocks themselves are what was dropped.
  const inner = placed.flatMap((c) => (kindOf(c) === 'col' && !load.items.includes(c) ? kids(c) : [c]));
  return { result: placed[0], placed: inner };
}

/** Would this leave everything where it is? */
export function isWhereItWas(items: Item[], spot: Spot, parentOf: (c: Component) => Component | undefined, siblingsOf: (c: Component) => Component[]): boolean {
  if (!items.every(isComponent) || (spot.mode !== 'before' && spot.mode !== 'after')) return false;
  const list = items as Component[];
  const parent = parentOf(spot.target);
  if (!parent || list.some((c) => parentOf(c) !== parent)) return false;
  const all = siblingsOf(parent);
  const at = list.map((c) => all.indexOf(c)).sort((a, b) => a - b);
  if (at.some((n, i) => i && n !== at[i - 1] + 1)) return false;
  const i = all.indexOf(spot.target);
  return list.includes(spot.target) || (spot.mode === 'before' ? i === at[at.length - 1] + 1 : i === at[0] - 1);
}

/** Blocks built like the one dropped on, for "Do it to all". */
export interface Twins {
  /** The other cards. */
  others: Component[];
  /** Do the same to each, with copies of what was dropped. */
  repeat: (others: Component[]) => void;
}

/** Cards next to the target's own, of the same build. Before the drop; `repeat` after it. */
export function twinsOf(making: Making, plan: Plan): Twins | undefined {
  if (making.part) return undefined;
  const { spot, pick, choices } = plan;
  const target = pick !== undefined && spot.mode !== 'on' ? spot.near! : spot.target;
  const id = pick !== undefined ? choices[pick].id : '';
  if (id && !canRepeat(id)) return undefined;
  let own: Component | undefined = target;
  while ((own = closest(own, (c) => ['box', 'col', 'use'].includes(kindOf(c))))) {
    const parent: Component | undefined = own.parent();
    // Side by side with a column is a change to the row, not to the card.
    if (!parent || (own === target && !id && spot.mode !== 'inside')) {
      own = parent;
      continue;
    }
    const shape = shapeOf(own);
    const self = own;
    const others = kids(parent).filter((c) => c !== self && kindOf(c) === kindOf(self) && shapeOf(c) === shape);
    if (others.length) {
      const path = pathFrom(own, target);
      // Before they move: what each copy is made from.
      const items = making.take();
      // From one card to the next: a move between them, not a change to each.
      if (items.some((i) => isComponent(i) && closest(i, (p) => p === parent))) return undefined;
      const seeds = items.map(copyOf);
      return {
        others,
        repeat: (list) =>
          list.forEach((other) => {
            const twin = other.collection && shapeOf(other) === shape ? atPath(other, path) : undefined;
            if (!twin) return;
            const copies = { ...making, take: () => seeds.map(copyOf) };
            const items = copies.take();
            if (id) {
              const again = combineChoices(making.editor, items, twin);
              const at = again.findIndex((c) => c.id === id);
              if (at >= 0) perform(copies, { spot: { mode: 'on', target: twin }, choices: again, pick: at });
            } else perform(copies, { spot: { mode: spot.mode, target: twin }, choices: [] });
          }),
      };
    }
    own = typeOf(parent) === 'wrapper' ? undefined : parent;
    if (own && isBand(own)) return undefined;
  }
  return undefined;
}

