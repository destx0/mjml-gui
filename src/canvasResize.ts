import type { Editor } from 'grapesjs';
import type { RequiredPluginOptions } from './types';
import { cmdDeviceCustom, cmdDeviceDesktop } from './core/contracts';
import { DEFAULT_BREAKPOINTS, getResponsive, tierForWidth } from './responsive';
import type { Breakpoints, Tier } from './responsive';
import { attachSplitter } from './ui/splitter';
import { ensureUiStyles } from './ui/styles';
import { pref } from './settings/preferences';

export const CANVAS_WIDTH_KEY = 'mjml-canvas-width';
/** Last selected device id, restored on load. */
export const CANVAS_DEVICE_KEY = 'mjml-canvas-device';
export const CANVAS_WIDTH_MIN = 280;
/** Widest viewport the canvas offers. */
export const CANVAS_WIDTH_MAX = 1920;
/** Fired with `{ scale, fit, available, width, overflow }` when the canvas is laid out again. */
export const evCanvasFit = 'mjml:canvas-fit';
/** Fit never goes below this scale. */
export const CANVAS_FIT_MIN_SCALE = 0.1;
export const CUSTOM_DEVICE_ID = 'custom';
export const CUSTOM_DEVICE_NAME = 'Custom';
/** Horizontal breathing room on each side of the artboard (see theme.ts). */
export const CANVAS_GUTTER = 24;
/** Magnetic pull (px) of breakpoint/preset widths while dragging. */
export const CANVAS_SNAP_THRESHOLD = 5;
/** Shift-drag step (px). */
export const CANVAS_SNAP_STEP = 10;

export interface ResizableCanvasOptions {
  min?: number;
  /** Widest viewport width in px (typed or picked; dragging stops at the canvas). @default 1920 */
  max?: number;
  storageKey?: string;
}

function readStorage(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // storage unavailable — value stays in memory
  }
}

function removeStorage(key: string) {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    // storage unavailable
  }
}

/** Test seam: persisted custom canvas width. */
export function readStoredCanvasWidth(storageKey = CANVAS_WIDTH_KEY): number | null {
  const raw = readStorage(storageKey);
  const parsed = raw ? parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed >= CANVAS_WIDTH_MIN ? parsed : null;
}

export function storeCanvasWidth(width: number, storageKey = CANVAS_WIDTH_KEY) {
  writeStorage(storageKey, String(Math.round(width)));
}

/** Parse `600px` / `600` / 600 → 600. Null when unparseable (e.g. fluid ''). */
export function parseWidthPx(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value !== 'string') return null;
  const parsed = parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function clampCanvasWidth(width: number, max: number): number {
  const lo = CANVAS_WIDTH_MIN;
  const hi = Math.max(lo, max || CANVAS_WIDTH_MAX);
  return Math.min(Math.max(Math.round(width), lo), hi);
}

/**
 * Px the frame can show at 100%: canvas container width minus the artboard
 * gutters (so both grips stay reachable), else fallback. Dragging a grip
 * stops here; a wider typed width overflows the canvas.
 */
export function resolveMaxWidth(editor: any, fallback = CANVAS_WIDTH_MAX): number {
  try {
    const el = editor?.Canvas?.getElement?.() as HTMLElement | undefined;
    const w = el?.clientWidth || el?.parentElement?.clientWidth || 0;
    if (w > CANVAS_WIDTH_MIN) return Math.max(CANVAS_WIDTH_MIN, w - CANVAS_GUTTER * 2);
  } catch {
    // headless — use fallback
  }
  try {
    const w = globalThis.innerWidth || 0;
    if (w > CANVAS_WIDTH_MIN) return Math.min(w, 1600);
  } catch {
    // ignore
  }
  return fallback;
}

export interface SnapTarget {
  px: number;
  /** Short badge text shown in the drag HUD. */
  label: string;
}

