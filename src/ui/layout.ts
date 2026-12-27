import type { Editor } from 'grapesjs';
import { syncCanvasCovered } from './canvasCover';
import { ensureUiStyles } from './styles';

/** The canvas never gets narrower than this while panes are resized. */
export const CANVAS_MIN_WIDTH = 320;
/** The canvas never gets shorter than this when a bottom dock is open. */
export const CANVAS_MIN_HEIGHT = 180;
/** Right (Design) panel width when nothing was resized. */
export const VIEWS_DEFAULT_WIDTH = 284;
/** Left panel width when nothing was resized (the shell sets its own). */
export const LEFT_DEFAULT_WIDTH = 240;

export type DockSide = 'left' | 'right';

export interface EditorLayout {
  /** Editor container (where the CSS variables live). */
  root: HTMLElement;
  /** `.gjs-editor` element — mount point for dock + splitters. */
  editorEl: HTMLElement;
  /** Current right panel width in px (default if unset). */
  getViewsWidth(): number;
  /** Set the right panel width (clamped); `null` restores the default. Returns the applied px or null. */
  setViewsWidth(px: number | null): number | null;
  maxViewsWidth(): number;
  /** Current left panel width in px (0 when hidden). */
  getLeftWidth(): number;
  /** Set the left panel width (clamped); `null` restores the default. */
  setLeftWidth(px: number | null): number | null;
  maxLeftWidth(): number;
  /** Current bottom dock height in px (0 when hidden). */
  getBottomHeight(): number;
  /** Set the bottom dock height (clamped); `null` or `0` collapses it. */
  setBottomHeight(px: number | null): number;
  maxBottomHeight(): number;
  /** Space taken by the code dock (0 when closed). */
  getDockWidth(): number;
  /** Report the dock size; `0` when closed. Returns the applied (clamped) px. */
  setDockWidth(side: DockSide, px: number): number;
  maxDockWidth(): number;
  /** Re-measure GrapesJS overlays (highlighter, toolbar, badges). Batched per frame. */
  refresh(): void;
  destroy(): void;
}

const layouts = new WeakMap<object, EditorLayout>();

function totalWidth(root: HTMLElement): number {
  const w = root.clientWidth || root.getBoundingClientRect?.().width || 0;
  return w > 0 ? w : (globalThis.innerWidth || 1600);
}

function totalHeight(root: HTMLElement): number {
  const h = root.clientHeight || root.getBoundingClientRect?.().height || 0;
  return h > 0 ? h : (globalThis.innerHeight || 900);
}

/**
 * One layout controller per editor. Pane sizes are written as CSS
 * variables on the container (see styles.ts), so the canvas, top bar and
 * sidebar always agree, and every change ends in `editor.refresh()` so
 * selection outlines follow the canvas.
 */
