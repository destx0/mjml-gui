/**
 * On-canvas controls for `<mah-row>` and fluid multi-column editing:
 *
 * - **Draggable column dividers**: live in the gap between adjacent columns of
 *   the active `<mah-row>`. Drag to resize with magnetic ratio snapping
 *   (`1/4`, `1/3`, `1/2`, `2/3`, `3/4`); double-click to equalize; Alt-drag to
 *   adjust row `gap` directly on the canvas.
 * - **Column width & gap pills**: double-click any column pill (`50%`, `Hug`,
 *   `180px`) or gap pill (`12px`) to edit inline via `openCanvasInlineEdit`.
 * - **Edge `+` rails**: subtle left/right `+` buttons on the selected element
 *   or column open a 1-click quick-insert popover (Text, Image, Button, Card)
 *   to split and add an adjacent column without dragging.
 */
import type { Component, Editor } from 'grapesjs';
import {
  closestMahRow,
  getRowSettings,
  isMahRow,
  slotSizingOf,
} from '../components/MahRow';
import {
  CONTENT_TYPES,
  MIN_COL_PCT,
  SplitSide,
  applyDividerResize,
  equalizeRow,
  formatPct,
  setRowGap,
  setSlotSizing,
  snapColumnPct,
  splitWithDrop,
} from '../layout/rowOps';
import { cancelRaf, canvasBusy, getCanvasGeometry, raf, toRect } from './canvasInspector';
import { openCanvasInlineEdit } from './canvasInlineEdit';
import { placeholderImage } from '../placeholder';
import { PLACEHOLDER_ICON } from '../components/IconCard';

const CLS = 'mjrc';

