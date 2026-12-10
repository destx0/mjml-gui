/**
 * Figma-style canvas inspection:
 *
 * - **Box model.** The selected element's padding (teal, hatched) and margin
 *   (amber) are drawn where MJML actually renders them, each band labelled
 *   with its size. Small pills on the inner padding edges drag that side's
 *   padding on the current tier (Shift snaps to 4px, Alt mirrors the
 *   opposite side; one undo step per drag).
 * - **Alt distances.** Holding Alt (Option) measures from the selection to
 *   the hovered element — or to its container — with red guides and labels.
 *
 * The overlay lives in the editor document, clipped to the visible frame,
 * and never takes pointer events except on the padding pills.
 */
import type { Component, Editor } from 'grapesjs';
import { boxShorthand, parseBoxValue } from '../inspector/fields';
import { createBinding } from '../inspector/binding';
import type { Binding } from '../inspector/binding';
import { getOverrides } from '../responsive';
import { openCanvasInlineEdit } from './canvasInlineEdit';

const CLS = 'mjci';
export const SPACING_KEY = 'mjml-show-spacing';
export const ALT_MEASURE_CLASS = 'mjml-alt-measure';
export const evSpacingGuides = 'mjml:spacing-guides';
const BODY_TYPES = ['wrapper', 'mjml', 'mj-body'];
const SNAP = 4;
/** Minimum on-screen size (px) of an element before it gets padding pills. */
const HANDLE_MIN = 24;
/** Minimum on-screen band thickness (px) for an inline value label. */
const LABEL_MIN = 10;

export type Side = 'top' | 'right' | 'bottom' | 'left';
export const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
export type Spacing = Record<Side, number>;

export interface Rect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface MeasureSegment {
  side: Side;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Distance in px (rounded). */
  value: number;
}