export function getLayout(editor: Editor): EditorLayout {
  const existing = layouts.get(editor);
  if (existing) return existing;

  ensureUiStyles();
  const elOf = (v: unknown) => (v && (v as HTMLElement).nodeType === 1 ? (v as HTMLElement) : null);
  const editorEl = elOf((editor as any).getEl?.()) ?? elOf(editor.getContainer?.()) ?? document.body;
  const root = elOf(editor.getContainer?.()) ?? editorEl;

  let viewsPx: number | null = null;
  let leftPx: number | null = null;
  let bottomPx = 0;
  let dockSide: DockSide = 'left';
  let dockPx = 0;
  let raf = 0;

  const resolvedViews = () => viewsPx ?? VIEWS_DEFAULT_WIDTH;
  const resolvedLeft = () => leftPx ?? LEFT_DEFAULT_WIDTH;
  /** Room left for a pane once the canvas keeps its minimum and `other` px are taken. */
  const room = (other: number) => Math.max(0, totalWidth(root) - other - CANVAS_MIN_WIDTH);
  /** Room left for the bottom dock once topbar, status bar, and minimum canvas height are kept. */
  const roomY = () => Math.max(0, totalHeight(root) - 72 - CANVAS_MIN_HEIGHT);

  const writeVars = () => {
    const { style } = root;
    if (viewsPx === null) style.removeProperty('--mjml-views-w');
    else style.setProperty('--mjml-views-w', `${viewsPx}px`);
    if (leftPx === null) style.removeProperty('--mjml-left-w');
    else style.setProperty('--mjml-left-w', `${leftPx}px`);
    if (bottomPx <= 0) style.removeProperty('--mjml-bottom-h');
    else style.setProperty('--mjml-bottom-h', `${bottomPx}px`);
    style.setProperty('--mjml-dock-l', `${dockSide === 'left' ? dockPx : 0}px`);
    style.setProperty('--mjml-dock-r', `${dockSide === 'right' ? dockPx : 0}px`);
  };

  const refresh = () => {
    if (raf) return;
    const run = () => {
      raf = 0;
      try {
        editor.refresh?.();
        editor.trigger?.('mjml:layout');
      } catch {
        // canvas not rendered (headless)
      }
    };
    if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(run) as unknown as number;
    else run();
  };

  const layout: EditorLayout = {
    root,
    editorEl,
    getViewsWidth: resolvedViews,
    maxViewsWidth: () => room(dockPx + resolvedLeft()),
    setViewsWidth(px) {
      viewsPx = px === null ? null : Math.round(Math.max(0, Math.min(px, room(dockPx + resolvedLeft()))));
      writeVars();
      refresh();
      return viewsPx;
    },
    getLeftWidth: resolvedLeft,
    maxLeftWidth: () => room(dockPx + resolvedViews()),
    setLeftWidth(px) {
      leftPx = px === null ? null : Math.round(Math.max(0, Math.min(px, room(dockPx + resolvedViews()))));
      writeVars();
      refresh();
      return leftPx;
    },
    getBottomHeight: () => bottomPx,
    maxBottomHeight: roomY,
    setBottomHeight(px) {
      bottomPx = !px || px <= 0 ? 0 : Math.round(Math.max(0, Math.min(px, roomY())));
      writeVars();
      refresh();
      return bottomPx;
    },
    getDockWidth: () => dockPx,
    maxDockWidth: () => room(resolvedViews() + resolvedLeft()),
    setDockWidth(side, px) {
      dockSide = side;
      dockPx = px > 0 ? Math.round(Math.min(px, Math.max(room(resolvedViews() + resolvedLeft()), 0))) : 0;
      writeVars();
      refresh();
      return dockPx;
    },
    refresh,
    destroy() {
      layouts.delete(editor);
      globalThis.removeEventListener?.('resize', onWinResize);
      ro?.disconnect();
      root.classList.remove('mjml-preview');
      syncCanvasCovered();
      ['--mjml-views-w', '--mjml-left-w', '--mjml-bottom-h', '--mjml-dock-l', '--mjml-dock-r'].forEach((v) => root.style.removeProperty(v));
    },
  };

  // Window shrank: give space back to the canvas (sidebar first, then dock).
  const onWinResize = () => {
    if (viewsPx !== null && viewsPx > room(dockPx + resolvedLeft())) viewsPx = Math.max(0, room(dockPx + resolvedLeft()));
    if (dockPx > room(resolvedViews() + resolvedLeft())) dockPx = Math.max(0, room(resolvedViews() + resolvedLeft()));
    if (bottomPx > roomY()) bottomPx = Math.max(0, roomY());
    writeVars();
  };
  globalThis.addEventListener?.('resize', onWinResize);

  // Any canvas size change (pane resize, dock toggle, fullscreen) → re-measure overlays.
  let ro: ResizeObserver | null = null;
  try {
    const canvasEl = (editor as any).Canvas?.getElement?.() as HTMLElement | undefined;
    if (canvasEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => refresh());
      ro.observe(canvasEl);
    }
  } catch {
    // no canvas yet / no ResizeObserver — explicit refresh() calls still run
  }

  // Core preview hides the panels; hide our chrome too.
  try {
    const frameRoot = () => (editor as any).Canvas?.getDocument?.()?.documentElement as HTMLElement | undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && editor.stopCommand('core:preview');
    editor.on('run:core:preview', () => {
      root.classList.add('mjml-preview');
      syncCanvasCovered();
      frameRoot()?.classList.add('mjml-previewing');
      // The core hides every panel; the top bar stays (side panels are
      // hidden by CSS), so devices and the eye button remain to hand.
      editor.Panels?.getPanels()?.forEach((p: any) => p.set('visible', true));
      document.addEventListener('keydown', onKey);
    });
    editor.on('stop:core:preview', () => {
      root.classList.remove('mjml-preview');
      syncCanvasCovered();
      frameRoot()?.classList.remove('mjml-previewing');
      document.removeEventListener('keydown', onKey);
    });
    editor.on('destroy', () => layout.destroy());
  } catch {
    // event bus unavailable
  }

  writeVars();
  layouts.set(editor, layout);
  return layout;
}
