/**
 * The PNG fixer's state: the shared canvas settings (remembered), the sources
 * (kept while the tab is open, so closing and coming back keeps them), which
 * one is shown, and every change made to an image.
 */
import { untrack } from 'svelte';
import { IDENTITY, normRot, rotatedBox } from './geometry';
import { loadPngSettings } from './settings';
import type { FixSettings, Placement, Transform } from './geometry';
import { MAX_SOURCE, decode, newSource, placeOf } from './render';
import type { Source } from './render';
import { pref } from '../settings/preferences';

/** Most an image may be scaled up (its fields and handles stop there). */
export const MAX_SCALE = 64;
export const ZOOMS = [0.1, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32];

/** Sources outlive the page while the tab is open. */
const kept: { sources: Source[]; current: number } = { sources: [], current: -1 };

export { STORE_KEY, loadPngSettings as loadSettings, savePngSettings as saveSettings } from './settings';

export type DragMode = '' | 'move' | 'resize' | 'rotate';

export class Fixer {
  S: FixSettings = $state(loadPngSettings());
  sources: Source[] = $state(kept.sources);
  private shownAt = $state(kept.current);
  /** 0 = zoom to fit. */
  zoom = $state(0);
  grid = $state(false);
  /** What the pointer is doing to the image (guides and labels show meanwhile). */
  dragging: DragMode = $state('');
  /** A message in the status bar (an error), for a few seconds. */
  message = $state('');
  private messageTimer = 0;
  private stopFitting: () => void;

  constructor() {
    // The proxy is what outlives the page.
    kept.sources = this.sources;
    this.clampCurrent();
    // Fitted images follow the canvas: another size, fit or trim, another scale.
    this.stopFitting = $effect.root(() => {
      $effect.pre(() => {
        void [this.S.w, this.S.h, this.S.fit, this.S.trim];
        untrack(() => this.refit());
      });
    });
  }

  /** Every image sized by Fit or Fill, fitted to the canvas as it is now. */
  refit() {
    for (const s of this.sources) {
      if (!s.fitTo) continue;
      const k = this.fitScale(s, s.fitTo === 'fill');
      if (s.t.sx !== k || s.t.sy !== k) s.t = { ...s.t, sx: k, sy: k };
    }
  }

  get current() {
    return this.shownAt;
  }
  set current(i: number) {
    this.shownAt = kept.current = i;
  }
  cur = $derived(this.sources[this.shownAt] as Source | undefined);

  placeOf(s: Source, moved = s.moved, t = s.t): Placement {
    return placeOf(this.S, s, moved, t);
  }

  say(msg: string) {
    clearTimeout(this.messageTimer);
    this.message = msg;
    this.messageTimer = window.setTimeout(() => (this.message = ''), 5000);
  }

  clampCurrent() {
    if (this.current >= this.sources.length) this.current = this.sources.length - 1;
    if (this.current < 0 && this.sources.length) this.current = 0;
  }

  /** Put an image's centre at `cx`, `cy` (moved by hand). */
  setCentre(s: Source, cx: number, cy: number) {
    const p = this.placeOf(s, null);
    s.moved = { x: Math.round(cx - p.bw / 2), y: Math.round(cy - p.bh / 2) };
  }

  /** The scale that makes an image's turned box fit inside (or cover) the canvas. */
  fitScale(s: Source, cover: boolean) {
    const p = this.placeOf(s);
    const r = rotatedBox(p.baseW, p.baseH, s.t.rot);
    return (cover ? Math.max : Math.min)(this.S.w / r.w, this.S.h / r.h);
  }

  /** Change an image's transform; a moved image keeps its centre, a fitted one stays fitted. */
  transform(s: Source, patch: Partial<Transform>) {
    const p0 = this.placeOf(s);
    if (patch.sx !== undefined || patch.sy !== undefined) s.fitTo = null;
    s.t = { ...s.t, ...patch, rot: normRot(patch.rot ?? s.t.rot) };
    if (s.fitTo) {
      const k = this.fitScale(s, s.fitTo === 'fill');
      s.t = { ...s.t, sx: k, sy: k };
    }
    if (s.moved) this.setCentre(s, p0.cx, p0.cy);
  }

