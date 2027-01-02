/**
 * What a person sees in a drawn email: its texts, buttons, images, coloured
 * boxes and lines, with their real place, colours, corners and type. The
 * tables and divs that only hold them are left out.
 */
import { EL_PATH_ATTR } from '../htmlTools/devtools/sourceTag';
import type { Box, Corners, Item, Paint, Run } from './types';

const num = (v: string) => parseFloat(v) || 0;
export const round = (v: number) => Math.round(v * 10) / 10;
export const width = (b: Box) => b.r - b.l;
export const height = (b: Box) => b.b - b.t;
const union = (a: Box, b: Box): Box => ({ l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) });
export const unionAll = (list: Box[]): Box => list.reduce(union);
export const holds = (a: Box, b: Box, slack = 0.6) => a.l <= b.l + slack && a.t <= b.t + slack && a.r >= b.r - slack && a.b >= b.b - slack;
const same = (a: Box, b: Box) => holds(a, b) && holds(b, a);

/* ---------- colours ---------- */

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const CLEAR: Rgba = { r: 0, g: 0, b: 0, a: 0 };
let ctx: CanvasRenderingContext2D | null | undefined;

/** A computed colour, whatever it is written in (`rgb()`, `color(srgb …)`, `oklch()`). */
export function parseColor(css: string): Rgba {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(css.trim());
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] / (m[5] ? 100 : 1) };
  if (!css || css === 'transparent') return CLEAR;
  ctx ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) return CLEAR;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return { r, g, b, a: a / 255 };
}

