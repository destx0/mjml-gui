/**
 * Seamless 2D side-drop engine + ghost-slot preview + auto-collapse for `<mah-row>`:
 *
 * - Hovering the left or right edge of an element/column while dragging any
 *   content block (from the Blocks panel OR moving an existing element) shows
 *   a vertical split indicator + translucent ghost column slot with the live
 *   next column ratio (50%, 33%, 25%…).
 * - On multi-item columns: outer edge splits the whole column; inner element
 *   edge splits just that element into a nested `<mah-row>` right in place!
 * - Dropping a content block directly onto `<mj-body>` auto-wraps it in an
 *   `<mj-section><mj-column>…</mj-column></mj-section>`.
 * - Removing/moving the last element out of a `<mah-row>` column auto-collapses
 *   the empty column (and unwraps single-column rows back to clean flow).
 */
import type { Component, Editor } from 'grapesjs';
import { isMahRow, type as typeMahRow } from '../components/MahRow';
import { getCanvasGeometry, toRect } from '../ui/canvasInspector';
import type { Rect } from '../ui/canvasInspector';
import {
  CONTENT_TYPES,
  SplitScope,
  SplitSide,
  collapseEmptyColumn,
  splitWithDrop,
} from './rowOps';

const CLS = 'mahr-drop';

export const AUTO_COLUMNS_CSS = `
.${CLS}-clip {
  position: fixed;
  pointer-events: none;
  overflow: hidden;
  z-index: 9;
}
.${CLS}-clip[hidden] { display: none; }
.${CLS}-ghost {
  position: absolute;
  box-sizing: border-box;
  border-radius: 5px;
  border: 1.5px dashed var(--mj-accent, #0d99ff);
  background: color-mix(in srgb, var(--mj-accent, #0d99ff) 14%, transparent);
  transition: left 90ms ease, top 90ms ease, width 90ms ease, height 90ms ease;
}
.${CLS}-bar {
  position: absolute;
  border-radius: 999px;
  background: var(--mj-accent, #0d99ff);
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.85), 0 2px 8px color-mix(in srgb, var(--mj-accent, #0d99ff) 55%, transparent);
}
.${CLS}-badge {
  position: absolute;
  transform: translate(-50%, -50%);
  padding: 2px 7px;
  border-radius: 999px;
  white-space: nowrap;
  background: var(--mj-accent, #0d99ff);
  color: var(--mj-accent-fg, #fff);
  font: 600 10.5px/15px var(--mj-font, system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
}
`;

function ensureCss() {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjml-auto-columns]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjml-auto-columns', '');
  style.textContent = AUTO_COLUMNS_CSS;
  document.head.appendChild(style);
}

const typeOf = (cmp?: Component | null) => String(cmp?.get?.('type') || '');

/** Pure 2D edge-zone hit test (all coordinates in frame viewport px). */
export function detectSideZone(
  x: number,
  y: number,
  colRect: Rect,
  elRect: Rect | null,
  childCount: number,
): { side: SplitSide; scope: SplitScope } | null {
  if (colRect.width < 48 || colRect.height < 12) return null;
  if (y < colRect.top - 4 || y > colRect.bottom + 4) return null;
  if (x < colRect.left - 8 || x > colRect.right + 8) return null;

  if (childCount <= 1 || !elRect) {
    const edge = Math.min(84, Math.max(24, colRect.width * 0.25));
    if (x <= colRect.left + edge) return { side: 'left', scope: 'column' };
    if (x >= colRect.right - edge) return { side: 'right', scope: 'column' };
    return null;
  }

  // Multi-item column: outer edge splits the whole column; inner element edge splits just that row!
  const colEdge = Math.min(36, Math.max(16, colRect.width * 0.13));
  if (x <= colRect.left + colEdge) return { side: 'left', scope: 'column' };
  if (x >= colRect.right - colEdge) return { side: 'right', scope: 'column' };

  if (y >= elRect.top && y <= elRect.bottom) {
    const elEdge = Math.min(84, Math.max(38, elRect.width * 0.28));
    if (x <= elRect.left + elEdge) return { side: 'left', scope: 'element' };
    if (x >= elRect.right - elEdge) return { side: 'right', scope: 'element' };
  }
  return null;
}