/** Widths the frame is pulled to while dragging: phones, breakpoints, the 600px email. */
export function canvasSnapTargets(bp: Breakpoints = DEFAULT_BREAKPOINTS): SnapTarget[] {
  const byPx = new Map<number, string>([
    [320, 'Mobile 320'],
    [375, 'Mobile 375'],
    [600, 'Email 600'],
  ]);
  // A breakpoint sitting on a preset width keeps the breakpoint name.
  byPx.set(bp.tablet, 'Breakpoint');
  byPx.set(bp.desktop, 'Breakpoint');
  return Array.from(byPx.entries()).map(([px, label]) => ({ px, label })).sort((a, b) => a.px - b.px);
}

export interface SnapOptions {
  /** Alt: exact 1px control, no magnet. */
  alt?: boolean;
  /** Shift: 10px steps. */
  shift?: boolean;
  threshold?: number;
}

/** Magnetic width snapping: `{ width, snap }` where `snap` names the target hit. */
export function snapCanvasWidth(width: number, targets: SnapTarget[], opts: SnapOptions = {}): { width: number; snap: string | null } {
  const raw = Math.round(width);
  if (opts.alt) return { width: raw, snap: null };
  if (opts.shift) return { width: Math.round(width / CANVAS_SNAP_STEP) * CANVAS_SNAP_STEP, snap: null };
  const threshold = opts.threshold ?? CANVAS_SNAP_THRESHOLD;
  const best = targets
    .filter((t) => Math.abs(t.px - width) <= threshold)
    .sort((a, b) => Math.abs(a.px - width) - Math.abs(b.px - width))[0];
  return best ? { width: best.px, snap: best.label } : { width: raw, snap: null };
}

function readBreakpoints(editor: any): Breakpoints {
  try {
    return getResponsive(editor).getBreakpoints();
  } catch {
    return DEFAULT_BREAKPOINTS;
  }
}

const TIER_NAMES: Record<Tier, string> = { mobile: 'Mobile', tablet: 'Tablet', desktop: 'Desktop' };

function currentZoom(editor: any): number {
  try {
    const z = editor?.Canvas?.getZoomDecimal?.() ?? editor?.getZoomDecimal?.() ?? 1;
    return z > 0 ? z : 1;
  } catch {
    return 1;
  }
}

/**
 * Ensure the `Custom` device exists and select it at `widthPx`.
 * Persists the width unless `persist: false` (live drag). Returns the
 * applied (clamped) width.
 */
export function setCustomWidth(
  editor: any,
  widthPx: number,
  opts: ResizableCanvasOptions & { persist?: boolean } = {},
): number {
  const max = opts.max ?? CANVAS_WIDTH_MAX;
  const width = clampCanvasWidth(widthPx, max);
  holdCanvasScale(editor);
  const storageKey = opts.storageKey ?? CANVAS_WIDTH_KEY;
  try {
    const Devices = editor?.Devices;
    let device = Devices?.get?.(CUSTOM_DEVICE_ID) ?? Devices?.get?.(CUSTOM_DEVICE_NAME);
    if (!device && Devices?.add) {
      device = Devices.add({ id: CUSTOM_DEVICE_ID, name: CUSTOM_DEVICE_NAME, width: `${width}px` });
    } else if (device?.set) {
      device.set({ width: `${width}px`, widthMedia: `${width}px` });
    }
    // Route through the normal device pipeline so Canvas.updateDevice,
    // tooling and `device:select` listeners all run.
    if (Devices?.select && device) Devices.select(device);
    else editor?.setDevice?.(CUSTOM_DEVICE_NAME);
  } catch {
    // headless editor without Devices — width still reported/persisted
  }
  if (opts.persist !== false) storeCanvasWidth(width, storageKey);
  return width;
}