export function hex(c: Rgba): string {
  if (c.a === 0) return 'none';
  const h = `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  return c.a >= 0.995 ? h : `${h} ${Math.round(c.a * 100)}%`;
}

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const over = (top: Rgba, under: Rgba): Rgba => {
  const a = top.a + under.a * (1 - top.a);
  const mix = (x: number, y: number) => (a ? (x * top.a + y * under.a * (1 - top.a)) / a : 0);
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a };
};

/** WCAG contrast of two solid colours (`#RRGGBB`). */
export function contrast(a: string, b: string): number {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(h.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return Math.round(((x + 0.05) / (y + 0.05)) * 10) / 10;
}

/* ---------- reading elements ---------- */

export interface Reader {
  doc: Document;
  /** On-screen px per email px. */
  scale: number;
  css: (el: Element) => CSSStyleDeclaration;
  rect: (el: Element) => Box;
  /** A computed length of `el` in email px (an element may have a zoom of its own). */
  len: (el: Element, value: string) => number;
  lineOf: (el: Element) => number | null;
  /** Border widths as set, in email px: in a shrunk email the browser draws 2px as 1. */
  border: (el: Element, side: string) => number;
}

const zoomOf = (el: Element) => (el as Element & { currentCSSZoom?: number }).currentCSSZoom || 1;

/** `own`: nobody else looks at this document, so its zoom may be taken off for a moment to read borders as they are set. */
export function reader(doc: Document, lineOf: Reader['lineOf'], own = false): Reader {
  const win = doc.defaultView!;
  // A phone shrinks the email with one zoom, on the body or a wrapper of it: the one most of its
  // letters have. What is not drawn has none, and that is how many an email begins (its preview text).
  const zooms = new Map<number, number>();
  for (const el of Array.from(doc.body.querySelectorAll('*'))) {
    const own = Array.from(el.childNodes).reduce((n, c) => n + (c.nodeType === 3 ? letters(c.nodeValue!).length : 0), 0);
    if (own && el.getClientRects().length) zooms.set(zoomOf(el), (zooms.get(zoomOf(el)) ?? 0) + own);
  }
  const scale = [...zooms].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
  const styles = new Map<Element, CSSStyleDeclaration>();
  const set = scale === 1 || !own ? null : bordersUnzoomed(doc);
  const boxOf = (r: DOMRect): Box => ({ l: r.left / scale, t: r.top / scale, r: r.right / scale, b: r.bottom / scale });
  return {
    doc,
    scale,
    css: (el) => styles.get(el) ?? (styles.set(el, win.getComputedStyle(el)), styles.get(el)!),
    rect: (el) => boxOf(el.getBoundingClientRect()),
    len: (el, value) => (num(value) * zoomOf(el)) / scale,
    lineOf,
    border: (el, side) => set?.get(el)?.[side] ?? (num(win.getComputedStyle(el).getPropertyValue(`border-${side}-width`)) * zoomOf(el)) / scale,
  };
}

function bordersUnzoomed(doc: Document): Map<Element, Record<string, number>> {
  const win = doc.defaultView!;
  const all = Array.from(doc.body.querySelectorAll<HTMLElement>('*'));
  const zoomed = [doc.documentElement, doc.body, ...all].filter((e) => zoomOf(e) !== (e.parentElement ? zoomOf(e.parentElement) : 1));
  const was = zoomed.map((e) => [e.style.getPropertyValue('zoom'), e.style.getPropertyPriority('zoom')]);
  zoomed.forEach((e) => e.style.setProperty('zoom', '1', 'important'));
  const out = new Map<Element, Record<string, number>>();
  for (const el of all) {
    const cs = win.getComputedStyle(el);
    const w = Object.fromEntries(['top', 'right', 'bottom', 'left'].map((s) => [s, num(cs.getPropertyValue(`border-${s}-width`))]));
    if (Object.values(w).some(Boolean)) out.set(el, w);
  }
  zoomed.forEach((e, i) => (was[i][0] ? e.style.setProperty('zoom', was[i][0], was[i][1]) : e.style.removeProperty('zoom')));
  return out;
}

/** A border drawn by a cell around a coloured link. */
const RING = 6;

/** Text that puts ink on the page: not the blanks a hidden preview text is padded with. */
export const letters = (s: string) => s.replace(/\u034f/g, '').replace(/[\s\u00a0\u00ad\u061c\u200b-\u200f\u2007\u2060-\u2064\ufeff]+/g, '');
const clean = (s: string) => s.replace(/\u034f/g, '').replace(/[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g, '').replace(/\s+/g, ' ').trim();
const inline = (d: string) => d === 'inline' || d === 'contents';

const sides = (r: Reader, el: Element, name: 'padding' | 'margin' | 'border'): [number, number, number, number] => {
  const cs = r.css(el);
  return ['top', 'right', 'bottom', 'left'].map((s) => r.len(el, cs.getPropertyValue(name === 'border' ? `border-${s}-width` : `${name}-${s}`))) as [number, number, number, number];
};
export const paddingOf = (r: Reader, el: Element) => sides(r, el, 'padding');
export const marginOf = (r: Reader, el: Element) => sides(r, el, 'margin');
export const bordersOf = (r: Reader, el: Element) => sides(r, el, 'border');

/** Where an element's content goes: inside its border and padding. */
export function contentBox(r: Reader, el: Element): Box {
  const [b, w, p] = [r.rect(el), bordersOf(r, el), paddingOf(r, el)];
  return { l: b.l + w[3] + p[3], t: b.t + w[0] + p[0], r: b.r - w[1] - p[1], b: b.b - w[2] - p[2] };
}

function borderText(r: Reader, el: Element): { text: string; color: string } {
  const cs = r.css(el);
  const w = bordersOf(r, el);
  const each = ['top', 'right', 'bottom', 'left'].map((s, i) => {
    const color = hex(parseColor(cs.getPropertyValue(`border-${s}-color`)));
    return w[i] > 0 && color !== 'none' ? `${round(r.border(el, s))} ${cs.getPropertyValue(`border-${s}-style`)} ${color}` : '';
  });
  const color = (each.find(Boolean) || '').split(' ').slice(2).join(' ');
  if (each.every((e) => e === each[0])) return { text: each[0], color };
  return { text: each.map((e, i) => e && `${['top', 'right', 'bottom', 'left'][i]} ${e}`).filter(Boolean).join(', '), color };
}

function radiusOf(r: Reader, el: Element): Corners {
  const cs = r.css(el);
  const b = r.rect(el);
  const [w, h] = [width(b), height(b)];
  const set = ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => {
    const [x] = cs.getPropertyValue(`border-${c}-radius`).split(' ');
    return x.endsWith('%') ? (num(x) / 100) * Math.min(w, h) : r.len(el, x);
  }) as Corners;
  // Too large for the box: the browser shrinks them all alike.
  const f = Math.min(1, w / (set[0] + set[1] || 1), w / (set[2] + set[3] || 1), h / (set[0] + set[3] || 1), h / (set[1] + set[2] || 1));
  return set.map((v) => round(v * f)) as Corners;
}

/** `8`, or `8 8 0 0` from the top left on. */
export const cornersText = (c: Corners | number[]) => (c.every((v) => v === c[0]) ? String(c[0]) : c.join(' '));

/** `<td> line 31` */
export const tagName = (r: Pick<Reader, 'lineOf'>, el: Element) => {
  const line = r.lineOf(el);
  return `<${el.tagName.toLowerCase()}>${line ? ` line ${line}` : ''}`;
};

/* ---------- the page ---------- */

interface Raw extends Omit<Item, 'n' | 'parent'> {
  order: number;
}

/** Text nobody sees: a box that is too small cuts it off. */
export interface Cut {
  text: string;
  by: Element;
}

export function readItems(r: Reader): { items: Item[]; page: Paint; height: number; cut: Cut[] } {
  const { doc, css, rect } = r;
  const body = doc.body;
  const all = Array.from(body.querySelectorAll('*')).filter((e) => !/^(style|script|title|meta|link|br|wbr|noscript|template)$/i.test(e.tagName));
  const order = new Map<Element, number>(all.map((e, i) => [e, i]));
  const viewWidth = doc.documentElement.clientWidth / r.scale;
  // The email's own height: its window may be taller.
  const docHeight = Math.max(rect(body).b, ...all.map((e) => rect(e).b));

  /** What of a box is in sight, once everything around it that clips has clipped it. */
  const seen = new Map<Element, boolean>();
  const shown = (el: Element): boolean => {
    const known = seen.get(el);
    if (known !== undefined) return known;
    const cs = css(el);
    let ok = cs.display !== 'none' && num(cs.opacity) > 0.02;
    if (ok && el !== body && el.parentElement) ok = el.parentElement === doc.documentElement || roomy(el.parentElement);
    seen.set(el, ok);
    return ok;
  };
  // Something in a hidden element can be visible again.
  const visible = (el: Element) => css(el).visibility === 'visible' && shown(el);
  /** `shown`, and it leaves room for what is in it. */
  const roomy = (el: Element): boolean => {
    if (!shown(el)) return false;
    if (!/hidden|clip|auto|scroll/.test(css(el).overflow) || el === body) return true;
    const b = rect(el);
    return width(b) > 1.5 && height(b) > 1.5;
  };
  /** What the boxes around it leave of what is in `el`, and the one that cuts most. */
  interface Hole extends Box {
    by: Element;
  }
  const holes = new Map<Element, Hole | null>();
  const holeOf = (el: Element | null): Hole | null => {
    if (!el || el === body || el === doc.documentElement) return null;
    const known = holes.get(el);
    if (known !== undefined) return known;
    let hole = holeOf(el.parentElement);
    const cs = css(el);
    const [x, y] = [cs.overflowX, cs.overflowY].map((v) => /hidden|clip/.test(v));
    if ((x || y) && !inline(cs.display)) {
      const [b, w] = [rect(el), bordersOf(r, el)];
      const own: Hole = { l: x ? b.l + w[3] : -Infinity, t: y ? b.t + w[0] : -Infinity, r: x ? b.r - w[1] : Infinity, b: y ? b.b - w[2] : Infinity, by: el };
      const within = hole && holds(own, hole);
      hole = within ? hole : hole ? { l: Math.max(own.l, hole.l), t: Math.max(own.t, hole.t), r: Math.min(own.r, hole.r), b: Math.min(own.b, hole.b), by: el } : own;
    }
    holes.set(el, hole);
    return hole;
  };
  /** What is seen of `b`; null: nothing. A fraction of a pixel is no cut. */
  const through = (b: Box, hole: Hole | null): Box | null => {
    if (!hole || holds(hole, b)) return b;
    const q = { l: Math.max(b.l, hole.l), t: Math.max(b.t, hole.t), r: Math.min(b.r, hole.r), b: Math.min(b.b, hole.b) };
    return width(q) > 0.3 && height(q) > 0.3 ? q : null;
  };
  const cut: Cut[] = [];
  const onPage = (b: Box) => b.r > 0 && b.b > 0 && b.l < viewWidth + 400;

  const fadeOf = (el: Element) => {
    const v = parseFloat(css(el).opacity);
    return v >= 0 && v < 0.995 ? v : 1;
  };
  const fades = new Map<Element, boolean>();
  /** Something around it is see-through. */
  const faded = (el: Element): boolean => {
    const up = el.parentElement;
    if (!up) return false;
    const known = fades.get(el);
    if (known !== undefined) return known;
    const is = fadeOf(up) < 1 || faded(up);
    fades.set(el, is);
    return is;
  };
  const ownBg = (el: Element) => parseColor(css(el).backgroundColor);
  const hasImage = (el: Element) => css(el).backgroundImage !== 'none';
  const hasBorder = (el: Element) => borderText(r, el).text !== '';
  const painted = (el: Element) => ownBg(el).a > 0 || hasImage(el) || hasBorder(el) || css(el).boxShadow !== 'none';

  /** The colour behind `el` (its own included when `own`), and the tag that paints it. */
  const behind = (el: Element | null, own: boolean, on: Rgba = CLEAR): Paint => {
    let all = on;
    let from: Element | undefined;
    let image = false;
    for (let e = own ? el : el?.parentElement ?? null; e; e = e.parentElement) {
      if (all.a < 0.995) {
        const c = ownBg(e);
        if (hasImage(e)) image = true;
        if (hasImage(e) || c.a > 0) from ??= e;
        all = over(all, c);
      }
      // Opacity fades all there is so far, whatever is behind shows through it.
      const fade = fadeOf(e);
      if (fade < 1) all = { ...all, a: all.a * fade };
      else if (all.a >= 0.995 && !faded(e)) break;
    }
    return { color: hex({ ...over(all, WHITE), a: 1 }), from, ...(image ? { image } : {}) };
  };

  const keys = new Map<string, number>();
  const pathOf = (el: Element | null) => el?.closest(`[${EL_PATH_ATTR}]`)?.getAttribute(EL_PATH_ATTR) || (el ? el.tagName : '');
  const keyFor = (what: string) => {
    const nth = (keys.get(what) || 0) + 1;
    keys.set(what, nth);
    return nth === 1 ? what : `${what}#${nth}`;
  };
  const blank = (el: Element, kind: Item['kind'], box: Box): Raw => {
    const border = borderText(r, el);
    const corners = radiusOf(r, el);
    return {
      key: '',
      kind,
      name: '',
      el,
      line: r.lineOf(el),
      box,
      leading: { t: 0, b: 0 },
      fill: { color: 'none' },
      corners,
      padding: paddingOf(r, el),
      border: border.text,
      borderWidths: bordersOf(r, el),
      borderColor: border.color,
      shadow: css(el).boxShadow !== 'none',
      runs: [],
      lines: [],
      align: css(el).textAlign.replace('-webkit-', '').replace('start', 'left'),
      order: order.get(el) ?? 0,
    };
  };
  const raws: Raw[] = [];

  /* Texts first, by the block they are in: a stretch between two blocks is a text of its own. */
  interface Stretch {
    block: Element;
    nodes: Text[];
  }
  const stretches: Stretch[] = [];
  const walker = doc.createTreeWalker(body, 4);
  const blockOf = (n: Node) => {
    let e = n.parentElement!;
    while (e !== body && inline(css(e).display)) e = e.parentElement!;
    return e;
  };
  const splits = (block: Element, a: Text, b: Text): boolean => {
    const child = (n: Node): Node => {
      let c = n;
      while (c.parentNode !== block) c = c.parentNode!;
      return c;
    };
    for (let c: Node | null = child(a), end = child(b); c && c !== end; c = c.nextSibling)
      if (c !== child(a) && c.nodeType === 1 && !/^(br|wbr|img)$/i.test((c as Element).tagName) && !inline(css(c as Element).display) && css(c as Element).display !== 'none') return true;
    return false;
  };
  const last = new Map<Element, Stretch>();
  while (walker.nextNode()) {
    const n = walker.currentNode as Text;
    const el = n.parentElement!;
    if (!letters(n.nodeValue!) || /^(style|script|title|noscript|template)$/i.test(el.tagName) || !visible(el) || !roomy(el)) continue;
    const block = blockOf(n);
    const open = last.get(block);
    if (open && !splits(block, open.nodes[open.nodes.length - 1], n)) open.nodes.push(n);
    else {
      const s = { block, nodes: [n] };
      stretches.push(s);
      last.set(block, s);
    }
  }

  const range = doc.createRange();
  const boxesOf = (n: Text): Box[] => {
    range.selectNodeContents(n);
    return Array.from(range.getClientRects())
      .filter((q) => q.width > 0.3 && q.height > 0.3)
      .map((q) => ({ l: q.left / r.scale, t: q.top / r.scale, r: q.right / r.scale, b: q.bottom / r.scale }));
  };
  /** Its lines one can read: half of a line cut off is no line. */
  const linesOf = (n: Text): Box[] => {
    const hole = holeOf(n.parentElement);
    const all = boxesOf(n);
    return hole ? all.filter((b) => {
      const q = through(b, hole);
      return !!q && height(q) >= height(b) * 0.5 && (width(q) >= 8 || width(q) >= width(b) * 0.5);
    }) : all;
  };
  /** Line, and where it goes: what the element or one around it says. */
  const decorationOf = (el: Element): string => {
    const all = new Set<string>();
    for (let e: Element | null = el; e; e = e.parentElement) {
      const cs = css(e);
      cs.textDecorationLine.split(' ').forEach((d) => d && d !== 'none' && all.add(d));
      if (/^inline-|^table-cell$/.test(cs.display) || cs.cssFloat !== 'none') break;
    }
    return [...all].sort().join(' ');
  };
  const runOf = (n: Text): Run => {
    const e = n.parentElement!;
    const cs = css(e);
    const back = behind(e, true);
    return {
      text: clean(n.nodeValue!),
      size: round(r.len(e, cs.fontSize)),
      line: cs.lineHeight === 'normal' ? null : round(r.len(e, cs.lineHeight)),
      weight: Number(cs.fontWeight) || 400,
      italic: cs.fontStyle !== 'normal',
      family: cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''),
      color: behind(e, true, parseColor(cs.color)).color,
      on: back.image ? null : back.color,
      decoration: decorationOf(e),
      transform: cs.textTransform === 'none' ? '' : cs.textTransform,
      spacing: round(r.len(e, cs.letterSpacing)),
      href: e.closest('a')?.getAttribute('href') || undefined,
    };
  };

  /** The painted thing a link's words sit on, when that makes it a button: the link itself, or the cell around it. */
  const claimed = new Set<Element>();
  const shapeOf = (nodes: Text[]): { shape: Element; link: Element } | null => {
    const link = nodes[0].parentElement!.closest('a,button,[role="button"]');
    if (!link || nodes.some((n) => !link.contains(n))) return null;
    const words = letters(link.textContent || '');
    const lines = nodes.flatMap(boxesOf);
    if (!lines.length) return null;
    const ink = unionAll(lines);
    let shape: Element | null = null;
    const start = link.contains(nodes[0].parentElement) ? nodes[0].parentElement! : link;
    for (let e: Element | null = start; e && e !== body; e = e.parentElement) {
      if (!link.contains(e) && (letters(e.textContent || '') !== words || e.querySelector('img'))) break;
      const b = rect(e);
      if (height(b) > height(ink) + 72 || (width(b) > viewWidth * 0.985 && !link.contains(e))) break;
      if (!painted(e)) continue;
      // A card around a button that stands out by itself; only a ring close around it is a part of it.
      if (shape && !holds(rect(shape), b, RING)) break;
      const bg = ownBg(e);
      const stands = hasImage(e) || hasBorder(e) || (bg.a > 0 && behind(e, true).color !== behind(e, false).color);
      // A highlight behind words is not a button: a button has room around them.
      if (stands && height(b) >= height(ink) + 4 && width(b) >= width(ink) + 8) shape = !shape || !same(rect(shape), b) || !painted(shape) ? e : shape;
    }
    return shape ? { shape, link } : null;
  };

  for (const { block, nodes: all } of stretches) {
    const nodes = all.filter((n) => linesOf(n).some(onPage));
    const gone = all.filter((n) => boxesOf(n).some(onPage) && linesOf(n).length < boxesOf(n).length);
    if (gone.length) cut.push({ text: clean(gone.map((n) => n.nodeValue).join(' ')), by: holeOf(gone[0].parentElement)!.by });
    const lines = nodes.flatMap(linesOf).filter(onPage);
    if (!lines.length) continue;
    const runs: Run[] = [];
    for (const n of nodes) {
      const run = runOf(n);
      const prev = runs[runs.length - 1];
      if (prev && prev.size === run.size && prev.weight === run.weight && prev.color === run.color && prev.family === run.family && prev.italic === run.italic && prev.on === run.on && prev.line === run.line && prev.decoration === run.decoration && prev.transform === run.transform && prev.spacing === run.spacing && prev.href === run.href) prev.text = `${prev.text} ${run.text}`.trim();
      else runs.push(run);
    }
    // Hidden by its colour or size: nobody sees it.
    if (runs.every((q) => q.size < 2)) continue;
    const name = clean(nodes.map((n) => n.nodeValue).join(' '));
    const first = nodes[0].parentElement!;
    const button = shapeOf(nodes);
    if (button && !claimed.has(button.shape)) {
      const { shape, link } = button;
      claimed.add(shape);
      const it = blank(shape, 'button', rect(shape));
      // The colour may be on the link, the corners on the cell around it: what is on top counts.
      let top: Element = shape;
      for (let e: Element | null = first; e && e !== shape; e = e.parentElement) if (ownBg(e).a > 0 && holds(rect(e), it.box, 1.5)) { top = e; break; }
      it.fill = { ...behind(ownBg(top).a > 0 || hasImage(top) ? top : shape, true), from: top };
      if (ownBg(top).a === 0 && !hasImage(top)) it.fill = { color: 'none', from: shape };
      const ink = unionAll(lines);
      const half = runs[0].line === null ? 0 : (runs[0].line - height(lines[0])) / 2;
      it.padding = [ink.t - half - it.box.t, it.box.r - ink.r, it.box.b - ink.b - half, ink.l - it.box.l].map((v) => Math.max(0, round(v))) as Item['padding'];
      it.borderWidths.forEach((w, i) => (it.padding[i] = Math.max(0, round(it.padding[i] - w))));
      // Letters sit a fraction off the middle of their line: where the block's own lines are is exact.
      const own = contentBox(r, block);
      const high = new Set(lines.map((l) => Math.round(l.t))).size * (runs[0].line ?? 0);
      if (shape.contains(block) && high && Math.abs(height(own) - high) <= 1) {
        it.padding[0] = Math.max(0, round(own.t - it.box.t - it.borderWidths[0]));
        it.padding[2] = Math.max(0, round(it.box.b - own.b - it.borderWidths[2]));
      }
      for (const [x, y] of [[0, 2], [1, 3]]) if (Math.abs(it.padding[x] - it.padding[y]) <= 1.6) it.padding[x] = it.padding[y] = round((it.padding[x] + it.padding[y]) / 2);
      it.key = keyFor(`t:${pathOf(first)}`);
      it.name = name;
      it.runs = runs;
      it.lines = lines;
      it.href = link.getAttribute('href') || undefined;
      corners(it);
      raws.push(it);
      continue;
    }
    const it = blank(block, 'text', unionAll(lines));
    const strut = css(block).lineHeight === 'normal' ? 0 : r.len(block, css(block).lineHeight);
    const half = (run: Run, line: Box) => {
      const lh = run.line === null ? 0 : Math.max(run.line, strut);
      return lh ? (lh - height(line)) / 2 : 0;
    };
    const lowest = lines.reduce((a, b) => (b.b > a.b ? b : a));
    it.leading = { t: half(runs[0], lines[0]), b: half(runs[runs.length - 1], lowest) };
    it.box = { ...it.box, t: it.box.t - it.leading.t, b: it.box.b + it.leading.b };
    // Letters sit a fraction off the middle of their line: the element's own edge is the exact one.
    const inner = contentBox(r, block);
    if (Math.abs(inner.t - it.box.t) <= 1.1) it.box.t = inner.t;
    if (Math.abs(inner.b - it.box.b) <= 1.1) it.box.b = inner.b;
    // Small words alone on a line don't stand in its middle: no line reaches out of its block by itself.
    const ink = unionAll(lines);
    if (it.box.t < inner.t && ink.t >= inner.t - 0.5) it.box.t = inner.t;
    if (it.box.b > inner.b && ink.b <= inner.b + 0.5) it.box.b = inner.b;
    it.leading = { t: it.leading.t && ink.t - it.box.t, b: it.leading.b && it.box.b - ink.b };
    const own = through(it.box, holeOf(block));
    if (own && own !== it.box) {
      it.leading = { t: Math.max(0, it.leading.t - (own.t - it.box.t)), b: Math.max(0, it.leading.b - (it.box.b - own.b)) };
      it.box = own;
    }
    it.fill = behind(first, true);
    it.corners = [0, 0, 0, 0];
    it.border = '';
    it.borderColor = '';
    it.borderWidths = [0, 0, 0, 0];
    it.shadow = false;
    it.key = keyFor(`t:${pathOf(first)}`);
    it.name = name;
    it.runs = runs;
    it.lines = lines;
    it.line = r.lineOf(first) ?? it.line;
    it.href = first.closest('a')?.getAttribute('href') || undefined;
    raws.push(it);
  }

  for (const el of all) {
    if (el.tagName !== 'IMG' || !visible(el)) continue;
    const box = through(rect(el), holeOf(el.parentElement));
    // A 1px picture holds space or counts opens.
    if (!box || width(box) <= 2 || height(box) <= 2 || !onPage(box)) continue;
    const it = blank(el, 'image', box);
    const src = el.getAttribute('data-email-client-missing') || el.getAttribute('src') || '';
    it.alt = el.getAttribute('alt');
    it.name = clean(it.alt || '') || (/^(data|blob):/.test(src) ? 'image' : src.split(/[?#]/)[0].split('/').pop() || 'image');
    it.fill = behind(el, true);
    it.key = keyFor(`i:${pathOf(el)}`);
    it.href = el.closest('a')?.getAttribute('href') || undefined;
    corners(it);
    raws.push(it);
  }

  /* What is painted: cards, bands and lines. */
  let page = behind(body, true);
  const inButton = (el: Element) => {
    for (let e: Element | null = el; e; e = e.parentElement) if (claimed.has(e)) return true;
    return false;
  };
  const boxes: Raw[] = [];
  for (const el of all) {
    if (el.tagName === 'IMG' || inline(css(el).display) || !visible(el) || !painted(el) || inButton(el)) continue;
    const box = through(rect(el), holeOf(el.parentElement));
    if (!box || width(box) < 1 || height(box) < 0.4 || !onPage(box)) continue;
    const under = behind(el, false).color;
    const bg = ownBg(el);
    const own = bg.a > 0 ? behind(el, true).color : 'none';
    const it = blank(el, 'box', box);
    if (!it.border && !it.shadow && !hasImage(el) && own === under) continue;
    it.fill = own === 'none' ? { color: 'none', from: el, ...(hasImage(el) ? { image: true } : {}) } : { color: own, from: el, ...(hasImage(el) ? { image: true } : {}) };
    // The page's own colour, on a wrapper around everything.
    if (!it.border && width(box) >= viewWidth * 0.98 && height(box) >= docHeight * 0.94) {
      page = { ...it.fill };
      continue;
    }
    const thin = height(box) <= 6 && width(box) > 16;
    if (thin && !letters(el.textContent || '')) it.kind = 'line';
    corners(it);
    // The same box twice (a table and its only cell): one thing, with what shows of both.
    const outer = boxes.find((o) => same(o.box, box) && o.el.contains(el));
    if (outer) {
      if (own !== 'none') outer.fill = it.fill;
      else if (it.fill.image) outer.fill = { ...outer.fill, image: true };
      if (!outer.border && it.border) Object.assign(outer, { border: it.border, borderWidths: it.borderWidths, borderColor: it.borderColor });
      outer.padding = outer.padding.map((v, i) => v + it.padding[i]) as Item['padding'];
      if (outer.corners.every((c) => c === 0) && !outer.hiddenCorners) Object.assign(outer, { corners: it.corners, hiddenCorners: it.hiddenCorners });
      outer.shadow ||= it.shadow;
      continue;
    }
    it.key = keyFor(`b:${pathOf(el)}`);
    boxes.push(it);
  }
  raws.push(...boxes);

  /** Corners that are set but can't be seen. */
  function corners(it: Raw) {
    const set = it.corners;
    if (set.every((c) => c < 0.5)) {
      // Rounded by a wrapper of the same size that clips it.
      for (let e = it.el.parentElement; e && e !== body; e = e.parentElement) {
        if (!same(rect(e), it.box)) break;
        const theirs = radiusOf(r, e);
        if (theirs.every((c) => c < 0.5)) continue;
        if (/hidden|clip/.test(css(e).overflow)) it.corners = theirs;
        else it.hiddenCorners = { set: theirs, why: `they are on ${tagName(r, e)}, and the square ${tagName(r, it.el)} in it is what is painted` };
        return;
      }
      return;
    }
    const hide = (why: string, shown: Corners = [0, 0, 0, 0]) => {
      it.hiddenCorners = { set, why };
      it.corners = shown;
    };
    if (it.kind === 'image') return;
    // The table's own setting decides, whatever its cells inherit from a rule for "td".
    const table = /^(td|th|table)$/i.test(it.el.tagName) && it.border ? it.el.closest('table') : null;
    if (table && css(table).borderCollapse === 'collapse') return hide(`${tagName(r, table)} has border-collapse: collapse, which keeps the border square`);
    if (/hidden|clip/.test(css(it.el).overflow)) return;
    const b = it.box;
    const at = [[b.l, b.t], [b.r, b.t], [b.r, b.b], [b.l, b.b]];
    const shown = [...set] as Corners;
    let cover: Element | null = null;
    for (const e of Array.from(it.el.querySelectorAll('*'))) {
      if (!visible(e) || (e.tagName !== 'IMG' && ownBg(e).a < 0.5 && !hasImage(e)) || inline(css(e).display)) continue;
      const q = rect(e);
      const theirs = radiusOf(r, e);
      at.forEach(([x, y], i) => {
        // Closer to the corner than its curve leaves room for.
        const reach = Math.max(1.2, set[i] * 0.2);
        const [cx, cy] = [[q.l, q.t], [q.r, q.t], [q.r, q.b], [q.l, q.b]][i];
        if (set[i] < 1 || Math.abs(cx - x) > reach || Math.abs(cy - y) > reach || theirs[i] >= set[i] * 0.6) return;
        if (!clipped(e, it.el)) {
          shown[i] = theirs[i];
          cover ??= e;
        }
      });
    }
    if (cover) hide(`a square ${tagName(r, cover)} inside covers them`, shown);
  }
  function clipped(el: Element, until: Element): boolean {
    for (let e = el.parentElement; e && e !== until; e = e.parentElement) if (/hidden|clip/.test(css(e).overflow) && radiusOf(r, e).some((c) => c > 0)) return true;
    return false;
  }

  // As the code reads: a box before what is in it.
  raws.sort((a, b) => a.order - b.order || (a.kind === 'box' ? -1 : 0));
  const items: Item[] = raws.map(({ order: _order, ...it }) => ({ ...it, n: 0, parent: null }));
  const holders = new Map<Element, Item>(items.filter((i) => i.kind === 'box').map((i) => [i.el, i]));
  for (const it of items) {
    let best: Item | null = null;
    for (let e: Element | null = it.kind === 'text' ? it.el : it.el.parentElement; e; e = e.parentElement) {
      const h = holders.get(e);
      if (h && (!best || width(h.box) * height(h.box) < width(best.box) * height(best.box))) best = h;
    }
    it.parent = best;
    it.lane = laneOf(r, it);
  }
  return { items, page, height: docHeight, cut };
}

/** What is in each element, itself included, in the order of `items`. */
export function insides(items: Item[]): Map<Element, Item[]> {
  const out = new Map<Element, Item[]>();
  for (const i of items) for (let e: Element | null = i.el; e; e = e.parentElement) (out.get(e) ?? out.set(e, []).get(e)!).push(i);
  return out;
}

/** From side to side of the cell or block it stands in; only its own width where something may stand beside it. */
function laneOf(r: Reader, it: Item): { l: number; r: number } {
  let e = it.el;
  const wide = (x: Element) => width(r.rect(x));
  const aside = (x: Element) => r.css(x).cssFloat !== 'none' || r.css(x).display === 'inline-table';
  if (r.css(e).display === 'table-cell') {
    // The only cell of its row, as a button often is: what the table stands in.
    const table = e.closest('table');
    if (!table || wide(table) - wide(e) > 4) return r.rect(e);
    e = table;
  }
  if (aside(e) || (it.kind === 'box' && r.css(e).display === 'inline-block')) return r.rect(e);
  let up = e.parentElement;
  while (up && up !== r.doc.body && inline(r.css(up).display)) up = up.parentElement;
  return up ? contentBox(r, up) : it.box;
}