/** Dashed extension guide from a far element's edge to a measuring line. */
export interface MeasureGuide {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Measurements {
  mode: 'nested' | 'apart' | 'overlap';
  segments: MeasureSegment[];
  guides: MeasureGuide[];
}

export const toRect = (r: { top: number; left: number; width: number; height: number }): Rect => ({
  top: r.top,
  left: r.left,
  width: r.width,
  height: r.height,
  right: r.left + r.width,
  bottom: r.top + r.height,
});

/** `outer` fully contains `inner` (edges may touch). */
export const containsRect = (outer: Rect, inner: Rect) =>
  outer.left <= inner.left && outer.top <= inner.top && outer.right >= inner.right && outer.bottom >= inner.bottom;

/**
 * Distances between the selection and a target, Figma style (pure).
 *
 * - Nested (either way): inner box edges → outer box edges, on the inner
 *   box's midlines.
 * - Apart: facing edge → facing edge, through the middle of the shared
 *   span; with no shared span the line runs through the selection's centre
 *   and a dashed guide extends the target's edge to it.
 * - Overlapping: the offsets between matching edges.
 */
export function computeMeasurements(sel: Rect, target: Rect): Measurements {
  const segments: MeasureSegment[] = [];
  const guides: MeasureGuide[] = [];
  const add = (side: Side, x1: number, y1: number, x2: number, y2: number) => {
    const value = Math.round(Math.abs(x2 - x1) + Math.abs(y2 - y1));
    if (value <= 0) return false;
    segments.push({ side, x1, y1, x2, y2, value });
    return true;
  };

  const selIn = containsRect(target, sel);
  if (selIn || containsRect(sel, target)) {
    const inner = selIn ? sel : target;
    const outer = selIn ? target : sel;
    const cx = (inner.left + inner.right) / 2;
    const cy = (inner.top + inner.bottom) / 2;
    add('top', cx, outer.top, cx, inner.top);
    add('right', inner.right, cy, outer.right, cy);
    add('bottom', cx, inner.bottom, cx, outer.bottom);
    add('left', outer.left, cy, inner.left, cy);
    return { mode: 'nested', segments, guides };
  }

  const ox1 = Math.max(sel.left, target.left);
  const ox2 = Math.min(sel.right, target.right);
  const oy1 = Math.max(sel.top, target.top);
  const oy2 = Math.min(sel.bottom, target.bottom);
  const hOverlap = ox2 - ox1;
  const vOverlap = oy2 - oy1;

  if (hOverlap > 0 && vOverlap > 0) {
    const cx = (ox1 + ox2) / 2;
    const cy = (oy1 + oy2) / 2;
    add('top', cx, Math.min(sel.top, target.top), cx, Math.max(sel.top, target.top));
    add('bottom', cx, Math.min(sel.bottom, target.bottom), cx, Math.max(sel.bottom, target.bottom));
    add('left', Math.min(sel.left, target.left), cy, Math.max(sel.left, target.left), cy);
    add('right', Math.min(sel.right, target.right), cy, Math.max(sel.right, target.right), cy);
    return { mode: 'overlap', segments, guides };
  }

  const scx = (sel.left + sel.right) / 2;
  const scy = (sel.top + sel.bottom) / 2;

  // Vertically apart.
  if (target.bottom <= sel.top || target.top >= sel.bottom) {
    const above = target.bottom <= sel.top;
    const y1 = above ? target.bottom : sel.bottom;
    const y2 = above ? sel.top : target.top;
    const shared = hOverlap > 0;
    const x = shared ? (ox1 + ox2) / 2 : scx;
    if (add(above ? 'top' : 'bottom', x, y1, x, y2) && !shared) {
      const ty = above ? target.bottom : target.top;
      const tx = target.right <= x ? target.right : target.left;
      guides.push({ x1: tx, y1: ty, x2: x, y2: ty });
    }
  }
  // Horizontally apart.
  if (target.right <= sel.left || target.left >= sel.right) {
    const before = target.right <= sel.left;
    const x1 = before ? target.right : sel.right;
    const x2 = before ? sel.left : target.left;
    const shared = vOverlap > 0;
    const y = shared ? (oy1 + oy2) / 2 : scy;
    if (add(before ? 'left' : 'right', x1, y, x2, y) && !shared) {
      const tx = before ? target.right : target.left;
      const ty = target.bottom <= y ? target.bottom : target.top;
      guides.push({ x1: tx, y1: ty, x2: tx, y2: y });
    }
  }
  return { mode: 'apart', segments, guides };
}

// ---------------------------------------------------------------------------
// Box model of MJML-rendered components
// ---------------------------------------------------------------------------

const ZERO: Spacing = { top: 0, right: 0, bottom: 0, left: 0 };
const px = (value: string) => parseFloat(value) || 0;
const total = (s: Spacing) => s.top + s.right + s.bottom + s.left;

/** Computed padding / margin / border widths of an element, in px. */
export function readSpacing(el: Element | null | undefined, prop: 'padding' | 'margin' | 'border'): Spacing {
  const win = el?.ownerDocument?.defaultView;
  if (!el || !win) return { ...ZERO };
  const cs = win.getComputedStyle(el);
  const inline = (el as HTMLElement).style;
  const out = { ...ZERO };
  SIDES.forEach((side) => {
    const name = prop === 'border' ? `border-${side}-width` : `${prop}-${side}`;
    // `margin: 0 auto` centres a block: that's layout, not spacing.
    if (prop === 'margin' && /auto/.test(inline?.getPropertyValue?.(name) || '')) return;
    if (prop === 'border' && /none|hidden/.test(cs.getPropertyValue(`border-${side}-style`) || '')) return;
    out[side] = Math.max(0, px(cs.getPropertyValue(name)));
  });
  return out;
}

const childByTag = (el: Element | null | undefined, tag: string) =>
  (el ? Array.from(el.children).find((c) => c.tagName === tag) : undefined) as HTMLElement | undefined;

/** `table > tbody > tr > td` directly under `el` (MJML's padding cell). */
const innerCell = (el: Element) => {
  const table = childByTag(el, 'TABLE');
  const rows = childByTag(table, 'TBODY') || table;
  return childByTag(childByTag(rows, 'TR'), 'TD');
};

/**
 * The rendered element carrying an MJML component's padding.
 *
 * - Content elements (`mj-text`, `mj-image`, `mj-button`…) are a `<tr>`
 *   with no padding: it sits on the row's `<td>`.
 * - `mj-section` / `mj-wrapper` / `mj-column` render a `<div>` whose
 *   padding is on the inner `table > tbody > tr > td` (or on the div).
 */
export function getSpacingTarget(cmp: Component | null | undefined): HTMLElement | null {
  const el = cmp?.getEl?.() as HTMLElement | undefined;
  if (!el || el.nodeType !== 1) return null;
  const candidates: HTMLElement[] = [el];
  if (el.tagName === 'TR') {
    const td = childByTag(el, 'TD');
    td && candidates.push(td);
  } else {
    const td = innerCell(el);
    td && candidates.push(td);
  }
  const padded = candidates.find((c) => total(readSpacing(c, 'padding')) > 0) || deepPadded(el, cmp!);
  if (padded) return padded;
  return el.tagName === 'TR' ? candidates[1] || el : el;
}

/**
 * Full-width sections nest their padding cell deeper
 * (`table > … > td > div > table > … > td`): search the component's own
 * markup, breadth first, without entering child components.
 */
function deepPadded(root: HTMLElement, cmp: Component, maxDepth = 12): HTMLElement | undefined {
  let level: Element[] = Array.from(root.children);
  for (let depth = 0; depth < maxDepth && level.length; depth++) {
    const next: Element[] = [];
    for (const node of level) {
      const view = (node as any).__gjsv;
      if (view?.model && view.model !== cmp) continue;
      if ((node.tagName === 'TD' || node.tagName === 'DIV') && total(readSpacing(node, 'padding')) > 0) return node as HTMLElement;
      next.push(...Array.from(node.children));
    }
    level = next;
  }
  return undefined;
}

export interface BoxModel {
  /** Element whose padding box is drawn. */
  el: HTMLElement;
  /** Border box of `el`, in frame (iframe viewport) px. */
  rect: Rect;
  padding: Spacing;
  margin: Spacing;
  border: Spacing;
}

/** Padding, margin and border of a component as rendered. */
export function readBoxModel(cmp: Component | null | undefined): BoxModel | null {
  const el = getSpacingTarget(cmp);
  if (!el) return null;
  const root = cmp!.getEl() as HTMLElement;
  // Margins may sit on the component root or on its own outer table.
  const margins = [el, root, childByTag(root, 'TABLE')].filter(Boolean).map((m) => readSpacing(m, 'margin'));
  const margin = { ...ZERO };
  SIDES.forEach((side) => (margin[side] = Math.max(...margins.map((m) => m[side]))));
  return {
    el,
    rect: toRect(el.getBoundingClientRect()),
    padding: readSpacing(el, 'padding'),
    margin,
    border: readSpacing(el, 'border'),
  };
}

// ---------------------------------------------------------------------------
// Shared canvas helpers (also used by the spacer handle)
// ---------------------------------------------------------------------------

export interface CanvasGeometry {
  /** Visible frame area, in editor viewport px. */
  clip: { left: number; top: number; width: number; height: number };
  /** Frame origin relative to `clip`. */
  offsetX: number;
  offsetY: number;
  zoom: number;
  /** Frame viewport size, in frame px. */
  frameWidth: number;
  frameHeight: number;
}

/** Where the frame is on screen, clipped to the canvas. Null when hidden. */
export function getCanvasGeometry(editor: Editor): CanvasGeometry | null {
  const { Canvas } = editor;
  const frameEl = Canvas.getFrameEl?.() as HTMLIFrameElement | undefined;
  const canvasEl = (Canvas.getElement?.() as HTMLElement | undefined) || frameEl?.parentElement || undefined;
  if (!frameEl || !canvasEl) return null;
  const fr = frameEl.getBoundingClientRect();
  const cv = canvasEl.getBoundingClientRect();
  const left = Math.max(fr.left, cv.left);
  const top = Math.max(fr.top, cv.top);
  const right = Math.min(fr.right, cv.right);
  const bottom = Math.min(fr.bottom, cv.bottom);
  if (right <= left || bottom <= top) return null;
  const zoom = (Canvas.getZoom?.() || 100) / 100;
  return {
    clip: { left, top, width: right - left, height: bottom - top },
    offsetX: fr.left - left,
    offsetY: fr.top - top,
    zoom,
    frameWidth: fr.width / zoom,
    frameHeight: fr.height / zoom,
  };
}

const isBody = (cmp?: Component | null) => !cmp || BODY_TYPES.includes(String(cmp.get('type')));

/** Another on-canvas gesture or mode owns the canvas right now. */
export function canvasBusy(editor: Editor, { altOk = false } = {}) {
  if (typeof document === 'undefined') return true;
  const root = document.documentElement;
  return (
    !!document.querySelector('.mjml-preview') ||
    !!editor.getModel().isEditing?.() ||
    root.classList.contains('mjml-dragging') ||
    (!altOk && root.classList.contains(ALT_MEASURE_CLASS)) ||
    document.body.classList.contains('mjih-dragging') ||
    document.body.classList.contains('mjsh-dragging') ||
    document.body.classList.contains('mjrc-dragging')
  );
}

/** The tier's own values of `attrs` (what to restore on undo), not inherited ones. */
export function ownValues(binding: Binding, attrs: string[]): Record<string, string> {
  const own = binding.isOverrideTier() ? (getOverrides(binding.cmp) as any)[binding.tier] || {} : null;
  const out: Record<string, string> = {};
  attrs.forEach((attr) => (out[attr] = own && binding.canOverride(attr) ? own[attr] ?? '' : binding.base(attr)));
  return out;
}

export const raf = (fn: () => void): number =>
  typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : (setTimeout(fn, 16) as unknown as number);
export const cancelRaf = (id: number) =>
  typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id as any);