  /** Scale an image so its turned box fits inside (or covers) the canvas, and line it up again. */
  fitTo(s: Source, mode: 'fit' | 'fill') {
    const k = this.fitScale(s, mode === 'fill');
    s.t = { ...s.t, sx: k, sy: k };
    s.fitTo = mode;
    s.moved = null;
  }

  /** Set the drawn width and/or height (proportions kept when `S.ratio`). */
  setImageSize(s: Source, w: number | null, h: number | null) {
    const p = this.placeOf(s);
    w = w == null ? null : Math.max(1, Math.min(p.baseW * MAX_SCALE, w));
    h = h == null ? null : Math.max(1, Math.min(p.baseH * MAX_SCALE, h));
    let sx = w != null ? w / p.baseW : s.t.sx;
    let sy = h != null ? h / p.baseH : s.t.sy;
    if (this.S.ratio) {
      if (w != null && h == null) sy = (w * (p.dh / p.dw)) / p.baseH;
      if (h != null && w == null) sx = (h * (p.dw / p.dh)) / p.baseW;
    }
    this.transform(s, { sx, sy });
  }

  setScale(s: Source, percent: number) {
    const k = Math.max(1, Math.min(MAX_SCALE * 100, percent)) / 100;
    this.transform(s, this.S.ratio || s.t.sx === s.t.sy ? { sx: k, sy: k } : { sx: k, sy: (s.t.sy / s.t.sx) * k });
  }

  /** Move an image's box (by hand) to `x`, `y`. */
  moveTo(s: Source, patch: Partial<{ x: number; y: number }>) {
    const p = this.placeOf(s);
    s.moved = { x: p.x, y: p.y, ...patch };
  }

  /** Give every other image this one's rotation, flips and size (fitted or filled the same way). */
  applyToAll(s: Source) {
    for (const o of this.sources) {
      if (o === s) continue;
      if (s.fitTo) {
        this.transform(o, { rot: s.t.rot, fx: s.t.fx, fy: s.t.fy });
        this.fitTo(o, s.fitTo);
      } else this.transform(o, { ...s.t });
    }
  }

  reset(s: Source) {
    s.t = { ...IDENTITY };
    s.moved = null;
    s.fitTo = null;
  }

  select(i: number) {
    if (i === this.current) return;
    this.current = i;
    this.zoom = 0;
  }

  remove(i: number) {
    this.sources.splice(i, 1);
    if (this.current > i || this.current >= this.sources.length) this.current = this.current - 1;
    this.clampCurrent();
    this.zoom = 0;
  }

  /** Every alignment change lines the shown image up again. */
  align(ax: 0 | 1 | 2, ay: 0 | 1 | 2) {
    this.S.ax = ax;
    this.S.ay = ay;
    if (this.cur) this.cur.moved = null;
  }

  async addFiles(files: File[], isClosed: () => boolean = () => false) {
    const images = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(f.name));
    if (!images.length) {
      files.length && this.say('Those aren’t images: drop PNG, JPEG, WebP or GIF files');
      return;
    }
    const failed: string[] = [];
    for (const f of images) {
      try {
        const img = await decode(f);
        if (isClosed()) return;
        this.sources.push(newSource(f.name || 'pasted.png', img));
        this.current = this.sources.length - 1;
      } catch (e) {
        failed.push(`${f.name || 'image'}${(e as Error).message === 'too big' ? ` (over ${MAX_SOURCE} px)` : ''}`);
      }
    }
    this.zoom = 0;
    failed.length && this.say(`Couldn’t read ${failed.join(', ')}`);
  }

  dispose() {
    this.stopFitting();
    clearTimeout(this.messageTimer);
    if (!pref('pngKeepSources')) {
      kept.sources = [];
      kept.current = -1;
    }
  }
}
