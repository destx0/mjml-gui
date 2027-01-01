/**
 * The right panel's "Inspector" tab: our own (`own.svelte.ts`), or Chrome's
 * DevTools on the canvas (`canvas.ts`). Each is loaded when it is first shown.
 */
import type { Editor } from 'grapesjs';
import { cmdInspectPick } from '../../../core/contracts';
import { lazy } from '../../../core/lazy';
import { h } from '../../../inspector/fields';
import { uiIcon } from '../../../icons';
import { type Shell, evShellReady, getShell } from '../../../ui/shellRef';
import { inspectPrefs } from '../../../inspect/prefs';
import type { CanvasInspector } from './canvas';

const loadDevTools = lazy(() => import('./canvas'));
const loadOwn = lazy(() => import('./own.svelte'));

export default function loadInspectorTab(editor: Editor) {
  const mount = (shell: Shell) => {
    const panel = h('div', { class: 'mjf-tabpanel mah-insp', 'aria-label': 'Inspector' });
    const homes = { own: h('div', { class: 'mah-insp-own' }), devtools: h('div', { class: 'mah-insp-dev' }) };
    const back = h('button', { type: 'button', class: 'mah-insp-back', title: 'Back to mahMail’s own Inspector' }, `${uiIcon('arrowLeft')}<span>Inspector</span>`);
    back.addEventListener('click', () => inspectPrefs.set({ devtools: false }));
    const frame = h('div', { class: 'mah-insp-frame' });
    homes.devtools.append(back, frame);
    panel.append(homes.own, homes.devtools);
    const made: { own?: CanvasInspector; devtools?: CanvasInspector } = {};
    let inspector: CanvasInspector | null = null;
    let shown = false;
    let gone = false;
    let picking = false;
    const arrow = h('button', { type: 'button', class: 'mjf-tabs-act', 'aria-label': 'Pick an element to inspect', title: 'Pick an element on the canvas to inspect (Ctrl+Shift+C)', 'aria-pressed': 'false' }, uiIcon('inspect'));
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setPicking(false);
    };
    /** On: the next click on the canvas picks what is under it. */
    const setPicking = (on: boolean) => {
      if (on === picking) return;
      picking = on;
      arrow.setAttribute('aria-pressed', String(on));
      const keys = [document, editor.Canvas.getDocument()];
      keys.forEach((d) => d?.[on ? 'addEventListener' : 'removeEventListener']('keydown', onKey as EventListener, true));
      inspector?.pick(on);
      if (!on) return;
      shell.setRightOpen(true);
      shell.setRightTab('inspector');
    };
    arrow.addEventListener('click', () => setPicking(!picking));
    shell.addRightAction(arrow);
    editor.Commands.add(cmdInspectPick, () => setPicking(!picking));
    const show = async () => {
      shown = true;
      const which = inspectPrefs.get().devtools ? 'devtools' : 'own';
      const picked = () => setPicking(false);
      const make = which === 'own' ? (await loadOwn()).createOwnInspector : (await loadDevTools()).createCanvasInspector;
      if (gone || !shown || which !== (inspectPrefs.get().devtools ? 'devtools' : 'own')) return;
      const next = (made[which] ??= make(editor, which === 'own' ? homes.own : frame, picked));
      if (inspector !== next) inspector?.stop();
      homes.own.hidden = which !== 'own';
      homes.devtools.hidden = which === 'own';
      inspector = next;
      inspector.start();
      inspector.pick(picking);
    };
    const hide = () => {
      shown = false;
      setPicking(false);
      inspector?.stop();
    };
    const offPrefs = inspectPrefs.subscribe(() => shown && void show());
    shell.addRightTab('inspector', 'Inspector', panel, () => void show(), { order: 4, onHide: hide, followsSelection: true });
    editor.on('destroy', () => {
      gone = true;
      setPicking(false);
      offPrefs();
      made.own?.dispose();
      made.devtools?.dispose();
    });
  };
  editor.onReady(() => {
    const shell = getShell(editor);
    shell ? mount(shell) : editor.once(evShellReady, mount);
  });
}