/** Check whether a dragged source (component or block content) is a content element that supports side-drop. */
function isSideDroppableSource(sorter: any, sourceModel: any): boolean {
  const srcType = typeOf(sourceModel);
  if (srcType) return CONTENT_TYPES.has(srcType);
  const raw = typeof sorter?.dropContent === 'function' ? sorter.dropContent() : sorter?.dropContent;
  if (typeof raw === 'string') {
    const m = /<((?:mj|mah)-[a-z0-9-]+)\b/i.exec(raw.trim());
    return !!(m && CONTENT_TYPES.has(m[1].toLowerCase()));
  }
  if (raw && typeof raw === 'object') {
    const first = Array.isArray(raw) ? raw[0] : raw;
    return CONTENT_TYPES.has(String(first?.type || first?.tagName || ''));
  }
  return false;
}

/** Resolve a DOM node inside the frame to its GrapesJS Component. */
function componentFromNode(node: Node | null | undefined): Component | undefined {
  let cur: any = node;
  while (cur && cur.nodeType !== 9) {
    const model = cur.__gjsv?.model;
    if (model) return model as Component;
    cur = cur.parentNode;
  }
  return undefined;
}

interface SideDropPlan {
  kind: 'split' | 'body-wrap';
  targetCmp: Component;
  hostEl: HTMLElement;
  side?: SplitSide;
  scope?: SplitScope;
  rect: Rect;
  nextCols?: number;
  bodyInsertIndex?: number;
}

