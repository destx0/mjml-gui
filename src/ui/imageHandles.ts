/**
 * Figma-style resize handles for images on the canvas.
 *
 * The selected `<mj-image>`'s element is its whole table row, so the core
 * resizer (which wraps the selected element) can't frame the picture itself.
 * This overlay sits on top of the canvas, frames the actual `<img>`, and
 * drags its width on the current device tier:
 *
 * - Mobile writes the `width` attribute; Tablet/Desktop write overrides.
 * - While dragging, changes skip the undo stack; releasing commits one step.
 * - A live label shows the width; Shift snaps to 4px steps.
 * - Centered images grow on both sides, so the drag distance counts twice.
 */
import type { Component, Editor } from 'grapesjs';
import { closestCard, commitImageWidth, getCardSettings, setImageWidth } from '../components/IconCard';
import { getOverrides, getResponsive, isOverrideTier } from '../responsive';

const CLS = 'mjih';
const MIN_WIDTH = 8;
const SNAP = 4;
type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'w' | 'e';
const HANDLES: Handle[] = ['nw', 'ne', 'sw', 'se', 'w', 'e'];

export const IMAGE_HANDLES_CSS = `
.${CLS}-clip { position: fixed; pointer-events: none; overflow: hidden; z-index: 4; }
.${CLS}-box { position: absolute; pointer-events: none; box-shadow: inset 0 0 0 1px var(--mj-accent, #0d99ff); }
.${CLS}-box[hidden] { display: none; }
.${CLS}-box[data-mode="size"] { box-shadow: none; }
.${CLS}-box[data-mode="size"] .${CLS}-h { display: none; }
.${CLS}-h {
  position: absolute; width: 8px; height: 8px; margin: -4px 0 0 -4px; box-sizing: border-box;
  background: #fff; border: 1px solid var(--mj-accent, #0d99ff); border-radius: 1px; pointer-events: auto; touch-action: none;
}
.${CLS}-h[data-h="nw"] { left: 0; top: 0; cursor: nwse-resize; }
.${CLS}-h[data-h="se"] { left: 100%; top: 100%; cursor: nwse-resize; }
.${CLS}-h[data-h="ne"] { left: 100%; top: 0; cursor: nesw-resize; }
.${CLS}-h[data-h="sw"] { left: 0; top: 100%; cursor: nesw-resize; }
.${CLS}-h[data-h="w"], .${CLS}-h[data-h="e"] { top: 50%; width: 6px; height: 16px; margin: -8px 0 0 -3px; border-radius: 3px; cursor: ew-resize; }
.${CLS}-h[data-h="w"] { left: 0; }
.${CLS}-h[data-h="e"] { left: 100%; }
.${CLS}-label {
  position: absolute; left: 50%; top: 100%; transform: translate(-50%, 6px); white-space: nowrap;
  background: var(--mj-accent, #0d99ff); color: var(--mj-accent-fg, #fff); font: 500 11px/16px var(--mj-font, Inter, Helvetica, Arial, sans-serif);
  padding: 0 5px; border-radius: 3px; pointer-events: none; font-variant-numeric: tabular-nums;
}
.${CLS}-label i { font-style: normal; opacity: 0.75; margin-left: 4px; }
body.${CLS}-dragging, body.${CLS}-dragging * { user-select: none !important; }
`;

let styleEl: HTMLStyleElement | null = null;
const ensureCss = () => {
  if (styleEl || typeof document === 'undefined') return;
  styleEl = document.createElement('style');
  styleEl.setAttribute('data-mjml-image-handles', '');
  styleEl.textContent = IMAGE_HANDLES_CSS;
  document.head.appendChild(styleEl);
};

const isImage = (cmp?: Component | null) => cmp?.get('type') === 'mj-image';

/** The rendered `<img>` of an image component. */
const imgOf = (cmp: Component) => {
  const el = cmp.getEl() as HTMLElement | undefined;
  if (!el) return null;
  return (el.tagName === 'IMG' ? el : el.querySelector('img')) as HTMLImageElement | null;
};

/** The image's own width on `tier` (null = inherits / auto). */
function ownWidth(image: Component, tier: string): number | null {
  const raw = isOverrideTier(tier as any) ? getOverrides(image)[tier as 'tablet' | 'desktop']?.width : image.getAttributes().width;
  const n = parseFloat(String(raw ?? ''));
  return n > 0 ? Math.round(n) : null;
}

/** Does the image grow on both sides when its width changes? */
function growsBothSides(image: Component) {
  const card = closestCard(image);
  if (card) return getCardSettings(card).position === 'top';
  const align = image.getAttributes().align || 'center';
  return align === 'center';
}

