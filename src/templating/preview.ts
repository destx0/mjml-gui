/**
 * The "Data" tab of the right panel: test data for the open email (cases by
 * hand or from an XML file, see src/testData), and the email drawn with the
 * case on screen, over the canvas. Follows the email and the data as they
 * change. Preview (the top bar's switch) is the same with nothing around it.
 */
import type { Editor } from 'grapesjs';
import { syncCanvasCovered } from '../ui/canvasCover';
import { isClientPreview, setClientPreview } from '../clientPreview';
import { isCodeMode, setCodeMode } from '../codeEditor/codeMode';
import { showUnapplied, unappliedCode, unappliedText } from '../codeEditor/unapplied';
import { cmdExportCases, cmdGetHtml, cmdImportCases, cmdPreview, evClientPreview, evCodeEdits, evPreview } from '../core/contracts';
import { evDarkChange, getDarkSettings, isDarkPreview, paintDark } from '../darkMode';
import { resolveAssets, standInImages } from '../library/context';
import { templateSource } from '../mah/editor';
import { TestData, createTestData } from '../testData/controller';
import { PreviewSwitch } from '../testData/state.svelte';
import TestDataPanel from '../testData/TestDataPanel.svelte';
import { mountComponent } from '../ui/kit';
import { getLayout } from '../ui/layout';
import { onPref } from '../settings/preferences';
import { popoverMenu } from '../ui/popover';
import { closesPopup } from '../ui/popupKeys';
import { Shell, evShellReady, getShell } from '../ui/shellRef';
import { uiIcon } from '../icons';
import { evTemplateData, getTemplateDataStore, getTemplateLanguage } from '.';
import {
  addScenario,
  DEFAULT_SCENARIO,
  importXml,
  ownData,
  parseScenarios,
  removeScenario,
  renameScenario,
  Scenarios,
  serializeScenarios,
  setScenarioData,
  withDerived,
} from './scenarios';
import { spaced } from '../ui/spacing/scale';

const P = 'mjtplp';

const CSS = `
.${P} { position: absolute; inset: 0; z-index: 20; display: flex; flex-direction: column; background: var(--mj-canvas); font: 12px/16px var(--mj-font-ui); color: var(--mj-fg); }
.${P}[hidden] { display: none; }
/* Opened, and nothing in it yet: the canvas stays in sight until the email is drawn, then gives way to it. */
.${P}[data-waiting] { visibility: hidden; }
.${P}:not([data-waiting]) { animation: mj-fade var(--mj-fast) ease-out; }
.${P}-status { flex: none; display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 6px 14px; color: var(--mj-fg-2); border-bottom: 1px solid var(--mj-line); }
.${P}-status-text { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; }
.${P}-status[data-kind="error"] .${P}-status-text { color: var(--mj-danger); }
.${P}-stale { display: flex; align-items: center; gap: 4px; min-width: 0; color: var(--mj-warn); }
.${P}-status[hidden], .${P}-link[hidden] { display: none; }
.${P}-case { display: inline-flex; align-items: center; gap: 4px; min-width: 0; height: var(--ds-ctl-sm); padding: 0 8px; border: 0; border-radius: var(--ds-r-ctl); background: none; color: var(--mj-fg); font: 500 12px/1 var(--mj-font-ui); cursor: pointer; }
.${P}-case:hover { background: var(--ds-row-hover); }
.${P}-case svg { width: 12px; height: 12px; color: var(--mj-fg-3); }
.${P}-status b { color: var(--mj-fg); font-weight: 600; }
.${P}-scroll { flex: 1; min-height: 0; overflow: auto; display: flex; padding: 24px; }
.${P}-sheet { flex: none; margin: 0 auto; }
.${P}-sheet { position: relative; }
.${P}-none { position: absolute; top: 96px; left: 0; right: 0; margin: 0; text-align: center; font: 500 13px/20px var(--mj-font-ui); color: #6f736e; }
.${P}-none[hidden] { display: none; }
.${P}-frame { display: block; transform-origin: 0 0; height: 100%; min-height: 400px; border: 0; background: #fff; border-radius: min(2px, var(--ds-r-in)); box-shadow: var(--mj-frame-shadow); }
.${P}-panel { display: flex; flex-direction: column; overflow: hidden !important; background: var(--mj-bg); font: 12px/16px var(--mj-font-ui); color: var(--mj-fg); }
.${P}-panel[hidden] { display: none; }
.${P}-link { border: 0; background: none; padding: 4px 6px; border-radius: var(--ds-r-ctl); color: var(--mj-accent); font: 500 12px var(--mj-font-ui); cursor: pointer; }
.${P}-link:hover { background: var(--ds-row-hover); }
`;

