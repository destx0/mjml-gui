/**
 * Draws the X-ray in the preview's slot, over the email: outlines, distances
 * with their numbers, corners, and the labels at its right with a line to
 * what each is about (without room for them, each under its thing). Pointing at a thing (or its label) brings it and its
 * distances forward and says what they are made of.
 */
import { round, width, height } from '../../../xray/facts';
import type { Box, Item, PartKind } from '../../../xray/types';
import type { XrayLayer } from '../types';
import { type Line, linesOf, settle } from './label';
import type { Band, Measured } from './measure';

const C = 'mhw-xr';
/** Between the email and its labels, for the lines. */
const LEAD = 20;
const CHIP_H = 13;

export interface Drawing {
  /** A point in the email's frame; outside it: at nothing. */
  pointAt: (x: number, y: number) => void;
  remove: () => void;
}
export interface DrawOptions {
  measured: Measured;
  frame: HTMLIFrameElement;
  slot: HTMLElement;
  layers: readonly XrayLayer[];
  /** Labels at the email's right; else each comes up when its thing is pointed at. */
  beside: boolean;
  reveal: (el: Element) => void;
}

const KIND: Record<PartKind, 'padding' | 'margin' | 'gap'> = { padding: 'padding', margin: 'margin', border: 'gap', spacer: 'gap', space: 'gap', item: 'gap', unknown: 'gap' };
const WORD: Record<PartKind, string> = { padding: 'padding', margin: 'margin', border: 'border', spacer: 'spacer', space: 'free', item: 'in between', unknown: 'other' };

