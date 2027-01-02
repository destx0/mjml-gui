/**
 * X-ray: what the email on the preview measures, drawn on it. The distances
 * around and between things, their sizes, fonts, colours and corners, each on
 * its own or all at once. Only on emulated inboxes, one at a time: a real
 * render is a picture. The measuring and drawing load when it is first on.
 */
import { REAL_IDS, XRAY_LAYERS, XRAY_SETS, type Doc, type XrayLayer, type XraySet, isDistance, xraySetOf } from '../types';
import type { StudioUi } from '../ui.svelte';
import type { Drawing } from './draw';
import type { Measured } from './measure';

/** The room the labels take at the email's right, px. */
export const XRAY_GUTTER = 184;
/** The email changed under it (an edit in DevTools, a picture that came in): measured again once it rests. */
const REST_MS = 120;

export interface XrayDeps {
  ui: StudioUi;
  getCurrent: () => Doc | null;
  /** The drawn email on screen. */
  target: () => HTMLElement | null;
  /** Shows an element's tag in the code. */
  reveal: (el: Element) => boolean;
  showPreview: () => void;
  showOne: () => void;
  /** The email's size and place, worked out again. */
  refit: () => void;
  persistPrefs: () => void;
  say: (text: string, state?: '' | 'ok' | 'error') => void;
}

export function createXray(deps: XrayDeps) {
  const { ui, getCurrent, target, reveal, showPreview, showOne, refit, persistPrefs, say } = deps;
  const { prefs, settings } = ui;

  let tools: Promise<[typeof import('./measure'), typeof import('./draw')]> | null = null;
  let closed = false;
  let raf = 0;
  let rest = 0;
  /** What is drawn, on which frame. */
  let on: { frame: HTMLIFrameElement; doc: Document; measured: Measured | null; stop: () => void } | null = null;
  let drawing: Drawing | null = null;
  /** Where the pointer is in the email: kept when it is drawn again. */
  let at = { x: -1, y: -1 };
  /** Just turned on: where its labels are is said once, when there is no room for them. */
  let fresh = false;

  const works = () => prefs.xray && !!getCurrent() && settings.view === 'one' && !REAL_IDS[settings.current];
  /** It has labels to put beside the email. */
  const labelled = () => works() && prefs.xrayLayers.some((l) => !isDistance(l));

  const clear = () => {
    drawing?.remove();
    drawing = null;
    on?.stop();
    on = null;
  };

  const watch = (frame: HTMLIFrameElement, doc: Document) => {
    const again = () => {
      clearTimeout(rest);
      rest = window.setTimeout(() => {
        if (on) on.measured = null;
        soon();
      }, REST_MS);
    };
    const seen = new MutationObserver(again);
    seen.observe(doc, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'width', 'height', 'align', 'valign', 'bgcolor', 'src', 'cellpadding', 'cellspacing', 'border'] });
    const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(again) : null;
    sized?.observe(frame);
    const go = (x: number, y: number) => {
      at = { x, y };
      drawing?.pointAt(x, y);
    };
    const point = (e: MouseEvent) => go(e.clientX, e.clientY);
    const leave = () => go(-1, -1);
    doc.addEventListener('load', again, true);
    doc.addEventListener('mousemove', point, { passive: true });
    doc.documentElement.addEventListener('mouseleave', leave);
    return () => {
      clearTimeout(rest);
      seen.disconnect();
      sized?.disconnect();
      doc.removeEventListener('load', again, true);
      doc.removeEventListener('mousemove', point);
      doc.documentElement.removeEventListener('mouseleave', leave);
    };
  };

  const paint = async () => {
    if (!works()) return clear();
    const [{ measure }, { draw }] = await (tools ??= Promise.all([import('./measure'), import('./draw')]));
    const frame = target();
    const doc = frame instanceof HTMLIFrameElement ? frame.contentDocument : null;
    const slot = frame?.closest<HTMLElement>('.mhw-slot');
    if (closed || !works() || !doc?.body || !slot) return clear();
    if (on?.frame !== frame || on.doc !== doc) {
      clear();
      at = { x: -1, y: -1 };
      on = { frame: frame as HTMLIFrameElement, doc, measured: null, stop: watch(frame as HTMLIFrameElement, doc) };
    }
    on!.measured ??= measure(doc);
    drawing?.remove();
    const beside = ui.els.stage.hasAttribute('data-xray-labels');
    if (fresh && !beside && labelled()) say('No room for labels beside the email: point at something to see its sizes, fonts and colours');
    fresh = false;
    drawing = draw({ measured: on!.measured, frame: on!.frame, slot, layers: prefs.xrayLayers, beside, reveal: (el) => void (reveal(el) || say('Turn on scroll sync to go from the X-ray to the code')) });
    drawing.pointAt(at.x, at.y);
  };

  /** Draws it on the preview as it is now, once per frame. */
  const soon = () => {
    if (raf || (!prefs.xray && !on)) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      paint().catch((err) => {
        tools = null;
        clear();
        say(`The X-ray couldn’t be drawn: ${err instanceof Error ? err.message : err}`, 'error');
      });
    });
  };

  const changed = () => {
    persistPrefs();
    // Labels or none: another size, unless you chose one.
    refit();
    soon();
  };

  const turn = (next: boolean) => {
    prefs.xray = next;
    fresh = next;
    if (next && getCurrent()) {
      showPreview();
      if (settings.view !== 'one') showOne();
      if (REAL_IDS[settings.current]) say('This inbox is a picture from Outlook itself. The X-ray works on the emulated ones');
    }
    changed();
  };
  const show = (layers: readonly XrayLayer[]) => {
    fresh ||= !labelled() && layers.some((l) => !isDistance(l));
    prefs.xrayLayers = [...layers];
    prefs.xray ? changed() : turn(true);
  };

  return {
    labelled,
    soon,
    toggle: () => turn(!prefs.xray),
    /** One of them; the last one turned off turns the X-ray off. */
    toggleLayer: (id: XrayLayer) => {
      const now = prefs.xrayLayers;
      if (!prefs.xray) return show([id]);
      const next = XRAY_LAYERS.map((l) => l.id).filter((l) => (l === id ? !now.includes(l) : now.includes(l)));
      next.length ? show(next) : turn(false);
    },
    shows: (set: XraySet) => prefs.xray && xraySetOf(prefs.xrayLayers) === set,
    set: (set: XraySet) => show(XRAY_SETS[set]),
    dispose: () => {
      closed = true;
      cancelAnimationFrame(raf);
      clear();
    },
  };
}
