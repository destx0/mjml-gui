/**
 * Studio pane layout & resizable splitters controller.
 */
import { CodePaneHandle } from '../../codeEditor/codePane';
import { StudioDom } from './domBuilder';
import { Prefs } from './types';

export interface LayoutControllerDeps {
  dom: StudioDom;
  code: CodePaneHandle;
  prefs: Prefs;
  persistPrefs: () => void;
  fitVisible: () => void;
}

export function createLayoutController(deps: LayoutControllerDeps) {
  const { dom, code, prefs, persistPrefs, fitVisible } = deps;
  const { root, splitL, splitD, leftToggle, drawerToggle, cardToggle } = dom;

  const isSplit = () => code.getMode() === 'split';
  const drawerOn = () => (isSplit() ? prefs.drawerSplit : prefs.drawer);

  const paintLayout = () => {
    root.style.setProperty('--mhw-left-w', `${isSplit() ? prefs.splitW : prefs.leftW}px`);
    root.style.setProperty('--mhw-drawer-w', `${prefs.drawerW}px`);
    root.classList.toggle('is-code-off', !prefs.left);
    root.classList.toggle('is-left-off', !prefs.left && !drawerOn());
    root.classList.toggle('is-right-off', !prefs.right);
    root.classList.toggle('is-drawer-off', !drawerOn());
    leftToggle.setAttribute('aria-pressed', String(prefs.left));
    drawerToggle.setAttribute('aria-pressed', String(drawerOn()));
    cardToggle.setAttribute('aria-expanded', String(prefs.right));
    requestAnimationFrame(() => {
      code.layout();
      fitVisible();
    });
  };

  splitL.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    splitL.setPointerCapture?.(ev.pointerId);
    splitL.classList.add('is-active');
    root.dataset.resizing = '';
    const startX = ev.clientX;
    const leftKey = isSplit() ? 'splitW' : 'leftW';
    const start = prefs[leftKey];
    const move = (e: PointerEvent) => {
      const dx = e.clientX - startX;
      const max = Math.max(360, window.innerWidth - 280);
      const min = prefs.left && drawerOn() ? Math.max(320, prefs.drawerW + 280) : 320;
      prefs[leftKey] = Math.round(Math.min(Math.max(max, min), Math.max(min, start + dx)));
      paintLayout();
    };
    const up = () => {
      splitL.classList.remove('is-active');
      delete root.dataset.resizing;
      splitL.removeEventListener('pointermove', move);
      splitL.removeEventListener('pointerup', up);
      splitL.removeEventListener('pointercancel', up);
      persistPrefs();
    };
    splitL.addEventListener('pointermove', move);
    splitL.addEventListener('pointerup', up);
    splitL.addEventListener('pointercancel', up);
  });

  splitD.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    splitD.setPointerCapture?.(ev.pointerId);
    splitD.classList.add('is-active');
    root.dataset.resizing = '';
    const startX = ev.clientX;
    const start = prefs.drawerW;
    const move = (e: PointerEvent) => {
      const max = prefs.left ? Math.max(160, (isSplit() ? prefs.splitW : prefs.leftW) - 280) : Math.max(160, window.innerWidth - 480);
      prefs.drawerW = Math.round(Math.min(520, max, Math.max(160, start + e.clientX - startX)));
      paintLayout();
    };
    const up = () => {
      splitD.classList.remove('is-active');
      delete root.dataset.resizing;
      splitD.removeEventListener('pointermove', move);
      splitD.removeEventListener('pointerup', up);
      splitD.removeEventListener('pointercancel', up);
      persistPrefs();
    };
    splitD.addEventListener('pointermove', move);
    splitD.addEventListener('pointerup', up);
    splitD.addEventListener('pointercancel', up);
  });

  splitD.addEventListener('dblclick', () => {
    prefs.drawerW = 236;
    persistPrefs();
    paintLayout();
  });

  const toggleLeft = () => {
    prefs.left = !prefs.left;
    persistPrefs();
    paintLayout();
  };
  const toggleRight = () => {
    prefs.right = !prefs.right;
    persistPrefs();
    paintLayout();
  };
  const toggleDrawer = () => {
    const on = !drawerOn();
    isSplit() ? (prefs.drawerSplit = on) : (prefs.drawer = on);
    persistPrefs();
    paintLayout();
  };

  return { isSplit, drawerOn, paintLayout, toggleLeft, toggleRight, toggleDrawer };
}