/** Current effective canvas width in px, if determinable. */
export function getCurrentCanvasWidth(editor: any): number | null {
  try {
    const device = editor?.getDeviceModel?.() ?? editor?.Devices?.getSelected?.();
    const parsed = parseWidthPx(device?.get?.('width'));
    if (parsed) return parsed;
  } catch {
    // fall through to frame measurement
  }
  try {
    const frameEl = editor?.Canvas?.getFrameEl?.() as HTMLElement | undefined;
    // offsetWidth is the layout width: the canvas zoom doesn't shrink it.
    const w = frameEl?.offsetWidth || (frameEl?.getBoundingClientRect?.().width ?? 0) / currentZoom(editor);
    if (w > 0) return Math.round(w);
  } catch {
    // ignore
  }
  return null;
}

// --- Zoom: only what the user sets. Neither the width nor the panels change it. ---

/** Scale that fits `width` px into `available` px (1 when it already fits or is fluid). */
export function fitScaleFor(width: number | null, available: number): number {
  if (!width || !(available > 0) || width <= available) return 1;
  return Math.max(CANVAS_FIT_MIN_SCALE, Math.floor((available / width) * 1000) / 1000);
}

/** Persisted canvas scale (a number, e.g. `0.75`); none: an email opens fitted. */
export const CANVAS_SCALE_KEY = 'mjml-canvas-scale';
export const CANVAS_SCALE_MIN = 0.1;
export const CANVAS_SCALE_MAX = 3;
/** Scale presets offered in the viewport dock. */
export const CANVAS_SCALE_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

interface CanvasLayout {
  scale: number;
  /** What Fit would give right now. */
  fit: number;
  /** Px on screen between the gutters. */
  available: number;
  width: number | null;
  height: number;
}

export const clampCanvasScale = (value: number) =>
  Math.min(CANVAS_SCALE_MAX, Math.max(CANVAS_SCALE_MIN, Math.round(value * 1000) / 1000));

