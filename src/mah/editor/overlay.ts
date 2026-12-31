/**
 * Marks drawn over the canvas (in the app's document, above the frame):
 *
 * - a badge on each block with a problem (issues.ts): click it for what's
 *   wrong and a one-click fix;
 * - a chip on blocks hidden on phones or desktop (`hide-on`);
 * - grips between the columns of the selected row: drag to set their widths
 *   (in %, keeping the two columns' total); the number on it is the row's gap,
 *   changed by dragging it, or typed after a double click.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../../icons';
import { evSpacingGuides } from '../../ui/canvasInspector';
import { popoverMenu, PopoverItem } from '../../ui/popover';
import { evLintConfig } from '../../compat/lintConfig';
import { evProjectSettings } from '../../library/projectSettings';
import { readAttr, setAttrs } from './attrs';
import { hiddenLabel, hiddenOn } from './visibility';
import { directiveBlock } from './logic';
import { T } from './convert';
import { BlockIssue, blockIssues } from './issues';
import { evTemplateData } from '../../templating';
import { refreshTextFlags } from './textFlags';
import { evMahState, isMahActive } from './state';
import { dragNumber, gapOf, turnNumber, typeNumber } from './drag/spacing';

const CSS = `
.mah-ov { position: fixed; inset: 0; pointer-events: none; z-index: 4; overflow: hidden; }
.mah-ov-badge {
  position: absolute; pointer-events: auto; display: inline-flex; align-items: center; justify-content: center;
  min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; border-radius: var(--ds-r-pop, 8px); border: 0; cursor: pointer;
  font: 700 11px/1 var(--mj-font-ui, system-ui, sans-serif); color: #1e2326; background: var(--mj-override, #e69875);
  box-shadow: var(--mj-elevation-sm, 0 1px 4px rgb(0 0 0 / 0.35)); transform: translate(-50%, -50%);
}
.mah-ov-badge[data-level="info"] { background: var(--mj-fg-3, #9da9a0); }
.mah-ov-hidden {
  position: absolute; display: inline-flex; align-items: center; gap: 3px; height: 16px; padding: 0 6px 0 4px;
  border-radius: var(--ds-r-pop, 8px); background: rgba(30, 35, 38, .82); color: #d3c6aa; font: 500 11px/1 var(--mj-font-ui, system-ui, sans-serif);
  white-space: nowrap;
}
.mah-ov-hidden svg { width: 11px; height: 11px; }
.mah-ov-cond { position: absolute; box-sizing: border-box; border: 1.5px dashed var(--mj-accent, #a7c080); border-radius: var(--ds-r-ctl, 6px); }
.mah-ov-grip {
  position: absolute; pointer-events: auto; width: 9px; margin-left: -4px; cursor: col-resize; display: flex; justify-content: center;
}
.mah-ov-grip::before { content: ""; width: 2px; height: 100%; border-radius: min(1px, var(--ds-r-in, 3px)); background: var(--mj-accent, #a7c080); opacity: .55; }
.mah-ov-grip:hover::before, .mah-ov-grip[data-drag]::before { opacity: 1; width: 3px; }
.mah-ov-grip span {
  position: absolute; top: -18px; padding: 1px 5px; border-radius: var(--ds-r-in, 4px); background: var(--mj-accent, #a7c080); color: var(--mj-accent-fg, #1e2326);
  font: 600 11px/14px var(--mj-font-ui, system-ui, sans-serif); white-space: nowrap; display: none;
}
.mah-ov-grip[data-drag] span, .mah-ov-grip:hover span { display: block; }
.mah-ov-gap {
  position: absolute; pointer-events: auto; transform: translate(-50%, -50%); min-width: 14px; box-sizing: border-box; padding: 1px 4px; border-radius: var(--ds-r-in, 3px);
  background: var(--mj-margin, #8f5b00); color: var(--mj-margin-fg, #fff); font: 600 11px/12px var(--mj-font-ui, system-ui, sans-serif); font-variant-numeric: tabular-nums;
  text-align: center; cursor: ew-resize; touch-action: none; box-shadow: var(--mj-elevation-sm, 0 1px 3px rgb(0 0 0 / 0.24));
}
.mah-ov-gap:is(:hover, [data-drag]) { box-shadow: 0 0 0 2px color-mix(in srgb, currentColor 45%, transparent); }
.mah-num-edit {
  position: fixed; z-index: 5; transform: translate(-50%, -50%); width: 52px; height: 20px; box-sizing: border-box; padding: 0 4px; margin: 0; border: 0; border-radius: var(--ds-r-in, 3px);
  font: 600 12px/20px var(--mj-font-ui, system-ui, sans-serif); font-variant-numeric: tabular-nums; text-align: center; outline: 2px solid var(--mj-accent, #a7c080); outline-offset: 1px;
}
.mah-num-edit::selection { background: color-mix(in srgb, currentColor 35%, transparent); }
`;

/** Columns of a row (in order). */
const colsOf = (row: Component) => row.components().models.filter((c: Component) => c.get('type') === T.col);