const stylableList = (cmp: Component): string[] => {
  const stylable = cmp.get('stylable');
  return Array.isArray(stylable) ? (stylable as unknown as string[]) : [];
};
/** Component exposes a `padding` attribute the Design panel edits. */
export const hasPadding = (cmp: Component) => stylableList(cmp).some((s) => s === 'padding' || s === 'padding-top');

// ---------------------------------------------------------------------------
// Preference: spacing guides on/off (More menu)
// ---------------------------------------------------------------------------

export function isSpacingGuidesOn(): boolean {
  try {
    return globalThis.localStorage?.getItem(SPACING_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setSpacingGuides(editor: Editor, on: boolean) {
  try {
    globalThis.localStorage?.setItem(SPACING_KEY, on ? '1' : '0');
  } catch {
    // storage unavailable — applies for this session only
  }
  editor.trigger(evSpacingGuides, on);
}

// ---------------------------------------------------------------------------
// Overlay
// ---------------------------------------------------------------------------

export const CANVAS_INSPECTOR_CSS = `
.${CLS}-clip { position: fixed; pointer-events: none; overflow: hidden; z-index: 4; }
.${CLS}-clip[hidden], .${CLS}-box[hidden], .${CLS}-measure[hidden], .${CLS}-clip [hidden] { display: none; }
.${CLS}-box, .${CLS}-measure { position: absolute; inset: 0; }
.${CLS}-band { position: absolute; box-sizing: border-box; }
.${CLS}-pad {
  background-color: var(--mj-pad-fill, rgba(53,167,124,.16));
  background-image: repeating-linear-gradient(-45deg, var(--mj-pad-hatch, rgba(35,122,90,.16)) 0 1px, transparent 1px 6px);
}
.${CLS}-margin {
  background-color: var(--mj-margin-fill, rgba(223,160,0,.16));
  background-image: repeating-linear-gradient(-45deg, var(--mj-margin-hatch, rgba(143,91,0,.14)) 0 1px, transparent 1px 6px);
}
.${CLS}-content { position: absolute; box-sizing: border-box; border: 1px dashed color-mix(in srgb, var(--mj-pad, #237a5a) 55%, transparent); }
.${CLS}-label, .${CLS}-mpill {
  position: absolute; transform: translate(-50%, -50%); padding: 1px 4px; border-radius: 3px; white-space: nowrap;
  font: 600 10px/12px var(--mj-font, system-ui, sans-serif); font-variant-numeric: tabular-nums; letter-spacing: 0;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.24);
}
.${CLS}-label[data-kind="pad"] { background: var(--mj-pad, #237a5a); color: var(--mj-pad-fg, #fff); }
.${CLS}-label[data-kind="pad"][data-editable] { pointer-events: auto; cursor: text; }
.${CLS}-label[data-kind="pad"][data-editable]:hover { filter: brightness(1.12); }
.${CLS}-label[data-kind="margin"] { background: var(--mj-margin, #8f5b00); color: var(--mj-margin-fg, #fff); }
.${CLS}-handle {
  position: absolute; width: 16px; height: 5px; margin: -2.5px 0 0 -8px; box-sizing: border-box; border-radius: 999px;
  background: var(--mj-pad, #237a5a); box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.9), 0 1px 3px rgba(0, 0, 0, 0.3);
  opacity: 0.5; pointer-events: auto; touch-action: none; cursor: ns-resize; outline: none;
  transition: opacity .12s, transform .12s;
}
.${CLS}-handle[data-side="left"], .${CLS}-handle[data-side="right"] { width: 5px; height: 16px; margin: -8px 0 0 -2.5px; cursor: ew-resize; }
/* Invisible, generous hit zone. */
.${CLS}-handle::before { content: ''; position: absolute; inset: -8px -6px; }
.${CLS}-handle[data-side="left"]::before, .${CLS}-handle[data-side="right"]::before { inset: -6px -8px; }
.${CLS}-handle:hover, .${CLS}-handle.is-active { opacity: 1; transform: scale(1.15); }
.${CLS}-handle:focus-visible { opacity: 1; box-shadow: 0 0 0 2px var(--mj-accent, #2f7fae); }
.${CLS}-measure svg { position: absolute; left: 0; top: 0; overflow: visible; }
.${CLS}-mpill { background: var(--mj-measure, #c93a62); color: var(--mj-measure-fg, #fff); }
html.${ALT_MEASURE_CLASS} .${CLS}-box, html.${ALT_MEASURE_CLASS} .mjih-clip, html.${ALT_MEASURE_CLASS} .mjsh-clip { display: none; }
body.${CLS}-dragging, body.${CLS}-dragging * { user-select: none !important; }
@media (prefers-reduced-motion: reduce) {
  .${CLS}-handle { transition: none; }
  .${CLS}-handle:hover, .${CLS}-handle.is-active { transform: none; }
}
`;

const ensureCss = () => {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjml-canvas-inspector]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjml-canvas-inspector', '');
  style.textContent = CANVAS_INSPECTOR_CSS;
  document.head.appendChild(style);
};

const div = (cls: string, attrs: Record<string, string> = {}) => {
  const el = document.createElement('div');
  el.className = cls;
  Object.keys(attrs).forEach((k) => el.setAttribute(k, attrs[k]));
  return el;
};

const place = (el: HTMLElement, x: number, y: number, w?: number, h?: number) => {
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  if (w !== undefined) el.style.width = `${Math.max(0, w)}px`;
  if (h !== undefined) el.style.height = `${Math.max(0, h)}px`;
};

/** Resolve a DOM node inside the frame to its component. */
function componentOf(node: Node | null | undefined): Component | undefined {
  let cur: any = node;
  while (cur && cur.nodeType !== 9) {
    const model = cur.__gjsv?.model;
    if (model) return model as Component;
    cur = cur.parentNode;
  }
  return undefined;
}

const SIDE_NAMES: Record<Side, string> = { top: 'top', right: 'right', bottom: 'bottom', left: 'left' };

export interface CanvasInspector {
  el: HTMLElement;
  update(): void;
  /** Alt-measure mode on/off (also driven by the Alt key). */
  setMeasuring(on: boolean): void;
  isMeasuring(): boolean;
  destroy(): void;
}

export function mountCanvasInspector(editor: Editor): CanvasInspector {
  ensureCss();
  const { Canvas } = editor;
  const clip = div(`${CLS}-clip`);
  clip.hidden = true;
  const box = div(`${CLS}-box`);
  const measure = div(`${CLS}-measure`);
  measure.hidden = true;
  clip.append(box, measure);

  const bands = {} as Record<'pad' | 'margin', Record<Side, HTMLElement>>;
  const labels = {} as Record<'pad' | 'margin', Record<Side, HTMLElement>>;
  (['margin', 'pad'] as const).forEach((kind) => {
    bands[kind] = {} as Record<Side, HTMLElement>;
    labels[kind] = {} as Record<Side, HTMLElement>;
    SIDES.forEach((side) => {
      const band = div(`${CLS}-band ${CLS}-${kind}`, { 'data-side': side });
      bands[kind][side] = band;
      box.appendChild(band);
    });
  });
  const content = div(`${CLS}-content`);
  box.appendChild(content);
  (['margin', 'pad'] as const).forEach((kind) =>
    SIDES.forEach((side) => {
      const label = div(`${CLS}-label`, { 'data-kind': kind, 'data-side': side });
      labels[kind][side] = label;
      box.appendChild(label);
    }),
  );
  const handles = {} as Record<Side, HTMLElement>;
  SIDES.forEach((side) => {
    const handle = div(`${CLS}-handle`, {
      'data-side': side,
      role: 'slider',
      tabindex: '0',
      'aria-label': `Padding ${SIDE_NAMES[side]}`,
      'aria-valuemin': '0',
      title: `Padding ${SIDE_NAMES[side]} — drag to change · Shift snaps to 4px · Alt mirrors`,
    });
    handles[side] = handle;
    box.appendChild(handle);
  });
  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  const pills = div(`${CLS}-pills`);
  measure.append(svg, pills);
  document.body.appendChild(clip);

  let frame = 0;
  let destroyed = false;
  let measuring = false;
  let hoverNode: Node | null = null;
  let dragging: Side | null = null;
  let current: Component | undefined;
  let model: BoxModel | null = null;
  /** Values being written by a padding drag (shown on the labels). */
  let live: Spacing | null = null;

  const schedule = () => {
    if (!frame && !destroyed) frame = raf(render);
  };

  const selected = () => {
    const sel = editor.getSelected() as Component | undefined;
    return isBody(sel) ? undefined : sel;
  };

  // --- Box model --------------------------------------------------------------
  function renderBox(geo: CanvasGeometry, sel: Component) {
    model = readBoxModel(sel);
    if (!model || !model.rect.width || !model.rect.height) return false;
    const { rect, padding, margin, border } = model;
    // Scrolled completely out of the frame.
    if (rect.bottom <= 0 || rect.top >= geo.frameHeight) return false;
    const z = geo.zoom;
    const X = (x: number) => geo.offsetX + x * z;
    const Y = (y: number) => geo.offsetY + y * z;
    // Padding box (inside the border).
    const pb = { left: rect.left + border.left, top: rect.top + border.top, right: rect.right - border.right, bottom: rect.bottom - border.bottom };
    const cb = { left: pb.left + padding.left, top: pb.top + padding.top, right: pb.right - padding.right, bottom: pb.bottom - padding.bottom };
    const pw = pb.right - pb.left;
    const innerH = Math.max(0, cb.bottom - cb.top);
    const pad = bands.pad;
    const pl = labels.pad;
    const showHandles = hasPadding(sel) && !document.documentElement.classList.contains(ALT_MEASURE_CLASS);
    const midX = (cb.left + cb.right) / 2;
    const midY = (cb.top + cb.bottom) / 2;
    const tallEnough = rect.height * z >= HANDLE_MIN;
    const wideEnough = rect.width * z >= HANDLE_MIN;

    const sideRects: Record<Side, [number, number, number, number]> = {
      top: [pb.left, pb.top, pw, padding.top],
      bottom: [pb.left, pb.bottom - padding.bottom, pw, padding.bottom],
      left: [pb.left, cb.top, padding.left, innerH],
      right: [pb.right - padding.right, cb.top, padding.right, innerH],
    };
    SIDES.forEach((side) => {
      const [x, y, w, h] = sideRects[side];
      const on = padding[side] > 0;
      pad[side].hidden = !on;
      on && place(pad[side], X(x), Y(y), w * z, h * z);
      // Value label, centred in the band (beside the pill when the band is thin).
      const thick = padding[side] * z;
      const label = pl[side];
      const vertical = side === 'top' || side === 'bottom';
      const handleVisible = showHandles && (vertical ? tallEnough : wideEnough);
      label.hidden = !on || thick < LABEL_MIN || (vertical ? w * z : h * z) < 24;
      if (showHandles) {
        label.setAttribute('data-editable', '');
        label.title = `Padding ${SIDE_NAMES[side]} — double-click to edit`;
      } else {
        label.removeAttribute('data-editable');
        label.title = '';
      }
      if (!label.hidden) {
        label.textContent = String(Math.round(live ? live[side] : padding[side]));
        let lx = X(x + w / 2);
        let ly = Y(y + h / 2);
        if (handleVisible && thick < 26) {
          if (vertical) lx += 12 + (label.offsetWidth / 2 || 12);
          else ly += 12 + (label.offsetHeight / 2 || 7);
        }
        place(label, lx, ly);
      }
      // Drag pill on the inner (content) edge.
      const handle = handles[side];
      handle.hidden = !handleVisible;
      if (handleVisible) {
        const hx = side === 'left' ? cb.left : side === 'right' ? cb.right : midX;
        const hy = side === 'top' ? cb.top : side === 'bottom' ? cb.bottom : midY;
        place(handle, X(hx), Y(hy));
        handle.setAttribute('aria-valuenow', String(Math.round(padding[side])));
        handle.setAttribute('aria-valuetext', `${Math.round(padding[side])} px`);
        handle.classList.toggle('is-active', dragging === side);
      }
    });
    content.hidden = !total(padding);
    !content.hidden && place(content, X(cb.left), Y(cb.top), (cb.right - cb.left) * z, innerH * z);

    // Margins, outside the border box.
    const mRects: Record<Side, [number, number, number, number]> = {
      top: [rect.left, rect.top - margin.top, rect.width, margin.top],
      bottom: [rect.left, rect.bottom, rect.width, margin.bottom],
      left: [rect.left - margin.left, rect.top, margin.left, rect.height],
      right: [rect.right, rect.top, margin.right, rect.height],
    };
    SIDES.forEach((side) => {
      const [x, y, w, h] = mRects[side];
      const on = margin[side] > 0;
      bands.margin[side].hidden = !on;
      on && place(bands.margin[side], X(x), Y(y), w * z, h * z);
      const label = labels.margin[side];
      label.hidden = !on || margin[side] * z < LABEL_MIN;
      if (!label.hidden) {
        label.textContent = String(Math.round(margin[side]));
        // Off-centre, so it never stacks with the size pill under the element.
        const vertical = side === 'top' || side === 'bottom';
        place(label, X(vertical ? x + w * 0.25 : x + w / 2), Y(vertical ? y + h / 2 : y + h * 0.25));
      }
    });
    return true;
  }

  // --- Alt distances -------------------------------------------------------------
  function measureTarget(sel: Component): Component | undefined {
    let target = componentOf(hoverNode);
    if (!target || target === sel) target = sel.parent();
    // The wrapper / <mjml> root: measure to the body instead.
    while (target && ['wrapper', 'mjml'].includes(String(target.get('type')))) {
      let body: Component | undefined;
      target.onAll((c: Component) => !body && c.get('type') === 'mj-body' && (body = c));
      target = body;
    }
    return target;
  }

  function renderMeasure(geo: CanvasGeometry, sel: Component) {
    const selEl = sel.getEl() as HTMLElement | undefined;
    const target = measureTarget(sel);
    const trgEl = target?.getEl() as HTMLElement | undefined;
    if (!selEl?.getBoundingClientRect || !trgEl?.getBoundingClientRect) return false;
    const a = toRect(selEl.getBoundingClientRect());
    const b = toRect(trgEl.getBoundingClientRect());
    if (!a.width && !a.height) return false;
    const { segments, guides } = computeMeasurements(a, b);
    const z = geo.zoom;
    const X = (x: number) => Math.round(geo.offsetX + x * z) + 0.5;
    const Y = (y: number) => Math.round(geo.offsetY + y * z) + 0.5;
    const tick = 2.5;
    const parts: string[] = [];
    const stroke = 'stroke="var(--mj-measure, #c93a62)" stroke-width="1"';
    parts.push(
      `<rect x="${X(b.left)}" y="${Y(b.top)}" width="${Math.max(0, Math.round(b.width * z) - 1)}" height="${Math.max(0, Math.round(b.height * z) - 1)}" fill="none" ${stroke}/>`,
    );
    guides.forEach((g) =>
      parts.push(`<line x1="${X(g.x1)}" y1="${Y(g.y1)}" x2="${X(g.x2)}" y2="${Y(g.y2)}" ${stroke} stroke-dasharray="3 3"/>`),
    );
    pills.innerHTML = '';
    segments.forEach((s) => {
      const x1 = X(s.x1);
      const y1 = Y(s.y1);
      const x2 = X(s.x2);
      const y2 = Y(s.y2);
      const vertical = s.x1 === s.x2;
      parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${stroke}/>`);
      // Perpendicular end caps.
      parts.push(
        vertical
          ? `<line x1="${x1 - tick}" y1="${y1}" x2="${x1 + tick}" y2="${y1}" ${stroke}/><line x1="${x2 - tick}" y1="${y2}" x2="${x2 + tick}" y2="${y2}" ${stroke}/>`
          : `<line x1="${x1}" y1="${y1 - tick}" x2="${x1}" y2="${y1 + tick}" ${stroke}/><line x1="${x2}" y1="${y2 - tick}" x2="${x2}" y2="${y2 + tick}" ${stroke}/>`,
      );
      const pill = div(`${CLS}-mpill`, { 'data-side': s.side });
      pill.textContent = String(s.value);
      place(pill, (x1 + x2) / 2, (y1 + y2) / 2);
      pills.appendChild(pill);
    });
    svg.setAttribute('width', String(Math.ceil(geo.clip.width)));
    svg.setAttribute('height', String(Math.ceil(geo.clip.height)));
    svg.innerHTML = parts.join('');
    return true;
  }

  function render() {
    frame = 0;
    if (destroyed) return;
    const sel = selected();
    current = sel;
    const geo = sel ? getCanvasGeometry(editor) : null;
    const measureOn = measuring && !!sel && !canvasBusy(editor, { altOk: true });
    const boxOn = !!sel && isSpacingGuidesOn() && (!canvasBusy(editor) || !!dragging) && !measuring;
    if (!geo || !sel || (!measureOn && !boxOn)) {
      clip.hidden = true;
      return;
    }
    Object.assign(clip.style, {
      left: `${geo.clip.left}px`,
      top: `${geo.clip.top}px`,
      width: `${geo.clip.width}px`,
      height: `${geo.clip.height}px`,
    });
    clip.hidden = false;
    box.hidden = !(boxOn && renderBox(geo, sel));
    measure.hidden = !(measureOn && renderMeasure(geo, sel));
    if (box.hidden && measure.hidden) clip.hidden = true;
  }

  // --- Padding drag -----------------------------------------------------------
  const readPx = (side: Side) => Math.round(model?.padding[side] ?? 0);
  const longhandsOf = (cmp: Component) => stylableList(cmp).includes('padding-top');
  const valuesFor = (cmp: Component, pad: Spacing) => {
    const values: Record<string, string> = {
      padding: boxShorthand({
        top: `${pad.top}px`,
        right: `${pad.right}px`,
        bottom: `${pad.bottom}px`,
        left: `${pad.left}px`,
      }),
    };
    if (longhandsOf(cmp)) SIDES.forEach((s) => (values[`padding-${s}`] = ''));
    return values;
  };
  const attrsFor = (cmp: Component) => ['padding', ...(longhandsOf(cmp) ? SIDES.map((s) => `padding-${s}`) : [])];
  /**
   * Padding the drag starts from: the component's own values on this tier
   * (as the Design panel shows them), the rendered px where unset or not px.
   */
  const startPadding = (binding: Binding, cmp: Component): Spacing => {
    const rendered: Spacing = { top: readPx('top'), right: readPx('right'), bottom: readPx('bottom'), left: readPx('left') };
    const short = binding.get('padding');
    const box: Record<Side, string> = short.value.trim()
      ? parseBoxValue(short.value)
      : { top: '', right: '', bottom: '', left: '' };
    if (longhandsOf(cmp)) {
      SIDES.forEach((side) => {
        const lv = binding.get(`padding-${side}`);
        if (lv.value !== '' && (!lv.inherited || short.inherited || !short.value.trim())) box[side] = lv.value;
      });
    }
    const out = { ...rendered };
    SIDES.forEach((side) => {
      const m = /^(-?\d*\.?\d+)(px)?$/.exec(String(box[side]).trim());
      if (m) out[side] = Math.max(0, Math.round(parseFloat(m[1])));
    });
    return out;
  };

  /** Increase direction of each side's pill (pointer delta sign). */
  const AXIS: Record<Side, { axis: 'x' | 'y'; sign: 1 | -1 }> = {
    top: { axis: 'y', sign: 1 },
    bottom: { axis: 'y', sign: 1 },
    left: { axis: 'x', sign: 1 },
    right: { axis: 'x', sign: -1 },
  };

  const onHandleDown = (ev: PointerEvent) => {
    const handle = ev.currentTarget as HTMLElement;
    const side = handle.dataset.side as Side;
    const cmp = current;
    if (!cmp || ev.button !== 0 || !model) return;
    ev.preventDefault();
    ev.stopPropagation();
    const binding = createBinding(editor, cmp);
    const before = ownValues(binding, attrsFor(cmp));
    const start = startPadding(binding, cmp);
    const zoom = (Canvas.getZoom?.() || 100) / 100;
    const startX = ev.clientX;
    const startY = ev.clientY;
    let next = { ...start };
    let pending = 0;
    let changed = false;

    dragging = side;
    document.body.classList.add(`${CLS}-dragging`);
    document.body.style.cursor = AXIS[side].axis === 'y' ? 'ns-resize' : 'ew-resize';
    (Canvas as any).toggleFramesEvents?.(false);
    try {
      handle.setPointerCapture(ev.pointerId);
    } catch {
      // synthetic event
    }

    const apply = () => {
      pending = 0;
      binding.set(valuesFor(cmp, next), { transient: true });
      schedule();
    };
    const onMove = (e: PointerEvent) => {
      const { axis, sign } = AXIS[side];
      const delta = ((axis === 'y' ? e.clientY - startY : e.clientX - startX) / zoom) * sign;
      let value = start[side] + delta;
      if (e.shiftKey) value = Math.round(value / SNAP) * SNAP;
      value = Math.max(0, Math.round(value));
      const candidate = { ...start, [side]: value } as Spacing;
      if (e.altKey) candidate[OPPOSITE[side]] = value;
      if (SIDES.every((s) => candidate[s] === next[s])) return;
      next = candidate;
      live = next;
      changed = true;
      if (!pending) pending = raf(apply);
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      pending && cancelRaf(pending);
      pending = 0;
      dragging = null;
      live = null;
      document.body.classList.remove(`${CLS}-dragging`);
      document.body.style.cursor = '';
      (Canvas as any).toggleFramesEvents?.(true);
      if (changed && SIDES.some((s) => next[s] !== start[s])) binding.commit(valuesFor(cmp, next), before);
      else if (changed) binding.set(before, { transient: true });
      editor.trigger('component:resize');
      schedule();
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  const onHandleKey = (ev: KeyboardEvent) => {
    const side = (ev.currentTarget as HTMLElement).dataset.side as Side;
    const cmp = current;
    if (!cmp || !model) return;
    const { axis, sign } = AXIS[side];
    const keys: Record<string, number> = axis === 'y' ? { ArrowDown: 1, ArrowUp: -1 } : { ArrowRight: 1, ArrowLeft: -1 };
    const dir = keys[ev.key];
    if (!dir) return;
    ev.preventDefault();
    ev.stopPropagation();
    const binding = createBinding(editor, cmp);
    const before = ownValues(binding, attrsFor(cmp));
    const start = startPadding(binding, cmp);
    const value = Math.max(0, start[side] + dir * sign * (ev.shiftKey ? SNAP : 1));
    const next = { ...start, [side]: value } as Spacing;
    if (ev.altKey) next[OPPOSITE[side]] = value;
    binding.commit(valuesFor(cmp, next), before);
    schedule();
  };

  const onLabelDblClick = (ev: MouseEvent) => {
    const label = ev.currentTarget as HTMLElement;
    const side = label.dataset.side as Side;
    const cmp = current;
    if (!cmp || !hasPadding(cmp) || !model) return;
    ev.preventDefault();
    ev.stopPropagation();
    const binding = createBinding(editor, cmp);
    const before = ownValues(binding, attrsFor(cmp));
    const start = startPadding(binding, cmp);
    openCanvasInlineEdit({
      anchor: label,
      value: String(start[side]),
      defaultUnit: 'px',
      allowedUnits: ['px'],
      min: 0,
      ariaLabel: `Padding ${SIDE_NAMES[side]}`,
      onCommit: (parsed) => {
        const val = parsed.number !== null ? Math.max(0, Math.round(parsed.number)) : 0;
        if (val === start[side]) return;
        const next = { ...start, [side]: val } as Spacing;
        binding.commit(valuesFor(cmp, next), before);
        editor.trigger('component:resize');
        schedule();
      },
    });
  };

  SIDES.forEach((side) => {
    handles[side].addEventListener('pointerdown', onHandleDown);
    handles[side].addEventListener('keydown', onHandleKey);
    labels.pad[side].addEventListener('dblclick', onLabelDblClick);
  });

  // --- Alt key ---------------------------------------------------------------
  function setMeasuring(on: boolean) {
    if (measuring === on) return;
    measuring = on;
    document.documentElement.classList.toggle(ALT_MEASURE_CLASS, on);
    // The core hides the floating toolbar while measuring.
    !destroyed && editor.trigger('canvas:updateTools');
    schedule();
  }
  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Alt' && !ev.repeat && selected()) setMeasuring(true);
    else if (measuring && !ev.altKey) setMeasuring(false);
  };
  const onKeyUp = (ev: KeyboardEvent) => {
    if (ev.key === 'Alt' || !ev.altKey) setMeasuring(false);
  };
  const reset = () => setMeasuring(false);
  const onVisibility = () => document.visibilityState === 'hidden' && reset();
  const onFrameMove = (ev: MouseEvent) => {
    hoverNode = ev.target as Node;
    if (ev.altKey !== measuring && (!ev.altKey || selected())) setMeasuring(ev.altKey);
    else if (measuring) schedule();
  };
  const onFrameLeave = () => {
    hoverNode = null;
    measuring && schedule();
  };

  let frameWin: Window | null = null;
  const bindFrame = (win?: Window | null) => {
    if (frameWin) {
      frameWin.removeEventListener('keydown', onKeyDown, true);
      frameWin.removeEventListener('keyup', onKeyUp, true);
      frameWin.removeEventListener('blur', reset);
      frameWin.removeEventListener('scroll', schedule, true);
      frameWin.document?.removeEventListener('mousemove', onFrameMove, true);
      frameWin.document?.removeEventListener('mouseleave', onFrameLeave);
    }
    frameWin = win || null;
    if (!frameWin) return;
    frameWin.addEventListener('keydown', onKeyDown, true);
    frameWin.addEventListener('keyup', onKeyUp, true);
    frameWin.addEventListener('blur', reset);
    frameWin.addEventListener('scroll', schedule, { capture: true, passive: true });
    frameWin.document?.addEventListener('mousemove', onFrameMove, true);
    frameWin.document?.addEventListener('mouseleave', onFrameLeave);
  };

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', reset);
  window.addEventListener('resize', schedule);
  document.addEventListener('visibilitychange', onVisibility);
  try {
    bindFrame(Canvas.getWindow?.());
  } catch {
    // no frame yet
  }
  const onFrameLoad = ({ window: win }: { window?: Window } = {}) => {
    bindFrame(win);
    schedule();
  };

  const EVENTS = [
    'component:toggled',
    'component:update',
    'component:styleUpdate',
    'component:hovered',
    'component:resize',
    'canvas:tools:update',
    'frame:updated',
    'device:select',
    'change:device',
    'undo',
    'redo',
    'rte:enable',
    'rte:disable',
    'run:core:preview',
    'stop:core:preview',
    evSpacingGuides,
  ].join(' ');
  editor.on(EVENTS, schedule);
  editor.on('canvas:frame:load', onFrameLoad);
  // Selection gone: leave measure mode (and the toolbar comes back).
  const onToggled = () => !selected() && reset();
  editor.on('component:toggled', onToggled);

  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(schedule);
    const canvasEl = Canvas.getElement?.() as HTMLElement | undefined;
    canvasEl && ro.observe(canvasEl);
    const wrapper = canvasEl?.querySelector?.('.gjs-frame-wrapper');
    wrapper && ro.observe(wrapper);
  }
  schedule();

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    frame && cancelRaf(frame);
    setMeasuring(false);
    bindFrame(null);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('blur', reset);
    window.removeEventListener('resize', schedule);
    document.removeEventListener('visibilitychange', onVisibility);
    editor.off(EVENTS, schedule);
    editor.off('canvas:frame:load', onFrameLoad);
    editor.off('component:toggled', onToggled);
    ro?.disconnect();
    clip.remove();
  }
  editor.on('destroy', destroy);

  return {
    el: clip,
    update: schedule,
    setMeasuring,
    isMeasuring: () => measuring,
    destroy,
  };
}