const firstLine = (s: string) => String(s || '').split('\n').filter(Boolean).slice(0, 2).join(' — ');
const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export default function mountDataPreview(editor: Editor) {
  const lang = getTemplateLanguage(editor);
  if (!lang || typeof document === 'undefined') return;
  if (!document.getElementById(`${P}-css`)) {
    const style = document.createElement('style');
    style.id = `${P}-css`;
    style.textContent = spaced(CSS);
    document.head.appendChild(style);
  }

  const panel = document.createElement('div');
  panel.className = `mjf-tabpanel ${P}-panel`;
  panel.setAttribute('aria-label', 'Test data');

  // The email with its data, over the canvas (the Data tab is open and its preview is on).
  const overlay = document.createElement('div');
  overlay.className = P;
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="${P}-status" role="status">
      <div class="${P}-status-text"></div>
      <button type="button" class="${P}-link" title="Return to the editable canvas">Edit canvas</button>
    </div>
    <div class="${P}-scroll"><div class="${P}-sheet"><iframe class="${P}-frame" title="Email with its test data" sandbox="allow-same-origin"></iframe><p class="${P}-none" hidden>Nothing to show yet</p></div></div>`;
  const statusBar = overlay.querySelector(`.${P}-status`) as HTMLElement;
  const editBtn = overlay.querySelector(`.${P}-link`) as HTMLButtonElement;
  const statusText = overlay.querySelector(`.${P}-status-text`) as HTMLElement;
  const frame = overlay.querySelector('iframe') as HTMLIFrameElement;

  const sheet = frame.parentElement as HTMLElement;
  /** Only empty conditions, or all of them false for this data: say so, a white sheet looks broken. */
  const none = overlay.querySelector(`.${P}-none`) as HTMLElement;
  const noteEmpty = () => {
    const body = frame.contentDocument?.body;
    // Without a height nothing is drawn (the preheader is hidden).
    const drawn = !body || Array.from(body.children).some((el) => el.getBoundingClientRect().height > 1);
    none.hidden = drawn;
    none.title = drawn ? '' : 'The email is empty, or its conditions are false for this test data';
  };

  /** As wide and as zoomed as the canvas under it. */
  const canvasFrame = () => editor.Canvas.getFrameEl?.() as HTMLElement | undefined;
  const fitFrame = () => {
    const width = canvasFrame()?.offsetWidth || 600;
    const scale = (editor.Canvas.getZoom?.() || 100) / 100;
    if (frame.style.width !== `${width}px`) {
      frame.style.width = `${width}px`;
      frame.style.height = '400px';
    }
    const height = Math.max(400, frame.contentDocument?.documentElement?.scrollHeight || 0);
    frame.style.height = `${height}px`;
    frame.style.transform = scale === 1 ? '' : `scale(${scale})`;
    sheet.style.width = `${Math.round(width * scale)}px`;
    sheet.style.height = `${Math.round(height * scale)}px`;
  };

  let tabOpen = false;
  let loadedKey: string | null = null;
  const blank = (): Scenarios => ({ list: [{ name: DEFAULT_SCENARIO, data: {} }], active: DEFAULT_SCENARIO });
  let scenarios: Scenarios = { list: [{ name: DEFAULT_SCENARIO, data: {} }], active: DEFAULT_SCENARIO };
  /** Nothing is saved for this email: its one case is only a start. */
  let unsaved = false;
  /** The email as it was last compiled (its branches are counted in it). */
  let compiled = '';
  const source = () => templateSource(editor);

  /* ---------------- keeping it ---------------- */
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    saveTimer && clearTimeout(saveTimer);
    saveTimer = null;
    const store = getTemplateDataStore(editor);
    // Another email is open now: never write this one's data into its file.
    if (store.key() !== loadedKey) return;
    store.save(serializeScenarios(scenarios)).then(() => editor.trigger(evTemplateData)).catch(() => testData.say("Couldn't save the test data", true));
  };
  const change = (next: Scenarios, ms = 0) => {
    scenarios = next;
    unsaved = false;
    saveTimer && clearTimeout(saveTimer);
    if (ms) saveTimer = setTimeout(save, ms);
    else save();
    schedule(ms ? 200 : 0);
  };
  const nameAt = (i: number) => scenarios.list[i]?.name ?? '';

  const testData = createTestData({
    language: lang,
    read: (): TestData => ({
      key: loadedKey ?? '',
      cases: scenarios.list.map((s) => ({ name: s.name, values: s.data })),
      active: Math.max(0, scenarios.list.findIndex((s) => s.name === scenarios.active)),
      derived: scenarios.derived ?? '',
      source: scenarios.xml?.name ?? '',
    }),
    template: source,
    output: () => compiled || source(),
    pick: (i) => {
      change({ ...scenarios, active: nameAt(i) });
      // Going through the cases is to see them.
      isPreviewVisible() || setPreview(true);
    },
    add: (name, values) => change(values ? { ...scenarios, list: [...scenarios.list, { name, data: values }], active: name } : addScenario(scenarios, name)),
    addAll: (cases) => change({ ...scenarios, list: [...scenarios.list, ...cases.map((c) => ({ name: c.name, data: c.values }))] }),
    rename: (i, name) => change(renameScenario(scenarios, nameAt(i), name)),
    remove: (i) => change(removeScenario(scenarios, nameAt(i))),
    setValues: (now) => change(setScenarioData(scenarios, now), 500),
    setDerived: (text) => change({ ...scenarios, derived: text }, 500),
    importXml: (text, name) => change(importXml(scenarios, text, name, unsaved)),
    exportEml: async (i) => {
      if (saveTimer) save();
      await editor.runCommand(cmdExportCases, { names: i === null ? undefined : [nameAt(i)], scenarios, force: true });
    },
  });

  /** The open email's data, read once (whoever asks meanwhile waits for it too). */
  let loading: Promise<void> = Promise.resolve();
  const loadData = () => {
    const key = getTemplateDataStore(editor).key();
    if (key !== loadedKey) loading = readData((loadedKey = key));
    return loading;
  };
  async function readData(key: string) {
    const store = getTemplateDataStore(editor);
    const saved = parseScenarios(await store.load().catch(() => null));
    if (store.key() !== key) return;
    unsaved = !saved;
    scenarios = saved ?? blank();
    compiled = '';
    testData.refresh();
  }

  /* ---------------- the email with it ---------------- */
  const preview = new PreviewSwitch(() => setPreview(!preview.on));
  /** Preview is on: the email alone, with its data. */
  let alone = false;
  // A client's own drawing is a preview already: it shows instead.
  const isPreviewVisible = () => !isClientPreview(editor) && (alone || (tabOpen && preview.on));
  const inEmail = (c: any): boolean => !!c && (c === editor.getWrapper() || (!!c.collection?.includes(c) && inEmail(c.parent())));
  /** Selected on the canvas before the preview covered it. */
  let selected: any[] = [];
  // The canvas gets its new width little by little: the preview follows to the end.
  const follow = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => !overlay.hidden && fitFrame());
  let late: ReturnType<typeof setTimeout> | undefined;
  /** What it has to show is there (or too slow to wait for). */
  const reveal = () => {
    clearTimeout(late);
    delete overlay.dataset.waiting;
  };
  const syncOverlay = () => {
    const on = isPreviewVisible();
    if (overlay.hidden === !on) return;
    overlay.hidden = !on;
    syncCanvasCovered();
    follow?.disconnect();
    const under = on && canvasFrame();
    under && follow?.observe(under);
    reveal();
    if (on) {
      overlay.dataset.waiting = '';
      late = setTimeout(reveal, 700);
      // Nothing under the preview is selected: its outline would show through, and Delete would remove it.
      selected = editor.getSelectedAll();
      editor.select();
      fitFrame();
    } else {
      const back = selected.filter(inEmail);
      selected = [];
      back.length && !editor.getSelected() && editor.select(back);
    }
  };
  const setPreview = (on: boolean) => {
    preview.on = on;
    if (!on && alone) return void editor.stopCommand(cmdPreview);
    syncOverlay();
    on && void render();
  };
  /** Code that isn't applied isn't in what is shown: says so, with the way to it. */
  const staleNote = (): HTMLElement | null => {
    const left = unappliedCode(editor);
    if (!left) return null;
    const note = document.createElement('span');
    note.className = `${P}-stale`;
    note.textContent = `${unappliedText(left)} — showing last applied email`;
    const show = document.createElement('button');
    show.type = 'button';
    show.className = `${P}-link`;
    show.textContent = 'Show code';
    show.addEventListener('click', () => showUnapplied(editor));
    note.append(show);
    return note;
  };
  const setStatus = (error = '') => {
    error && reveal();
    const several = scenarios.list.length > 1;
    const stale = staleNote();
    statusBar.dataset.kind = error ? 'error' : stale ? 'stale' : 'ok';
    editBtn.hidden = alone;
    statusBar.hidden = alone && !error && !several && !stale;
    if (error) {
      statusText.innerHTML = `<span>${error}</span>`;
      stale && statusText.append(stale);
      return;
    }
    statusText.replaceChildren();
    if (!several) return void statusText.append(stale || 'Preview');
    const pick = document.createElement('button');
    pick.type = 'button';
    pick.className = `${P}-case`;
    pick.title = 'Another case of the test data';
    pick.setAttribute('aria-haspopup', 'menu');
    pick.innerHTML = `<span>${esc(scenarios.active)}</span>${uiIcon('chevron')}`;
    pick.addEventListener('click', () => popoverMenu(pick, scenarios.list.map((c, i) => ({ label: c.name, checked: c.name === scenarios.active, run: () => testData.actions.pick(i) }))));
    statusText.append(pick);
    stale && statusText.append(stale);
  };

  let renderTimer: ReturnType<typeof setTimeout> | null = null;
  let renderSeq = 0;
  async function render() {
    renderTimer = null;
    if (!tabOpen && !alone) return;
    const seq = ++renderSeq;
    let html = '';
    try {
      html = ((await editor.runCommand(cmdGetHtml)) as any)?.html || '';
    } catch (err: any) {
      if (seq === renderSeq) setStatus(`The email doesn't compile: ${esc(firstLine(err?.message))}`);
      return;
    }
    if (seq !== renderSeq) return;
    if (html !== compiled) {
      compiled = html;
      testData.changed();
    }
    if (!isPreviewVisible()) return;
    try {
      const out = standInImages(resolveAssets(lang!.render(resolveAssets(html, editor), withDerived(scenarios, testData.fill(ownData(scenarios)))), editor));
      const y = frame.contentWindow?.scrollY || 0;
      frame.onload = () => {
        reveal();
        frame.contentWindow?.scrollTo(0, y);
        paintFrameDark();
        // Clicked into: its keys don't reach the page.
        frame.contentDocument?.addEventListener('keydown', (e) => alone && onEsc(e));
        noteEmpty();
        fitFrame();
      };
      frame.srcdoc = out;
      fitFrame();
      setStatus();
    } catch (err: any) {
      setStatus(`<b>${lang!.label} error</b> ${esc(firstLine(err?.message))}`);
    }
  }
  const schedule = (ms = 300) => {
    renderTimer && clearTimeout(renderTimer);
    renderTimer = setTimeout(render, ms);
  };
  editBtn.addEventListener('click', () => setPreview(false));
  const paintFrameDark = () => paintDark(frame.contentDocument, isDarkPreview(editor), getDarkSettings(editor));

  const mounted = mountComponent(TestDataPanel, { data: testData, preview }, panel);

  async function onTabShow() {
    tabOpen = true;
    syncOverlay();
    await loadData();
    testData.refresh();
    void render();
  }
  function onTabHide() {
    if (saveTimer) save();
    tabOpen = false;
    syncOverlay();
  }

  editor.on('canvas:zoom change:device mjml:layout', () => !overlay.hidden && fitFrame());
  editor.on(evDarkChange, () => !overlay.hidden && paintFrameDark());
  editor.on(evCodeEdits, () => isPreviewVisible() && statusBar.dataset.kind !== 'error' && setStatus());
  editor.on(evClientPreview, () => {
    syncOverlay();
    isPreviewVisible() && void render();
  });
  editor.on('update', () => (tabOpen || alone) && schedule(isPreviewVisible() ? 300 : 700));
  const offStyle = onPref(['placeholderStyle'], () => (tabOpen || alone) && schedule());
  // Another email opened (workspace): its own data.
  editor.on('workspace:state', async () => {
    if ((!tabOpen && !alone) || getTemplateDataStore(editor).key() === loadedKey) return;
    if (saveTimer) save();
    await loadData();
    schedule(0);
  });
  editor.on('destroy', () => {
    follow?.disconnect();
    offStyle();
    testData.dispose();
    mounted.destroy();
    overlay.remove();
    syncCanvasCovered();
  });

  let mountedShell: Shell | null = null;

  /* ---------------- Preview: the email alone ---------------- */
  const layout = getLayout(editor);
  const onEsc = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || isClientPreview(editor) || closesPopup(e)) return;
    editor.stopCommand(cmdPreview);
  };
  const showAlone = (on: boolean) => {
    alone = on;
    layout.root.classList.toggle('mjml-preview', on);
    syncCanvasCovered();
    document[on ? 'addEventListener' : 'removeEventListener']('keydown', onEsc as EventListener, true);
    syncOverlay();
    layout.refresh();
    editor.trigger(evPreview, on);
  };
  editor.Commands.add(cmdPreview, {
    run: async () => {
      if (isCodeMode(editor)) setCodeMode(editor, false);
      // Text being typed on the canvas goes into the email first.
      await (editor.getEditing?.() as any)?.view?.disableEditing?.();
      showAlone(true);
      await loadData();
      testData.refresh();
      void render();
    },
    stop: () => {
      if (!alone) return;
      setClientPreview(editor, null);
      preview.on = false;
      showAlone(false);
    },
  });
  // Another page or the projects list over it: the canvas is there again after.
  editor.on('destroy', () => document.removeEventListener('keydown', onEsc as EventListener, true));
  editor.Commands.add('mjml-template-preview', {
    /** `scenario`: switch to that one too; `step`: to the next or the previous one. */
    run: async (_ed: Editor, _sender: unknown, opts: { scenario?: string; step?: 1 | -1 } = {}) => {
      setPreview(true);
      mountedShell ? (mountedShell.setRightOpen(true), mountedShell.setRightTab('data')) : onTabShow();
      if (!opts.scenario && !opts.step) return;
      await loadData();
      if (opts.step) return testData.actions.step(opts.step);
      testData.actions.pick(scenarios.list.findIndex((s) => s.name === opts.scenario));
    },
    stop: () => {
      if (mountedShell && mountedShell.getRightTab() === 'data') mountedShell.setRightTab('design');
      else onTabHide();
    },
  });
  /** The panel's own import (the palette runs it): `text` and `name` of an XML file. */
  editor.Commands.add(cmdImportCases, {
    run: async (_ed: Editor, _sender: unknown, opts: { text?: string; name?: string } = {}) => {
      mountedShell ? (mountedShell.setRightOpen(true), mountedShell.setRightTab('data')) : onTabShow();
      await loadData();
      if (opts.text) return testData.actions.importXml(opts.text, opts.name || 'test-data.xml');
      panel.querySelector<HTMLInputElement>('input[type=file]')?.click();
    },
  });

  const mountInShell = (shell: Shell) => {
    if (mountedShell) return;
    mountedShell = shell;
    shell.addRightTab('data', 'Data', panel, () => onTabShow(), { order: 3, onHide: onTabHide });
  };

  editor.onReady(() => {
    const canvasEl = editor.Canvas.getElement?.() as HTMLElement | undefined;
    canvasEl?.appendChild(overlay);
    const shell = getShell(editor);
    shell ? mountInShell(shell) : editor.once(evShellReady, mountInShell);
  });
}
