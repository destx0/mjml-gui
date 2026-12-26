/**
 * New texts in a card whose space at the sides comes from a class on its texts
 * (a component's content area, a box without padding): they line up with what
 * is in it already, instead of standing against its edge.
 */
import type { Component } from 'grapesjs';
import { drawNow } from 'grapesjs';
import { readAttr, setAttrs } from './attrs';
import { isOuter, paints } from './container';
import { T } from './convert';
import { directiveKind } from './directives';

const px = (v: string) => Math.round(parseFloat(v) || 0);
/** Less isn't meant as space, more isn't space but a place of its own. */
const [LEAST, MOST] = [4, 48];
const THINGS = 'p, h1, h2, h3, h4, h5, h6, ul, ol, img, .btn, table[data-gjs-type]';

/** The outermost new blocks in these, also in a component's content area. */
export const newIn = (list: Component[], isNew: (c: Component) => boolean): Component[] =>
  list.flatMap((c) => (!c.get('mahFrozen') && isNew(c) ? [c] : newIn(c.components().models, isNew)));

export function lineUp(list: Component[]): void {
  if (!list.some((c) => c.get('type') === T.text)) return;
  drawNow();
  list.forEach((c) => {
    const el = c.getEl?.() as HTMLElement | undefined;
    const win = el?.ownerDocument.defaultView;
    if (c.get('type') !== T.text || !el?.isConnected || !win) return;
    if (['class', 'style:margin', 'style:margin-left', 'style:margin-right', 'style:padding'].some((a) => readAttr(c, a))) return;
    // The box right around it: in a column it has a place of its own.
    const box = el.parentElement?.closest('[data-mah-box], td') as HTMLElement | null;
    if (!box?.hasAttribute('data-mah-box')) return;
    const look = win.getComputedStyle(box);
    if (px(look.paddingLeft) >= LEAST) return;
    const edge = box.getBoundingClientRect().left;
    const inside = (e: Element) => e.getBoundingClientRect().left - edge;
    if (inside(el) >= LEAST) return;
    const others = Array.from(box.querySelectorAll<HTMLElement>(THINGS)).filter((e) => e.offsetWidth && !e.contains(el) && !el.contains(e) && !list.some((k) => k.getEl?.()?.contains(e)));
    if (!others.length) return;
    const space = Math.round(Math.min(...others.map((e) => (e.tagName === 'TABLE' ? inside(e.querySelector(THINGS) || e) : inside(e)))));
    if (space < LEAST || space > MOST) return;
    // As the text next to it: its class.
    const beside = (c.parent()?.components().models || []).find((k: Component) => {
      const e = k !== c && k.get('mahTag') === c.get('mahTag') && readAttr(k, 'class') ? (k.getEl?.() as HTMLElement | undefined) : undefined;
      return !!e && px(win.getComputedStyle(e).marginLeft) >= LEAST;
    });
    if (beside) return setAttrs(c, { class: readAttr(beside, 'class') || '' });
    // Nothing below it in the box: as far from the bottom as from the sides.
    const bottom = Math.max(px(win.getComputedStyle(el).marginBottom), px(look.paddingBottom) ? 0 : space);
    setAttrs(c, { 'style:margin': `0 ${space}px ${bottom}px` });
  });
}

/** A band without an edge: its first heading keeps its space from what is above. */
const isPlainBand = (c: Component) => c.get('type') === T.box && isOuter(c) && !paints(c);

/** The block above, past the lines of a condition: `null` when there is none. */
function above(c: Component): Component | null {
  const list = (c.parent()?.components().models || []) as Component[];
  let skip = false;
  for (let i = c.index() - 1; i >= 0; i--) {
    const k = list[i];
    if (k.get('type') === T.comment || k.get('type') === 'textnode') continue;
    if (k.get('type') === T.directive) {
      // From the else branch: what is above the whole condition.
      const kind = directiveKind(String(k.get('mahValue') || ''));
      skip = kind === 'else' || kind === 'elseif' ? true : kind === 'if' ? false : skip;
      continue;
    }
    if (!skip) return k;
  }
  return null;
}

/**
 * The space above a new text in a box or column: none for a heading that is
 * the first thing in it (the box has its own), some under a row of columns,
 * which has none itself.
 */
export function firstAndNext(list: Component[]): void {
  const texts = list.filter((c) => c.get('type') === T.text && [T.box, T.col].includes(c.parent()?.get('type') as any) && !isPlainBand(c.parent()!));
  if (!texts.length) return;
  drawNow();
  texts.forEach((c) => {
    const el = c.getEl?.() as HTMLElement | undefined;
    const win = el?.ownerDocument.defaultView;
    if (!el?.isConnected || !win || ['style:margin', 'style:margin-top', 'style:padding'].some((a) => readAttr(c, a))) return;
    const top = px(win.getComputedStyle(el).marginTop);
    const before = above(c);
    if (!before && top) setAttrs(c, { 'style:margin-top': '0' });
    else if (before?.get('type') === T.row && !top) setAttrs(c, { 'style:margin-top': `${px(readAttr(before, 'gap') || '') || 16}px` });
  });
}