/** Test seam: stored scale, null when unset or invalid. */
export function readStoredCanvasScale(): number | null {
  const raw = readStorage(CANVAS_SCALE_KEY);
  const parsed = raw ? parseFloat(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? clampCanvasScale(parsed) : null;
}

/** Current canvas scale (1 = actual size). */
export function getCanvasScale(editor: any): number {
  return editor?.__mjCanvasLayout?.scale ?? 1;
}

/** The scale Fit would use now (for the dock's menu). */
export function getFitScale(editor: any): number {
  return editor?.__mjCanvasLayout?.fit ?? 1;
}

/** One notch of a mouse wheel, or a flick of a pinch: an eighth more or less. */
export const wheelZoomFactor = (deltaY: number): number => Math.exp(-Math.max(-12, Math.min(12, deltaY)) * 0.01);

/**
 * The pan after a zoom by `ratio` that leaves what is under the pointer there.
 * `from`: the pointer, px from the middle of the canvas (where it scales about);
 * `room`: how far the artboard can go to each side.
 */
export const anchoredPan = (pan: number, from: number, ratio: number, room: number): number => Math.max(-room, Math.min(room, from - (from - pan) * ratio)) || 0;

/** Zooms about a point of the window: the email under it stays under it, sideways and down. */
function zoomAt(editor: any, value: number, at: { x: number; y: number }) {
  const canvas = (editor.Canvas.getElement() as HTMLElement).getBoundingClientRect();
  const was = getCanvasScale(editor);
  const scale = clampCanvasScale(value);
  if (scale === was) return;
  const frame = editor.Canvas.getFrameEl?.() as HTMLElement | undefined;
  const down = at.y - (frame?.getBoundingClientRect().top ?? at.y);
  const { x, y } = editor.Canvas.getCoords();
  setCanvasScale(editor, scale, { x: (room) => anchoredPan(x, at.x - canvas.left - canvas.width / 2, scale / was, room), y });
  // The frame is as high as the canvas: down the email it is the frame that scrolls.
  const win = editor.Canvas.getWindow?.() as Window | undefined;
  const by = down / was - down / scale;
  if (by) win?.scrollBy?.({ top: by, behavior: 'instant' });
}

/** Where the artboard goes with a new scale; without one, the middle. */
interface Pan {
  x: (room: number) => number;
  y: number;
}

/** Set the scale (`0.1`–`3`, persisted), or `fit` the canvas once, as it is now. */
export function setCanvasScale(editor: any, value: 'fit' | number, pan?: Pan) {
  if (value === 'fit') {
    removeStorage(CANVAS_SCALE_KEY);
    editor.__mjCanvasScale = undefined;
    layoutCanvas(editor, { force: true });
    holdCanvasScale(editor);
    return;
  }
  editor.__mjCanvasScale = clampCanvasScale(value);
  writeStorage(CANVAS_SCALE_KEY, String(editor.__mjCanvasScale));
  layoutCanvas(editor, { force: true, pan });
}

/**
 * An email opens fitted, while the panels and the device settle. From the
 * first thing the user does, the scale stays as it is until they change it.
 */
export function holdCanvasScale(editor: any) {
  const layout = editor?.__mjCanvasLayout as CanvasLayout | undefined;
  if (layout) editor.__mjCanvasScale ??= layout.scale;
}

/** Fixed device width in px; null for a fluid device (fills the canvas). */
function deviceWidth(editor: any): number | null {
  try {
    const device = editor?.getDeviceModel?.() ?? editor?.Devices?.getSelected?.();
    return parseWidthPx(device?.get?.('width'));
  } catch {
    return null;
  }
}

/** What is drawn beside the email on its left (the brackets of conditions) and where the email starts in its frame. */
export interface SideMarks {
  /** Px on screen. */
  room: number;
  /** Px in the frame, from its left edge. */
  start: number;
}

/** Fit leaves room for the marks beside the email. */
export function setSideMarks(editor: any, marks: SideMarks | undefined): void {
  const was = editor.__mjSideMarks as SideMarks | undefined;
  if (was?.room === marks?.room && was?.start === marks?.start) return;
  editor.__mjSideMarks = marks;
  layoutCanvas(editor);
}

/** The space Fit leaves at both sides of the artboard: more of it when what is beside the email has no place in it. */
export function gutterFor(editor: any, canvas: number, width: number | null): number {
  const marks = editor?.__mjSideMarks as SideMarks | undefined;
  if (!marks || !width) return CANVAS_GUTTER;
  const free = (gutter: number) => Math.max(gutter, (canvas - width) / 2) + marks.start * Math.min(1, (canvas - gutter * 2) / width);
  if (free(CANVAS_GUTTER) >= marks.room) return CANVAS_GUTTER;
  // On each side a px more is one gained, less what the email's own margin shrinks by.
  const need = (marks.room - (marks.start * canvas) / width) / Math.max(0.2, 1 - (2 * marks.start) / width);
  return Math.round(Math.max(CANVAS_GUTTER, Math.min(canvas * 0.2, need)));
}

/**
 * Lay the artboard out in the canvas area at the current scale. The frames
 * layer grows by 1/scale around the canvas centre, so the scaled frame still
 * fills the height and keeps 24px gutters. A frame wider than the canvas
 * keeps its width, centred (scroll sideways or Space+drag to pan).
 * Fires `evCanvasFit` when the canvas size or the scale changes.
 */
export function layoutCanvas(editor: any, { force = false, pan }: { force?: boolean; pan?: Pan } = {}) {
  const Canvas = editor?.Canvas;
  const canvasEl = Canvas?.getElement?.() as HTMLElement | undefined;
  const framesEl = Canvas?.getFramesEl?.() as HTMLElement | undefined;
  if (!canvasEl || !framesEl || !canvasEl.clientWidth) return;
  const width = deviceWidth(editor);
  const canvas = canvasEl.clientWidth;
  const available = Math.max(1, canvas - CANVAS_GUTTER * 2);
  const fit = fitScaleFor(width, Math.max(1, canvas - gutterFor(editor, canvas, width) * 2));
  const scale: number = editor.__mjCanvasScale ?? readStoredCanvasScale() ?? fit;
  const height = canvasEl.clientHeight;
  const prev = editor.__mjCanvasLayout as CanvasLayout | undefined;
  if (!force && prev && prev.scale === scale && prev.fit === fit && prev.available === available && prev.width === width && prev.height === height) return;
  editor.__mjCanvasLayout = { scale, fit, available, width, height } as CanvasLayout;

  const inv = 1 / scale;
  const { style } = framesEl;
  if (scale === 1) {
    ['width', 'height', 'left', 'top'].forEach((prop) => style.removeProperty(prop));
  } else {
    // Scaled about its own centre (default transform-origin) → lands on the canvas.
    Object.assign(style, {
      width: `${inv * 100}%`,
      height: `${inv * 100}%`,
      left: `${(1 - inv) * 50}%`,
      top: `${(1 - inv) * 50}%`,
    });
  }
  const overflow = panRoom(editor) > 0;
  canvasEl.style.setProperty('--mj-fit', String(scale));
  if (width) canvasEl.style.setProperty('--mj-frame-w', `${width}px`);
  else canvasEl.style.removeProperty('--mj-frame-w');
  canvasEl.classList.toggle('mjml-canvas-scaled', scale !== 1);
  canvasEl.classList.toggle('mjml-canvas-overflow', overflow);
  const scaleChanged = !prev || prev.scale !== scale;
  if (Math.round(getZoomPct(editor) * 10) !== Math.round(scale * 1000)) Canvas.setZoom?.(scale * 100);
  // A new scale re-centres the artboard (drops any pan), but not one about the
  // pointer. Not while a grip is dragged: its edge would jump from under it.
  if (pan) editor.Canvas.setCoords(pan.x(panRoom(editor)), pan.y);
  else if (scaleChanged || (!overflow && !editor.__mjGripDrag)) resetPan(editor);
  editor.trigger?.(evCanvasFit, { scale, fit, available, width, overflow });
}

/** Px on screen the artboard can go to each side; 0 when all of it is in view. */
function panRoom(editor: any): number {
  const layout = editor.__mjCanvasLayout as CanvasLayout | undefined;
  const over = layout?.width ? layout.width * layout.scale - layout.available : 0;
  return over > 0.5 ? over / 2 : 0;
}

/** Moves an artboard wider than the canvas sideways, up to its grips. */
function panBy(editor: any, dx: number) {
  const room = panRoom(editor);
  const { x, y } = editor.Canvas.getCoords();
  editor.Canvas.setCoords(Math.max(-room, Math.min(room, x + dx)), y);
}

function resetPan(editor: any) {
  try {
    const { x, y } = editor.Canvas.getCoords?.() ?? { x: 0, y: 0 };
    if (x || y) editor.Canvas.getModel?.().set({ x: 0, y: 0 });
  } catch {
    // headless
  }
}

function getZoomPct(editor: any): number {
  try {
    return editor.Canvas.getZoom?.() ?? 100;
  } catch {
    return 100;
  }
}

/** Keep the artboard laid out as panels, the window or the viewport width change. */
export function watchCanvasFit(editor: Editor): () => void {
  const canvasEl = editor.Canvas?.getElement?.() as HTMLElement | undefined;
  if (!canvasEl) return () => {};
  let raf = 0;
  const schedule = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => layoutCanvas(editor));
  };
  const events = 'device:select device:update';
  // Device changes apply right away so the frame never flashes at another width.
  const now = () => layoutCanvas(editor);
  editor.on(events, now);
  const RO = (globalThis as any).ResizeObserver;
  const ro = RO ? new RO(schedule) : null;
  ro?.observe(canvasEl);
  if (!ro) globalThis.addEventListener?.('resize', schedule);

  const hold = () => holdCanvasScale(editor);
  const acts = ['pointerdown', 'keydown'];
  acts.forEach((type) => globalThis.addEventListener?.(type, hold, true));

  // Ctrl/⌘ + wheel (and trackpad pinch) zooms, over the desk or the email.
  // Sideways (or Shift + wheel) pans an artboard wider than the canvas.
  const onWheel = (ev: WheelEvent) => {
    const zooms = ev.ctrlKey || ev.metaKey;
    const sideways = ev.shiftKey && !ev.deltaX ? ev.deltaY : Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : 0;
    if (zooms ? !ev.deltaY : !sideways || !panRoom(editor)) return;
    // Core re-dispatches the iframe's wheel events on the <iframe>: the
    // frame window's own listener already handled those.
    if ((ev.target as HTMLElement | null)?.tagName === 'IFRAME') return;
    ev.preventDefault();
    if (!zooms) return panBy(editor, -sideways * (ev.deltaMode === 1 ? 16 : 1));
    // Over the email the pointer is told in the frame's own px.
    const frame = ev.view && ev.view !== window ? (editor.Canvas.getFrameEl() as HTMLElement).getBoundingClientRect() : null;
    const scale = getCanvasScale(editor);
    const at = frame ? { x: frame.left + ev.clientX * scale, y: frame.top + ev.clientY * scale } : { x: ev.clientX, y: ev.clientY };
    zoomAt(editor, scale * wheelZoomFactor(ev.deltaMode ? ev.deltaY * 16 : ev.deltaY), at);
  };
  canvasEl.addEventListener('wheel', onWheel, { passive: false });
  let frameWin: Window | null = null;
  const unbindFrame = () => {
    frameWin?.removeEventListener('wheel', onWheel);
    acts.forEach((type) => frameWin?.removeEventListener(type, hold, true));
  };
  const bindFrame = () => {
    unbindFrame();
    frameWin = (editor.Canvas.getWindow?.() as Window | undefined) ?? null;
    frameWin?.addEventListener('wheel', onWheel, { passive: false });
    acts.forEach((type) => frameWin?.addEventListener(type, hold, true));
    now();
  };
  editor.on('canvas:frame:load', bindFrame);
  bindFrame();

  // Core pans with Space+drag only when zoomed; a frame wider than the
  // canvas at 100% needs it too.
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== ' ' || ev.repeat || !canvasEl.classList.contains('mjml-canvas-overflow')) return;
    if (getCanvasScale(editor) !== 1 || editor.Canvas.isInputFocused() || !editor.Canvas.takesPlainKey()) return;
    const target = ev.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    ev.preventDefault();
    editor.runCommand('core:canvas-move');
  };
  document.addEventListener('keydown', onKey);
  return () => {
    cancelAnimationFrame(raf);
    editor.off(events, now);
    editor.off('canvas:frame:load', bindFrame);
    canvasEl.removeEventListener('wheel', onWheel);
    unbindFrame();
    acts.forEach((type) => globalThis.removeEventListener?.(type, hold, true));
    document.removeEventListener('keydown', onKey);
    ro?.disconnect();
    if (!ro) globalThis.removeEventListener?.('resize', schedule);
  };
}

