/**
 * `<box gap="16px">`: the space between the blocks in it, and the only space
 * there: what the stylesheet says about their margins doesn't count. A larger
 * margin written on a block itself (`style`) stands, as the larger of two
 * neighbours always does.
 *
 * It is a margin like any other, so Word gets it the way it gets those (see
 * `gaps.ts`). It goes above each block but the first. Before the first one
 * that is always there (no condition, no `hide-on`) it goes under each
 * instead: whichever are shown, nothing is left over at the edges. Where no
 * block is always there, the email says itself whether one was drawn
 * (`$mahGap1`), and the space is a line of its own where that isn't certain.
 */
import { MahAttr, MahNode, el, getAttr, hasAttr, INLINE_TAGS, isBlankText, isElement, setAttr } from './ast';
import { Decl, longhands, parseDecls, printStyle, setStyle } from './css';
import { directiveKind } from './editor/directives';
import { marginHolder } from './gaps';
import { MARK } from './marks';
import { marginBox } from './post';

const px = (v: string | undefined) => Number(/^\s*(\d+(?:\.\d+)?)px\s*$/.exec(v ?? '')?.[1] ?? 0);

/** A block's own style without the vertical margins the gap takes the place of. */
export function gapStyle(style: string, gap: number): { rest: Decl[]; top?: string; bottom?: string } {
  const list = parseDecls(style);
  if (!list.some((d) => /^margin(-|$)/.test(d.prop))) return { rest: list };
  const sides = longhands(list.filter((d) => /^margin(-|$)/.test(d.prop)));
  const last = (side: string) => sides.filter((d) => d.prop === `margin-${side}`).pop();
  const across = [last('right'), last('left')].filter((d): d is Decl => !!d);
  const larger = (side: string) => (px(last(side)?.value) > gap ? last(side)!.value : undefined);
  return { rest: [...list.filter((d) => !/^margin(-|$)/.test(d.prop)), ...across], top: larger('top'), bottom: larger('bottom') };
}

interface Item {
  nodes: MahNode[];
  /** Not always there: in a condition or a loop, or hidden on a device. */
  maybe: boolean;
  /** Something may be above it. */
  below: boolean;
  /** Something is above it, whatever the data. */
  sure: boolean;
  /** Hidden on a device (`hide-on`). */
  hides: boolean;
}

