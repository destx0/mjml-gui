/**
 * Clicking a component selects all of it; what was clicked says which of its
 * settings is meant: the text that is `{{title}}` leads to `title`.
 */
import type { Component } from 'grapesjs';
import type { MahNode, MahOrigin } from '../ast';
import { printInline } from '../format';
import { PROP_RE } from '../include';
import { ownerOf } from './componentEdit';
import { T } from './convert';

/** Go to a setting of the selected block, by its field's name. */
export const evShowField = 'mah:show-field';

/** The field of a list (`<each name="cards">`). */
export const listAttr = (name: string) => `each:${name}`;

const namesIn = (s: string) => Array.from(s.matchAll(PROP_RE), (m) => m[1]);
const originOf = (c: Component) => c.get('mahOrigin') as MahOrigin | undefined;

/** The props a node of a component's file shows: its text first, then its attributes. */
function shownBy(c: Component, node: MahNode): string[] {
  if (node.type !== 'element') return 'value' in node ? namesIn(node.value) : [];
  if (node.name === 'each') return [listAttr(node.attrs.find((a) => a.name === 'name')?.value || '')];
  const words = c.get('type') === T.text || c.get('type') === T.btn || c.get('mahInline') ? namesIn(printInline(node.children)) : [];
  // A picture is its file, not its alt text.
  const attrs = [...node.attrs].sort((a, b) => Number(b.name === 'src') - Number(a.name === 'src'));
  return [...words, ...attrs.flatMap((a) => namesIn(a.value || ''))];
}

/** Settings of `use` that this part of it shows, the likeliest first. */
export function propsOfPart(part: Component, use: Component): string[] {
  let at: Component | undefined = part;
  let owner = ownerOf(part);
  let names: string[] = [];
  // A piece of a list: the list, whatever it says itself.
  for (let up: Component | undefined = part; up && up !== owner; up = up.parent()) originOf(up)?.whole && (at = up);
  // A word in a text: the text.
  for (; at && at !== owner; at = at.parent()) {
    const origin = originOf(at);
    if (origin) names = shownBy(at, origin.node);
    if (names.length || (origin && at.get('type') !== 'textnode' && !at.get('mahInline'))) break;
  }
  // In a component in the component: what that one is given.
  while (owner && owner !== use) {
    const node = originOf(owner)?.node;
    const given = node?.type === 'element' ? node.attrs.filter((a) => names.includes(a.name)) : [];
    names = given.flatMap((a) => namesIn(a.value || ''));
    owner = ownerOf(owner);
  }
  return owner ? Array.from(new Set(names)) : [];
}
