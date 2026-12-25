/**
 * One branch of an `#if` dragged by itself: `#if`, `#elseif` or `#else` with
 * what it shows. Over another branch of its condition the two change places,
 * anywhere else it becomes a condition of its own. Either way each block is
 * shown when it was before (`#else` out of `#if($a)` is `#if(!$a)`).
 */
import type { Component } from 'grapesjs';
import { T } from '../convert';
import { directiveBlock, directiveKind, setDirectiveCode } from '../logic';
import type { Item } from './kinds';
import { put } from './place';
import type { Spot } from './spots';

export interface BranchPart {
  parent: Component;
  /** Each branch: its line and what it shows. */
  branches: Component[][];
  /** What each asks; `#else` nothing. */
  conditions: (string | undefined)[];
  closer: Component;
  /** Which one is dragged. */
  own: number;
}

const codeOf = (c: Component) => String(c.get('mahValue') || '').trim();

/** `(…)` all of it, not `($a) && ($b)`. */
function inBrackets(code: string): string | undefined {
  if (!code.startsWith('(') || !code.endsWith(')')) return undefined;
  let depth = 0;
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '(') depth++;
    else if (code[i] === ')' && !--depth && i < code.length - 1) return undefined;
  }
  return code.slice(1, -1).trim();
}

/** The opposite of a condition, as short as it can be written. */
export function opposite(condition: string): string {
  const code = condition.trim();
  const name = /^\$!?\{?[\w.]+(\([^()]*\))?\}?$/;
  if (name.test(code)) return `!${code}`;
  if (code.startsWith('!')) {
    const rest = code.slice(1).trim();
    const inner = inBrackets(rest);
    if (inner !== undefined) return inner;
    if (name.test(rest)) return rest;
  }
  // One comparison, with nothing a sign could be part of.
  const both = /^([^&|!=<>"'()]+?)\s*(==|!=)\s*("[^"$]*"|'[^']*'|[^&|!=<>"'()]+)$/.exec(code);
  if (both) return `${both[1]} ${both[2] === '==' ? '!=' : '=='} ${both[3]}`;
  return `!(${code})`;
}

/** The branch of this line, when there are others it can be taken from. */
export function branchPart(line: Component): BranchPart | undefined {
  const block = directiveBlock(line);
  const parent = line.parent();
  const own = block?.branches.indexOf(line) ?? -1;
  if (!block?.closer || !parent || block.kind !== 'if' || own < 0 || block.branches.length < 2) return undefined;
  const siblings = parent.components().models as Component[];
  const ends = [...block.branches.slice(1), block.closer].map((c) => siblings.indexOf(c));
  const conditions = block.branches.map((c) => /^#\{?(?:if|elseif)\}?\s*\(([\s\S]*)\)$/i.exec(codeOf(c))?.[1].trim());
  // One that isn't written as expected is only moved as a whole.
  if (block.branches.some((c, i) => directiveKind(codeOf(c)) !== 'else' && !conditions[i])) return undefined;
  return { parent, branches: block.branches.map((c, i) => siblings.slice(siblings.indexOf(c), ends[i])), conditions, closer: block.closer, own };
}

/** Which branch it takes the place of there; none: it's outside its own condition. */
export function branchAt(part: BranchPart, { target, mode }: Pick<Spot, 'target' | 'mode'>, parentOf: (c: Component) => Component | undefined): number | undefined {
  const { branches, conditions, own, closer, parent } = part;
  let c: Component | undefined = target;
  while (c && parentOf(c) !== parent) c = parentOf(c);
  if (!c) return undefined;
  const last = branches.length - 1;
  let at = c === closer ? (mode === 'before' ? last : -1) : branches.findIndex((b) => b.includes(c!));
  if (at < 0 || (c === branches[0][0] && c === target && mode === 'before')) return undefined;
  // `#else` is the last one. With one other they can change places: that one is asked the other way round.
  if (branches.length > 2 && conditions[last] === undefined) at = own === last ? own : Math.min(at, last - 1);
  return at;
}

/** Puts it at that place among the branches. */
export function moveBranch(part: BranchPart, to: number): Component[] {
  const { branches, conditions, own, closer, parent } = part;
  const order = branches.map((list, i) => ({ list, condition: conditions[i] }));
  order.splice(to, 0, ...order.splice(own, 1));
  if (order[0].condition === undefined) {
    order[0].condition = opposite(order[1].condition!);
    order[1].condition = undefined;
  }
  order.forEach(({ list }) => list.forEach((c) => put(parent, c, closer.index())));
  order.forEach(({ list, condition }, i) => setDirectiveCode(list[0], condition === undefined ? '#else' : `#${i ? 'elseif' : 'if'}(${condition})`));
  return branches[own];
}

/** What it asks as a condition of its own. */
export function ownCode({ conditions, own }: BranchPart): string {
  const others = conditions.filter((c) => c !== undefined) as string[];
  return `#if(${conditions[own] ?? opposite(others.length > 1 ? others.map((c) => (/[&|]/.test(c) ? `(${c})` : c)).join(' || ') : others[0])})`;
}

const END = { type: T.directive, mahValue: '#end' };

/** Out of its condition, as one of its own; what stays is asked as before. */
export function takeBranch(part: BranchPart): Item[] {
  const { branches, conditions, own } = part;
  const code = ownCode(part);
  if (!own) setDirectiveCode(branches[1][0], `#if(${conditions[1] ?? opposite(conditions[0]!)})`);
  setDirectiveCode(branches[own][0], code);
  return [...branches[own], { ...END }];
}

/** A copy of it, as a condition of its own. */
export function copyBranch(part: BranchPart): Item[] {
  const [line, ...rest] = part.branches[part.own].map((c) => c.clone());
  setDirectiveCode(line, ownCode(part));
  return [line, ...rest, { ...END }];
}