// --- DOM: canvas grips (the width field lives in the device bar) ---

/** The live drag HUD on the artboard: `[• Tablet] 700 px [Breakpoint]`. */
function ensureHud(wrapper: HTMLElement | null) {
  if (!wrapper) return null;
  let hud = wrapper.querySelector(':scope > .mjml-frame-hud') as HTMLElement | null;
  if (!hud) {
    hud = document.createElement('div');
    hud.className = 'mjml-frame-hud';
    hud.setAttribute('aria-hidden', 'true');
    hud.innerHTML = '<span class="mjml-frame-tier"></span><span class="mjml-frame-size"></span><span class="mjml-frame-snap" hidden></span>';
    wrapper.appendChild(hud);
  }
  return {
    hud,
    size: hud.querySelector('.mjml-frame-size') as HTMLElement,
    tier: hud.querySelector('.mjml-frame-tier') as HTMLElement,
    snap: hud.querySelector('.mjml-frame-snap') as HTMLElement,
  };
}

function attachGripBehavior(grip: HTMLElement, editor: any, opts: ResizableCanvasOptions, side: 'left' | 'right') {
  if (grip.dataset.mjmlBound) return;
  grip.dataset.mjmlBound = '1';
  const wrapper = grip.parentElement;
  const hud = ensureHud(wrapper);

  /** A grip stops at the edge of the canvas, at the zoom it has: both grips stay in reach. */
  const dragMax = (from: number) => Math.min(opts.max ?? CANVAS_WIDTH_MAX, Math.max(from, Math.floor(resolveMaxWidth(editor) / currentZoom(editor))));

  const setAria = (now?: number | null) => {
    const value = now ?? getCurrentCanvasWidth(editor);
    grip.setAttribute('aria-valuemin', String(opts.min ?? CANVAS_WIDTH_MIN));
    grip.setAttribute('aria-valuemax', String(dragMax(value ?? 0)));
    if (value) {
      grip.setAttribute('aria-valuenow', String(Math.round(value)));
      grip.setAttribute('aria-valuetext', `${Math.round(value)} pixels`);
    } else {
      grip.removeAttribute('aria-valuenow');
      grip.setAttribute('aria-valuetext', 'Fluid width');
    }
  };
  setAria();
  try {
    editor.on?.(`device:select ${evCanvasFit}`, () => setAria());
  } catch {
    // headless
  }

  const showHud = (width: number, snap: string | null) => {
    if (!hud) return;
    const tier = tierForWidth(width, readBreakpoints(editor));
    hud.size.textContent = `${width} px`;
    hud.tier.textContent = TIER_NAMES[tier];
    hud.tier.dataset.tier = tier;
    hud.snap.hidden = !snap;
    hud.snap.textContent = snap || '';
    hud.hud.classList.toggle('is-snapped', !!snap);
  };
  const toggleHud = (on: boolean) => {
    hud?.hud.classList.toggle('is-on', on);
    hud?.size.classList.toggle('is-on', on);
    wrapper?.classList.toggle('mjml-frame-resizing', on);
  };

  // The frame is centered: one edge moves half the width change, so the
  // width changes by 2×dx to keep the edge under the cursor.
  const dir = side === 'left' ? -1 : 1;
  let startW = 0;
  let zoom = 1;
  let current = 0;
  let max = 0;
  let targets: SnapTarget[] = [];
  attachSplitter(
    grip,
    {
      onStart: () => {
        zoom = currentZoom(editor);
        startW = getCurrentCanvasWidth(editor) ?? readStoredCanvasWidth(opts.storageKey) ?? 600;
        current = startW;
        max = dragMax(startW);
        editor.__mjGripDrag = true;
        targets = canvasSnapTargets(readBreakpoints(editor));
        toggleHud(true);
      },
      onMove: (dx, ev) => {
        let next = clampCanvasWidth(startW + (2 * dx * dir) / zoom, max);
        let snap: string | null = null;
        // Magnet and Shift steps apply to the pointer only; arrow keys stay exact.
        if (ev && ev.type !== 'keydown') {
          const snapped = snapCanvasWidth(next, targets, { alt: ev.altKey, shift: ev.shiftKey });
          next = clampCanvasWidth(snapped.width, max);
          snap = next === snapped.width ? snapped.snap : null;
        }
        current = setCustomWidth(editor, next, { ...opts, persist: false });
        showHud(current, snap);
        setAria(current);
      },
      onEnd: () => {
        toggleHud(false);
        editor.__mjGripDrag = false;
        layoutCanvas(editor, { force: true });
        if (current) storeCanvasWidth(current, opts.storageKey);
        setAria(current || null);
      },
      onReset: () => editor.runCommand?.(cmdDeviceDesktop),
    },
    { label: 'Resize canvas width' },
  );
}

