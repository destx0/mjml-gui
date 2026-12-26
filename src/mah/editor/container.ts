/**
 * A `<box>` is the one container. Where it stands says what it can be: right
 * in the email a band (its background may cross the window), inside anything
 * else a card (it may be narrower than its place).
 */
import type { Component } from 'grapesjs';
import { parseDecls } from '../css';
import { px } from '../lower';
import { readAttr } from './attrs';
import { T } from './convert';

const isBox = (c: Component) => c.get('type') === T.box && c.get('mahTag') === 'box';

/** Stands right in the email, also as (or in the content of) a component there. */
export function isOuter(c: Component): boolean {
  for (let p = c.parent(); p; p = p.parent()) {
    const type = p.get('type');
    if (type === 'wrapper') return true;
    if (type !== T.include && type !== T.slot) return false;
  }
  return false;
}

/** Wider than the email: only what stands right in it can be. */
export const isWide = (c: Component): boolean => isOuter(c) && (readAttr(c, 'full-bleed') !== undefined || px(readAttr(c, 'max-width')) !== undefined);

/** An email built of boxes and components only: what is dragged goes in them, not between two. */
export const isAllBoxes = (list: Component[]): boolean => {
  const own = list.filter((k) => ![T.comment, T.directive, 'textnode'].includes(k.get('type') as never));
  return own.some(isBox) && own.every((k) => isBox(k) || k.get('type') === T.include);
};

/** A band of the email, not a card: right in it, and wider than it, without an edge to see, or one of several under each other. */
export function isBand(c: Component): boolean {
  if (!isBox(c) || !isOuter(c)) return false;
  if (isWide(c) || !paints(c)) return true;
  const list = c.parent()?.components().models || [];
  return list.filter(isBox).length > 1 && isAllBoxes(list);
}

/** Has it an edge to see (a fill, a border, space of its own)? From its style and, once drawn, its classes. */
export function paints(c: Component): boolean {
  const el = c.getEl?.() as HTMLElement | undefined;
  const win = el?.isConnected ? el.ownerDocument.defaultView : null;
  if (el && win) {
    const s = win.getComputedStyle(el);
    if ([s.paddingTop, s.paddingBottom, s.borderTopWidth, s.borderBottomWidth].some((v) => parseFloat(v) > 0)) return true;
    if (s.backgroundImage && s.backgroundImage !== 'none') return true;
    if (s.backgroundColor && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor)) return true;
  }
  return parseDecls(readAttr(c, 'style') || '').some((d) => /^(background|border|padding)/.test(d.prop) && !/radius|collapse/.test(d.prop));
}

/** What is in a `full-bleed` box is as wide as the email, its own padding outside of that: how much that is. */
export function fitBand(el: HTMLElement): void {
  if (el.getAttribute('data-mah-wide') !== 'full' || !el.isConnected) return;
  const look = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (!look) return;
  el.style.setProperty('--mah-pad-left', look.paddingLeft || '0px');
  el.style.setProperty('--mah-pad-right', look.paddingRight || '0px');
}
