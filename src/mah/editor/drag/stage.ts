/**
 * The canvas while something is dragged: where its blocks are, blocks sliding
 * to their new places, the lifted copy under the pointer, and the frame and
 * label around what a drop gives.
 */
import type { Component, Editor } from 'grapesjs';
import { Choice } from './combine';
import { kids, kindOf, typeOf } from './kinds';
import type { Point, Rect } from './spots';
import { T, includeSlotsOf } from '../convert';

const CSS = `
.mah-drag { position: fixed; inset: 0; pointer-events: none; z-index: 6; overflow: hidden; font: 500 12px/1.3 var(--mj-font-ui, system-ui, sans-serif); }
.mah-drag-frame {
  position: absolute; border-radius: var(--ds-r-ctl, 6px); box-shadow: 0 0 0 2px var(--mj-accent, #a7c080);
  background: color-mix(in srgb, var(--mj-accent, #a7c080) 12%, transparent); transition: left .16s, top .16s, width .16s, height .16s; transition-timing-function: cubic-bezier(.2, 0, 0, 1);
}
.mah-drag-frame[data-instant] { transition: none; }
.mah-drag-label {
  position: absolute; display: flex; align-items: center; gap: 2px; padding: 3px; border-radius: var(--ds-r-pop, 8px); white-space: nowrap;
  background: var(--mj-bg-3, #343f44); color: var(--mj-fg-2, #9da9a0); box-shadow: var(--ds-pop-shadow, 0 6px 20px rgb(0 0 0 / 0.3));
}
.mah-drag-label > span, .mah-drag-label > button { padding: 3px 8px; border-radius: var(--ds-r-ctl, 5px); border: 0; background: none; color: inherit; font: inherit; }
.mah-drag-label > [aria-current] { background: var(--mj-accent, #a7c080); color: var(--mj-accent-fg, #1e2326); font-weight: 600; }
.mah-drag-label kbd { margin: 0 4px 0 6px; padding: 1px 5px; border-radius: var(--ds-r-in, 4px); font: inherit; font-size: 11px; box-shadow: 0 0 0 1px currentColor; opacity: .55; }
.mah-drag-label[data-live] { pointer-events: auto; animation: mah-drag-in .16s cubic-bezier(.2, 0, 0, 1); }
.mah-drag-label > button { cursor: pointer; }
.mah-drag-label > button:hover:not([aria-current]) { background: color-mix(in srgb, currentColor 14%, transparent); }
.mah-drag-label > button:focus-visible { outline: 2px solid var(--mj-accent, #a7c080); outline-offset: 1px; }
.mah-drag-label > i { width: 1px; height: 14px; margin: 0 4px; background: currentColor; opacity: .25; }
.mah-adjust { gap: 10px; padding: 5px 8px 5px 10px; }
.mah-adjust > span { padding: 0; color: var(--mj-fg-3, #859289); }
.mah-adjust > label { display: flex; align-items: center; gap: 6px; }
.mah-adjust > label > span { cursor: ew-resize; user-select: none; touch-action: none; color: var(--mj-fg, #d3c6aa); }
.mah-adjust .mjf-input { width: 84px; }
.mah-drag-chip {
  position: absolute; z-index: 1; left: 0; top: 0; display: flex; align-items: center; gap: 6px; padding: 5px 10px 5px 8px; border-radius: var(--ds-r-pop, 8px); will-change: transform;
  background: var(--mj-bg-2, #2e383c); color: var(--mj-fg, #d3c6aa); box-shadow: var(--ds-pop-shadow, 0 10px 28px rgb(0 0 0 / 0.35));
}
.mah-drag-chip[data-code] { padding: 3px 8px; border-radius: var(--ds-r-ctl, 6px); background: #24544b; color: #eef6f3; font: 500 12px/18px var(--mj-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-variant-ligatures: none; animation: mah-drag-pick .14s ease-out; }
@keyframes mah-drag-pick { from { opacity: 0; } }
.mah-drag-chip svg { width: 18px; height: 18px; }
body[data-mah-dragging] { cursor: grabbing !important; user-select: none; }
body[data-mah-dragging] :is(.mah-ov, .mjci-clip, .gjs-tools, #gjs-tools) { visibility: hidden !important; }
@keyframes mah-drag-in { from { opacity: 0; transform: translateY(-4px); } }
@media (prefers-reduced-motion: reduce) { .mah-drag-frame { transition: none; } .mah-drag-label[data-live] { animation: none; } }
`;