/**
 * Decorate the frame wrapper slots rendered by core `FrameWrapView`
 * (`data-frame-left/right`) with drag grips. Dragging shows a width
 * label on the frame; the device bar width chip shows it too. Idempotent.
 */
export function decorateFrameWrapper(editor: any, slots: Record<string, HTMLElement | null>, opts: ResizableCanvasOptions = {}) {
  ensureUiStyles();
  const { elLeft, elRight } = slots;
  if (elLeft) {
    elLeft.classList.add('mjml-frame-grip');
    attachGripBehavior(elLeft, editor, opts, 'left');
  }
  if (elRight) {
    elRight.classList.add('mjml-frame-grip');
    attachGripBehavior(elRight, editor, opts, 'right');
  }
}

/** Remember the selected device id (the device bar re-renders on `device:select`). */
export function trackDevice(editor: Editor) {
  editor.on('device:select', ((device: any) => {
    const id = device?.get?.('id') ?? device?.id;
    if (id && readStorage(CANVAS_DEVICE_KEY) !== id) writeStorage(CANVAS_DEVICE_KEY, String(id));
  }) as any);
}

const START_WIDTHS: Record<string, RegExp> = { desktop: /desktop/i, tablet: /tablet/i, mobile: /mobile portrait|mobile/i };
/** The device Settings opens the canvas on. */
const deviceIdFor = (editor: Editor, wanted: string): string | null => {
  const found = editor.Devices.getDevices().filter((d: any) => START_WIDTHS[wanted]?.test(`${d.get('id')} ${d.get('name')}`));
  return found.length ? String(found[0].get('id')) : null;
};