export const ROW_CONTROLS_CSS = `
.${CLS}-clip {
  position: fixed;
  pointer-events: none;
  overflow: hidden;
  z-index: 5;
}
.${CLS}-clip[hidden], .${CLS}-clip [hidden] { display: none; }
.${CLS}-divider {
  position: absolute;
  width: 14px;
  margin-left: -7px;
  pointer-events: auto;
  cursor: col-resize;
  touch-action: none;
  display: flex;
  align-items: center;
  justify-content: center;
}
.${CLS}-divider-line {
  width: 2px;
  height: 100%;
  border-radius: 999px;
  background: color-mix(in srgb, var(--mj-accent, #0d99ff) 45%, transparent);
  transition: background-color 120ms, width 120ms;
}
.${CLS}-divider-grip {
  position: absolute;
  width: 6px;
  height: 22px;
  border-radius: 999px;
  background: #fff;
  border: 1.5px solid var(--mj-accent, #0d99ff);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
  transition: transform 120ms, background-color 120ms;
}
.${CLS}-divider:hover .${CLS}-divider-line,
.${CLS}-divider.is-active .${CLS}-divider-line {
  width: 2.5px;
  background: var(--mj-accent, #0d99ff);
}
.${CLS}-divider:hover .${CLS}-divider-grip,
.${CLS}-divider.is-active .${CLS}-divider-grip {
  transform: scale(1.12);
  background: var(--mj-accent, #0d99ff);
}
.${CLS}-pill {
  position: absolute;
  transform: translate(-50%, -50%);
  padding: 1px 6px;
  border-radius: 4px;
  white-space: nowrap;
  pointer-events: auto;
  cursor: text;
  background: color-mix(in srgb, var(--mj-panel, #1e222a) 90%, transparent);
  color: var(--mj-text, #f3f4f6);
  border: 1px solid color-mix(in srgb, var(--mj-accent, #0d99ff) 55%, transparent);
  font: 600 10px/14px var(--mj-font, system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.24);
  transition: background-color 100ms, border-color 100ms;
}
.${CLS}-pill:hover {
  background: var(--mj-accent, #0d99ff);
  color: var(--mj-accent-fg, #fff);
  border-color: var(--mj-accent, #0d99ff);
}
.${CLS}-pill[data-kind="gap"] {
  background: color-mix(in srgb, var(--mj-accent, #0d99ff) 18%, var(--mj-panel, #1e222a));
}
.${CLS}-hud {
  position: fixed;
  z-index: 25;
  transform: translate(-50%, -140%);
  padding: 3px 8px;
  border-radius: 999px;
  white-space: nowrap;
  pointer-events: none;
  background: var(--mj-accent, #0d99ff);
  color: var(--mj-accent-fg, #fff);
  font: 600 11px/15px var(--mj-font, system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.3);
}
.${CLS}-hud[hidden] { display: none; }
.${CLS}-rail {
  position: absolute;
  width: 20px;
  height: 20px;
  margin: -10px 0 0 -10px;
  border-radius: 999px;
  border: 1.5px solid var(--mj-accent, #0d99ff);
  background: var(--mj-panel, #1e222a);
  color: var(--mj-accent, #0d99ff);
  font: 700 13px/16px var(--mj-font, system-ui, sans-serif);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  pointer-events: auto;
  cursor: pointer;
  opacity: 0.72;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
  transition: opacity 120ms, transform 120ms, background-color 120ms, color 120ms;
}
.${CLS}-rail:hover {
  opacity: 1;
  transform: scale(1.12);
  background: var(--mj-accent, #0d99ff);
  color: var(--mj-accent-fg, #fff);
}
.${CLS}-popover {
  position: fixed;
  z-index: 28;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 128px;
  padding: 4px;
  border-radius: 8px;
  background: var(--mj-panel, #1e222a);
  border: 1px solid var(--mj-border, rgba(255, 255, 255, 0.14));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36);
}
.${CLS}-popover[hidden] { display: none; }
.${CLS}-popover-title {
  padding: 3px 8px 4px;
  font: 600 10px/12px var(--mj-font, system-ui, sans-serif);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--mj-muted, #9ca3af);
}
.${CLS}-popover-item {
  border: 0;
  background: transparent;
  color: var(--mj-text, #f3f4f6);
  text-align: left;
  padding: 6px 8px;
  border-radius: 5px;
  font: 500 12px/16px var(--mj-font, system-ui, sans-serif);
  cursor: pointer;
}
.${CLS}-popover-item:hover {
  background: color-mix(in srgb, var(--mj-accent, #0d99ff) 20%, transparent);
}
body.${CLS}-dragging, body.${CLS}-dragging * {
  cursor: col-resize !important;
  user-select: none !important;
}
`;

function ensureCss() {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjml-row-controls]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjml-row-controls', '');
  style.textContent = ROW_CONTROLS_CSS;
  document.head.appendChild(style);
}

const typeOf = (cmp?: Component | null) => String(cmp?.get?.('type') || '');

const QUICK_INSERT_ITEMS: { id: string; label: string; html: string }[] = [
  { id: 'text', label: 'Text', html: '<mj-text>Insert text here</mj-text>' },
  {
    id: 'image',
    label: 'Image',
    html: `<mj-image src="${placeholderImage(350, 250)}" />`,
  },
  { id: 'button', label: 'Button', html: '<mj-button>Button</mj-button>' },
  {
    id: 'card',
    label: 'Icon card',
    html: `<mj-icon-card icon-position="left" gap="12px" vertical-align="middle">
      <mj-image src="${PLACEHOLDER_ICON}" width="48px" padding="0" border-radius="50%" alt=""></mj-image>
      <mj-text padding="0" font-size="16px" font-weight="bold">Card title</mj-text>
      <mj-text padding="4px 0 0 0" font-size="13px">Short description.</mj-text>
    </mj-icon-card>`,
  },
];

function labelForSlot(col: Component, renderedWidth: number, totalWidth: number): string {
  const attrs = col.getAttributes?.() || {};
  const mode = slotSizingOf(attrs);
  if (mode === 'hug') return 'Hug';
  if (mode === 'fixed' && attrs.width) return String(attrs.width);
  const pct = totalWidth > 0 ? Math.round((renderedWidth / totalWidth) * 100) : 50;
  return `${pct}%`;
}

