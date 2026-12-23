/**
 * Width grips on the sides of Studio's preview, as in Chrome's device mode
 * and the home editor's canvas: drag either edge (or focus it and use the
 * arrow keys) between 320 and 1920px and the emulated client's frame narrows
 * or widens live, its `@media` rules switching as they would. While you drag,
 * the email's breakpoints show as guides (lit while they apply) and the edge
 * snaps to them and to the client's own width (Shift: 10px steps). Nothing
 * floats over the email: the width and the @media that apply show in the
 * status bar. Double-click a grip to go back to the client's own width.
 * Wider than the pane, the frame is scaled down to fit (at fitted zoom): a
 * drag measures from where it started, at the scale it started with, so the
 * width follows the pointer instead of running away as the scale changes.
 */
import type { CssIndex } from '../codeEditor/cssClasses';

export interface Breakpoint {
  /** `max`: applies at this width and narrower; `min`: at this width and wider. */
  kind: 'max' | 'min';
  px: number;
}

export const RULER_MIN = 320;
export const RULER_MAX = 1920;

/** The width conditions of the email's `@media` rules, each once, narrowest first. */
export function breakpointsOf(index: CssIndex): Breakpoint[] {
  const seen = new Map<string, Breakpoint>();
  const RE = /\((max|min)-(?:device-)?width\s*:\s*(\d+(?:\.\d+)?)(px|em|rem)\s*\)/gi;
  for (const r of index.rules) {
    for (const m of r.media) {
      let x: RegExpExecArray | null;
      RE.lastIndex = 0;
      while ((x = RE.exec(m))) {
        const px = Math.round(Number(x[2]) * (x[3].toLowerCase() === 'px' ? 1 : 16));
        const kind = x[1].toLowerCase() as 'max' | 'min';
        seen.set(`${kind}${px}`, { kind, px });
      }
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.px - b.px || (a.kind === 'max' ? -1 : 1));
}

export const applies = (b: Breakpoint, width: number) => (b.kind === 'max' ? width <= b.px : width >= b.px);

export interface WidthGripsState {
  width: number;
  clientWidth: number;
  breakpoints: Breakpoint[];
}

export interface WidthGripsOptions {
  cls: string;
  /** The frame's box on screen (null: nothing to resize) and its scale (screen px per email px). */
  frame: () => { rect: DOMRect; scale: number } | null;
  /** The area the grips may sit in (the preview's visible part). */
  area: () => DOMRect;
  state: () => WidthGripsState;
  onInput: (width: number) => void;
  onReset: () => void;
}

export interface WidthGrips {
  el: HTMLElement;
  /** Places the grips on the frame's edges again (after a redraw, a scroll or a resize). */
  paint: () => void;
  setShown: (on: boolean) => void;
}

/** Screen px within which the edge snaps to a breakpoint or the client's width. */
const SNAP = 6;

export function createWidthGrips(opts: WidthGripsOptions): WidthGrips {
  const c = `${opts.cls}-wg`;
  const el = document.createElement('div');
  el.className = c;
  const mk = (cls: string, tag = 'div') => {
    const d = document.createElement(tag);
    d.className = cls;
    return d;
  };
  const guides = mk(`${c}-guides`);
  const grip = (side: 'left' | 'right') => {
    const g = mk(`${c}-grip is-${side}`);
    g.tabIndex = 0;
    g.setAttribute('role', 'slider');
    g.setAttribute('aria-label', 'Preview width');
    g.setAttribute('aria-valuemin', String(RULER_MIN));
    g.setAttribute('aria-valuemax', String(RULER_MAX));
    g.title = 'Drag to try the email narrower or wider (Shift: 10px steps); double-click: the client’s own width';
    return g;
  };
  const left = grip('left');
  const right = grip('right');
  el.append(guides, left, right);

  let shown = true;
  let dragging = false;

  const clamp = (w: number) => Math.min(RULER_MAX, Math.max(RULER_MIN, Math.round(w)));
  const bpLabel = (b: Breakpoint) => `${b.kind === 'max' ? '≤' : '≥'}${b.px}`;

  /** The guides: where the frame's edges would be at each breakpoint and at the client's width. */
  const paintGuides = (f: { rect: DOMRect; scale: number }, a: DOMRect, st: WidthGripsState) => {
    guides.replaceChildren();
    if (!dragging) return;
    const cx = f.rect.left + f.rect.width / 2;
    const add = (px: number, cls: string, label: string, on: boolean) => {
      const half = (px * f.scale) / 2;
      for (const x of [cx - half, cx + half]) {
        if (x < a.left || x > a.right) continue;
        const g = mk(`${c}-guide ${cls}${on ? ' is-on' : ''}`);
        g.style.left = `${x - a.left}px`;
        if (x > cx) {
          const l = mk(`${c}-guide-label`, 'span');
          l.textContent = label;
          g.append(l);
        }
        guides.append(g);
      }
    };
    add(st.clientWidth, 'is-client', `${st.clientWidth} · client`, st.width === st.clientWidth);
    for (const b of st.breakpoints) add(b.px, 'is-bp', bpLabel(b), applies(b, st.width));
  };

  const paint = () => {
    const f = shown ? opts.frame() : null;
    el.hidden = !f;
    if (!f) return;
    const a = opts.area();
    const st = opts.state();
    Object.assign(el.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
    // Each grip just outside its edge, as tall as the frame is on screen.
    const top = Math.max(0, f.rect.top - a.top);
    const bottom = Math.min(a.height, f.rect.bottom - a.top);
    const h = Math.max(0, bottom - top);
    left.style.left = `${f.rect.left - a.left - 18}px`;
    right.style.left = `${f.rect.right - a.left}px`;
    for (const g of [left, right]) {
      g.style.top = `${top}px`;
      g.style.height = `${h}px`;
      g.setAttribute('aria-valuenow', String(st.width));
      g.setAttribute('aria-valuetext', `${st.width} pixels`);
    }
    el.classList.toggle('is-custom', st.width !== st.clientWidth);
    el.classList.toggle('is-dragging', dragging);
    paintGuides(f, a, st);
  };

  /** Where the current drag started: pointer x, width, scale and which edge (+1 right, -1 left). */
  let drag: { x: number; width: number; scale: number; dir: 1 | -1 } | null = null;

  /** The width that moves the dragged edge with the pointer (the frame stays centred). */
  const widthAt = (clientX: number, shift: boolean) => {
    if (!drag) return null;
    const st = opts.state();
    const scale = drag.scale || 1;
    let w = drag.width + (2 * (clientX - drag.x) * drag.dir) / scale;
    if (shift) return clamp(Math.round(w / 10) * 10);
    // Close to a breakpoint or the client's width: on it.
    let best = SNAP / scale;
    for (const px of [st.clientWidth, ...st.breakpoints.map((b) => b.px)]) {
      if (Math.abs(px - w) <= best) {
        best = Math.abs(px - w);
        w = px;
      }
    }
    return clamp(w);
  };

  for (const g of [left, right]) {
    g.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      g.setPointerCapture?.(e.pointerId);
      g.focus({ preventScroll: true });
      const f = opts.frame();
      if (!f) return;
      drag = { x: e.clientX, width: opts.state().width, scale: f.scale, dir: g === right ? 1 : -1 };
      dragging = true;
      // No tooltip over the drag.
      const tip = g.title;
      g.title = '';
      g.classList.add('is-active');
      document.documentElement.classList.add('mhw-wg-dragging');
      paint();
      const move = (ev: PointerEvent) => {
        const w = widthAt(ev.clientX, ev.shiftKey);
        if (w !== null) opts.onInput(w);
        paint();
      };
      const up = () => {
        dragging = false;
        drag = null;
        g.title = tip;
        g.classList.remove('is-active');
        document.documentElement.classList.remove('mhw-wg-dragging');
        g.removeEventListener('pointermove', move);
        g.removeEventListener('pointerup', up);
        g.removeEventListener('pointercancel', up);
        paint();
      };
      g.addEventListener('pointermove', move);
      g.addEventListener('pointerup', up);
      g.addEventListener('pointercancel', up);
    });
    g.addEventListener('dblclick', () => opts.onReset());
    g.addEventListener('keydown', (e) => {
      const st = opts.state();
      const step = e.shiftKey ? 10 : 1;
      // The right grip widens with →, the left one with ←.
      const out = g === right ? 1 : -1;
      const to =
        e.key === 'ArrowRight' ? st.width + step * out : e.key === 'ArrowLeft' ? st.width - step * out : e.key === 'Home' ? RULER_MIN : e.key === 'End' ? RULER_MAX : null;
      if (to === null) return;
      e.preventDefault();
      opts.onInput(clamp(to));
      paint();
    });
  }

  return {
    el,
    paint,
    setShown(on) {
      shown = on;
      paint();
    },
  };
}
