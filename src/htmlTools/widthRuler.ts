/**
 * The width scrubber over Studio's preview: drag (or arrow keys) between
 * 320 and 900px and the emulated client's frame narrows or widens live, its
 * `@media` rules switching as they would. The email's breakpoints are marked
 * on the track (lit while they apply); click one to land on it. The client's
 * own width is marked too; double-click, or ↺, goes back to it.
 */
import type { CssIndex } from './cssClasses';

export interface Breakpoint {
  /** `max`: applies at this width and narrower; `min`: at this width and wider. */
  kind: 'max' | 'min';
  px: number;
}

export const RULER_MIN = 320;
export const RULER_MAX = 900;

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

export interface WidthRulerState {
  width: number;
  clientWidth: number;
  breakpoints: Breakpoint[];
}

export interface WidthRuler {
  el: HTMLElement;
  paint: (s: WidthRulerState) => void;
}

const TRACK = 360;

export function createWidthRuler(opts: { cls: string; onInput: (width: number) => void; onReset: () => void }): WidthRuler {
  const c = `${opts.cls}-wr`;
  const el = document.createElement('div');
  el.className = c;
  const track = document.createElement('div');
  track.className = `${c}-track`;
  track.style.width = `${TRACK}px`;
  const fill = document.createElement('div');
  fill.className = `${c}-fill`;
  const marks = document.createElement('div');
  marks.className = `${c}-marks`;
  const thumb = document.createElement('div');
  thumb.className = `${c}-thumb`;
  thumb.tabIndex = 0;
  thumb.title = 'Drag or use the arrow keys (Shift: 10px) to change the width; double-click the track: the client’s own width';
  thumb.setAttribute('role', 'slider');
  thumb.setAttribute('aria-label', 'Preview width');
  thumb.setAttribute('aria-valuemin', String(RULER_MIN));
  thumb.setAttribute('aria-valuemax', String(RULER_MAX));
  track.append(fill, marks, thumb);
  const value = document.createElement('span');
  value.className = `${c}-value`;
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = `${c}-reset`;
  reset.textContent = '↺';
  reset.title = 'Back to the client’s own width';
  reset.addEventListener('click', () => opts.onReset());
  el.append(track, value, reset);

  let state: WidthRulerState = { width: 600, clientWidth: 600, breakpoints: [] };
  let marksKey = '';
  const xOf = (w: number) => ((Math.min(RULER_MAX, Math.max(RULER_MIN, w)) - RULER_MIN) / (RULER_MAX - RULER_MIN)) * TRACK;
  const widthAt = (clientX: number) => {
    const r = track.getBoundingClientRect();
    const x = Math.min(r.width, Math.max(0, clientX - r.left));
    let w = Math.round(RULER_MIN + (x / (r.width || TRACK)) * (RULER_MAX - RULER_MIN));
    // Close to a mark: on it (a breakpoint's edge is where it matters).
    const snaps = [state.clientWidth, ...state.breakpoints.map((b) => b.px)];
    const px = (RULER_MAX - RULER_MIN) / (r.width || TRACK);
    for (const s of snaps) if (Math.abs(s - w) <= 4 * px) w = s;
    return w;
  };

  const paintMarks = () => {
    const key = `${state.clientWidth}|${state.breakpoints.map((b) => b.kind + b.px).join(',')}`;
    if (key === marksKey) return;
    marksKey = key;
    marks.replaceChildren();
    const add = (w: number, cls: string, label: string, title: string) => {
      if (w < RULER_MIN || w > RULER_MAX) return null;
      const m = document.createElement('button');
      m.type = 'button';
      m.className = `${c}-mark ${cls}`;
      m.style.left = `${xOf(w)}px`;
      m.dataset.px = String(w);
      m.title = title;
      const t = document.createElement('span');
      t.className = `${c}-label`;
      t.textContent = label;
      m.append(t);
      m.addEventListener('pointerdown', (e) => e.stopPropagation());
      m.addEventListener('click', () => opts.onInput(w));
      marks.append(m);
      return m;
    };
    const own = add(state.clientWidth, `${c}-client`, String(state.clientWidth), `The client’s own width, ${state.clientWidth}px`);
    // A breakpoint's label wins over the client's width when they would overlap.
    if (own && state.breakpoints.some((b) => Math.abs(xOf(b.px) - xOf(state.clientWidth)) < 30)) own.classList.add(`${c}-nolabel`);
    let lastX = -99;
    for (const b of state.breakpoints) {
      const m = add(b.px, `${c}-bp`, `${b.kind === 'max' ? '≤' : '≥'}${b.px}`, `@media (${b.kind}-width: ${b.px}px): applies ${b.kind === 'max' ? 'at this width and narrower' : 'at this width and wider'}`);
      if (!m) continue;
      m.dataset.kind = b.kind;
      // Labels that would overlap keep their tick (and tooltip) only.
      const x = xOf(b.px);
      if (x - lastX < 30) m.classList.add(`${c}-nolabel`);
      else lastX = x;
    }
  };

  const paint = (s: WidthRulerState) => {
    state = s;
    paintMarks();
    const x = xOf(s.width);
    thumb.style.left = `${x}px`;
    fill.style.width = `${x}px`;
    thumb.setAttribute('aria-valuenow', String(s.width));
    value.textContent = `${s.width}px`;
    const custom = s.width !== s.clientWidth;
    el.classList.toggle('is-custom', custom);
    reset.style.visibility = custom ? '' : 'hidden';
    marks.querySelectorAll<HTMLElement>(`.${c}-bp`).forEach((m) => {
      const px = Number(m.dataset.px);
      m.classList.toggle('is-on', applies({ kind: m.dataset.kind as 'max' | 'min', px }, s.width));
    });
  };

  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    track.setPointerCapture?.(e.pointerId);
    thumb.focus({ preventScroll: true });
    el.classList.add('is-dragging');
    opts.onInput(widthAt(e.clientX));
    const move = (ev: PointerEvent) => opts.onInput(widthAt(ev.clientX));
    const up = (ev: PointerEvent) => {
      if (ev.type === 'pointerup') opts.onInput(widthAt(ev.clientX));
      el.classList.remove('is-dragging');
      track.removeEventListener('pointermove', move);
      track.removeEventListener('pointerup', up);
      track.removeEventListener('pointercancel', up);
    };
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', up);
    track.addEventListener('pointercancel', up);
  });
  track.addEventListener('dblclick', () => opts.onReset());
  thumb.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 10 : 1;
    const to =
      e.key === 'ArrowLeft' || e.key === 'ArrowDown'
        ? state.width - step
        : e.key === 'ArrowRight' || e.key === 'ArrowUp'
          ? state.width + step
          : e.key === 'Home'
            ? RULER_MIN
            : e.key === 'End'
              ? RULER_MAX
              : null;
    if (to === null) return;
    e.preventDefault();
    opts.onInput(Math.min(RULER_MAX, Math.max(RULER_MIN, to)));
  });

  return { el, paint };
}