export function mountRowControls(editor: Editor) {
  ensureCss();
  const { Canvas } = editor;

  const clip = document.createElement('div');
  clip.className = `${CLS}-clip`;
  clip.hidden = true;
  const layer = document.createElement('div');
  clip.appendChild(layer);
  document.body.appendChild(clip);

  const hud = document.createElement('div');
  hud.className = `${CLS}-hud`;
  hud.hidden = true;
  document.body.appendChild(hud);

  const popover = document.createElement('div');
  popover.className = `${CLS}-popover`;
  popover.hidden = true;
  document.body.appendChild(popover);

  let frame = 0;
  let destroyed = false;
  let dragging = false;
  let activePopoverClose: (() => void) | null = null;

  const schedule = () => {
    if (!frame && !destroyed) frame = raf(render);
  };

  const closePopover = () => {
    popover.hidden = true;
    popover.innerHTML = '';
    if (activePopoverClose) {
      const fn = activePopoverClose;
      activePopoverClose = null;
      fn();
    }
  };

  const openQuickInsert = (anchor: HTMLElement, target: Component, side: SplitSide) => {
    closePopover();
    const title = document.createElement('div');
    title.className = `${CLS}-popover-title`;
    title.textContent = side === 'left' ? 'Insert column left' : 'Insert column right';
    popover.appendChild(title);

    QUICK_INSERT_ITEMS.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `${CLS}-popover-item`;
      btn.textContent = item.label;
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        closePopover();
        splitWithDrop(editor, target, item.html, side, 'column');
        schedule();
      });
      popover.appendChild(btn);
    });

    const r = anchor.getBoundingClientRect();
    popover.style.left = `${Math.max(8, Math.min(window.innerWidth - 144, side === 'left' ? r.left - 134 : r.right + 6))}px`;
    popover.style.top = `${Math.max(8, Math.min(window.innerHeight - 170, r.top - 12))}px`;
    popover.hidden = false;

    const onDocDown = (e: MouseEvent) => {
      if (!popover.contains(e.target as Node) && e.target !== anchor) closePopover();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePopover();
    };
    window.addEventListener('mousedown', onDocDown, true);
    window.addEventListener('keydown', onKey, true);
    activePopoverClose = () => {
      window.removeEventListener('mousedown', onDocDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  };

  const startDividerDrag = (
    ev: PointerEvent,
    dividerEl: HTMLElement,
    row: Component,
    leftIdx: number,
    colRects: { width: number }[],
  ) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    closePopover();

    const cols = row.components().models as Component[];
    if (leftIdx < 0 || leftIdx + 1 >= cols.length) return;

    const zoom = (Canvas.getZoom?.() || 100) / 100;
    const startX = ev.clientX;
    const adjustGap = ev.altKey;
    const startGap = getRowSettings(row).gap;
    const renderedWidths = colRects.map((r) => r.width);
    const totalW = renderedWidths.reduce((a, b) => a + b, 0) || 1;
    const pairPx = renderedWidths[leftIdx] + renderedWidths[leftIdx + 1];
    const pairPct = (pairPx / totalW) * 100;
    const startLeftPct = (renderedWidths[leftIdx] / totalW) * 100;

    // Capture prior attributes for clean 1-step undo commit.
    const beforeAttrs = cols.map((c) => ({
      width: c.getAttributes().width ?? '',
      sizing: c.getAttributes().sizing ?? '',
    }));

    dragging = true;
    dividerEl.classList.add('is-active');
    document.body.classList.add(`${CLS}-dragging`);
    (Canvas as any).toggleFramesEvents?.(false);
    try {
      dividerEl.setPointerCapture(ev.pointerId);
    } catch {
      // synthetic event
    }

    let curGap = startGap;
    let curLeftPct = startLeftPct;
    let curRightPct = Math.max(MIN_COL_PCT, pairPct - startLeftPct);
    let moved = false;
    let pending = 0;

    const showHud = (text: string, clientX: number, clientY: number) => {
      hud.textContent = text;
      hud.style.left = `${clientX}px`;
      hud.style.top = `${clientY}px`;
      hud.hidden = false;
    };

    const apply = () => {
      pending = 0;
      if (adjustGap) {
        setRowGap(row, curGap, { transient: true });
      } else {
        applyDividerResize(row, leftIdx, curLeftPct, curRightPct, renderedWidths, { transient: true });
      }
      schedule();
    };

    const onMove = (e: PointerEvent) => {
      const dx = (e.clientX - startX) / zoom;
      moved = true;
      if (adjustGap) {
        let next = startGap + dx;
        if (e.shiftKey) next = Math.round(next / 4) * 4;
        curGap = Math.max(0, Math.min(96, Math.round(next)));
        showHud(`Gap · ${curGap}px`, e.clientX, e.clientY);
      } else {
        const deltaPct = (dx / totalW) * 100;
        const rawLeft = startLeftPct + deltaPct;
        const maxLeft = Math.max(MIN_COL_PCT, pairPct - MIN_COL_PCT);
        const clampedRaw = Math.max(MIN_COL_PCT, Math.min(maxLeft, rawLeft));
        const snapped = snapColumnPct(clampedRaw, { alt: e.altKey, shift: e.shiftKey });
        curLeftPct = Math.max(MIN_COL_PCT, Math.min(maxLeft, snapped.pct));
        curRightPct = Math.max(MIN_COL_PCT, Math.round((pairPct - curLeftPct) * 100) / 100);
        const snapTag = snapped.snap ? ` (${snapped.snap})` : '';
        showHud(`${Math.round(curLeftPct)}% | ${Math.round(curRightPct)}%${snapTag}`, e.clientX, e.clientY);
      }
      if (!pending) pending = raf(apply);
    };

    const onUp = () => {
      dividerEl.removeEventListener('pointermove', onMove);
      dividerEl.removeEventListener('pointerup', onUp);
      dividerEl.removeEventListener('pointercancel', onUp);
      if (pending) cancelRaf(pending), (pending = 0);
      dragging = false;
      dividerEl.classList.remove('is-active');
      document.body.classList.remove(`${CLS}-dragging`);
      hud.hidden = true;
      (Canvas as any).toggleFramesEvents?.(true);

      if (moved) {
        if (adjustGap) {
          // Restore transient before committing one undoable change.
          setRowGap(row, startGap, { transient: true });
          if (curGap !== startGap) setRowGap(row, curGap);
        } else {
          // Restore transient before committing final widths cleanly.
          cols.forEach((c, i) => {
            const prev = beforeAttrs[i];
            if (prev.width) c.addAttributes({ width: prev.width }, { avoidStore: true });
            else c.removeAttributes(['width'], { avoidStore: true } as any);
            if (prev.sizing) c.addAttributes({ sizing: prev.sizing }, { avoidStore: true });
            else c.removeAttributes(['sizing'], { avoidStore: true } as any);
          });
          applyDividerResize(row, leftIdx, curLeftPct, curRightPct, renderedWidths, { transient: false });
        }
        editor.trigger('component:resize');
      }
      schedule();
    };

    dividerEl.addEventListener('pointermove', onMove);
    dividerEl.addEventListener('pointerup', onUp);
    dividerEl.addEventListener('pointercancel', onUp);
  };

  function render() {
    frame = 0;
    if (destroyed) return;
    const sel = editor.getSelected() as Component | undefined;
    const geo = sel ? getCanvasGeometry(editor) : null;
    if (!sel || !geo || (canvasBusy(editor) && !dragging)) {
      clip.hidden = true;
      return;
    }

    const activeRow = closestMahRow(sel);
    const selType = typeOf(sel);
    const canRail =
      selType === 'mj-column' || CONTENT_TYPES.has(selType);

    if (!activeRow && !canRail) {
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

    layer.innerHTML = '';
    let hasAnything = false;

    // 1. `<mah-row>` dividers, column width pills, and gap pill
    if (activeRow) {
      const cols = activeRow.components().models as Component[];
      const rects = cols.map((c) => {
        const el = c.getEl?.() as HTMLElement | undefined;
        return el?.getBoundingClientRect ? toRect(el.getBoundingClientRect()) : null;
      });
      const valid = rects.every((r) => r && r.width > 0 && r.height > 0);
      if (valid && cols.length >= 2) {
        const colRects = rects as NonNullable<(typeof rects)[number]>[];
        // Check if stacked vertically (mobile stack mode) — don't draw vertical dividers when stacked!
        const sideBySide = colRects[1].left >= colRects[0].right - 2;
        if (sideBySide) {
          const totalW = colRects.reduce((a, r) => a + r.width, 0);
          const rowGap = getRowSettings(activeRow).gap;
          const showRowPills = isMahRow(sel) || sel.parent() === activeRow;

          for (let i = 0; i < cols.length - 1; i++) {
            const leftR = colRects[i];
            const rightR = colRects[i + 1];
            const midX = (leftR.right + rightR.left) / 2;
            const top = Math.min(leftR.top, rightR.top);
            const bottom = Math.max(leftR.bottom, rightR.bottom);
            if (bottom <= 0 || top >= geo.frameHeight) continue;

            const div = document.createElement('div');
            div.className = `${CLS}-divider`;
            div.title = 'Drag to resize columns · Double-click to equalize · Alt-drag to adjust gap';
            Object.assign(div.style, {
              left: `${X(midX)}px`,
              top: `${Y(top)}px`,
              height: `${Math.max(16, (bottom - top) * z)}px`,
            });
            const line = document.createElement('div');
            line.className = `${CLS}-divider-line`;
            const grip = document.createElement('div');
            grip.className = `${CLS}-divider-grip`;
            div.append(line, grip);
            div.addEventListener('pointerdown', (ev) => startDividerDrag(ev, div, activeRow, i, colRects));
            div.addEventListener('dblclick', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              equalizeRow(activeRow);
              editor.trigger('component:resize');
              schedule();
            });
            layer.appendChild(div);
            hasAnything = true;

            // Gap pill on the first divider when row is selected (double-click editable!)
            if (i === 0 && showRowPills) {
              const gapPill = document.createElement('div');
              gapPill.className = `${CLS}-pill`;
              gapPill.dataset.kind = 'gap';
              gapPill.textContent = `${rowGap}px`;
              gapPill.title = 'Row gap — double-click to edit';
              Object.assign(gapPill.style, {
                left: `${X(midX)}px`,
                top: `${Y(top) - 12}px`,
              });
              gapPill.addEventListener('dblclick', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                openCanvasInlineEdit({
                  anchor: gapPill,
                  value: String(rowGap),
                  defaultUnit: 'px',
                  allowedUnits: ['px'],
                  min: 0,
                  max: 120,
                  ariaLabel: 'Row gap',
                  onCommit: (parsed) => {
                    if (parsed.number === null) return;
                    setRowGap(activeRow, parsed.number);
                    editor.trigger('component:resize');
                    schedule();
                  },
                });
              });
              layer.appendChild(gapPill);
            }
          }

          // Column width/sizing pills (double-click editable!) when row or its column is selected.
          if (showRowPills) {
            cols.forEach((col, i) => {
              const r = colRects[i];
              if (r.bottom <= 0 || r.top >= geo.frameHeight) return;
              const pill = document.createElement('div');
              pill.className = `${CLS}-pill`;
              pill.dataset.kind = 'col-width';
              pill.textContent = labelForSlot(col, r.width, totalW);
              pill.title = 'Column width — double-click to edit (e.g. 40%, 180px, hug, fill)';
              Object.assign(pill.style, {
                left: `${X(r.left + r.width / 2)}px`,
                top: `${Y(r.top) - 12}px`,
              });
              pill.addEventListener('dblclick', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                const attrs = col.getAttributes?.() || {};
                const mode = slotSizingOf(attrs);
                const cur = mode === 'hug' ? 'hug' : mode === 'fixed' && attrs.width ? attrs.width : formatPct((r.width / totalW) * 100);
                openCanvasInlineEdit({
                  anchor: pill,
                  value: cur,
                  defaultUnit: '%',
                  allowedUnits: ['%', 'px'],
                  keywords: ['hug', 'fill', 'auto'],
                  min: 1,
                  ariaLabel: 'Column width',
                  onCommit: (parsed) => {
                    if (parsed.keyword === 'hug' || parsed.keyword === 'auto') {
                      setSlotSizing(col, 'hug');
                    } else if (parsed.keyword === 'fill' || !parsed.formatted) {
                      setSlotSizing(col, 'fill');
                    } else {
                      setSlotSizing(col, 'fixed', parsed.formatted);
                    }
                    editor.trigger('component:resize');
                    schedule();
                  },
                });
              });
              layer.appendChild(pill);
              hasAnything = true;
            });
          }
        }
      }
    }

    // 2. Left / Right `+` quick-insert rails on selected column or content element!
    if (canRail && !dragging) {
      const selEl = sel.getEl?.() as HTMLElement | undefined;
      const sr = selEl?.getBoundingClientRect ? toRect(selEl.getBoundingClientRect()) : null;
      if (sr && sr.width >= 60 && sr.height >= 16 && sr.bottom > 0 && sr.top < geo.frameHeight) {
        const cy = Y(sr.top + sr.height / 2);
        (['left', 'right'] as SplitSide[]).forEach((side) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `${CLS}-rail`;
          btn.dataset.side = side;
          btn.textContent = '+';
          btn.title = side === 'left' ? 'Add column to the left' : 'Add column to the right';
          const rx = side === 'left' ? X(sr.left) - 12 : X(sr.right) + 12;
          Object.assign(btn.style, { left: `${rx}px`, top: `${cy}px` });
          btn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            openQuickInsert(btn, sel, side);
          });
          layer.appendChild(btn);
          hasAnything = true;
        });
      }
    }

    clip.hidden = !hasAnything;
  }

  const EVENTS = [
    'component:toggled',
    'component:update',
    'component:styleUpdate',
    'component:add',
    'component:remove',
    'component:resize',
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
  ].join(' ');
  editor.on(EVENTS, schedule);
  window.addEventListener('resize', schedule);

  let frameWin: Window | null = null;
  const bindFrame = (win?: Window | null) => {
    frameWin?.removeEventListener('scroll', schedule, true);
    frameWin = win || null;
    frameWin?.addEventListener('scroll', schedule, { capture: true, passive: true });
  };
  try {
    bindFrame(Canvas.getWindow?.());
  } catch {
    // no frame yet
  }
  const onFrameLoad = ({ window: win }: { window?: Window } = {}) => {
    bindFrame(win);
    schedule();
  };
  editor.on('canvas:frame:load', onFrameLoad);

  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(schedule);
    const canvasEl = Canvas.getElement?.() as HTMLElement | undefined;
    canvasEl && ro.observe(canvasEl);
    const wrapper = canvasEl?.querySelector?.('.gjs-frame-wrapper');
    wrapper && ro.observe(wrapper);
  }
  schedule();

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    frame && cancelRaf(frame);
    closePopover();
    bindFrame(null);
    window.removeEventListener('resize', schedule);
    editor.off(EVENTS, schedule);
    editor.off('canvas:frame:load', onFrameLoad);
    ro?.disconnect();
    clip.remove();
    hud.remove();
    popover.remove();
  };
  editor.on('destroy', destroy);

  return { el: clip, update: schedule, destroy };
}
