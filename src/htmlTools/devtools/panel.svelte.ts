/**
 * Studio's Inspector, in a drawer under the preview: our own (src/inspect),
 * or with a click Chrome's DevTools in its place. What follows is about
 * those: Chrome's DevTools (chii's frontend, self-hosted at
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
import { type CdpBridge, createCdpBridge } from './cdpBridge';
import { INSPECT_SANDBOX, loadChobitsu, taggedElement } from './iframeBridge';
import { EL_PATH_ATTR, type SourceIndex, type SourceTagRecord, movedOffset, recordFor } from './sourceTag';
import type { SourceEdit } from './sourcePatch';
import { createDevToolsFrontend } from './frontend';
import { uiIcon, type UiIconName } from '../../icons';
import { barLabel } from '../../ui/barLabels';
import { inspectPrefs } from '../../inspect/prefs';
import { InspectSession } from '../../inspect/session.svelte';
import { studioHost } from '../../inspect/studioHost';
import InspectorView from '../../inspect/view/Inspector.svelte';
import { type Mounted, mountComponent } from '../../ui/kit';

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
  edited(index: SourceIndex): void;
  /** To the emulated Classic Outlook (from a real render). */
  useEmulatedOutlook(): void;
  /** Make sure one client is shown (from the All grid). */
  showOne(): void;
  persist(open: boolean, height: number): void;
  /** DevTools picked an element (in Elements or with Inspect): the preview's Alt tools measure from it. */
  picked?(el: Element | null): void;
  undo(): void;
  redo(): void;
  /** The inbox on screen, by name. */
  inbox(): string;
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
  /** `html`: the page it was drawn from, before its inbox changed it. */
  show(state: InspectState, frame: HTMLIFrameElement | null, index: SourceIndex | null, html?: string): void;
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
const dtIcon = (name: UiIconName) => uiIcon(name).replace('<svg ', '<svg width="14" height="14" ');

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
  /** What is picked: its element, and where it is in the code (`source`), to find it again in another frame. */
  let picked: { el: Element | null; source: string; /** Which of the rows a `#foreach` makes of the tag. */ nth: number } | null = null;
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
  const headClose = mkBtn('mhw-insp-btn', dtIcon('close'), `Close the Inspector (${drawerKey})`, () => setOpen(false));
  // Laid over DevTools' own tab bar (one row, not two): the picked tag and ✕ just left of its ⚙.
  // DevTools' own Inspect arrow does what ours did; a status shows only while it isn't "synced".
  const back = mkBtn('mhw-insp-btn', dtIcon('swap'), 'Back to mahMail’s own Inspector', () => inspectPrefs.set({ devtools: false }));
  head.append(spacer, badge, crumb, back, headClose);
  const note = document.createElement('div');
  note.className = 'mhw-insp-note';
  note.hidden = true;
  const body = document.createElement('div');
  body.className = 'mhw-insp-body';
  body.append(head);
  el.append(grip, note, body);

  // Status bar buttons.
  const inspectBtn = mkBtn('mhw-st-btn mhw-insp-st', dtIcon('inspect') + barLabel('Inspect'), `Inspect: pick an element in the preview, see its code (${inspectKey})`, () => toggleInspect());
  const drawerBtn = mkBtn('mhw-st-btn mhw-insp-st', `${dtIcon('devtools')}<span>Inspector</span>`, `Inspector: elements and styles of the email; edits go into the code (${drawerKey})`, () => setOpen(!open));

  /* ---------- our own ---------- */

  let devtools = inspectPrefs.get().devtools;
  /** The frame on screen, and what it was drawn from. */
  let onScreen: { frame: HTMLIFrameElement; index: SourceIndex; html?: string } | null = null;
  let mounted: Mounted | null = null;
  const ownBody = document.createElement('div');
  ownBody.className = 'mhw-insp-body';
  body.after(ownBody);
  const session = new InspectSession(
    studioHost({
      source: () => (state === 'none' ? null : host.source()),
      applyEdits(edits) {
        writingNow = true;
        try {
          return host.applyEdits(edits);
        } finally {
          writingNow = false;
        }
      },
      reveal: host.reveal,
      say: (text) => host.say(text, 'error'),
      undo: host.undo,
      redo: host.redo,
      inbox: host.inbox,
      frame: () => onScreen,
      picked: (at) => host.picked?.(at),
    }),
  );
  const showOwn = () => {
    mounted ??= mountComponent(InspectorView as never, { s: session, close: () => setOpen(false) }, ownBody);
    session.refresh();
    session.redrawn();
    session.rebind();
  };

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
      userSelecting: youInDevTools,
      notify: (text, level) => host.say(text, level === 'warn' ? 'error' : ''),
      selected(rec, el, clicked) {
        // DevTools selects <body> by itself when a frame loads, and what is around an element that went: what was picked stays.
        const t = bridge.target();
        const at = picked?.el;
        if (t && at && at !== el && at.isConnected && at.ownerDocument === t.doc && !clicked && !youInDevTools()) {
          setTimeout(() => !disposed && bridge.target() === t && picked?.el === at && at.isConnected && bridge.select(at), 0);
          return;
        }
        setPicked(el, rec, bridge.index());
        host.picked?.(el);
      },
      inspecting(on) {
        inspecting = on;
        paintButtons();
      },
      wrote(index) {
        host.edited(index);
        if (picked) setPicked(picked.el, recordFor(index, picked.el?.getAttribute(EL_PATH_ATTR)), index);
        hold();
      },
    },
    { toFrontend: front.send, resetFrontend: front.reset },
  );

  /* ---------- the frame inspected ---------- */

  const copiesOf = (doc: Document, id: string) => Array.from(doc.querySelectorAll(`[${EL_PATH_ATTR}="${id}"]`));

  const setPicked = (at: Element | null, rec: SourceTagRecord | null, index: SourceIndex | null) => {
    pickedRec = rec;
    picked = rec && index ? { el: at, source: index.source, nth: at ? Math.max(0, copiesOf(at.ownerDocument, rec.id).indexOf(at)) : 0 } : null;
    paintCrumb();
  };

  const show = (next: InspectState, f: HTMLIFrameElement | null, index: SourceIndex | null, html?: string) => {
    state = next;
    shownIndex = index;
    paint();
    onScreen = f && index && next === 'ok' ? { frame: f, index, html } : null;
    if (!open) return;
    if (!devtools) return showOwn();
    if (!f || !index || next !== 'ok') {
      if (frame) {
        frame = null;
        gen++;
        bridge.detach();
      }
      return;
    }
    if (f === frame) {
      // The same frame, brought up to date where it is.
      const t = bridge.target();
      if (t && t.doc === f.contentDocument && index !== bridge.index()) {
        bridge.updated(index);
        reselect(t.doc, index);
      }
      return;
    }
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
      // Brought up to date while its script loaded, maybe.
      bridge.attach({ win, doc, chobitsu, index: shownIndex || index });
      if (inspecting) bridge.setInspectMode(true);
      reselect(doc, shownIndex || index);
      // Picking again mustn't take the keyboard from the code editor.
      setTimeout(() => {
        if (before instanceof HTMLElement && before !== document.activeElement && front.focused() && before.isConnected) before.focus();
      }, 120);
    });
  };

  /** What was picked before the redraw, picked again: the same element if it is still there, or its tag's place in the code. */
  const reselect = (doc: Document, index: SourceIndex) => {
    if (!picked || !pickedRec) return;
    let node = picked.el?.isConnected && picked.el.ownerDocument === doc ? picked.el : null;
    let rec = recordFor(index, node?.getAttribute(EL_PATH_ATTR));
    if (!rec) {
      const offset = movedOffset(picked.source, index.source, pickedRec.openStart);
      rec = index.tags.find((t) => t.openStart === offset && t.tagName === pickedRec?.tagName) || null;
      const all = rec ? copiesOf(doc, rec.id) : [];
      node = all[picked.nth] || all[0] || null;
    }
    const nth = picked.nth;
    setPicked(node, rec, index);
    // This client doesn't show it: the next one may.
    if (picked && !node) picked.nth = nth;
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
      if (disposed || bridge.target() !== t || !node.isConnected || youInDevTools() || picked?.el !== node) return;
      // A text or a client's own tag in it is fine too.
      const at = bridge.frontSelection();
      if (!at?.isConnected || taggedElement(at) !== node) bridge.select(node);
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
    if (on) {
      if (devtools) front.load();
      else if (inspecting) session.setPicking(true);
    } else {
      session.stop();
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
    inspecting = devtools ? !inspecting : !session.picking;
    if (!devtools) session.setPicking(inspecting);
    else if (bridge.target()) bridge.setInspectMode(inspecting);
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
    if (!devtools) inspecting = session.picking;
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
    body.hidden = !devtools;
    ownBody.hidden = devtools;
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
      if (devtools) bridge.setInspectMode(false);
      else session.setPicking(false);
      paintButtons();
    }
  };
  document.addEventListener('keydown', onKey, true);

  /** The other one, on the same frame and what is picked in it. */
  const offPrefs = inspectPrefs.subscribe((p) => {
    if (p.devtools === devtools) return;
    const at = devtools ? (picked?.el ?? null) : session.el;
    if (devtools) {
      release();
      bridge.detach();
      frame = null;
      gen++;
    } else session.stop();
    devtools = p.devtools;
    inspecting = false;
    paint();
    if (!open) return;
    if (devtools) front.load();
    const now = onScreen;
    show(state, now?.frame ?? null, now?.index ?? null);
    if (at?.isConnected) devtools ? pickFrom(at) : session.pickEl(at);
  });

  const pickFrom = (at: Element) => {
    const index = bridge.index() || shownIndex;
    const rec = index ? index.byId[at.getAttribute(EL_PATH_ATTR) || ''] || null : null;
    if (!rec) return;
    setPicked(at, rec, index);
    // Not attached yet: picked again once it is (reselect).
    const t = bridge.target();
    if (t && at.ownerDocument === t.doc) keepPicked(at);
  };

  // Picking stops by itself too (Escape in the preview): the button says so.
  const offPicking = $effect.root(() => {
    $effect(() => {
      void session.picking;
      paintButtons();
    });
  });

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
      if (devtools) pickFrom(el);
      else session.pickEl(el);
    },
    highlight(el) {
      const t = bridge.target();
      if (!open || !t) return;
      if (el && el.ownerDocument === t.doc) bridge.hideHighlight();
    },
    pickedElement() {
      if (!devtools) return open && session.el?.isConnected ? session.el : null;
      const t = bridge.target();
      const at = picked?.el;
      return open && t && at?.isConnected && at.ownerDocument === t.doc ? at : null;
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
      offPrefs();
      offPicking();
      session.dispose();
      mounted?.destroy();
      el.remove();
    },
  };
}

/** The sandbox an inspected frame is drawn with. */
export { INSPECT_SANDBOX };
