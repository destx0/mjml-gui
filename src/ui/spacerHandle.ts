/**
 * On-canvas height handle for `<mj-spacer>`: a pill on the spacer's bottom
 * edge. Dragging sets its height on the current tier (live, one undo step
 * on release); Shift snaps to 4px, double-click resets to 20px, arrow keys
 * nudge by 1px (Shift: 4px).
 */
import type { Component, Editor } from 'grapesjs';
import { createBinding } from '../inspector/binding';
import { cancelRaf, canvasBusy, getCanvasGeometry, ownValues, raf, toRect } from './canvasInspector';
import { openCanvasInlineEdit } from './canvasInlineEdit';

const CLS = 'mjsh';
export const SPACER_MIN = 4;
export const SPACER_DEFAULT = 20;
const SNAP = 4;

export const SPACER_HANDLE_CSS = `
.${CLS}-clip { position: fixed; pointer-events: none; overflow: hidden; z-index: 4; }
.${CLS}-clip[hidden], .${CLS}-clip [hidden] { display: none; }
.${CLS}-fill {
  position: absolute; box-sizing: border-box; pointer-events: none;
  background: color-mix(in srgb, var(--mj-accent, #2f7fae) 10%, transparent);
  background-image: repeating-linear-gradient(-45deg, color-mix(in srgb, var(--mj-accent, #2f7fae) 16%, transparent) 0 1px, transparent 1px 6px);
}
.${CLS}-handle {
  position: absolute; width: 32px; height: 6px; margin: -3px 0 0 -16px; box-sizing: border-box; border-radius: 999px;
  background: #fff; border: 1.5px solid var(--mj-accent, #2f7fae); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
  pointer-events: auto; touch-action: none; cursor: ns-resize; outline: none; transition: transform .12s, background-color .12s;
}
/* 44×18 hit target. */
.${CLS}-handle::before { content: ''; position: absolute; left: 50%; top: 50%; width: 44px; height: 18px; transform: translate(-50%, -50%); }
.${CLS}-handle:hover { transform: scale(1.1); }
.${CLS}-handle.is-active { background: var(--mj-accent, #2f7fae); }
.${CLS}-handle:focus-visible { box-shadow: 0 0 0 2px var(--mj-accent, #2f7fae); }
.${CLS}-readout {
  position: absolute; transform: translate(0, -50%); padding: 2px 6px; border-radius: 4px; white-space: nowrap; pointer-events: auto; cursor: text;
  background: var(--mj-accent, #2f7fae); color: var(--mj-accent-fg, #fff);
  font: 500 10.5px/15px var(--mj-font, system-ui, sans-serif); font-variant-numeric: tabular-nums; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.24);
}
.${CLS}-readout:hover { filter: brightness(1.1); }
body.${CLS}-dragging, body.${CLS}-dragging * { cursor: ns-resize !important; user-select: none !important; }
@media (prefers-reduced-motion: reduce) { .${CLS}-handle { transition: none; } .${CLS}-handle:hover { transform: none; } }
`;

const ensureCss = () => {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjml-spacer-handle]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjml-spacer-handle', '');
  style.textContent = SPACER_HANDLE_CSS;
  document.head.appendChild(style);
};

/** Next spacer height for a drag of `dy` frame px (pure). */
export function spacerHeightFor(start: number, dy: number, { shift = false } = {}): number {
  let h = start + dy;
  if (shift) h = Math.round(h / SNAP) * SNAP;
  return Math.max(SPACER_MIN, Math.round(h));
}

const isSpacer = (cmp?: Component | null) => cmp?.get('type') === 'mj-spacer';