/** `id`: a number no other box has. */
export function withGap(children: MahNode[], gap: number, id: number, lower: (nodes: MahNode[]) => MahNode[]): MahNode[] {
  const order: (Item | MahNode)[] = [];
  const items: Item[] = [];
  /** Text and inline elements on one line: one block. */
  let line: MahNode[] = [];
  let above = false;
  let sure = false;
  const open: { before: boolean; any: boolean; sure: boolean; all: boolean; other: boolean }[] = [];
  const push = (nodes: MahNode[], hides: boolean) => {
    const item = { nodes, maybe: open.length > 0 || hides, below: above, sure, hides };
    above = true;
    sure ||= !hides;
    items.push(item);
    order.push(item);
  };
  const flush = () => {
    while (line.length && isBlankText(line[line.length - 1])) line.pop();
    const [start] = line;
    if (start?.type === 'text') line[0] = { ...start, value: start.value.trimStart() };
    if (line.length) push([el('div', [], lower(line))], false);
    line = [];
  };
  for (const n of children) {
    if (n.type === 'comment') {
      const kept = lower([n]);
      if (kept.length) {
        flush();
        order.push(...kept);
      }
      continue;
    }
    if (n.type === 'text' || (isElement(n) && INLINE_TAGS.has(n.name) && n.name !== 'img' && !hasAttr(n, 'hide-on'))) {
      if (line.length || !isBlankText(n)) line.push(n);
      continue;
    }
    flush();
    if (!isElement(n)) {
      order.push(n);
      if (n.type !== 'directive') continue;
      const kind = directiveKind(n.value);
      const top = open[open.length - 1];
      if (kind === 'if' || kind === 'foreach') {
        // In a loop the one before may be above.
        if (kind === 'foreach') above = true;
        open.push({ before: above, any: false, sure, all: kind === 'if', other: false });
      } else if ((kind === 'else' || kind === 'elseif') && top) {
        top.any ||= above;
        top.all &&= sure;
        top.other ||= kind === 'else';
        above = top.before;
        sure = top.sure;
      } else if (kind === 'end' && top) {
        above ||= top.any || top.before;
        sure = top.sure || (top.other && top.all && sure);
        open.pop();
      }
      continue;
    }
    const hides = hasAttr(n, 'hide-on');
    // (A picture's space hides with it.)
    const isHide = (a: MahAttr) => /^hide-(on|at)$/.test(a.name);
    const nodes = lower([hides && INLINE_TAGS.has(n.name) ? el('div', n.attrs.filter(isHide), [{ ...n, attrs: n.attrs.filter((a) => !isHide(a)) }]) : n]);
    if (nodes.some(isElement)) push(nodes, hides);
    else order.push(...nodes);
  }
  flush();

  const first = items.findIndex((i) => !i.maybe);
  if (first < 0 && items.some((i) => i.below && !i.sure) && !items.some((i) => i.hides)) {
    const flag = `mahGap${id}`;
    const line = (value: string): MahNode => ({ type: 'directive', value });
    const filled = new Map(
      items.map((item) => {
        space(item, gap, item.sure ? gap : 0, 0);
        if (item.sure) return [item, item.nodes];
        const room = el('div', [{ name: 'style', value: `height:${gap}px;font-size:${gap}px;line-height:${gap}px;mso-line-height-rule:exactly` }], [{ type: 'text', value: '&nbsp;' }]);
        return [item, [...(item.below ? [line(`#if($${flag})`), room, line('#end')] : []), ...item.nodes, line(`#set($${flag} = true)`)]];
      }),
    );
    return [line(`#set($${flag} = false)`), ...order.flatMap((x) => ('nodes' in x ? filled.get(x)! : [x]))];
  }
  items.forEach((item, k) => {
    const top = first < 0 ? item.below : k > first;
    space(item, gap, top ? gap : 0, k < first ? gap : 0);
  });
  return order.flatMap((x) => ('nodes' in x ? x.nodes : [x]));
}

/** The margins of one block, where the compiler reads them for that kind. */
function space(item: Item, gap: number, top: number, bottom: number): void {
  let target = item.nodes.find(isElement)!;
  let at = marginHolder(target);
  // A picture (two of them, with one for dark mode): in a block of its own.
  if (!at || item.nodes.filter(isElement).length > 1) {
    target = el('div', [], item.nodes);
    item.nodes = [target];
    at = marginHolder(target)!;
  }
  // Word drops a table's margins: as for a row, they become padding around it.
  if (target.name === 'table' && ![MARK.box, MARK.btn, MARK.spacedRow].some((m) => hasAttr(target, m))) target.attrs.push({ name: MARK.spacedRow, value: null });
  const own = gapStyle(getAttr(at.holder, 'style') || '', gap);
  const value = (larger: string | undefined, px: number) => larger ?? (px ? `${px}px` : '0');
  const margins = (['top', 'bottom'] as const).map((side) => ({ prop: `margin-${side}`, value: value(own[side], side === 'top' ? top : bottom), important: false }));
  setAttr(at.holder, 'style', printStyle([...own.rest, ...margins]));
  at.holder.attrs.push({ name: MARK.gap, value: null });
}

/** Once the stylesheet's margins are inline too: one `margin` for the blocks a gap placed, where all four sides are known. */
export function tidyGaps(nodes: MahNode[]): void {
  for (const n of nodes) {
    if (!isElement(n)) continue;
    tidyGaps(n.children);
    if (!hasAttr(n, MARK.gap)) continue;
    const list = parseDecls(getAttr(n, 'style') || '');
    const sides = marginBox(list);
    if (list.some((d) => d.important && d.prop.startsWith('margin')) || sides.some((v) => v === undefined)) continue;
    const [t, r, b, l] = sides;
    const value = r !== l ? `${t} ${r} ${b} ${l}` : t !== b ? `${t} ${r} ${b}` : t !== r ? `${t} ${r}` : t!;
    setStyle(n, [...list.filter((d) => !/^margin(-|$)/.test(d.prop)), { prop: 'margin', value, important: false }]);
  }
}