/** Pictures are at most this big while they're dragged, whatever their size in the email. */
const SMALL = { width: 160, height: 120 };
const SMALL_ATTR = 'data-mah-small';
const ROOM_ATTR = 'data-mah-room';

const MS = 160;
const EASE = 'cubic-bezier(.2, 0, 0, 1)';
const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const elOf = (c: Component): HTMLElement | undefined => c.getEl?.() as HTMLElement | undefined;

/** The layer over the app everything is drawn on. */
function layer(): HTMLElement {
  if (!document.head.querySelector('style[data-mah-drag]')) {
    const style = document.createElement('style');
    style.setAttribute('data-mah-drag', '');
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const el = document.createElement('div');
  el.className = 'mah-drag';
  document.body.appendChild(el);
  return el;
}

/** The frame's box on screen, its zoom, and the part of it that shows. */
export function frameBox(editor: Editor) {
  const frame = editor.Canvas?.getFrameEl?.();
  const canvas = editor.Canvas?.getElement?.() as HTMLElement | undefined;
  if (!frame?.isConnected || !canvas) return undefined;
  const fr = frame.getBoundingClientRect();
  const cr = canvas.getBoundingClientRect();
  return {
    left: fr.left,
    top: fr.top,
    scale: frame.offsetWidth ? fr.width / frame.offsetWidth : 1,
    clip: { left: Math.max(fr.left, cr.left), top: Math.max(fr.top, cr.top), right: Math.min(fr.right, cr.right), bottom: Math.min(fr.bottom, cr.bottom) },
  };
}
export type FrameBox = NonNullable<ReturnType<typeof frameBox>>;

/** Which choices a drop has, on a small bar (`onPick`: as buttons). */
export function choiceBar(choices: Pick<Choice, 'label'>[], pick: number, onPick?: (i: number) => void): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'mah-drag-label';
  choices.forEach((c, i) => {
    const b = document.createElement(onPick ? 'button' : 'span');
    if (onPick) {
      (b as HTMLButtonElement).type = 'button';
      b.addEventListener('click', () => onPick(i));
    }
    b.textContent = c.label;
    i === pick && b.setAttribute('aria-current', 'true');
    bar.appendChild(b);
  });
  return bar;
}

export class Stage {
  private el = layer();
  private frame?: HTMLElement;
  private label?: HTMLElement;
  private ghost?: { el: HTMLElement; doc: Document };
  private chip?: HTMLElement;
  private rects = new Map<Component, Rect>();
  private sliding = new Set<Animation>();
  private rooms = new Map<Component, number>();

  constructor(private editor: Editor) {}

  get win(): Window | undefined {
    return this.editor.Canvas?.getWindow?.();
  }
  get doc(): Document | undefined {
    return this.editor.Canvas?.getDocument?.() || undefined;
  }

  /** A point on the email's page, from one in the app's window. */
  toPage(p: Point): Point | undefined {
    const box = frameBox(this.editor);
    const { win } = this;
    if (!box || !win) return undefined;
    return { x: (p.x - box.left) / box.scale + win.scrollX, y: (p.y - box.top) / box.scale + win.scrollY };
  }
  /** A place on the email's page, in the app's window. */
  toApp(r: Rect): Rect | undefined {
    const box = frameBox(this.editor);
    const { win } = this;
    if (!box || !win) return undefined;
    return { left: box.left + (r.left - win.scrollX) * box.scale, top: box.top + (r.top - win.scrollY) * box.scale, width: r.width * box.scale, height: r.height * box.scale };
  }

  /** The part of the email that shows, in the app's window. */
  clip() {
    return frameBox(this.editor)?.clip;
  }

  /* ---------- where everything is ---------- */

  rectOf = (c: Component) => this.rects.get(c);

  private box(el: HTMLElement): Rect {
    const r = el.getBoundingClientRect();
    const { win } = this;
    return { left: r.left + (win?.scrollX || 0), top: r.top + (win?.scrollY || 0), width: r.width, height: r.height };
  }

