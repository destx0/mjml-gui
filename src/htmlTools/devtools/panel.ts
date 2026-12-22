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
import { currentThemeId, currentThemeInfo } from '../../ui/theme';
import { buildDevToolsVars } from '../../ui/themeTokens';

/** chii's DevTools frontend, served by the app (dev server and dist-app/). */
export const DEVTOOLS_URL = '/vendor/chii/front_end/chii_app.html';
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

const themeOf = () => (document.documentElement.getAttribute('data-mjml-theme') === 'light' ? 'default' : 'dark');
const DEVTOOLS_STYLE_ATTR = 'data-mah-devtools-theme';

/**
 * Push mahMail's active Omarchy palette into the embedded chii DevTools
 * document. Inline custom properties on `:root` outrank DevTools' own
 * `:root` / `.-theme-with-dark-background` rules and inherit across every
 * ShadowRoot inside the frontend.
 */
export function applyDevToolsTheme(doc?: Document | null, themeId: string = currentThemeId()): void {
  if (!doc?.documentElement) return;
  const info = currentThemeInfo();
  const id = themeId || info.id;
  const vars = buildDevToolsVars(id);
  const mode = info.id === id ? info.mode : document.documentElement.getAttribute('data-mjml-theme') === 'light' ? 'light' : 'dark';
  const root = doc.documentElement;
  root.setAttribute('data-mah-palette', id);
  root.style.colorScheme = mode;
  root.style.background = vars['--sys-color-cdt-base'];
  for (const [k, v] of Object.entries(vars)) {
    root.style.setProperty(k, v);
  }
  if (doc.head) {
    let style = doc.head.querySelector<HTMLStyleElement>(`style[${DEVTOOLS_STYLE_ATTR}]`);
    if (!style) {
      style = doc.createElement('style');
      style.setAttribute(DEVTOOLS_STYLE_ATTR, '');
      doc.head.appendChild(style);
    }
    style.textContent = `
      html, body { background: var(--sys-color-cdt-base) !important; color: var(--sys-color-on-surface) !important; }
      ::selection { background: var(--color-selection-highlight) !important; }
      ::-webkit-scrollbar-thumb { background-color: var(--color-scrollbar-mac) !important; }
      ::-webkit-scrollbar-thumb:hover { background-color: var(--color-scrollbar-mac-hover) !important; }
      ::-webkit-scrollbar-track { background-color: transparent !important; }
    `;
  }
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
  let devFrame: HTMLIFrameElement | null = null;
  let devReady = false;
  const outbox: string[] = [];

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

  /* ---------- the DevTools frontend (chii) ---------- */

  const toFrontend = (raw: string) => {
    if (!devFrame?.contentWindow || !devReady) {
      outbox.push(raw);
      return;
    }
    devFrame.contentWindow.postMessage(raw, location.origin);
  };

  /** The frontend's own modules (same origin): what chii's target does to reattach. */
  const legacy = async (path: string): Promise<any> => {
    const win = devFrame?.contentWindow as (Window & { runtime?: { loadLegacyModule(p: string): Promise<any> } }) | null;
    if (!win?.runtime) return null;
    try {
      return await win.runtime.loadLegacyModule(path);
    } catch {
      return null;
    }
  };

  const resetFrontend = async () => {
    const SDK = await legacy('core/sdk/sdk.js');
    if (!SDK) return;
    try {
      for (const model of SDK.TargetManager.TargetManager.instance().models(SDK.ResourceTreeModel.ResourceTreeModel)) {
        model.dispatchEventToListeners(SDK.ResourceTreeModel.Events.WillReloadPage, model);
      }
    } catch {
      // another frontend version: the page events alone still refresh Elements
    }
  };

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
      userSelecting: () => !!devFrame && document.activeElement === devFrame,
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
    { toFrontend, resetFrontend },
  );

  const onMessage = (ev: MessageEvent) => {
    if (!devFrame || ev.source !== devFrame.contentWindow || ev.origin !== location.origin || typeof ev.data !== 'string') return;
    bridge.fromFrontend(ev.data);
  };
  window.addEventListener('message', onMessage);

  /** DevTools' settings live in this origin's localStorage: never let it clear the app's. */
  const guardPreferences = async () => {
    const Host = await legacy('core/host/host.js');
    const inst = Host?.InspectorFrontendHost?.InspectorFrontendHostInstance;
    if (inst) inst.clearPreferences = () => undefined;
  };

  const syncDevToolsTheme = async () => {
    try {
      localStorage.setItem('uiTheme', JSON.stringify(themeOf()));
    } catch {
      // private mode
    }
    const Common = await legacy('core/common/common.js');
    try {
      Common?.Settings?.Settings?.instance?.().moduleSetting?.('uiTheme')?.set?.(themeOf());
    } catch {
      // read at the next load
    }
    applyDevToolsTheme(devFrame?.contentDocument, currentThemeId());
    try {
      const ThemeSupportMod = await legacy('ui/legacy/theme_support/theme_support.js');
      const ts = ThemeSupportMod?.ThemeSupport?.hasInstance?.() ? ThemeSupportMod.ThemeSupport.instance() : null;
      if (ts && ThemeSupportMod?.ThemeChangeEvent) {
        ts.dispatchEvent(new ThemeSupportMod.ThemeChangeEvent());
      }
    } catch {
      // optional notification for canvas-based DevTools widgets
    }
  };
  /**
   * Elements only: the other panels (Console, Sources, Network, Application…) are of no use on an
   * email, so their tabs, the » overflow, the screencast and device toggles and the ⋮ menu go; anything that opens
   * another panel (a stylesheet link in Styles) comes back to Elements; Esc opens no console drawer.
   */
  const limitToElements = async (tries = 150): Promise<void> => {
    const UI = await legacy('ui/legacy/legacy.js');
    // Needs the Sources panel, which the build leaves out (tools/vite-slim.mjs).
    UI?.ViewManager?.maybeRemoveViewExtension?.('elements.domBreakpoints');
    // Only the frontend's own view: instance() would make a new, detached one if it isn't up yet.
    const iv = UI?.InspectorView?.InspectorView?.maybeGetInspectorViewInstance?.();
    const pane = iv?.tabbedPane;
    const header: HTMLElement | undefined = pane?.headerElement?.();
    if (!pane || !header) {
      if (tries > 0 && !disposed) window.setTimeout(() => void limitToElements(tries - 1), 200);
      return;
    }
    const root = header.getRootNode() as ShadowRoot | Document;
    if (!(root as ParentNode).querySelector?.('style[data-mah-elements-only]')) {
      const style = document.createElement('style');
      style.setAttribute('data-mah-elements-only', '');
      style.textContent = `
        .tabbed-pane-header-tab:not(#tab-elements),
        .tabbed-pane-header-tabs-drop-down-container { display: none !important; }`;
      ((root as ShadowRoot).host ? root : header).appendChild(style);
    }
    // The toolbars beside the tabs: keep Inspect and Settings, drop the screencast, device toggle and ⋮ menu.
    header.parentElement?.querySelectorAll('devtools-toolbar, .toolbar').forEach((tb) => {
      const sr = (tb as HTMLElement).shadowRoot;
      const host = sr || tb;
      if (host.querySelector?.('style[data-mah-elements-only]')) return;
      const st = document.createElement('style');
      st.setAttribute('data-mah-elements-only', '');
      st.textContent = `[aria-label="Toggle device toolbar"], [aria-label="Toggle screencast"], [aria-label="Customize and control DevTools"], [aria-label^="Main menu"] { display: none !important; }`;
      host.appendChild(st);
    });
    try {
      if (pane.selectedTabId !== 'elements') pane.selectTab('elements');
      pane.addEventListener?.('TabSelected', (e: any) => {
        if (e?.data?.tabId && e.data.tabId !== 'elements') window.setTimeout(() => pane.selectTab('elements'), 0);
      });
      iv.closeDrawer?.();
      iv.showDrawer = () => undefined;
    } catch {
      // another frontend version: the tabs stay hidden all the same
    }
  };
  const themeObserver = new MutationObserver(() => void syncDevToolsTheme());
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mjml-theme', 'data-mjml-palette'] });

  const ensureFrontend = () => {
    if (devFrame) return;
    try {
      localStorage.setItem('uiTheme', JSON.stringify(themeOf()));
      localStorage.setItem('panel-selectedTab', JSON.stringify('elements'));
    } catch {
      // private mode
    }
    devFrame = document.createElement('iframe');
    devFrame.className = 'mhw-insp-frame';
    devFrame.title = 'DevTools';
    devFrame.src = `${DEVTOOLS_URL}#?embedded=${encodeURIComponent(location.origin)}`;
    devFrame.addEventListener('load', () => {
      devReady = true;
      applyDevToolsTheme(devFrame?.contentDocument, currentThemeId());
      outbox.splice(0).forEach((raw) => devFrame?.contentWindow?.postMessage(raw, location.origin));
      void guardPreferences();
      void syncDevToolsTheme();
      void limitToElements();
      // Your own clicks and keys in DevTools (it takes the focus by itself when it loads).
      const d = devFrame?.contentDocument;
      const mark = () => (lastDevInput = Date.now());
      d?.addEventListener('pointerdown', mark, true);
      // Alt (the preview's measuring) and other modifiers alone aren't working in DevTools.
      d?.addEventListener('keydown', (e) => !['Alt', 'Control', 'Shift', 'Meta', 'AltGraph'].includes(e.key) && mark(), true);
    });
    body.append(devFrame);
  };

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
        if (before instanceof HTMLElement && before !== document.activeElement && devFrame && document.activeElement === devFrame && before.isConnected) before.focus();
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
  /** When you last clicked or typed in DevTools. */
  let lastDevInput = 0;
  const youInDevTools = () => Date.now() - lastDevInput < 1500;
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

  const devFocused = () => !!devFrame && document.activeElement === devFrame;
  const hold = () => {
    held = true;
    clearTimeout(refreshTimer);
    const later = () => {
      refreshTimer = window.setTimeout(() => {
        if (disposed || !held) return;
        // Still typing in Styles: wait until DevTools lets go.
        if (devFocused()) return later();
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
    if (on) ensureFrontend();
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
      window.removeEventListener('message', onMessage);
      themeObserver.disconnect();
      bridge.dispose();
      devFrame?.remove();
      devFrame = null;
      el.remove();
    },
  };
}

/** The sandbox an inspected frame is drawn with. */
export { INSPECT_SANDBOX };
