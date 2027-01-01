/** Studio's panes: which are shown and how wide (kept in prefs; the page lays itself out from them). */
import { tick } from 'svelte';
import type { CodePaneHandle } from '../../codeEditor/codePane';
import { spaceHeld } from '../../palette/keys';
import { openSwitcher } from '../../ui/switcher';
import { buildWorkspaceSwitcherOptions } from '../../ui/views/SwitcherPanel';
import type { RailEdge } from '../../settings/preferences';
import { type PaneId, paneRange } from './panes';
import { PANE_WIDTHS } from './types';
import type { StudioUi } from './ui.svelte';

/** Side by side, or one of them on the whole page. */
export type StudioView = 'both' | 'code' | 'canvas';

export interface LayoutControllerDeps {
  ui: StudioUi;
  code: CodePaneHandle;
  persistPrefs: () => void;
  fitVisible: () => void;
  say: (text: string) => void;
}

export function createLayoutController({ ui, code, persistPrefs, fitVisible, say }: LayoutControllerDeps) {
  const { prefs } = ui;
  const isSplit = () => ui.mode === 'split';
  const drawerOn = () => ui.drawerOn;

  /** The panes changed size: what draws itself (the code, the previews) follows. */
  const paintLayout = () => {
    requestAnimationFrame(() => {
      code.layout();
      fitVisible();
    });
  };

  const widen = (what: PaneId, px: number) => {
    const [min, max] = paneRange(ui, what);
    prefs[what === 'drawer' ? 'drawerW' : what === 'clients' ? 'clientsW' : isSplit() ? 'splitW' : 'leftW'] = Math.round(Math.min(max, Math.max(min, px)));
  };
  /** `what` was `from` wide where the drag started, and is to be `by` wider. */
  const resize = (what: PaneId, from: number, by: number) => {
    widen(what, from + by);
    paintLayout();
  };
  const resized = (what: PaneId, reset = false) => {
    if (reset) widen(what, PANE_WIDTHS[what === 'left' && isSplit() ? 'split' : what]);
    persistPrefs();
    paintLayout();
  };

  const flip = (change: () => void) => () => {
    change();
    persistPrefs();
    paintLayout();
  };

  const view = (): StudioView => (!prefs.left ? 'canvas' : ui.codeFull ? 'code' : 'both');
  const setView = (next: StudioView) => {
    if (next === view()) return;
    flip(() => {
      prefs.left = next !== 'canvas';
      prefs.codeFull = next === 'code';
    })();
  };
  /** Something in the preview is asked for: the code makes room. */
  const showPreview = () => view() === 'code' && setView(ui.narrow ? 'canvas' : 'both');

  /** The keys go where the eyes are: out of what is hidden now. */
  const switchTo = async (next: StudioView) => {
    setView(next);
    await tick();
    (document.activeElement as HTMLElement | null)?.blur?.();
    window.focus();
    if (next !== 'canvas') code.focus();
  };
  /** Code or canvas on the whole page. With Space held, the switcher asks (Space+Tab, like Alt+Tab). */
  const switchView = () => {
    const now = view();
    if (!spaceHeld()) return void switchTo(now === 'code' ? 'canvas' : 'code');
    // From the code, Space wrote itself before Tab came.
    code.dropSpace();
    const both = { id: 'both', label: 'Side by side', icon: 'compare' as const };
    const full = { id: 'code', label: 'Code', icon: 'code' as const };
    const canvas = { id: 'canvas', label: 'Canvas', icon: 'mail' as const };
    // A quick press flips between code and canvas; side by side is one Tab further.
    const items = ui.narrow ? (now === 'code' ? [full, canvas] : [canvas, full]) : now === 'both' ? [both, full, canvas] : now === 'code' ? [full, canvas, both] : [canvas, full, both];
    openSwitcher(items, (id) => void switchTo(id as StudioView), buildWorkspaceSwitcherOptions());
  };

  return {
    view,
    showPreview,
    switchView,
    isSplit,
    drawerOn,
    rightOn: () => ui.rightOn && view() !== 'code',
    paintLayout,
    resize,
    resized,
    toggleLeft: () => {
      // The files lie over it all on a phone: they go first.
      if (ui.phone && ui.drawerOn) ui.drawerOn = false;
      setView(prefs.left ? 'canvas' : 'both');
    },
    /** Hidden with the preview, it comes back with it. */
    toggleRight: flip(() => {
      const files = ui.phone && ui.drawerOn;
      if (files) ui.drawerOn = false;
      ui.rightOn = files || view() === 'code' || !ui.rightOn;
      prefs.codeFull = false;
      if (ui.narrow) prefs.left = false;
    }),
    toggleDrawer: flip(() => (ui.drawerOn = !ui.drawerOn)),
    /** The inboxes from the card to a panel at the right, and back; shown, wherever they were asked from. */
    toggleClientsPlace: () => {
      const byButton = !!document.activeElement?.closest('[data-clients-place]');
      flip(() => {
        prefs.clientsPlace = prefs.clientsPlace === 'right' ? 'float' : 'right';
        ui.rightOn = true;
        prefs.codeFull = false;
      })();
      if (prefs.clientsPlace === 'right' && !ui.empty && ui.clientsDock === null) say('No room to dock the inboxes in this window: they will in a wider one');
      // The button went along: the focus too.
      if (byButton) void tick().then(() => document.querySelector<HTMLElement>('[data-clients-place]')?.focus());
    },
    setRail: (edge: RailEdge) => flip(() => (prefs.drawerRail = edge))(),
  };
}
