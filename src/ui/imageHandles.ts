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
 * - Double-clicking a handle resets the width (back to auto / inherited).
 * - Centered images grow on both sides, so the drag distance counts twice.
 */
import type { Component, Editor } from 'grapesjs';
import { closestCard, commitImageSize, commitImageWidth, getCardSettings, ownImageHeight, setImageSize, setImageWidth } from '../components/IconCard';
import { isInMahRow } from '../components/MahRow';
import { isStackedPosition } from '../components/iconCardMjml';
import { setSlotSizing } from '../layout/rowOps';
import { createBinding } from '../inspector/binding';
import { ownValues } from './canvasInspector';
import { openCanvasInlineEdit } from './canvasInlineEdit';
import { Tier, getOverrides, getResponsive } from '../responsive';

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
  position: absolute; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; box-sizing: border-box;
  background: #fff; border: 1.5px solid var(--mj-accent, #0d99ff); border-radius: 2.5px; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
  pointer-events: auto; touch-action: none; transition: transform .12s, background-color .12s;
}
/* Invisible 18px hit target. */
.${CLS}-h::before { content: ''; position: absolute; left: 50%; top: 50%; width: 18px; height: 18px; transform: translate(-50%, -50%); }
.${CLS}-h:hover { transform: scale(1.15); }
.${CLS}-h.is-active { background: var(--mj-accent, #0d99ff); transform: scale(1.15); }
.${CLS}-h[data-h="nw"] { left: 0; top: 0; cursor: nwse-resize; }
.${CLS}-h[data-h="se"] { left: 100%; top: 100%; cursor: nwse-resize; }
.${CLS}-h[data-h="ne"] { left: 100%; top: 0; cursor: nesw-resize; }
.${CLS}-h[data-h="sw"] { left: 0; top: 100%; cursor: nesw-resize; }
.${CLS}-h[data-h="w"], .${CLS}-h[data-h="e"] { top: 50%; width: 6px; height: 20px; margin: -10px 0 0 -3px; border-radius: 999px; cursor: ew-resize; }
.${CLS}-h[data-h="w"]::before, .${CLS}-h[data-h="e"]::before { height: 28px; }
.${CLS}-h[data-h="w"] { left: 0; }
.${CLS}-h[data-h="e"] { left: 100%; }
/* Size pill: bottom-centre, 6px below; inside bottom-right near the frame's bottom. */
.${CLS}-label {
  position: absolute; left: 50%; top: 100%; transform: translate(-50%, 6px); white-space: nowrap;
  display: inline-flex; align-items: center; gap: 3px; padding: 2px 6px; border-radius: 4px;
  background: var(--mj-accent, #0d99ff); color: var(--mj-accent-fg, #fff);
  font: 500 10.5px/15px var(--mj-font, Inter, Helvetica, Arial, sans-serif); font-variant-numeric: tabular-nums;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.24); pointer-events: auto;
}
.${CLS}-dim { padding: 0 2px; border-radius: 2px; }
.${CLS}-dim[data-editable] { cursor: text; }
.${CLS}-dim[data-editable]:hover { background: rgba(255, 255, 255, 0.22); }
.${CLS}-sep { opacity: 0.75; pointer-events: none; }
.${CLS}-label[data-place="inside"] { left: auto; right: 4px; top: auto; bottom: 4px; transform: none; }
.${CLS}-tier {
  padding: 0 5px; border-radius: 3px; font-size: 10px; font-weight: 600; line-height: 14px; text-transform: capitalize;
  background: rgba(255, 255, 255, 0.22); color: inherit;
}
.${CLS}-label[data-override] { background: var(--mj-override, #b8478f); color: #fff; }
body.${CLS}-dragging, body.${CLS}-dragging * { user-select: none !important; }
@media (prefers-reduced-motion: reduce) { .${CLS}-h { transition: none; } .${CLS}-h:hover, .${CLS}-h.is-active { transform: none; } }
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

/** Drop the image's own width on the current tier (one undo step). */
export function resetImageWidth(editor: Editor, image: Component) {
  const ctrl = getResponsive(editor);
  const tier = ctrl.getTier();
  if (ctrl.isOverrideTier(tier)) setImageWidth(editor, image, tier, null);
  else if (image.getAttributes().width !== undefined) image.removeAttributes(['width']);
}

/** The rendered `<img>` of an image component. */
const imgOf = (cmp: Component) => {
  const el = cmp.getEl() as HTMLElement | undefined;
  if (!el) return null;
  return (el.tagName === 'IMG' ? el : el.querySelector('img')) as HTMLImageElement | null;
};

/** The image's own width on `tier` (null = inherits / auto). */
function ownWidth(editor: Editor, image: Component, tier: Tier): number | null {
  const raw = getResponsive(editor).isOverrideTier(tier) ? getOverrides(image)[tier]?.width : image.getAttributes().width;
  const n = parseFloat(String(raw ?? ''));
  return n > 0 ? Math.round(n) : null;
}

/** Does the image grow on both sides when its width changes? */
function growsBothSides(image: Component) {
  const card = closestCard(image);
  if (card) return isStackedPosition(getCardSettings(card).position);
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
    el.title = 'Drag to resize (a set height scales with it) · Shift: free aspect ratio · Alt snaps to 4px · double-click resets';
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

  let currentSel: Component | undefined;
  let lastW = 0;
  let lastH = 0;

  const stylableOf = (cmp?: Component | null): string[] => {
    const s = cmp?.get?.('stylable');
    return Array.isArray(s) ? (s as unknown as string[]) : [];
  };
  const canEditDim = (cmp: Component | undefined, dim: 'width' | 'height'): boolean => {
    if (!cmp) return false;
    const t = String(cmp.get('type') || '');
    if (dim === 'width' && t === 'mj-image') return true;
    return stylableOf(cmp).includes(dim);
  };

  /** `580 × 12` (with double-click editable W/H spans) + a separate tier chip on Tablet/Desktop. */
  const setLabel = (text: string, dims?: { w: number; h: number; cmp?: Component }) => {
    const tier = getResponsive(editor).getTier();
    label.innerHTML = '';
    if (dims) {
      const wSpan = document.createElement('span');
      wSpan.className = `${CLS}-dim`;
      wSpan.dataset.dim = 'width';
      wSpan.textContent = String(dims.w);
      if (canEditDim(dims.cmp, 'width')) {
        wSpan.setAttribute('data-editable', '');
        wSpan.title = 'Width — double-click to edit';
      }
      const sep = document.createElement('span');
      sep.className = `${CLS}-sep`;
      sep.textContent = '×';
      const hSpan = document.createElement('span');
      hSpan.className = `${CLS}-dim`;
      hSpan.dataset.dim = 'height';
      hSpan.textContent = String(dims.h);
      if (canEditDim(dims.cmp, 'height')) {
        hSpan.setAttribute('data-editable', '');
        hSpan.title = 'Height — double-click to edit';
      }
      label.append(wSpan, sep, hSpan);
    } else {
      label.textContent = text;
    }
    if (!getResponsive(editor).isOverrideTier(tier)) {
      label.removeAttribute('data-override');
      return;
    }
    label.setAttribute('data-override', '');
    const chip = document.createElement('span');
    chip.className = `${CLS}-tier`;
    chip.textContent = tier;
    label.appendChild(chip);
  };
  /** Flip the pill inside when there's no room under the element. */
  const placeLabel = (boxBottom: number, clipHeight: number) => {
    const room = clipHeight - boxBottom;
    if (room < 6 + 19 + 4) label.setAttribute('data-place', 'inside');
    else label.removeAttribute('data-place');
  };

  const position = () => {
    raf = 0;
    const sel = editor.getSelected() as Component | undefined;
    currentSel = sel;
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
    // Scrolled completely out of the frame's viewport.
    if (r.bottom * zoom <= 0 || r.top * zoom >= fr.height) return hide();
    const top = fr.top - cv.top + r.top * zoom;
    const height = r.height * zoom;
    Object.assign(box.style, {
      left: `${fr.left - cv.left + r.left * zoom}px`,
      top: `${top}px`,
      width: `${r.width * zoom}px`,
      height: `${height}px`,
    });
    if (!dragging) {
      lastW = Math.round(r.width);
      lastH = Math.round(r.height);
      setLabel(`${lastW} × ${lastH}`, { w: lastW, h: lastH, cmp: sel });
    }
    placeLabel(Math.min(top + height, fr.bottom - cv.top), Math.min(cv.height, fr.bottom - cv.top));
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
    const before = ownWidth(editor, image, tier);
    const startW = img.getBoundingClientRect().width;
    const zoom = (Canvas.getZoom?.() || 100) / 100;
    const dir = handle.includes('w') ? -1 : 1;
    const factor = growsBothSides(image) ? 2 : 1;
    // Cap at the space the image's container gives it.
    const parentEl = image.parent()?.getEl() as HTMLElement | undefined;
    const maxW = Math.max(MIN_WIDTH, Math.round(parentEl?.getBoundingClientRect().width || 2000));
    const startX = ev.clientX;
    let width = Math.round(startW);
    // A fixed px height keeps the aspect ratio unless Shift is held.
    const beforeH = ownImageHeight(editor, image, tier);
    const baseW = startW;
    let height: number | undefined;
    let pending = 0;

    dragging = true;
    handleEl.classList.add('is-active');
    document.body.classList.add(`${CLS}-dragging`);
    // The floating toolbar hides while a handle drags.
    editor.trigger('canvas:updateTools');
    document.body.style.cursor = getComputedStyle(handleEl).cursor;
    (Canvas as any).toggleFramesEvents?.(false);
    try {
      handleEl.setPointerCapture(ev.pointerId);
    } catch {
      // not supported
    }

    const apply = () => {
      pending = 0;
      setImageSize(editor, image, tier, height === undefined ? { width } : { width, height }, { transient: true });
      schedule();
    };

    const onMove = (e: PointerEvent) => {
      const dx = ((e.clientX - startX) / zoom) * dir * factor;
      let next = startW + dx;
      if (e.altKey) next = Math.round(next / SNAP) * SNAP;
      next = Math.round(Math.min(Math.max(next, MIN_WIDTH), maxW));
      const nextH = beforeH && !e.shiftKey ? Math.max(1, Math.round((beforeH * next) / baseW)) : beforeH ?? undefined;
      if (next === width && nextH === height) return;
      width = next;
      height = nextH;
      setLabel(`${width} px`);
      if (!pending) pending = requestAnimationFrame(apply);
    };
    const onUp = () => {
      handleEl.removeEventListener('pointermove', onMove);
      handleEl.removeEventListener('pointerup', onUp);
      handleEl.removeEventListener('pointercancel', onUp);
      if (pending) cancelAnimationFrame(pending), (pending = 0);
      dragging = false;
      handleEl.classList.remove('is-active');
      document.body.classList.remove(`${CLS}-dragging`);
      document.body.style.cursor = '';
      (Canvas as any).toggleFramesEvents?.(true);
      if (width !== Math.round(startW)) {
        const size = height === undefined ? { width } : { width, height };
        commitImageSize(editor, image, tier, size, height === undefined ? { width: before } : { width: before, height: beforeH });
      }
      editor.trigger('component:resize');
      editor.trigger('canvas:updateTools');
      schedule();
    };
    handleEl.addEventListener('pointermove', onMove);
    handleEl.addEventListener('pointerup', onUp);
    handleEl.addEventListener('pointercancel', onUp);
  });

  // Double-click a handle: back to the image's natural / inherited width.
  // Double-click W or H in the size pill: inline-edit that dimension on any element!
  box.addEventListener('dblclick', (ev) => {
    const targetEl = ev.target as HTMLElement;
    const dimEl = targetEl.closest<HTMLElement>(`.${CLS}-dim[data-editable]`);
    if (dimEl && currentSel) {
      const dim = dimEl.dataset.dim as 'width' | 'height';
      const cmp = currentSel;
      ev.preventDefault();
      ev.stopPropagation();
      const binding = createBinding(editor, cmp);
      const inRowCol = dim === 'width' && cmp.get('type') === 'mj-column' && isInMahRow(cmp);
      const curAttr = binding.get(dim).value.trim();
      const initial = curAttr || `${dim === 'width' ? lastW : lastH}px`;
      openCanvasInlineEdit({
        anchor: dimEl,
        value: initial,
        defaultUnit: inRowCol ? '%' : 'px',
        allowedUnits: ['px', '%'],
        keywords: inRowCol ? ['auto', 'hug', 'fill'] : ['auto'],
        min: 1,
        ariaLabel: dim === 'width' ? 'Element width' : 'Element height',
        onCommit: (parsed) => {
          if (dim === 'width' && isImage(cmp)) {
            const tier = getResponsive(editor).getTier();
            const before = ownWidth(editor, cmp, tier);
            if (parsed.keyword === 'auto' || !parsed.formatted) {
              resetImageWidth(editor, cmp);
            } else if (parsed.number !== null) {
              commitImageWidth(editor, cmp, tier, Math.max(MIN_WIDTH, parsed.number), before);
            }
            editor.trigger('component:resize');
            schedule();
            return;
          }
          if (inRowCol) {
            if (parsed.keyword === 'hug' || parsed.keyword === 'auto') setSlotSizing(cmp, 'hug');
            else if (parsed.keyword === 'fill' || !parsed.formatted) setSlotSizing(cmp, 'fill');
            else setSlotSizing(cmp, 'fixed', parsed.formatted);
            editor.trigger('component:resize');
            schedule();
            return;
          }
          const before = ownValues(binding, [dim]);
          const val = parsed.keyword === 'auto' ? '' : parsed.formatted;
          binding.commit({ [dim]: val }, before);
          editor.trigger('component:resize');
          schedule();
        },
      });
      return;
    }

    const isHandle = targetEl.closest(`.${CLS}-h`);
    const image = target;
    if (!isHandle || !image) return;
    ev.preventDefault();
    ev.stopPropagation();
    resetImageWidth(editor, image);
    schedule();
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
  // Panels resizing / the code dock opening move the canvas; dragging the
  // frame's own grips resizes the wrapper.
  const canvasEl = Canvas.getElement?.() as HTMLElement | undefined;
  let ro: ResizeObserver | null = null;
  if (canvasEl && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(schedule);
    ro.observe(canvasEl);
    const wrapper = canvasEl.querySelector('.gjs-frame-wrapper');
    wrapper && ro.observe(wrapper);
  }
  schedule();

  const destroy = () => {
    if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    window.removeEventListener('resize', schedule);
    ro?.disconnect();
    clip.remove();
  };
  editor.on('destroy', destroy);
  return {
    el: clip,
    update: schedule,
    destroy,
  };
}
