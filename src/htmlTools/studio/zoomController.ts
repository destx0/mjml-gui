/**
 * Studio preview zoom, pinch-to-zoom (stage + preview iframes), and slot scaling controller.
 *
 * Only the user changes the zoom, as on the canvas: a preview opens fitted to
 * the width (`prefs.zoom` null), and stays that size when a panel or the
 * window does not. What no longer fits scrolls. Fit fits it again, once.
 * Widescreen inboxes are twice as wide: they open fitted too, and keep a size of
 * their own.
 */
import { XRAY_GUTTER } from './xray/overlay';
import { WIDESCREEN } from '../../clientPreview/clients';
import { WINDOW, grow } from '../../clientPreview/draw';
import { fitScale } from '../../clientPreview/ui';
import { Doc, GRID_SCALE, GRID_STEPS, ZOOM_STEPS, variantOf } from './types';
import type { StudioUi } from './ui.svelte';

export interface ZoomControllerDeps {
  ui: StudioUi;
  getCurrent: () => Doc | null;
  overWidth: () => number | null;
  persistPrefs: () => void;
  paintWidthGrips: () => void;
  /** The X-ray has labels to put at the email's right. */
  xrayLabels: () => boolean;
  /** A preview has its size: what is drawn over it follows. */
  fitted: () => void;
}