export function mountAutoColumns(editor: Editor) {
  ensureCss();

  const clip = document.createElement('div');
  clip.className = `${CLS}-clip`;
  clip.hidden = true;
  const ghost = document.createElement('div');
  ghost.className = `${CLS}-ghost`;
  const bar = document.createElement('div');
  bar.className = `${CLS}-bar`;
  const badge = document.createElement('div');
  badge.className = `${CLS}-badge`;
  clip.append(ghost, bar, badge);
  document.body.appendChild(clip);

  let suppressCollapse = false;
  let inUndoRedo = false;

  const clearOverlay = () => {
    clip.hidden = true;
  };

  const paintOverlay = (plan: SideDropPlan) => {
    const geo = getCanvasGeometry(editor);
    if (!geo) {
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
    const X = (v: number) => geo.offsetX + v * z;
    const Y = (v: number) => geo.offsetY + v * z;
    const r = plan.rect;

    if (plan.kind === 'body-wrap') {
      const gx = X(r.left);
      const gy = Y(r.top);
      const gw = Math.max(40, r.width * z);
      const gh = Math.max(36, Math.min(72, r.height * z));
      Object.assign(ghost.style, { left: `${gx}px`, top: `${gy}px`, width: `${gw}px`, height: `${gh}px` });
      Object.assign(bar.style, { left: `${gx}px`, top: `${gy}px`, width: `${gw}px`, height: '3px' });
      badge.textContent = 'New section';
      Object.assign(badge.style, { left: `${gx + gw / 2}px`, top: `${gy + gh / 2}px` });
      clip.hidden = false;
      return;
    }

    const cols = Math.max(2, plan.nextCols || 2);
    const pct = Math.round(100 / cols);
    const ghostW = Math.max(28, Math.min(r.width * z * 0.45, (r.width * z) / cols));
    const gx = plan.side === 'left' ? X(r.left) : X(r.right) - ghostW;
    const gy = Y(r.top);
    const gh = Math.max(20, r.height * z);
    const bx = plan.side === 'left' ? X(r.left) - 1.5 : X(r.right) - 1.5;

    Object.assign(ghost.style, {
      left: `${gx}px`,
      top: `${gy}px`,
      width: `${ghostW}px`,
      height: `${gh}px`,
    });
    Object.assign(bar.style, {
      left: `${bx}px`,
      top: `${gy}px`,
      width: '3px',
      height: `${gh}px`,
    });
    badge.textContent = plan.scope === 'element' ? `Split row · ${pct}%` : `New column · ${pct}%`;
    Object.assign(badge.style, {
      left: `${gx + ghostW / 2}px`,
      top: `${gy + gh / 2}px`,
    });
    clip.hidden = false;
  };

  /** Convert MouseEvent to frame-viewport coordinates `(fx, fy)`. */
  const pointerInFrame = (ev: MouseEvent): { fx: number; fy: number } | null => {
    const frameEl = editor.Canvas.getFrameEl?.() as HTMLIFrameElement | undefined;
    const frameWin = editor.Canvas.getWindow?.();
    if (!frameEl || !frameWin) return null;
    if (ev.view === frameWin) {
      return { fx: ev.clientX, fy: ev.clientY };
    }
    const fr = frameEl.getBoundingClientRect();
    const zoom = (editor.Canvas.getZoom?.() || 100) / 100;
    return {
      fx: (ev.clientX - fr.left) / zoom,
      fy: (ev.clientY - fr.top) / zoom,
    };
  };

  const resolve = ({
    sorter,
    sourceModel,
    event,
  }: {
    sorter: any;
    target?: HTMLElement;
    targetModel?: Component;
    sourceModel?: Component;
    event: MouseEvent;
  }): SideDropPlan | null => {
    if (!isSideDroppableSource(sorter, sourceModel)) return null;
    const frameDoc = editor.Canvas.getDocument?.();
    const pt = pointerInFrame(event);
    if (!frameDoc || !pt) return null;

    const hitEl = frameDoc.elementFromPoint(pt.fx, pt.fy) as HTMLElement | null;
    const hitCmp = componentFromNode(hitEl);
    if (!hitCmp) return null;

    // 1. Direct drop onto empty <mj-body> (Canvas-first: drop Text/Image/Button straight onto empty canvas!)
    const hitType = typeOf(hitCmp);
    if (hitType === 'mj-body' || hitType === 'wrapper' || hitType === 'mjml') {
      let body: Component | undefined = hitType === 'mj-body' ? hitCmp : undefined;
      if (!body) {
        editor.getWrapper()?.onAll((c: Component) => !body && typeOf(c) === 'mj-body' && (body = c));
      }
      if (!body) return null;
      const sections = body.components().models as Component[];
      // Only intercept when canvas has no sections yet OR pointer isn't inside an existing section.
      const bodyEl = body.getEl?.() as HTMLElement | undefined;
      if (!bodyEl) return null;
      const rect = toRect(bodyEl.getBoundingClientRect());
      const insertRect: Rect =
        sections.length === 0
          ? { ...rect, top: rect.top + 16, height: 64, bottom: rect.top + 80 }
          : {
              ...rect,
              top: Math.max(rect.top, pt.fy - 20),
              height: 44,
              bottom: Math.max(rect.top, pt.fy - 20) + 44,
            };
      let insertIdx = sections.length;
      for (let i = 0; i < sections.length; i++) {
        const sEl = sections[i].getEl?.() as HTMLElement | undefined;
        if (!sEl) continue;
        const sr = sEl.getBoundingClientRect();
        if (pt.fy < sr.top + sr.height / 2) {
          insertIdx = i;
          break;
        }
      }
      const plan: SideDropPlan = {
        kind: 'body-wrap',
        targetCmp: body,
        hostEl: bodyEl,
        rect: insertRect,
        bodyInsertIndex: insertIdx,
      };
      paintOverlay(plan);
      return plan;
    }

    // 2. Find enclosing `<mj-column>` and direct content child under pointer.
    let col: Component | undefined;
    let leafContent: Component | undefined;
    for (let cur: Component | undefined = hitCmp; cur; cur = cur.parent()) {
      const t = typeOf(cur);
      if (!leafContent && CONTENT_TYPES.has(t) && typeOf(cur.parent()) === 'mj-column') {
        leafContent = cur;
      }
      if (t === 'mj-column') {
        col = cur;
        break;
      }
    }
    if (!col) return null;

    // Never side-drop an element onto itself or onto its own sole column!
    if (sourceModel) {
      if (sourceModel === col || sourceModel === leafContent) return null;
      if (sourceModel.parent() === col && col.components().length <= 1) return null;
      // Also prevent dropping a parent into its own descendant.
      for (let p: Component | undefined = col; p; p = p.parent()) {
        if (p === sourceModel) return null;
      }
    }

    const colEl = col.getEl?.() as HTMLElement | undefined;
    if (!colEl) return null;
    const colRect = toRect(colEl.getBoundingClientRect());
    const elEl = leafContent?.getEl?.() as HTMLElement | undefined;
    const elRect = elEl ? toRect(elEl.getBoundingClientRect()) : null;
    const childCount = col.components().length;

    const zone = detectSideZone(pt.fx, pt.fy, colRect, elRect, childCount);
    if (!zone) return null;

    const targetCmp = zone.scope === 'element' && leafContent ? leafContent : col;
    const targetRect = zone.scope === 'element' && elRect ? elRect : colRect;
    const parentRow = isMahRow(col.parent()) ? col.parent() : undefined;
    const currentCols =
      zone.scope === 'element' ? 1 : parentRow ? parentRow.components().length : Math.max(1, col.parent()?.components().length || 1);

    const plan: SideDropPlan = {
      kind: 'split',
      targetCmp,
      hostEl: (targetCmp.getEl?.() as HTMLElement) || colEl,
      side: zone.side,
      scope: zone.scope,
      rect: targetRect,
      nextCols: currentCols + 1,
    };
    paintOverlay(plan);
    return plan;
  };

  const commit = (plan: SideDropPlan, payload: any): Component | undefined => {
    clearOverlay();
    suppressCollapse = true;
    try {
      if (plan.kind === 'body-wrap') {
        const body = plan.targetCmp;
        const addedSec: any = body.components().add(
          { tagName: 'mj-section', type: 'mj-section' },
          { at: plan.bodyInsertIndex ?? body.components().length },
        );
        const sec = (Array.isArray(addedSec) ? addedSec[0] : addedSec) as Component;
        const isRowPayload =
          (typeof payload === 'string' && /^<mah-row\b/i.test(payload.trim())) ||
          (payload && typeof payload === 'object' && typeOf(payload) === typeMahRow);

        if (isRowPayload) {
          if (typeof payload.move === 'function') {
            const oldP = payload.parent();
            payload.move(sec, { at: 0 });
            if (oldP && typeOf(oldP) === 'mj-column') collapseEmptyColumn(oldP);
            editor.select(payload);
            return payload;
          }
          const added = sec.components().add(payload, { at: 0 });
          const created = (Array.isArray(added) ? added[0] : added) as Component;
          created && editor.select(created);
          return created;
        }

        const addedCol: any = sec.components().add({ tagName: 'mj-column', type: 'mj-column' }, { at: 0 });
        const col = (Array.isArray(addedCol) ? addedCol[0] : addedCol) as Component;
        if (typeof payload.move === 'function') {
          const oldP = payload.parent();
          payload.move(col, { at: 0 });
          if (oldP && typeOf(oldP) === 'mj-column') collapseEmptyColumn(oldP);
          editor.select(payload);
          return payload;
        }
        const added = col.components().add(payload, { at: 0 });
        const created = (Array.isArray(added) ? added[0] : added) as Component;
        created && editor.select(created);
        return created;
      }

      return splitWithDrop(editor, plan.targetCmp, payload, plan.side || 'right', plan.scope || 'column');
    } finally {
      suppressCollapse = false;
    }
  };

  const em = editor.getModel() as any;
  em.__mahSideDrop = { resolve, commit, clear: clearOverlay };

  // Auto-collapse empty columns inside `<mah-row>` when a user deletes or drags out the last item.
  const onUndoStart = () => {
    inUndoRedo = true;
    queueMicrotask(() => {
      inUndoRedo = false;
    });
  };
  const checkEmptyCol = (col?: Component | null) => {
    if (!col || suppressCollapse || inUndoRedo) return;
    if (typeOf(col) !== 'mj-column' || !isMahRow(col.parent())) return;
    queueMicrotask(() => {
      if (suppressCollapse || inUndoRedo) return;
      if (col.parent() && isMahRow(col.parent()) && col.components().length === 0) {
        collapseEmptyColumn(col);
      }
    });
  };
  const onRemoveBefore = (cmp: Component) => {
    if (suppressCollapse || inUndoRedo) return;
    checkEmptyCol(cmp?.parent?.());
  };
  const onDragEnd = () => {
    if (suppressCollapse || inUndoRedo) return;
    queueMicrotask(() => {
      if (suppressCollapse || inUndoRedo) return;
      const rows = editor.getWrapper()?.findType?.(typeMahRow) || [];
      for (const row of rows) {
        const cols = (row.components().models as Component[]).slice();
        for (const c of cols) {
          if (typeOf(c) === 'mj-column' && c.components().length === 0) {
            collapseEmptyColumn(c);
          }
        }
      }
    });
  };
  editor.on('undo redo', onUndoStart);
  editor.on('component:remove:before', onRemoveBefore);
  editor.on('sorter:drag:end', onDragEnd);

  const destroy = () => {
    if (em.__mahSideDrop?.clear === clearOverlay) delete em.__mahSideDrop;
    editor.off('undo redo', onUndoStart);
    editor.off('component:remove:before', onRemoveBefore);
    editor.off('sorter:drag:end', onDragEnd);
    clip.remove();
  };
  editor.on('destroy', destroy);

  return { destroy, clear: clearOverlay };
}