export function mountImageHandles(editor: Editor) {
  ensureCss();
  const { Canvas } = editor;
  const clip = document.createElement('div');
  clip.className = `${CLS}-clip`;
  const box = document.createElement('div');
  box.className = `${CLS}-box`;
  box.hidden = true;
  const label = document.createElement('div');
  label.className = `${CLS}-label`;
  HANDLES.forEach((h) => {
    const el = document.createElement('div');
    el.className = `${CLS}-h`;
    el.dataset.h = h;
    el.title = 'Drag to resize · Shift snaps to 4px';
    box.appendChild(el);
  });
  box.appendChild(label);
  clip.appendChild(box);
  document.body.appendChild(clip);

  let target: Component | undefined;
  let dragging = false;
  let raf = 0;

  const hide = () => {
    box.hidden = true;
  };

  const tierLabel = () => {
    const tier = getResponsive(editor).getTier();
    return tier === 'mobile' ? '' : `<i>${tier}</i>`;
  };

  const position = () => {
    raf = 0;
    const sel = editor.getSelected() as Component | undefined;
    target = isImage(sel) ? sel : undefined;
    // Images get handles; anything else just the Figma-style size label.
    const img = target ? imgOf(target) : (sel?.getEl() as HTMLElement | undefined);
    box.dataset.mode = target ? 'image' : 'size';
    const frameEl = Canvas.getFrameEl?.() as HTMLIFrameElement | undefined;
    const canvasEl = (Canvas.getElement?.() as HTMLElement | undefined) || frameEl?.parentElement || undefined;
    const isBody = !sel || ['wrapper', 'mjml', 'mj-body'].includes(String(sel.get('type')));
    if (isBody || !img || !frameEl || !canvasEl || editor.getModel().isEditing?.()) return hide();
    // Hidden while previewing.
    if (document.querySelector('.mjml-preview')) return hide();
    const cv = canvasEl.getBoundingClientRect();
    Object.assign(clip.style, { left: `${cv.left}px`, top: `${cv.top}px`, width: `${cv.width}px`, height: `${cv.height}px` });
    const zoom = (Canvas.getZoom?.() || 100) / 100;
    const fr = frameEl.getBoundingClientRect();
    const r = img.getBoundingClientRect();
    if (!r.width || !r.height) return hide();
    Object.assign(box.style, {
      left: `${fr.left - cv.left + r.left * zoom}px`,
      top: `${fr.top - cv.top + r.top * zoom}px`,
      width: `${r.width * zoom}px`,
      height: `${r.height * zoom}px`,
    });
    if (!dragging) label.innerHTML = `${Math.round(r.width)} × ${Math.round(r.height)}${tierLabel()}`;
    box.hidden = false;
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(position);
  };

  // --- Dragging ---------------------------------------------------------------
  box.addEventListener('pointerdown', (ev) => {
    const handle = (ev.target as HTMLElement).closest<HTMLElement>(`.${CLS}-h`)?.dataset.h as Handle | undefined;
    const image = target;
    const img = image && imgOf(image);
    if (!handle || !image || !img || ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const handleEl = ev.target as HTMLElement;
    const tier = getResponsive(editor).getTier();
    const before = ownWidth(image, tier);
    const startW = img.getBoundingClientRect().width;
    const zoom = (Canvas.getZoom?.() || 100) / 100;
    const dir = handle.includes('w') ? -1 : 1;
    const factor = growsBothSides(image) ? 2 : 1;
    // Cap at the space the image's container gives it.
    const parentEl = image.parent()?.getEl() as HTMLElement | undefined;
    const maxW = Math.max(MIN_WIDTH, Math.round(parentEl?.getBoundingClientRect().width || 2000));
    const startX = ev.clientX;
    let width = Math.round(startW);
    let pending = 0;

    dragging = true;
    document.body.classList.add(`${CLS}-dragging`);
    document.body.style.cursor = getComputedStyle(handleEl).cursor;
    (Canvas as any).toggleFramesEvents?.(false);
    try {
      handleEl.setPointerCapture(ev.pointerId);
    } catch {
      // not supported
    }

    const apply = () => {
      pending = 0;
      setImageWidth(editor, image, tier, width, { transient: true });
      schedule();
    };

    const onMove = (e: PointerEvent) => {
      const dx = ((e.clientX - startX) / zoom) * dir * factor;
      let next = startW + dx;
      if (e.shiftKey) next = Math.round(next / SNAP) * SNAP;
      next = Math.round(Math.min(Math.max(next, MIN_WIDTH), maxW));
      if (next === width) return;
      width = next;
      label.innerHTML = `${width} px${tierLabel()}`;
      if (!pending) pending = requestAnimationFrame(apply);
    };
    const onUp = () => {
      handleEl.removeEventListener('pointermove', onMove);
      handleEl.removeEventListener('pointerup', onUp);
      handleEl.removeEventListener('pointercancel', onUp);
      if (pending) cancelAnimationFrame(pending), (pending = 0);
      dragging = false;
      document.body.classList.remove(`${CLS}-dragging`);
      document.body.style.cursor = '';
      (Canvas as any).toggleFramesEvents?.(true);
      if (width !== Math.round(startW)) commitImageWidth(editor, image, tier, width, before);
      editor.trigger('component:resize');
      schedule();
    };
    handleEl.addEventListener('pointermove', onMove);
    handleEl.addEventListener('pointerup', onUp);
    handleEl.addEventListener('pointercancel', onUp);
  });

  // --- Keep the frame on the image -------------------------------------------
  [
    'component:toggled',
    'component:update',
    'component:styleUpdate',
    'canvas:tools:update',
    'canvas:frame:load',
    'frame:updated',
    'device:select',
    'change:device',
    'undo',
    'redo',
    'rte:enable',
    'rte:disable',
    'run:core:preview',
    'stop:core:preview',
  ].forEach((ev) => editor.on(ev, schedule));
  editor.on('canvas:frame:load', ({ window: win }: { window?: Window } = {}) => {
    win?.addEventListener('scroll', schedule, { passive: true });
    win?.addEventListener('load', schedule, true);
  });
  try {
    const win = Canvas.getWindow?.();
    win?.addEventListener('scroll', schedule, { passive: true });
    // Images finishing loading change their size.
    win?.addEventListener('load', schedule, true);
  } catch {
    // no frame yet
  }
  window.addEventListener('resize', schedule);
  // Panels resizing / the code dock opening move the canvas.
  const canvasEl = Canvas.getElement?.() as HTMLElement | undefined;
  if (canvasEl && typeof ResizeObserver !== 'undefined') new ResizeObserver(schedule).observe(canvasEl);
  schedule();

  return {
    el: clip,
    update: schedule,
    destroy() {
      clip.remove();
    },
  };
}