export function createZoomController(deps: ZoomControllerDeps) {
  const { ui, getCurrent, overWidth, persistPrefs, paintWidthGrips, xrayLabels, fitted } = deps;
  const { prefs, settings } = ui;
  const { stage, slots } = ui.els;

  const stageWidth = () => {
    const cs = getComputedStyle(stage);
    return stage.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  };
  /** The X-ray's labels stand beside an email this wide where both are readable; else a thing's label comes up when it is pointed at. */
  const besideFits = (w: number) => xrayLabels() && fitScale(w, stageWidth() - XRAY_GUTTER) >= 0.45 && stageWidth() > XRAY_GUTTER;
  const fitWith = (w: number, beside: boolean) => fitScale(w, stageWidth() - (beside ? XRAY_GUTTER : 0));

  /** How an email opened, from its first drawing on; nothing: Fit has yet to be worked out. */
  let held: Partial<Record<string, { scale: number; beside: boolean }>> = {};
  /** Widescreen inboxes, and an email with the X-ray's labels, open at a size of their own. */
  const sizeOf = (own: number) => `${own >= WIDESCREEN ? 'wide' : 'usual'}${xrayLabels() ? ' labelled' : ''}`;
  const besideNow = (own: number, w: number) => {
    const was = prefs.zoom === null ? held[sizeOf(own)] : undefined;
    if (!was) return besideFits(w);
    // A wider window has room for them now, at the size the email has.
    return was.beside || (xrayLabels() && w * was.scale + XRAY_GUTTER <= stageWidth());
  };
  /** `own`: the inbox's width; `w`: what it is dragged to, when wider. */
  const oneScale = (own: number, w = own) => prefs.zoom ?? held[sizeOf(own)]?.scale ?? fitWith(w, besideFits(w));
  const ownWidth = () => variantOf(settings.current)?.width || 600;
  const shownWidth = () => Math.max(overWidth() ?? 0, ownWidth());
  const currentZoom = () => (settings.view === 'one' ? oneScale(ownWidth(), shownWidth()) : prefs.gridZoom);

  /** What Fit would give now. */
  const fitNow = () => fitWith(shownWidth(), besideFits(shownWidth()));
  /** It fits the width as it is, to the percent. */
  const fits = () => settings.view === 'one' && Math.abs(currentZoom() - fitNow()) < 0.005;
  const fitOnce = () => {
    prefs.zoom = null;
    held = {};
  };

  const paintZoom = () => {
    stage.style.setProperty('--mhw-grid-zoom', String(prefs.gridZoom / GRID_SCALE));
    const one = settings.view === 'one';
    const scale = currentZoom();
    const steps = one ? ZOOM_STEPS : GRID_STEPS;
    const fit = fits();
    ui.zoom = getCurrent() && {
      label: `${Math.round(scale * 100)}%`,
      title: !one ? 'Thumbnail size · click to reset' : fit ? 'Fits the width · click for actual size' : 'Click to fit the width',
      fit,
      out: scale > steps[0] + 1e-6,
      in: scale < steps[steps.length - 1] - 1e-6,
    };
  };

  const pinchFrames = new WeakSet<HTMLIFrameElement>();
  const pinchDocs = new WeakSet<Document>();

  let zoomSaveTimer = 0;
  const zoomTo = (target: number, clientX: number, clientY: number) => {
    const one = settings.view === 'one';
    const steps = one ? ZOOM_STEPS : GRID_STEPS;
    const old = currentZoom();
    const next = Math.min(steps[steps.length - 1], Math.max(steps[0], target));
    if (Math.abs(next - old) < 1e-4) return;
    const r = stage.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    const f = next / old;
    const left = (stage.scrollLeft + x) * f - x;
    const top = (stage.scrollTop + y) * f - y;
    if (one) prefs.zoom = next;
    else prefs.gridZoom = next;
    fitVisible();
    stage.scrollLeft = left;
    stage.scrollTop = top;
    clearTimeout(zoomSaveTimer);
    zoomSaveTimer = window.setTimeout(() => persistPrefs(), 300);
  };

  const onPinchWheel = (ev: WheelEvent, clientX: number, clientY: number) => {
    if (!ev.ctrlKey || !getCurrent()) return;
    ev.preventDefault();
    const dy = Math.max(-25, Math.min(25, ev.deltaY));
    zoomTo(currentZoom() * Math.exp(-dy * 0.01), clientX, clientY);
  };

  stage.addEventListener('wheel', (ev) => onPinchWheel(ev, ev.clientX, ev.clientY), { passive: false });
  let gestureFrom = 1;
  stage.addEventListener('gesturestart', (ev) => {
    ev.preventDefault();
    gestureFrom = currentZoom();
  });
  stage.addEventListener('gesturechange', (ev) => {
    ev.preventDefault();
    const g = ev as Event & { scale?: number; clientX?: number; clientY?: number };
    const r = stage.getBoundingClientRect();
    getCurrent() && zoomTo(gestureFrom * (g.scale || 1), g.clientX ?? r.left + r.width / 2, g.clientY ?? r.top + r.height / 2);
  });

  const hookPinch = (root: HTMLElement) => {
    root.querySelectorAll('iframe').forEach((f) => {
      if (pinchFrames.has(f)) return;
      pinchFrames.add(f);
      const attach = () => {
        try {
          const doc = f.contentDocument;
          if (!doc || pinchDocs.has(doc)) return;
          pinchDocs.add(doc);
          doc.addEventListener(
            'wheel',
            (ev: WheelEvent) => {
              const r = f.getBoundingClientRect();
              const k = f.offsetWidth ? r.width / f.offsetWidth : 1;
              onPinchWheel(ev, r.left + ev.clientX * k, r.top + ev.clientY * k);
            },
            { passive: false },
          );
        } catch {
          // not reachable: the stage's own listener still works around it
        }
      };
      attach();
      f.addEventListener('load', attach);
    });
  };

  const fitSlot = (slot: HTMLElement) => {
    if (slot.dataset.kind !== 'one') return;
    const own = Number(slot.dataset.clientWidth) || Number(slot.dataset.width) || 600;
    const sheet = slot.querySelector('.mjcp-sheet') as HTMLElement | null;
    const layer = slot.querySelector('.mjcp-layer:not(.is-pending)') as HTMLElement | null;
    if (!sheet) return;
    const frame = layer?.querySelector('iframe:not([data-baseline]), img') as HTMLElement | null;
    const w = frame?.tagName === 'IFRAME' ? overWidth() ?? own : own;
    if (layer && frame?.tagName === 'IFRAME' && frame.style.width !== `${w}px`) {
      layer.style.width = `${w}px`;
      frame.style.width = `${w}px`;
      frame.style.height = `${WINDOW[variantOf(settings.current)?.device ?? 'desktop'] ?? 900}px`;
      grow(frame as HTMLIFrameElement);
    }
    slot.dataset.width = String(w);
    // Drawn, and on screen: this is the size it opens at.
    if (frame && prefs.zoom === null && held[sizeOf(own)] === undefined && stageWidth() > 0) {
      const beside = besideFits(Math.max(w, own));
      held[sizeOf(own)] = { scale: fitWith(Math.max(w, own), beside), beside };
    }
    const s = oneScale(own, Math.max(w, own));
    sheet.style.width = `${Math.round(w * s)}px`;
    hookPinch(slot);
    if (!layer || !frame) return;
    layer.style.transform = s === 1 ? '' : `scale(${s})`;
    sheet.style.height = `${Math.round(frame.offsetHeight * s)}px`;
    if (!slot.hidden) stage.toggleAttribute('data-xray-labels', besideNow(own, Math.max(w, own)));
    fitted();
  };

  const fitVisible = () => {
    const slot = (Array.from(slots.children) as HTMLElement[]).find((c) => !c.hidden);
    slot && fitSlot(slot);
    if (slot?.dataset.kind) stage.dataset.view = slot.dataset.kind;
    paintZoom();
    requestAnimationFrame(() => paintWidthGrips());
  };

  const setZoom = (apply: () => void) => {
    apply();
    persistPrefs();
    paintZoom();
    fitVisible();
  };

  const stepZoom = (dir: 1 | -1) =>
    setZoom(() => {
      const one = settings.view === 'one';
      const steps = one ? ZOOM_STEPS : GRID_STEPS;
      const now = currentZoom();
      const next = dir > 0 ? steps.find((z) => z > now + 1e-6) : steps.slice().reverse().find((z) => z < now - 1e-6);
      if (next === undefined) return;
      if (one) prefs.zoom = next;
      else prefs.gridZoom = next;
    });

  const resetZoom = () =>
    setZoom(() => {
      if (settings.view !== 'one') prefs.gridZoom = GRID_SCALE;
      else if (fits()) prefs.zoom = 1;
      else fitOnce();
    });

  /** This zoom for what is shown; null: fit it to the width as it is now. */
  const setZoomTo = (z: number | null) =>
    setZoom(() => {
      if (settings.view !== 'one') prefs.gridZoom = z ?? GRID_SCALE;
      else if (z === null) fitOnce();
      else prefs.zoom = z;
    });

  // The stage has another size: the grips follow it, the zoom doesn't.
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitVisible()) : null;
  ro?.observe(stage);
  const onScroll = () => requestAnimationFrame(() => paintWidthGrips());
  stage.addEventListener('scroll', onScroll, { passive: true });

  return {
    oneScale,
    currentZoom,
    fitNow,
    paintZoom,
    stepZoom,
    resetZoom,
    setZoomTo,
    hookPinch,
    fitSlot,
    fitVisible,
    dispose: () => {
      clearTimeout(zoomSaveTimer);
      ro?.disconnect();
    },
  };
}
