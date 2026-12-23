/** Studio's panes: which are shown and how wide (kept in prefs; the page lays itself out from them). */
import type { CodePaneHandle } from '../../codeEditor/codePane';
import type { StudioUi } from './ui.svelte';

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

  return {
    isSplit,
    drawerOn,
    paintLayout,
    resize,
    resized,
    toggleLeft: flip(() => (prefs.left = !prefs.left)),
    toggleRight: flip(() => (prefs.right = !prefs.right)),
    toggleDrawer: flip(() => (ui.drawerOn = !ui.drawerOn)),
  };
}