export function draw({ measured, frame, slot, layers, beside, reveal }: DrawOptions): Drawing {
  const { items, bands, edges, sides } = measured;
  const root = document.createElement('div');
  root.className = C;
  const add = (cls: string, to: HTMLElement = root, tag = 'div') => {
    const el = document.createElement(tag);
    el.className = cls;
    to.append(el);
    return el;
  };
  const place = (el: HTMLElement, l: number, t: number, w: number, h: number) => Object.assign(el.style, { left: `${l}px`, top: `${t}px`, width: `${w}px`, height: `${h}px` });

  slot.append(root);
  // Over the drawn email, wherever the slot has put it.
  const seen = frame.getBoundingClientRect();
  const host = (root.offsetParent ?? slot).getBoundingClientRect();
  Object.assign(root.style, { left: `${seen.left - host.left}px`, top: `${seen.top - host.top}px`, width: `${seen.width}px`, height: `${seen.height}px` });
  const zoom = frame.offsetWidth ? seen.width / frame.offsetWidth : 1;
  /** Screen px per email px. */
  const k = zoom * measured.scale;

  const about = new Map<Item, HTMLElement[]>();
  const link = (el: HTMLElement, of: Item[]) => of.forEach((it) => about.set(it, [...(about.get(it) ?? []), el]));

  /* ---------- outlines and corners ---------- */
  for (const it of items) {
    const { box: b, corners } = it;
    const el = add(`${C}-box`);
    place(el, b.l * k, b.t * k, width(b) * k, height(b) * k);
    link(el, [it]);
    if (!layers.includes('corners') || it.kind === 'text') continue;
    corners.forEach((c, i) => {
      if (c <= 0) return;
      const r = Math.max(4, c * k);
      const arc = add(`${C}-arc is-${['tl', 'tr', 'br', 'bl'][i]}`, el);
      arc.style.width = arc.style.height = `${r}px`;
      arc.style.setProperty('--r', `${r}px`);
    });
  }

  /* ---------- distances ---------- */
  const taken: Box[] = [];
  const meets = (a: Box, all: Box[]) => all.some((b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t);
  /** The letters themselves, without the air over and under them. */
  const words = items.flatMap((it) => it.lines.map((b): Box => ({ l: b.l * k, r: b.r * k, t: (b.t + height(b) * 0.2) * k, b: (b.b - height(b) * 0.2) * k })));
  const chip = (d: Band) => {
    const y = d.axis === 'y';
    const [from, to] = [d.from * k, d.to * k];
    const text = String(round(d.px));
    const w = text.length * 6.2 + 7;
    const [along, over] = y ? [CHIP_H, w] : [w, CHIP_H];
    // A narrow band inside a thing: the number stands at its outer edge, off the words.
    let at = (from + to) / 2;
    if (d.side && to - from < along) at = d.side === 'top' || d.side === 'left' ? to - along / 2 : from + along / 2;
    const free = Math.max(0, (d.hi - d.lo) * k - over);
    // In the band where no words are; else right beside it; else over words, but never over another number.
    const first = d.lo * k + ((d.hi - d.lo) * k - free) / 2;
    const places = [...[0.5, 0.25, 0.75, 0, 1].map((f) => first + free * f), d.hi * k + over / 2 + 2, d.lo * k - over / 2 - 2];
    const end = y ? seen.width : seen.height;
    let best: Box | null = null;
    let spare: Box | null = null;
    for (const [i, c] of places.entries()) {
      if (i > 4 && (c - over / 2 < 0 || c + over / 2 > end)) continue;
      const b = y ? { l: c - w / 2, r: c + w / 2, t: at - CHIP_H / 2, b: at + CHIP_H / 2 } : { l: at - w / 2, r: at + w / 2, t: c - CHIP_H / 2, b: c + CHIP_H / 2 };
      spare ??= b;
      if (meets(b, taken)) continue;
      if (!meets(b, words)) {
        best = b;
        break;
      }
      if (spare === null || meets(spare, taken)) spare = b;
    }
    best ??= spare;
    if (!d.edge?.quiet) taken.push(best!);
    const most = d.parts.reduce<Band['parts'][number] | null>((a, p) => (a && a.px >= p.px ? a : p), null);
    const el = add(`${C}-num is-${d.edge ? `edge${d.edge.quiet ? ' is-quiet' : ''}` : KIND[most?.kind ?? 'unknown']}`);
    Object.assign(el.style, { left: `${(best!.l + best!.r) / 2}px`, top: `${(best!.t + best!.b) / 2}px` });
    el.textContent = text;
    // The colour says padding or margin; anything else is said when it is pointed at.
    const made = d.parts.length > 1 ? ` = ${d.parts.map((p) => `${round(p.px)} ${WORD[p.kind]}`).join(' + ')}` : KIND[most?.kind ?? 'unknown'] === 'gap' ? ` ${WORD[most?.kind ?? 'unknown']}` : '';
    if (made) add(`${C}-made`, el, 'span').textContent = made;
    link(el, d.of);
    return (best!.t + best!.b) / 2;
  };
  if (layers.includes('distances')) {
    for (const d of bands) {
      const y = d.axis === 'y';
      const el = add(`${C}-band`);
      const [lo, hi] = [Math.min(d.lo, d.hi), Math.max(d.lo, d.hi, d.lo + 2)];
      for (const p of d.parts) {
        const part = add(`${C}-part is-${KIND[p.kind]}`, el);
        y ? place(part, lo * k, p.from * k, (hi - lo) * k, (p.to - p.from) * k) : place(part, p.from * k, lo * k, (p.to - p.from) * k, (hi - lo) * k);
      }
      link(el, d.of);
    }
    // The same padding on two sides of a button needs one number.
    const twin = (d: Band) => d.of.length === 1 && (d.side === 'bottom' || d.side === 'right') && bands.some((o) => o !== d && o.of.length === 1 && o.of[0] === d.of[0] && o.axis === d.axis && o.px === d.px);
    bands.filter((d) => !twin(d)).forEach(chip);
  }

  if (layers.includes('edges')) {
    for (const x of sides) place(add(`${C}-side`), x * k, 0, 0, seen.height);
    for (const d of edges) {
      // The line runs through its number.
      const y = chip(d);
      const el = add(`${C}-edge${d.edge!.quiet ? ' is-quiet' : ''}`);
      place(el, d.from * k, y - 4, (d.to - d.from) * k, 9);
      link(el, d.of);
    }
  }

  /* ---------- labels ---------- */
  const groups: Array<{ text: string; items: Item[]; lines: Line[] }> = [];
  const order = items.slice().sort((a, b) => a.box.t - b.box.t || a.box.l - b.box.l);
  for (const it of order) {
    const lines = linesOf(it, layers);
    if (!lines.length) continue;
    const text = lines.map((l) => l.map((p) => p.text).join(' ')).join('\n');
    const last = groups[groups.length - 1];
    // Alike and one after another: one label for them.
    if (beside && last?.text === text) last.items.push(it);
    else groups.push({ text, items: [it], lines });
  }
  const fill = (el: HTMLElement, lines: Line[]) => {
    for (const line of lines) {
      const row = add('', el, 'span');
      for (const p of line) {
        const word = add(p.dim ? 'is-dim' : '', row, 'span');
        if (p.color) add('', word, 'i').style.background = p.color.split(' ')[0];
        word.append(p.text);
      }
    }
  };
  if (!beside) {
    for (const { items: [it], lines } of groups) {
      const el = add(`${C}-label is-card`);
      fill(el, lines);
      // Under it, clear of the number of the distance there.
      el.style.left = `${Math.max(0, Math.min(it.box.l * k, seen.width - 168))}px`;
      el.style.top = `${it.box.b * k + CHIP_H + 3}px`;
      link(el, [it]);
    }
  } else if (groups.length) {
    const els = groups.map((g) => {
      const el = add(`${C}-label`, root, 'button') as HTMLButtonElement;
      el.type = 'button';
      el.tabIndex = -1;
      el.title = 'Click to see it in the code';
      el.style.left = `${seen.width + LEAD}px`;
      fill(el, g.lines);
      if (g.items.length > 1) add('is-dim', el.firstElementChild as HTMLElement, 'span').textContent = `×${g.items.length}`;
      el.onpointerenter = () => point(g.items);
      el.onpointerleave = () => point([]);
      el.onclick = () => reveal(g.items[0].el);
      link(el, g.items);
      return el;
    });
    const heights = els.map((el) => el.offsetHeight);
    const tops = settle(groups.map((g) => g.items[0].box.t * k), heights, 4);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', `${C}-leads`);
    root.prepend(svg);
    groups.forEach((g, i) => {
      els[i].style.top = `${tops[i]}px`;
      const y2 = tops[i] + Math.min(9, heights[i] / 2);
      for (const it of g.items) {
        const y1 = (it.box.t + Math.min(height(it.box) / 2, 9 / k)) * k;
        const line = document.createElementNS(NS, 'path');
        line.setAttribute('d', `M${it.box.r * k} ${y1}H${seen.width + 4}L${seen.width + LEAD - 4} ${y2}H${seen.width + LEAD}`);
        svg.append(line);
        link(line as unknown as HTMLElement, [it]);
      }
    });
    // Labels past the email's end: the page scrolls as far as they go.
    const end = (tops[tops.length - 1] ?? 0) + (heights[heights.length - 1] ?? 0);
    if (end > seen.height) root.style.height = `${end}px`;
  }

  /* ---------- pointing ---------- */
  let now: Item[] = [];
  const point = (next: Item[]) => {
    if (next.length === now.length && next.every((it, i) => it === now[i])) return;
    now.forEach((it) => about.get(it)?.forEach((el) => el.classList.remove('is-on')));
    now = next;
    now.forEach((it) => about.get(it)?.forEach((el) => el.classList.add('is-on')));
    root.classList.toggle('is-pointing', now.length > 0);
  };

  return {
    pointAt: (px, py) => {
      const [x, y] = [px / measured.scale, py / measured.scale];
      let hit: Item | null = null;
      if (px >= 0 && py >= 0)
        for (const it of items) {
          const b = it.box;
          if (x >= b.l && x <= b.r && y >= b.t && y <= b.b && (!hit || width(b) * height(b) < width(hit.box) * height(hit.box))) hit = it;
        }
      point(hit ? [hit] : []);
    },
    remove: () => root.remove(),
  };
}