/** Column widths as percentages of the row, from what's drawn. */
function measuredPercents(cols: Component[]): number[] {
  const widths = cols.map((c) => (c.getEl?.() as HTMLElement | undefined)?.getBoundingClientRect().width || 0);
  const total = widths.reduce((a, b) => a + b, 0) || 1;
  return widths.map((w) => (w / total) * 100);
}

export default function loadMahOverlay(editor: Editor): void {
  if (typeof document === 'undefined') return;
  let root: HTMLElement | null = null;
  let issues: BlockIssue[] = [];
  let raf = 0;
  let issueTimer: ReturnType<typeof setTimeout> | null = null;
  /** The editor was destroyed: no more timers or painting. */
  let dead = false;
  const alive = () => !dead && !!(editor as any).Components;
  let dragging = false;

  const ensure = () => {
    if (root) return root;
    if (!document.head.querySelector('style[data-mah-ov]')) {
      const style = document.createElement('style');
      style.setAttribute('data-mah-ov', '');
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    root = document.createElement('div');
    root.className = 'mah-ov';
    document.body.appendChild(root);
    return root;
  };

  /** The frame's box on screen and its zoom. */
  const frameBox = () => {
    const frame = editor.Canvas?.getFrameEl?.();
    const canvas = editor.Canvas?.getElement?.() as HTMLElement | undefined;
    if (!frame || !canvas || !frame.isConnected) return null;
    const fr = frame.getBoundingClientRect();
    const cr = canvas.getBoundingClientRect();
    const scale = frame.offsetWidth ? fr.width / frame.offsetWidth : 1;
    const clip = { left: Math.max(fr.left, cr.left), top: Math.max(fr.top, cr.top), right: Math.min(fr.right, cr.right), bottom: Math.min(fr.bottom, cr.bottom) };
    return { fr, scale, clip };
  };

  const rectOf = (el: HTMLElement, box: NonNullable<ReturnType<typeof frameBox>>) => {
    const r = el.getBoundingClientRect();
    return { left: box.fr.left + r.left * box.scale, top: box.fr.top + r.top * box.scale, width: r.width * box.scale, height: r.height * box.scale };
  };
  const inside = (x: number, y: number, box: NonNullable<ReturnType<typeof frameBox>>) => x >= box.clip.left && x <= box.clip.right && y >= box.clip.top && y <= box.clip.bottom;

  const paint = () => {
    raf = 0;
    if (!alive()) return;
    const el = ensure();
    if (dragging || el.querySelector('.mah-ov-gap[data-drag]')) return;
    el.innerHTML = '';
    if (!isMahActive(editor)) return;
    const box = frameBox();
    if (!box) return;
    // Problems: one badge per block, the count when there are several.
    const byCmp = new Map<Component, BlockIssue[]>();
    // An empty one says so itself ("Drop something here").
    issues.filter((i) => i.rule !== 'empty-block').forEach((i) => byCmp.set(i.cmp, [...(byCmp.get(i.cmp) || []), i]));
    byCmp.forEach((list, cmp) => {
      const node = cmp.getEl?.() as HTMLElement | undefined;
      if (!node?.isConnected) return;
      const r = rectOf(node, box);
      if (!r.width && !r.height) return;
      const x = r.left + r.width - 2;
      const y = r.top + 2;
      if (!inside(x, y, box)) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mah-ov-badge';
      b.dataset.level = list.some((i) => i.level === 'warn') ? 'warn' : 'info';
      b.textContent = list.length > 1 ? String(list.length) : '!';
      b.title = list.map((i) => i.text).join('\n');
      b.style.left = `${x}px`;
      b.style.top = `${y}px`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        editor.select(cmp);
        const items: PopoverItem[] = [];
        list.forEach((i) => {
          items.push({ heading: i.text });
          i.fix && items.push({ label: i.fix.label, icon: 'check', run: () => (i.fix!.run(), refreshIssues()) });
        });
        popoverMenu({ x: x + 8, y: y + 8 }, items);
      });
      el.appendChild(b);
    });
    // Hidden on a device.
    editor.getWrapper()?.onAll((cmp) => {
      const on = String(readAttr(cmp, 'hide-on') ?? '').trim().toLowerCase();
      if (on !== 'mobile' && on !== 'desktop') return;
      const node = cmp.getEl?.() as HTMLElement | undefined;
      if (!node?.isConnected) return;
      const r = rectOf(node, box);
      if (!r.width || !r.height || !inside(r.left + 4, r.top + 4, box)) return;
      const chip = document.createElement('div');
      chip.className = 'mah-ov-hidden';
      chip.innerHTML = `${uiIcon('eye')}<span>Hidden on ${hiddenLabel(hiddenOn(editor, cmp))}</span>`;
      chip.style.left = `${r.left + 4}px`;
      chip.style.top = `${r.top + 4}px`;
      el.appendChild(chip);
    });
    const sel = editor.getSelected();
    // A selected condition or loop: around all that it shows or hides.
    const rects = (sel && directiveBlock(sel)?.lines ? directiveBlock(sel)!.lines : []).flatMap((c) => {
      const node = c.getEl?.() as HTMLElement | undefined;
      const r = node?.isConnected && node.nodeType === 1 ? rectOf(node, box) : undefined;
      return r && r.width ? [r] : [];
    });
    if (rects.length) {
      const [l, t] = [Math.min(...rects.map((r) => r.left)) - 4, Math.max(box.clip.top - 8, Math.min(...rects.map((r) => r.top)) - 4)];
      const [right, bottom] = [Math.max(...rects.map((r) => r.left + r.width)) + 4, Math.min(box.clip.bottom + 8, Math.max(...rects.map((r) => r.top + r.height)) + 4)];
      if (bottom > t) {
        const frame = document.createElement('div');
        frame.className = 'mah-ov-cond';
        Object.assign(frame.style, { left: `${l}px`, top: `${t}px`, width: `${right - l}px`, height: `${bottom - t}px` });
        el.appendChild(frame);
      }
    }
    // Column grips on the selected row (or the row of the selected column).
    // Not while writing: marking words from the start of a column would take hold of its gap.
    const row = editor.getEditing() ? undefined : sel?.get('type') === T.row ? sel : sel?.get('type') === T.col ? sel.parent() : sel?.parent()?.get('type') === T.col ? sel.parent()?.parent() : undefined;
    if (row && row.get('type') === T.row) {
      const cols = colsOf(row);
      for (let i = 0; i < cols.length - 1; i++) {
        const a = cols[i].getEl?.() as HTMLElement | undefined;
        const bEl = cols[i + 1].getEl?.() as HTMLElement | undefined;
        if (!a || !bEl) continue;
        const ra = rectOf(a, box);
        const rb = rectOf(bEl, box);
        // Stacked on this device: no grips.
        if (Math.abs(ra.top - rb.top) > 4 && Math.abs(rb.left - ra.left) < Math.min(ra.width, rb.width) / 2) continue;
        const x = (ra.left + ra.width + rb.left) / 2;
        if (!inside(x, ra.top + 4, box)) continue;
        const grip = document.createElement('div');
        grip.className = 'mah-ov-grip';
        grip.title = 'Drag to change the column widths (double-click: equal widths)';
        grip.style.left = `${x}px`;
        grip.style.top = `${Math.max(ra.top, box.clip.top)}px`;
        grip.style.height = `${Math.min(Math.max(ra.height, rb.height), box.clip.bottom - Math.max(ra.top, box.clip.top))}px`;
        grip.appendChild(document.createElement('span'));
        grip.addEventListener('pointerdown', (e) => startDrag(e, row, i, grip, box.scale));
        grip.addEventListener('dblclick', () => {
          const n = colsOf(row).length;
          colsOf(row).forEach((c) => setAttrs(c, { width: `${Math.round((100 / n) * 100) / 100}%` }));
        });
        el.appendChild(grip);
        const gap = document.createElement('div');
        gap.className = 'mah-ov-gap';
        gap.title = 'Drag to change the space between the columns (Shift: 1 px at a time) or scroll, double-click to type it';
        // The gap is on the next column's side.
        const place = (n: number) => {
          el.querySelectorAll('.mah-ov-gap').forEach((g) => (g.textContent = String(n)));
          gap.style.left = `${x + ((rb.left < ra.left ? -1 : 1) * n * box.scale) / 2}px`;
        };
        const writeGap = (n: number) => (setAttrs(row, { gap: n ? `${n}px` : '' }), place(n));
        gap.textContent = String(gapOf(row));
        place(gapOf(row));
        gap.style.top = `${parseFloat(grip.style.top) + parseFloat(grip.style.height) / 2}px`;
        gap.addEventListener('pointerdown', (e) =>
          dragNumber(editor, e, gap, { from: gapOf(row), axis: 'x', sign: 1, write: writeGap }),
        );
        turnNumber(editor, gap, () => ({ from: gapOf(row), write: writeGap }));
        gap.addEventListener('dblclick', () => typeNumber(editor, gap, { from: gapOf(row), write: writeGap }));
        el.appendChild(gap);
      }
    }
  };

  function startDrag(e: PointerEvent, row: Component, i: number, grip: HTMLElement, scale: number) {
    e.preventDefault();
    const cols = colsOf(row);
    const pct = measuredPercents(cols);
    const rowEl = row.getEl?.() as HTMLElement | undefined;
    const rowWidth = (rowEl?.getBoundingClientRect().width || 1) * scale;
    const startX = e.clientX;
    const startLeft = parseFloat(grip.style.left);
    const pair = pct[i] + pct[i + 1];
    const label = grip.querySelector('span')!;
    dragging = true;
    grip.setAttribute('data-drag', '');
    grip.setPointerCapture(e.pointerId);
    const um: any = editor.UndoManager;
    const before = cols.map((c) => String(readAttr(c, 'width') ?? ''));
    let next = pct.slice();
    const apply = (store: boolean) => {
      const widths = next.map((p) => `${Math.round(p)}%`);
      cols.forEach((c, k) => setAttrs(c, { width: widths[k] }, store ? {} : { avoidStore: true }));
    };
    const move = (ev: PointerEvent) => {
      const delta = ((ev.clientX - startX) / rowWidth) * 100;
      let left = Math.round(pct[i] + delta);
      // Snap to thirds, quarters and halves when close.
      for (const s of [25, 33, 50, 67, 75]) if (Math.abs(left - s) <= 1.5 && s < pair) left = s;
      left = Math.max(5, Math.min(pair - 5, left));
      next = pct.slice();
      next[i] = left;
      next[i + 1] = pair - left;
      grip.style.left = `${startLeft + ((left - pct[i]) / 100) * rowWidth}px`;
      label.textContent = `${Math.round(next[i])}% · ${Math.round(next[i + 1])}%`;
      um?.skip ? um.skip(() => apply(false)) : apply(false);
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      // One undo step: quietly back to the widths before, then to the new ones (recorded).
      const restore = () => cols.forEach((c, k) => setAttrs(c, { width: before[k] }, { avoidStore: true }));
      um?.skip ? um.skip(restore) : restore();
      apply(true);
      dragging = false;
      schedule();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  }

  const schedule = () => {
    if (!raf && alive()) raf = requestAnimationFrame(paint);
  };
  const refreshIssues = () => {
    issueTimer && clearTimeout(issueTimer);
    if (!alive()) return;
    issueTimer = setTimeout(() => {
      issueTimer = null;
      if (!alive()) return;
      issues = isMahActive(editor) ? blockIssues(editor) : [];
      schedule();
    }, 250);
  };

  editor.on('component:update component:add component:remove load', refreshIssues);
  editor.on(evLintConfig, refreshIssues);
  editor.on(evProjectSettings, () => alive() && schedule());
  editor.on(evSpacingGuides, schedule);
  editor.on('component:toggled canvas:frame:load frame:load change:device canvas:zoom canvas:coords rte:enable rte:disable', schedule);
  editor.on(`${evMahState} ${evTemplateData}`, () => void refreshTextFlags(editor).then(refreshIssues));
  const onScroll = () => schedule();
  // Panels opening and closing move the canvas without an editor event; on another device the blocks take their places after it.
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onScroll) : null;
  editor.on('canvas:frame:load frame:load', () => {
    const win = editor.Canvas?.getWindow?.();
    win?.addEventListener('scroll', onScroll, { passive: true });
    win?.addEventListener('resize', onScroll);
    [editor.Canvas?.getFrameEl?.(), editor.getWrapper()?.getEl()].forEach((el) => el && ro?.observe(el));
    refreshIssues();
  });
  window.addEventListener('resize', onScroll);
  editor.onReady?.(() => {
    const c = editor.Canvas?.getElement?.();
    c && ro?.observe(c);
    editor.Canvas?.getWindow?.()?.addEventListener('scroll', onScroll, { passive: true });
    refreshIssues();
  });
  editor.on('destroy', () => {
    dead = true;
    issueTimer && clearTimeout(issueTimer);
    raf && cancelAnimationFrame(raf);
    ro?.disconnect();
    window.removeEventListener('resize', onScroll);
    root?.remove();
  });
}