  /** Measure what's on screen (a screenful around it too, for scrolling). */
  measure(): void {
    const { win } = this;
    this.rects.clear();
    const root = this.editor.getWrapper();
    const rootEl = root && elOf(root);
    if (!root || !rootEl || !win) return;
    const from = win.scrollY - win.innerHeight / 2;
    const to = win.scrollY + win.innerHeight * 1.5;
    const visit = (c: Component) => {
      const el = elOf(c);
      if (!el?.isConnected || el.nodeType !== 1) return;
      const r = this.box(el);
      this.rects.set(c, r);
      if (r.top > to || r.top + r.height < from) return;
      const type = typeOf(c);
      if (type === T.text || type === T.btn || type === T.prim) return;
      (kindOf(c) === 'use' ? includeSlotsOf(c) : kids(c)).forEach(visit);
    };
    visit(root);
  }

  /** Room for content in a block, as it was when first asked (or drawn). */
  widthOf = (c: Component): number => {
    let width = this.rooms.get(c);
    if (width === undefined) {
      const el = elOf(c);
      const style = el?.isConnected ? this.win?.getComputedStyle(el) : undefined;
      width = el && style ? el.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) : 0;
      if (width > 0) this.rooms.set(c, width);
    }
    return width;
  };
  /** Before anything moves. */
  learnRooms(holds: (c: Component) => boolean): void {
    this.rects.forEach((_r, c) => holds(c) && this.widthOf(c));
  }

  /* ---------- pictures, small ---------- */

  private small?: HTMLStyleElement;

  /** Show these pictures small. Not in the email: only on the canvas, until `fullSize`. */
  shrink(images: Component[]): void {
    this.fullSize();
    const { doc } = this;
    if (!doc) return;
    const rules: string[] = [];
    images.forEach((c) => {
      const el = elOf(c) as HTMLImageElement | undefined;
      if (el?.tagName !== 'IMG' || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      const [w, h] = ['width', 'height'].map((a) => parseFloat(el.getAttribute(a) || '') || 0);
      const width = r.width || w || SMALL.width;
      // One that just came isn't loaded yet: its height is what its attributes say.
      const ratio = w && h ? h / w : el.naturalWidth ? el.naturalHeight / el.naturalWidth : r.width && r.height ? r.height / r.width : 2 / 3;
      const by = Math.min(1, SMALL.width / width, SMALL.height / (width * ratio));
      el.setAttribute(SMALL_ATTR, String(rules.length));
      rules.push(`img[${SMALL_ATTR}="${rules.length}"] { width: ${Math.round(width * by)}px !important; height: ${Math.round(width * ratio * by)}px !important; min-width: 0 !important; min-height: 0 !important; }`);
    });
    if (!rules.length) return;
    this.small = doc.createElement('style');
    this.small.textContent = rules.join('\n');
    doc.head.appendChild(this.small);
  }
  /** An empty branch keeps the room of what was taken out of it: the email under it stays where it is. */
  keepRoom(line: Component, height: number): void {
    const el = elOf(line);
    if (!el || height < 12) return;
    el.setAttribute(ROOM_ATTR, '');
    el.style.setProperty('--mah-room', `${height}px`);
    // The space above the next block was part of that room.
    const end = el.nextElementSibling as HTMLElement | null;
    const next = end?.nextElementSibling;
    if (!end) return;
    end.setAttribute(ROOM_ATTR, '');
    end.style.minHeight = '0';
    end.style.marginBottom = `-${(next && this.win && parseFloat(this.win.getComputedStyle(next).marginTop)) || 0}px`;
  }
  fullSize(): void {
    this.doc?.querySelectorAll<HTMLElement>(`[${ROOM_ATTR}]`).forEach((el) => {
      el.removeAttribute(ROOM_ATTR);
      ['--mah-room', 'min-height', 'margin-bottom'].forEach((name) => el.style.removeProperty(name));
      el.getAttribute('style') || el.removeAttribute('style');
    });
    this.small?.remove();
    this.small = undefined;
    this.doc?.querySelectorAll(`[${SMALL_ATTR}]`).forEach((el) => el.removeAttribute(SMALL_ATTR));
  }

  /* ---------- moving aside ---------- */

  /** `draw` changes the email; every block slides from where it is to where it then is. */
  slide(draw: () => void, ms = MS): void {
    const seen = new Map<Component, Rect>();
    if (this.sliding.size) this.rects.forEach((_r, c) => elOf(c)?.isConnected && seen.set(c, this.box(elOf(c)!)));
    else this.rects.forEach((r, c) => seen.set(c, r));
    this.settle();
    draw();
    this.measure();
    if (still() || !ms) return;
    const shift = new Map<Component, Point>();
    this.rects.forEach((now, c) => {
      const was = seen.get(c);
      const parent = c.parent();
      const outer = (parent && shift.get(parent)) || { x: 0, y: 0 };
      if (!was) return void shift.set(c, outer);
      const own = { x: was.left - now.left, y: was.top - now.top };
      shift.set(c, own);
      const [x, y] = [own.x - outer.x, own.y - outer.y];
      const el = elOf(c);
      if ((Math.abs(x) < 1 && Math.abs(y) < 1) || !el?.animate) return;
      const move = el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: ms, easing: EASE });
      this.sliding.add(move);
      move.onfinish = move.oncancel = () => this.sliding.delete(move);
    });
  }

  /** Everything at its place now. */
  settle(): void {
    this.sliding.forEach((m) => m.cancel());
    this.sliding.clear();
  }

  /* ---------- what a drop gives ---------- */

  private shown: Component[] = [];

  /** Around what a drop gives, on the email's page. */
  frameRect(): Rect | undefined {
    const rects = this.shown.map((c) => this.rects.get(c)).filter(Boolean) as Rect[];
    if (!rects.length) return undefined;
    const left = Math.min(...rects.map((r) => r.left));
    const top = Math.min(...rects.map((r) => r.top));
    return { left, top, width: Math.max(...rects.map((r) => r.left + r.width)) - left, height: Math.max(...rects.map((r) => r.top + r.height)) - top };
  }

  show(list: Component[], label: HTMLElement | undefined): void {
    this.shown = list;
    this.label !== label && this.label?.remove();
    this.label = undefined;
    const all = this.frameRect();
    if (!all) return this.hide();
    const at = this.toApp(all);
    if (!at) return;
    if (!this.frame) {
      this.frame = document.createElement('div');
      this.frame.className = 'mah-drag-frame';
      this.frame.setAttribute('data-instant', '');
      this.el.appendChild(this.frame);
      requestAnimationFrame(() => this.frame?.removeAttribute('data-instant'));
    }
    Object.assign(this.frame.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px` });
    if (label) {
      this.label = label;
      this.el.appendChild(label);
      this.placeBar(label, at);
    }
  }

  /** The canvas scrolled: the frame and label go along, at once. */
  reframe(): void {
    if (!this.frame) return;
    this.frame.setAttribute('data-instant', '');
    this.show(this.shown, this.label);
    requestAnimationFrame(() => this.frame?.removeAttribute('data-instant'));
  }

  private placeBar(bar: HTMLElement, at: Rect): void {
    const w = bar.offsetWidth;
    const h = bar.offsetHeight;
    const clip = frameBox(this.editor)?.clip;
    const top = at.top - h - 8 >= (clip?.top ?? 0) + 4 ? at.top - h - 8 : Math.min(at.top + at.height + 8, (clip?.bottom ?? innerHeight) - h - 8);
    bar.style.left = `${Math.max(8, Math.min(at.left, innerWidth - w - 8))}px`;
    bar.style.top = `${Math.max(8, top)}px`;
  }

  hide(): void {
    this.frame?.remove();
    this.label?.remove();
    this.frame = this.label = undefined;
  }

  /* ---------- under the pointer ---------- */

  /** Lift a copy of the dragged blocks off the page. */
  lift(list: Component[]): void {
    const { doc, win } = this;
    const el = elOf(list[list.length - 1]);
    if (!doc || !win || !el?.isConnected) return;
    const r = el.getBoundingClientRect();
    const box = doc.createElement('div');
    // A picture is still itself when small; words have to stay readable.
    const scale = el.tagName === 'IMG' ? Math.min(1, SMALL.width / Math.max(1, r.width), SMALL.height / Math.max(1, r.height)) : Math.max(0.55, Math.min(1, 280 / Math.max(1, r.width), 170 / Math.max(1, r.height)));
    let back = 'rgb(255, 255, 255)';
    for (let p: HTMLElement | null = el; p; p = p.parentElement) {
      const { backgroundColor } = win.getComputedStyle(p);
      if (backgroundColor && !/^(transparent|rgba\(.*, 0\))$/.test(backgroundColor)) {
        back = backgroundColor;
        break;
      }
    }
    const copy = el.cloneNode(true) as HTMLElement;
    [copy, ...Array.from(copy.querySelectorAll('*'))].forEach((n) => ['id', 'draggable', 'data-gjs-type', 'contenteditable'].forEach((a) => n.removeAttribute(a)));
    copy.classList.remove('gjs-selected', 'gjs-hovered', 'gjs-freezed');
    let inner: HTMLElement = copy;
    if (/^(td|th|tr)$/i.test(copy.tagName)) {
      inner = doc.createElement('table');
      const body = inner.appendChild(doc.createElement('tbody'));
      (copy.tagName === 'TR' ? body : body.appendChild(doc.createElement('tr'))).appendChild(copy);
      inner.style.width = '100%';
    }
    const { color, font } = win.getComputedStyle(el);
    box.setAttribute('data-mah-ghost', '');
    box.style.cssText = `position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform;transform:translate(-9999px,0);`;
    const page = box.appendChild(doc.createElement('div'));
    page.style.cssText = `width:${r.width}px;max-height:${170 / scale}px;overflow:hidden;box-sizing:border-box;background:${back};border-radius:${8 / scale}px;opacity:.94;box-shadow:0 ${10 / scale}px ${30 / scale}px rgba(0,0,0,.28),0 0 0 ${1 / scale}px rgba(0,0,0,.08);transform:scale(${scale});transform-origin:0 0;`;
    page.style.color = color;
    page.style.font = font;
    page.appendChild(inner);
    copy.style.margin = '0';
    if (list.length > 1) {
      const count = box.appendChild(doc.createElement('div'));
      count.textContent = String(list.length);
      count.style.cssText = `position:absolute;left:${r.width * scale - 10}px;top:-10px;min-width:20px;height:20px;padding:0 6px;box-sizing:border-box;border-radius:var(--ds-r-pop, 10px);background:#a7c080;color:#1e2326;font:600 12px/20px system-ui,sans-serif;text-align:center;`;
    }
    doc.body.appendChild(box);
    this.ghost = { el: box, doc };
  }

  /** A new element: its icon and name go along. */
  liftNew(name: string, icon = ''): void {
    this.chip = document.createElement('div');
    this.chip.className = 'mah-drag-chip';
    this.chip.innerHTML = /^<svg[^>]*mj-block-icon/.test(icon) ? icon : '';
    this.chip.appendChild(document.createElement('span')).textContent = name;
    this.el.appendChild(this.chip);
  }

  /** A condition: its code. */
  liftCode(code: string): void {
    this.chip = document.createElement('div');
    this.chip.className = 'mah-drag-chip';
    this.chip.dataset.code = '';
    this.chip.textContent = code.length > 48 ? `${code.slice(0, 47)}…` : code;
    this.el.appendChild(this.chip);
  }

  /** `p`: in the app's window. */
  follow(p: Point): void {
    if (this.chip) this.chip.style.transform = `translate(${p.x + 14}px, ${p.y + 14}px)`;
    if (this.ghost) {
      const box = frameBox(this.editor);
      if (box) this.ghost.el.style.transform = `translate(${(p.x - box.left) / box.scale + 14}px, ${(p.y - box.top + (this.chip ? 30 : 0)) / box.scale + 14}px)`;
    }
  }

  clear(): void {
    this.hide();
    this.ghost?.el.remove();
    this.chip?.remove();
    this.ghost = this.chip = undefined;
  }

  destroy(): void {
    this.clear();
    this.fullSize();
    this.el.remove();
  }
}

/** The bar that stays after a drop: at the bottom of the canvas, not over the block one goes to next. */
export function floatingBar(editor: Editor, bar: HTMLElement): () => void {
  const host = layer();
  bar.setAttribute('data-live', '');
  host.appendChild(bar);
  const place = () => {
    const clip = frameBox(editor)?.clip;
    if (!clip) return;
    bar.style.left = `${Math.max(8, Math.min((clip.left + clip.right - bar.offsetWidth) / 2, innerWidth - bar.offsetWidth - 8))}px`;
    bar.style.top = `${clip.bottom - bar.offsetHeight - 12}px`;
  };
  place();
  window.addEventListener('resize', place);
  return () => {
    window.removeEventListener('resize', place);
    host.remove();
  };
}
