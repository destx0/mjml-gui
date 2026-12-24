/**
 * Studio's Inspector: Chrome's DevTools (chii's frontend, self-hosted at
 * /vendor/chii/) in a drawer under the preview, inspecting the emulated
 * client's frame through chobitsu. A click in the preview (Inspect, ⌘⇧C /
 * Ctrl+Shift+C) or in Elements shows that tag in the code; edits in Styles,
 * attributes and text change the preview at once and are written into the
 * code (one undo step each).
 *
 * While DevTools edits, the frame stays as it is (no redraw per keystroke);
 * the preview is drawn again a moment after the last edit, once DevTools
 * isn't focused, and the picked element is picked again in the new frame.
 */
import { CdpBridge, createCdpBridge } from './cdpBridge';
import { INSPECT_SANDBOX, loadChobitsu } from './iframeBridge';
import { EL_PATH_ATTR, SourceIndex, SourceTagRecord } from './sourceTag';
import { SourceEdit } from './sourcePatch';
import { createDevToolsFrontend } from './frontend';

/** Quiet time after the last DevTools edit before the preview is drawn again. */
export const REFRESH_AFTER = 1200;
const H_MIN = 160;
const H_DEFAULT = 320;

export type InspectState =
  /** An emulated client's frame, inspected. */
  | 'ok'
  /** Drawing the inspectable frame. */
  | 'drawing'
  /** A real Word/Outlook render: a picture, no DOM. */
  | 'real'
  /** Every client side by side: pick one to inspect. */
  | 'all'
  /** No email open. */
  | 'none';

export interface InspectorHost {
  /** The email's source as the editor has it (null: no email open). */
  source(): string | null;
  /** Writes edits into the email's code as one undo step (switching the editor back to the email first). */
  applyEdits(edits: SourceEdit[]): boolean;
  /** Shows `start`…`end` of the email's code. */
  reveal(start: number, end: number): void;
  say(text: string, level?: 'ok' | 'error' | ''): void;
  /** Opened, closed or resized: the stage has another height, and the preview another path. */
  changed(): void;
  /** Draw the preview again (the edits have settled). */
  refresh(): void;
  /** DevTools changed the frame on screen: its render no longer matches its source (never shown again from a cache). */
  edited(): void;
  /** To the emulated Classic Outlook (from a real render). */
  useEmulatedOutlook(): void;
  /** Make sure one client is shown (from the All grid). */
  showOne(): void;
  persist(open: boolean, height: number): void;
  /** DevTools picked an element (in Elements or with Inspect): the preview's Alt tools measure from it. */
  picked?(el: Element | null): void;
}