export function mountSpacerHandle(editor: Editor) {
  ensureCss();
  const { Canvas } = editor;
  const clip = document.createElement('div');
  clip.className = `${CLS}-clip`;
  clip.hidden = true;
  const fill = document.createElement('div');
  fill.className = `${CLS}-fill`;
  const handle = document.createElement('div');
  handle.className = `${CLS}-handle`;
  handle.tabIndex = 0;
  handle.setAttribute('role', 'slider');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-label', 'Spacer height');
  handle.setAttribute('aria-valuemin', String(SPACER_MIN));
  handle.title = 'Spacer height — drag to change · Shift snaps to 4px · double-click resets';
  const readout = document.createElement('div');
  readout.className = `${CLS}-readout`;
  readout.title = 'Spacer height — double-click to edit';
  readout.hidden = true;
  clip.append(fill, handle, readout);
  document.body.appendChild(clip);

  let target: Component | undefined;
  let height = 0;
  let dragging = false;
  let frame = 0;
  let destroyed = false;
  const schedule = () => {
    if (!frame && !destroyed) frame = raf(position);
  };

  function position() {
    frame = 0;
    const sel = editor.getSelected() as Component | undefined;
    target = isSpacer(sel) ? sel : undefined;
    const el = target?.getEl() as HTMLElement | undefined;
    const geo = target ? getCanvasGeometry(editor) : null;
    if (!target || !el?.getBoundingClientRect || !geo || (canvasBusy(editor) && !dragging)) {
      clip.hidden = true;
      return;
    }
    const r = toRect(el.getBoundingClientRect());
    if (!r.width || r.bottom <= 0 || r.top >= geo.frameHeight) {
      clip.hidden = true;
      return;
    }
    Object.assign(clip.style, {
      left: `${geo.clip.left}px`,
      top: `${geo.clip.top}px`,
      width: `${geo.clip.width}px`,
      height: `${geo.clip.height}px`,
    });
    const z = geo.zoom;
    const x = geo.offsetX + r.left * z;
    const y = geo.offsetY + r.top * z;
    Object.assign(fill.style, { left: `${x}px`, top: `${y}px`, width: `${r.width * z}px`, height: `${r.height * z}px` });
    const cx = x + (r.width * z) / 2;
    const by = y + r.height * z;
    Object.assign(handle.style, { left: `${cx}px`, top: `${by}px` });
    if (!dragging) height = Math.round(r.height);
    handle.setAttribute('aria-valuenow', String(height));
    handle.setAttribute('aria-valuetext', `${height} px`);
    handle.classList.toggle('is-active', dragging);
    readout.hidden = false;
    readout.textContent = `${height} px`;
    Object.assign(readout.style, { left: `${cx + 26}px`, top: `${by}px` });
    clip.hidden = false;
  }

  const commit = (cmp: Component, value: number | string, before: Record<string, string>) => {
    const binding = createBinding(editor, cmp);
    binding.commit({ height: typeof value === 'number' ? `${value}px` : value }, before);
    editor.trigger('component:resize');
    schedule();
  };

  readout.addEventListener('dblclick', (ev) => {
    const cmp = target;
    if (!cmp) return;
    ev.preventDefault();
    ev.stopPropagation();
    const binding = createBinding(editor, cmp);
    const before = ownValues(binding, ['height']);
    openCanvasInlineEdit({
      anchor: readout,
      value: String(height),
      defaultUnit: 'px',
      allowedUnits: ['px'],
      min: SPACER_MIN,
      ariaLabel: 'Spacer height',
      onCommit: (parsed) => {
        if (parsed.number === null) return;
        commit(cmp, Math.max(SPACER_MIN, Math.round(parsed.number)), before);
      },
    });
  });

  handle.addEventListener('pointerdown', (ev) => {
    const cmp = target;
    if (!cmp || ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const binding = createBinding(editor, cmp);
    const before = ownValues(binding, ['height']);
    const zoom = (Canvas.getZoom?.() || 100) / 100;
    const start = height;
    const startY = ev.clientY;
    let next = start;
    let pending = 0;
    dragging = true;
    document.body.classList.add(`${CLS}-dragging`);
    (Canvas as any).toggleFramesEvents?.(false);
    try {
      handle.setPointerCapture(ev.pointerId);
    } catch {
      // synthetic event
    }
    const apply = () => {
      pending = 0;
      binding.set({ height: `${next}px` }, { transient: true });
      schedule();
    };
    const onMove = (e: PointerEvent) => {
      const value = spacerHeightFor(start, (e.clientY - startY) / zoom, { shift: e.shiftKey });
      if (value === next) return;
      next = height = value;
      readout.textContent = `${value} px`;
      if (!pending) pending = raf(apply);
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      pending && cancelRaf(pending);
      pending = 0;
      dragging = false;
      document.body.classList.remove(`${CLS}-dragging`);
      (Canvas as any).toggleFramesEvents?.(true);
      if (next !== start) commit(cmp, next, before);
      schedule();
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  });

  handle.addEventListener('dblclick', (ev) => {
    const cmp = target;
    if (!cmp) return;
    ev.preventDefault();
    commit(cmp, SPACER_DEFAULT, ownValues(createBinding(editor, cmp), ['height']));
  });

  handle.addEventListener('keydown', (ev) => {
    const cmp = target;
    const dir = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0;
    if (!cmp || !dir) return;
    ev.preventDefault();
    ev.stopPropagation();
    const value = Math.max(SPACER_MIN, height + dir * (ev.shiftKey ? SNAP : 1));
    height = value;
    commit(cmp, value, ownValues(createBinding(editor, cmp), ['height']));
  });

  const EVENTS = [
    'component:toggled',
    'component:update',
    'component:styleUpdate',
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
  ].join(' ');
  editor.on(EVENTS, schedule);
  const onFrameLoad = ({ window: win }: { window?: Window } = {}) => {
    win?.addEventListener('scroll', schedule, { capture: true, passive: true });
    schedule();
  };
  editor.on('canvas:frame:load', onFrameLoad);
  try {
    Canvas.getWindow?.()?.addEventListener('scroll', schedule, { capture: true, passive: true });
  } catch {
    // no frame yet
  }
  window.addEventListener('resize', schedule);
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
    editor.off(EVENTS, schedule);
    editor.off('canvas:frame:load', onFrameLoad);
    window.removeEventListener('resize', schedule);
    ro?.disconnect();
    clip.remove();
  }
  editor.on('destroy', destroy);
  return { el: clip, update: schedule, destroy };
}
