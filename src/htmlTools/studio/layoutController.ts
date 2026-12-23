/** Studio's panes: which are shown and how wide (kept in prefs; the page lays itself out from them). */
import { tick } from 'svelte';
import type { CodePaneHandle } from '../../codeEditor/codePane';
import { spaceHeld } from '../../palette/keys';
import { openSwitcher } from '../../ui/switcher';
import type { StudioUi } from './ui.svelte';

/** Side by side, or one of them on the whole page. */
export type StudioView = 'both' | 'code' | 'canvas';

export interface LayoutControllerDeps {
  ui: StudioUi;
  code: CodePaneHandle;
  persistPrefs: () => void;
  fitVisible: () => void;
}

const DRAWER_W = 236;
/** The preview's narrowest: 280px, beside the Clients card (264px and its gaps) when that is open. */
export const previewMin = (card: boolean) => (card ? 560 : 280);

export function createLayoutController({ ui, code, persistPrefs, fitVisible }: LayoutControllerDeps) {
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

  /** `what` was `from` wide where the drag started, and the pointer moved `dx`. */
  const resize = (what: 'left' | 'drawer', from: number, dx: number) => {
    if (what === 'left') {
      const min = prefs.left && drawerOn() ? Math.max(320, prefs.drawerW + 280) : 320;
      const max = Math.max(360, window.innerWidth - previewMin(prefs.right), min);
      prefs[isSplit() ? 'splitW' : 'leftW'] = Math.round(Math.min(max, Math.max(min, from + dx)));
    } else {
      const max = prefs.left ? (isSplit() ? prefs.splitW : prefs.leftW) - 280 : window.innerWidth - 480;
      prefs.drawerW = Math.round(Math.min(520, Math.max(160, max), Math.max(160, from + dx)));
    }
    paintLayout();
  };
  const resized = (what: 'left' | 'drawer', reset = false) => {
    if (reset && what === 'drawer') prefs.drawerW = DRAWER_W;
    persistPrefs();
    paintLayout();
  };

  const flip = (change: () => void) => () => {
    change();
    persistPrefs();
    paintLayout();
  };

  const view = (): StudioView => (!prefs.left ? 'canvas' : prefs.codeFull ? 'code' : 'both');
  const setView = (next: StudioView) => {
    if (next === view()) return;
    flip(() => {
      prefs.left = next !== 'canvas';
      prefs.codeFull = next === 'code';
    })();
  };
  /** Something in the preview is asked for: the code makes room. */
  const showPreview = () => view() === 'code' && setView('both');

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
    const items = now === 'both' ? [both, full, canvas] : now === 'code' ? [full, canvas, both] : [canvas, full, both];
    openSwitcher(items, (id) => void switchTo(id as StudioView));
  };

  return {
    view,
    showPreview,
    switchView,
    isSplit,
    drawerOn,
    paintLayout,
    resize,
    resized,
    toggleLeft: () => setView(prefs.left ? 'canvas' : 'both'),
    /** Hidden with the preview, it comes back with it. */
    toggleRight: flip(() => {
      prefs.right = prefs.codeFull || !prefs.right;
      prefs.codeFull = false;
    }),
    toggleDrawer: flip(() => (ui.drawerOn = !ui.drawerOn)),
  };
}