export interface Inspector {
  el: HTMLElement;
  isOpen(): boolean;
  open(): void;
  close(): void;
  toggle(): void;
  /** Inspect mode on or off (opens the drawer). */
  inspect(): void;
  /** The frame now shown (null: nothing inspectable), with the index its ids were made with. */
  show(state: InspectState, frame: HTMLIFrameElement | null, index: SourceIndex | null): void;
  /** Edits written from DevTools, not yet drawn again: the frame on screen is the live one. */
  holding(): boolean;
  /** An edit made outside DevTools (typing in the code): redraws go ahead. */
  release(): void;
  /** True while the Inspector itself writes to the code. */
  writing(): boolean;
  /** Inspect / drawer buttons for the status bar. */
  buttons(): HTMLElement[];
  /** Picks `el` of the inspected frame (an Alt+click in the preview): Elements selects it. */
  pick(el: Element): void;
  /** Alt is over `el` in the preview (null: nothing): DevTools' own box steps aside for the preview's. */
  highlight(el: Element | null): void;
  /** The picked element in the frame now inspected (null: none, or closed). */
  pickedElement(): Element | null;
  paint(): void;
  dispose(): void;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
const SVG = (body: string) => `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
/** A cursor over a box: Inspect. */
const ICON_INSPECT = SVG('<path d="M20 11V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5"/><path d="m13 13 8 3-3.5 1.5L16 21z"/>');
/** A panel docked at the bottom: DevTools. */
const ICON_DRAWER = SVG('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/><path d="m8 17 1.5 0M11.5 17h4"/>');
const ICON_CLOSE = SVG('<path d="M6 6l12 12M18 6 6 18"/>');

const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** `<td.cta>` for the drawer's crumb. */
function tagLabel(rec: SourceTagRecord): string {
  const cls = rec.attrs.class && !rec.attrs.class.bare ? rec.attrs.class.rawValue.split(/\s+/).filter((c) => c && !/[$#{]/.test(c))[0] : '';
  const id = rec.attrs.id && !rec.attrs.id.bare ? rec.attrs.id.rawValue : '';
  return `<${rec.tagName}${id && !/[$#{]/.test(id) ? `#${id}` : ''}${cls ? `.${cls}` : ''}>`;
}

export function createInspector(host: InspectorHost, initial: { open: boolean; height: number }): Inspector {
  let open = false;
  let height = Math.max(H_MIN, initial.height || H_DEFAULT);
  let state: InspectState = 'none';
  let inspecting = false;
  let disposed = false;
  let writingNow = false;
  /** Edits from DevTools not drawn again yet. */
  let held = false;
  let refreshTimer = 0;
  /** The frame being inspected, and the newest one asked for. */
  let frame: HTMLIFrameElement | null = null;
  let gen = 0;
  /** What is picked: its tag's offset in the code (kept across edits and redraws). */
  let picked: { id: string; offset: number } | null = null;
  let pickedRec: SourceTagRecord | null = null;
  /** The ids' index of the frame last shown (before chobitsu is in it). */
  let shownIndex: SourceIndex | null = null;

  const el = document.createElement('section');
  el.className = 'mhw-insp';
  el.setAttribute('aria-label', 'Inspector');
  el.hidden = true;
  const grip = document.createElement('div');
  grip.className = 'mhw-insp-grip';
  grip.title = 'Drag to resize the Inspector (double-click: default height)';
  const head = document.createElement('div');
  head.className = 'mhw-insp-head';
  const mkBtn = (cls: string, html: string, title: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.innerHTML = html;
    b.title = title;
    b.setAttribute('aria-label', title.replace(/\s*\(.*\)$/, ''));
    b.addEventListener('click', onClick);
    return b;
  };
  const inspectKey = isMac ? '⌘⇧C' : 'Ctrl+Shift+C';
  const drawerKey = isMac ? '⌥I' : 'Alt+I';
  const badge = document.createElement('span');
  badge.className = 'mhw-insp-badge';
  const crumb = mkBtn('mhw-insp-crumb', '', 'Show this tag in the code', () => {
    if (pickedRec) host.reveal(pickedRec.openStart, pickedRec.openEnd);
  });
  crumb.hidden = true;
  const spacer = document.createElement('span');
  spacer.className = 'mhw-insp-fill';
  const headClose = mkBtn('mhw-insp-btn', ICON_CLOSE, `Close the Inspector (${drawerKey})`, () => setOpen(false));
  // Laid over DevTools' own tab bar (one row, not two): the picked tag and ✕ just left of its ⚙.
  // DevTools' own Inspect arrow does what ours did; a status shows only while it isn't "synced".
  head.append(spacer, badge, crumb, headClose);
  const note = document.createElement('div');
  note.className = 'mhw-insp-note';
  note.hidden = true;
  const body = document.createElement('div');
  body.className = 'mhw-insp-body';
  body.append(head);
  el.append(grip, note, body);

  // Status bar buttons.
  const inspectBtn = mkBtn('mhw-st-btn mhw-insp-st', ICON_INSPECT, `Inspect: pick an element in the preview, see its code (${inspectKey})`, () => toggleInspect());
  const drawerBtn = mkBtn('mhw-st-btn mhw-insp-st', `${ICON_DRAWER}<span>DevTools</span>`, `DevTools: elements and styles of the preview; edits go into the code (${drawerKey})`, () => setOpen(!open));

  const front = createDevToolsFrontend(body, (raw) => bridge.fromFrontend(raw));
  const youInDevTools = front.recentlyUsed;

  const bridge: CdpBridge = createCdpBridge(
    {
      source: () => host.source() ?? '',
      applyEdits(edits) {
        writingNow = true;
        try {
          return host.applyEdits(edits);
        } finally {
          writingNow = false;
        }
      },
      reveal: (rec) => host.reveal(rec.openStart, rec.openEnd),
      userSelecting: () => front.focused(),
      notify: (text, level) => host.say(text, level === 'warn' ? 'error' : ''),
      selected(rec, el) {
        // DevTools selects <body> by itself when a frame loads: keep what was picked and pick it again there.
        const t = bridge.target();
        if (picked && t && el && (el === t.doc.body || el === t.doc.documentElement) && !youInDevTools()) {
          const node = t.doc.querySelector(`[${EL_PATH_ATTR}="${picked.id}"]`);
          if (node && node !== el) {
            setTimeout(() => !disposed && bridge.target() === t && bridge.select(node), 0);
            return;
          }
        }
        pickedRec = rec;
        picked = rec ? { id: rec.id, offset: rec.openStart } : null;
        paintCrumb();
        host.picked?.(el);
      },
      inspecting(on) {
        inspecting = on;
        paintButtons();
      },
      wrote(index) {
        host.edited();
        if (picked) {
          const rec = index.byId[picked.id];
          picked = rec ? { id: rec.id, offset: rec.openStart } : null;
          pickedRec = rec || null;
          paintCrumb();
        }
        hold();
      },
    },
    { toFrontend: front.send, resetFrontend: front.reset },
  );

  /* ---------- the frame inspected ---------- */

  const show = (next: InspectState, f: HTMLIFrameElement | null, index: SourceIndex | null) => {
    state = next;
    shownIndex = index;
    paint();
    if (!open) return;
    if (!f || !index || next !== 'ok') {
      if (frame) {
        frame = null;
        gen++;
        bridge.detach();
      }
      return;
    }
    if (f === frame) return;
    frame = f;
    const my = ++gen;
    void loadChobitsu(f).then((chobitsu) => {
      if (disposed || my !== gen || !open) return;
      const win = f.contentWindow;
      const doc = f.contentDocument;
      if (!chobitsu || !win || !doc) {
        state = 'drawing';
        paint();
        return;
      }
      const before = document.activeElement;
      bridge.attach({ win, doc, chobitsu, index });
      if (inspecting) bridge.setInspectMode(true);
      reselect(doc, index);
      // Picking again mustn't take the keyboard from the code editor.
      setTimeout(() => {
        if (before instanceof HTMLElement && before !== document.activeElement && front.focused() && before.isConnected) before.focus();
      }, 120);
    });
  };

  /** The element picked before the redraw, picked again (by its tag's place in the code). */
  const reselect = (doc: Document, index: SourceIndex) => {
    if (!picked) return;
    const rec = index.tags.find((t) => t.openStart === picked!.offset && t.tagName === pickedRec?.tagName);
    if (!rec) {
      picked = null;
      pickedRec = null;
      paintCrumb();
      return;
    }
    const node = doc.querySelector(`[${EL_PATH_ATTR}="${rec.id}"]`);
    picked = { id: rec.id, offset: rec.openStart };
    pickedRec = rec;
    paintCrumb();
    if (node) keepPicked(node);
  };
  /**
   * Picks `node` in Elements and keeps at it for a few seconds: a frontend that is still loading
   * selects <body> by itself once its document is in. Stops once Elements has it, or you click in DevTools.
   */
  let keepTimer = 0;
  const keepPicked = (node: Element) => {
    clearTimeout(keepTimer);
    const t = bridge.target();
    let tries = 0;
    const step = () => {
      // Something else picked meanwhile (Inspect, an Alt+click): that wins.
      if (disposed || bridge.target() !== t || !node.isConnected || youInDevTools() || picked?.id !== node.getAttribute(EL_PATH_ATTR)) return;
      if (bridge.frontSelection() !== node) bridge.select(node);
      if (++tries < 12) keepTimer = window.setTimeout(step, 400);
    };
    keepTimer = window.setTimeout(step, 60);
  };

  /* ---------- holding the preview while DevTools edits ---------- */

  const hold = () => {
    held = true;
    clearTimeout(refreshTimer);
    const later = () => {
      refreshTimer = window.setTimeout(() => {
        if (disposed || !held) return;
        // Still typing in Styles: wait until DevTools lets go.
        if (front.focused()) return later();
        held = false;
        host.refresh();
      }, REFRESH_AFTER);
    };
    later();
  };
  const release = () => {
    if (!held) return;
    held = false;
    clearTimeout(refreshTimer);
  };

  /* ---------- open, close, inspect ---------- */

  const setOpen = (on: boolean) => {
    if (open === on) return;
    open = on;
    el.hidden = !on;
    if (on) front.load();
    else {
      release();
      if (inspecting) bridge.setInspectMode(false);
      inspecting = false;
      frame = null;
      gen++;
      bridge.detach();
      picked = null;
      pickedRec = null;
    }
    host.persist(open, height);
    paint();
    host.changed();
  };
  const toggleInspect = () => {
    if (!open) {
      inspecting = true;
      host.showOne();
      setOpen(true);
      return;
    }
    host.showOne();
    inspecting = !inspecting;
    if (bridge.target()) bridge.setInspectMode(inspecting);
    paintButtons();
  };

  /* ---------- resizing ---------- */

  grip.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    const startY = ev.clientY;
    const startH = height;
    const max = () => Math.max(H_MIN, (el.parentElement?.clientHeight || window.innerHeight) - 140);
    el.classList.add('is-resizing');
    const move = (e: PointerEvent) => {
      height = Math.min(max(), Math.max(H_MIN, startH + (startY - e.clientY)));
      el.style.height = `${height}px`;
      host.changed();
    };
    const up = () => {
      el.classList.remove('is-resizing');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      host.persist(open, height);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
  grip.addEventListener('dblclick', () => {
    height = H_DEFAULT;
    el.style.height = `${height}px`;
    host.persist(open, height);
    host.changed();
  });

  /* ---------- painting ---------- */

  const paintButtons = () => {
    inspectBtn.setAttribute('aria-pressed', String(open && inspecting));
    drawerBtn.setAttribute('aria-pressed', String(open));
  };
  const paintCrumb = () => {
    crumb.hidden = !pickedRec;
    if (pickedRec) crumb.innerHTML = `<code>${esc(tagLabel(pickedRec))}</code><span>· line ${pickedRec.line}</span>`;
  };
  const paint = () => {
    el.style.height = `${height}px`;
    const labels: Record<InspectState, [string, string]> = {
      ok: ['Synced to code', 'Edits in Elements and Styles change the preview and are written into the code (⌘Z / Ctrl+Z in the code undoes them)'],
      drawing: ['Drawing…', 'Drawing the preview for the Inspector'],
      real: ['Read-only: real render', 'A real Word/Outlook render is a picture: nothing to inspect'],
      all: ['All clients', 'Inspect works on one client: show one to inspect it'],
      none: ['No email', 'Open an email to inspect it'],
    };
    const [text, title] = labels[state];
    badge.textContent = text;
    badge.title = title;
    badge.dataset.state = state;
    badge.hidden = state === 'ok';
    note.hidden = state !== 'real' && state !== 'all';
    if (note.dataset.state !== state) {
      note.dataset.state = state;
      note.textContent = '';
      const msg = document.createElement('span');
      if (state === 'real') {
        msg.textContent = 'Real Word/Outlook previews are static PNGs — switch to Classic Outlook (Emulated) to inspect DOM elements, or edit in the code and render again.';
        note.append(msg, mkBtn('mhw-btn mhw-btn-xs', 'Classic Outlook (Emulated)', 'Inspect the emulated Classic Outlook instead', () => host.useEmulatedOutlook()));
      } else if (state === 'all') {
        msg.textContent = 'The Inspector works on one client at a time.';
        note.append(msg, mkBtn('mhw-btn mhw-btn-xs', 'Show one client', 'Show the picked client on its own, to inspect it', () => host.showOne()));
      }
    }
    paintButtons();
    paintCrumb();
  };

  const onKey = (ev: KeyboardEvent) => {
    if ((ev.metaKey || ev.ctrlKey) && ev.shiftKey && !ev.altKey && ev.code === 'KeyC') {
      ev.preventDefault();
      ev.stopPropagation();
      toggleInspect();
    } else if (ev.altKey && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && ev.code === 'KeyI') {
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(!open);
    } else if (ev.key === 'Escape' && open && inspecting) {
      ev.preventDefault();
      ev.stopPropagation();
      inspecting = false;
      bridge.setInspectMode(false);
      paintButtons();
    }
  };
  document.addEventListener('keydown', onKey, true);

  if (initial.open) setOpen(true);
  paint();

  return {
    el,
    isOpen: () => open,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!open),
    inspect: toggleInspect,
    show,
    holding: () => held,
    release,
    writing: () => writingNow,
    buttons: () => [inspectBtn, drawerBtn],
    pick(el) {
      if (!open) return;
      const index = bridge.index() || shownIndex;
      const rec = index ? index.byId[el.getAttribute(EL_PATH_ATTR) || ''] || null : null;
      if (!rec) return;
      pickedRec = rec;
      picked = { id: rec.id, offset: rec.openStart };
      paintCrumb();
      // Not attached yet: picked again once it is (reselect).
      const t = bridge.target();
      if (t && el.ownerDocument === t.doc) keepPicked(el);
    },
    highlight(el) {
      const t = bridge.target();
      if (!open || !t) return;
      if (el && el.ownerDocument === t.doc) bridge.hideHighlight();
    },
    pickedElement() {
      const t = bridge.target();
      if (!open || !t || !picked) return null;
      return t.doc.querySelector(`[${EL_PATH_ATTR}="${picked.id}"]`);
    },
    paint,
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(refreshTimer);
      clearTimeout(keepTimer);
      document.removeEventListener('keydown', onKey, true);
      bridge.dispose();
      front.dispose();
      el.remove();
    },
  };
}

/** The sandbox an inspected frame is drawn with. */
export { INSPECT_SANDBOX };