/**
 * Restore the device the user last worked in (not always Custom). Best-effort.
 * `presets: false` restores only a Custom width — used when the responsive
 * `startTier` option decides which preset the editor opens on.
 */
export function restoreDevice(editor: Editor, opts: ResizableCanvasOptions = {}, { presets = true } = {}) {
  try {
    const wanted = pref('canvasDevice');
    const lastDevice = wanted === 'last' ? readStorage(CANVAS_DEVICE_KEY) : deviceIdFor(editor, wanted);
    if (lastDevice === CUSTOM_DEVICE_ID) {
      const stored = readStoredCanvasWidth(opts.storageKey);
      if (stored) setCustomWidth(editor, stored, opts);
    } else if (presets && lastDevice && lastDevice !== editor.Devices.getSelected()?.get('id') && editor.Devices.get(lastDevice)) {
      editor.Devices.select(lastDevice);
    }
  } catch {
    // storage/devices unavailable
  }
}

/**
 * Wire everything once the editor is ready. Fully defensive — a missing
 * frame/panel is a no-op, never a crash (headless editor safe).
 */
export default function loadCanvasResize(editor: Editor, pluginOpts: RequiredPluginOptions) {
  const opts: ResizableCanvasOptions = { ...(pluginOpts?.canvasResize || {}) };
  editor.onReady(() => {
    const install = () => {
      try {
        // Future full re-renders (e.g. page switch) re-decorate via onRender.
        const frame: any = (editor as any)?.Canvas?.getFrame?.(0)
          ?? (editor as any)?.getCurrentFrameModel?.();
        if (frame?.set && !frame.get?.('onRender')) {
          frame.set('onRender', ({ elRight, elLeft }: any) =>
            decorateFrameWrapper(editor, { elRight, elLeft }, opts),
          );
        }
        // Decorate the already-rendered wrapper immediately.
        const root = (editor.getContainer() as unknown as HTMLElement | null) ?? document;
        const wrapper = root.querySelector?.('.gjs-frame-wrapper') as HTMLElement | null;
        if (wrapper) {
          decorateFrameWrapper(editor, {
            elRight: wrapper.querySelector('[data-frame-right]'),
            elLeft: wrapper.querySelector('[data-frame-left]'),
          }, opts);
        }
      } catch {
        // Canvas unavailable — nothing to resize.
      }
    };
    install();
    try {
      // Frame re-created after load → decorate again.
      editor.on('frame:load', install as any);
      trackDevice(editor);
    } catch {
      // Event bus unavailable — skip sync.
    }
    restoreDevice(editor, opts, { presets: !pluginOpts?.responsive?.startTier });
    try {
      const stop = watchCanvasFit(editor);
      editor.on('destroy', stop);
    } catch {
      // Canvas unavailable — nothing to fit.
    }
  });
}

// Re-exported so the devices command stays thin.
export { cmdDeviceCustom };
