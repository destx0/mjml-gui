/**
 * Chrome's DevTools (chii's frontend, self-hosted at /vendor/chii/) in a frame
 * of ours, with its Elements panel only and in the app's colours. Studio's
 * Inspector and the editor's Inspector tab each have one; what it inspects is
 * the bridge's business (cdpBridge.ts).
 */
import { currentThemeId, currentThemeInfo } from '../../ui/theme';
import { buildDevToolsVars } from '../../ui/themeTokens';

/** chii's DevTools frontend, served by the app (dev server and dist-app/). */
export const DEVTOOLS_URL = '/vendor/chii/front_end/chii_app.html';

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

export interface DevToolsFrontend {
  /** Starts it (once). */
  load(): void;
  /** A protocol message to it; kept until it has loaded. */
  send(raw: string): void;
  /** Lets it forget the page it was inspecting. */
  reset(): Promise<void>;
  focused(): boolean;
  /** The pointer is over it. */
  hovered(): boolean;
  /** You clicked or typed in it a moment ago (it takes the focus by itself when it loads). */
  recentlyUsed(): boolean;
  dispose(): void;
}

/** DevTools in `host`; `onFrontend` gets its messages. `bare`: without its tab bar; `quiet`: it never takes the keyboard by itself. */
export function createDevToolsFrontend(host: HTMLElement, onFrontend: (raw: string) => void, opts: { bare?: boolean; quiet?: boolean } = {}): DevToolsFrontend {
  let disposed = false;
  let devFrame: HTMLIFrameElement | null = null;
  let devReady = false;
  let lastDevInput = 0;
  let hovered = false;
  const outbox: string[] = [];

  const send = (raw: string) => {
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

  const reset = async () => {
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

  const onMessage = (ev: MessageEvent) => {
    if (!devFrame || ev.source !== devFrame.contentWindow || ev.origin !== location.origin || typeof ev.data !== 'string') return;
    onFrontend(ev.data);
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
        .tabbed-pane-header-tabs-drop-down-container { display: none !important; }
        ${opts.bare ? '.tabbed-pane-header { display: none !important; }' : ''}`;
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
  /** What had the keyboard before DevTools took it. */
  let last: Element | null = null;
  const note = () => {
    const at = document.activeElement;
    if (at && at !== devFrame) last = at;
  };
  if (opts.quiet) {
    document.addEventListener('focusin', note);
    window.addEventListener('blur', note);
  }
  const stayQuiet = async () => {
    devFrame?.contentWindow?.addEventListener('focus', () => {
      if (Date.now() - lastDevInput < 1500) return;
      setTimeout(() => (last as HTMLElement | null)?.isConnected && (last as HTMLElement).focus({ preventScroll: true }));
    });
    const [SDK, Common] = [await legacy('core/sdk/sdk.js'), await legacy('core/common/common.js')];
    // As DevTools does for a picked node, but without the focus.
    SDK?.OverlayModel?.OverlayModel?.setInspectNodeHandler?.((node: unknown) => Common?.Revealer?.reveal?.(node, true));
  };

  const themeObserver = new MutationObserver(() => void syncDevToolsTheme());
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mjml-theme', 'data-mjml-palette'] });

  const load = () => {
    if (devFrame) return;
    try {
      localStorage.setItem('uiTheme', JSON.stringify(themeOf()));
      localStorage.setItem('panel-selectedTab', JSON.stringify('elements'));
      // Styles under Elements get a bit over half, until you drag them (its own default leaves Elements three lines in a short panel).
      const styles = Math.round(host.clientHeight * 0.55);
      if (styles && !localStorage.getItem('elementsPanelSplitViewState')) localStorage.setItem('elementsPanelSplitViewState', JSON.stringify({ horizontal: { size: styles } }));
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
      if (opts.quiet) void stayQuiet();
      // Your own clicks and keys in DevTools (it takes the focus by itself when it loads).
      const d = devFrame?.contentDocument;
      const mark = () => (lastDevInput = Date.now());
      d?.addEventListener('pointerdown', mark, true);
      d?.documentElement.addEventListener('pointerenter', () => (hovered = true));
      d?.documentElement.addEventListener('pointerleave', () => (hovered = false));
      // Alt (the preview's measuring) and other modifiers alone aren't working in DevTools.
      d?.addEventListener('keydown', (e) => !['Alt', 'Control', 'Shift', 'Meta', 'AltGraph'].includes(e.key) && mark(), true);
    });
    host.append(devFrame);
  };

  return {
    load,
    send,
    reset,
    focused: () => !!devFrame && document.activeElement === devFrame,
    hovered: () => hovered,
    recentlyUsed: () => Date.now() - lastDevInput < 1500,
    dispose() {
      disposed = true;
      window.removeEventListener('message', onMessage);
      themeObserver.disconnect();
      document.removeEventListener('focusin', note);
      window.removeEventListener('blur', note);
      devFrame?.remove();
      devFrame = null;
    },
  };
}
