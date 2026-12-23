/**
 * The "Data" tab of the right panel: test data for the open email (cases by
 * hand or from an XML file, see src/testData), and the email drawn with the
 * case on screen, over the canvas. Follows the email and the data as they
 * change.
 */
import type { Editor } from 'grapesjs';
import { cmdExportCases, cmdGetHtml, cmdImportCases } from '../core/contracts';
import { resolveAssets } from '../library/context';
import { templateSource } from '../mah/editor';
import { TestData, createTestData } from '../testData/controller';
import { PreviewSwitch } from '../testData/state.svelte';
import TestDataPanel from '../testData/TestDataPanel.svelte';
import { mountComponent } from '../ui/kit';
import { Shell, evShellReady, getShell } from '../ui/shell';
import { getTemplateDataStore, getTemplateLanguage } from '.';
import {
  activeData,
  addScenario,
  DEFAULT_SCENARIO,
  importXml,
  parseScenarios,
  removeScenario,
  renameScenario,
  Scenarios,
  serializeScenarios,
  setScenarioData,
} from './scenarios';
import { scaffoldData } from './velocity';

const P = 'mjtplp';

const CSS = `
.${P} { position: absolute; inset: 0; z-index: 20; display: flex; flex-direction: column; background: var(--mj-canvas); font: 11px/16px var(--mj-font); color: var(--mj-fg); }
.${P}[hidden] { display: none; }
.${P}-status { flex: none; display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 6px 14px; color: var(--mj-fg-2); border-bottom: 1px solid var(--mj-line); }
.${P}-status-text { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; }
.${P}-status[data-kind="error"] .${P}-status-text { color: var(--mj-danger); }
.${P}-status b { color: var(--mj-fg); font-weight: 600; }
.${P}-scroll { flex: 1; min-height: 0; overflow: auto; display: flex; padding: 24px; }
.${P}-sheet { flex: none; margin: 0 auto; }
.${P}-frame { display: block; transform-origin: 0 0; height: 100%; min-height: 400px; border: 0; background: #fff; border-radius: 2px; box-shadow: var(--mj-frame-shadow, 0 0 0 1px rgba(0,0,0,.1)); }
.${P}-panel { display: flex; flex-direction: column; overflow: hidden !important; background: var(--mj-bg); font: 11px/16px var(--mj-font); color: var(--mj-fg); }
.${P}-panel[hidden] { display: none; }
.${P}-link { border: 0; background: none; padding: 4px 6px; border-radius: 5px; color: var(--mj-accent); font: 500 11px var(--mj-font); cursor: pointer; }
.${P}-link:hover { background: var(--mj-hover); }
`;

const firstLine = (s: string) => String(s || '').split('\n').filter(Boolean).slice(0, 2).join(' — ');
const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export default function mountDataPreview(editor: Editor) {
  const lang = getTemplateLanguage(editor);
  if (!lang || typeof document === 'undefined') return;
  if (!document.getElementById(`${P}-css`)) {
    const style = document.createElement('style');
    style.id = `${P}-css`;
    style.textContent = CSS;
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
    <div class="${P}-scroll"><div class="${P}-sheet"><iframe class="${P}-frame" title="Email with its test data" sandbox="allow-same-origin"></iframe></div></div>`;
  const statusBar = overlay.querySelector(`.${P}-status`) as HTMLElement;
  const statusText = overlay.querySelector(`.${P}-status-text`) as HTMLElement;
  const frame = overlay.querySelector('iframe') as HTMLIFrameElement;

  const sheet = frame.parentElement as HTMLElement;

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
  const blank = (): Scenarios => ({ list: [{ name: DEFAULT_SCENARIO, data: scaffoldData(lang.variables(source())) }], active: DEFAULT_SCENARIO });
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
    store.save(serializeScenarios(scenarios)).catch(() => testData.say("Couldn't save the test data", true));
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
    pick: (i) => change({ ...scenarios, active: nameAt(i) }),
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
  const isPreviewVisible = () => tabOpen && preview.on;
  const inEmail = (c: any): boolean => !!c && (c === editor.getWrapper() || (!!c.collection?.includes(c) && inEmail(c.parent())));
  /** Selected on the canvas before the preview covered it. */
  let selected: any[] = [];
  const syncOverlay = () => {
    const on = isPreviewVisible();
    if (overlay.hidden === !on) return;
    overlay.hidden = !on;
    if (on) {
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
    syncOverlay();
    on && void render();
  };
  const setStatus = (html: string, kind: 'ok' | 'error' = 'ok') => {
    statusText.innerHTML = html;
    statusBar.dataset.kind = kind;
  };

  let renderTimer: ReturnType<typeof setTimeout> | null = null;
  let renderSeq = 0;
  async function render() {
    renderTimer = null;
    if (!tabOpen) return;
    const seq = ++renderSeq;
    let html = '';
    try {
      html = ((await editor.runCommand(cmdGetHtml)) as any)?.html || '';
    } catch (err: any) {
      if (seq === renderSeq) setStatus(`The email doesn't compile: ${esc(firstLine(err?.message))}`, 'error');
      return;
    }
    if (seq !== renderSeq) return;
    if (html !== compiled) {
      compiled = html;
      testData.changed();
    }
    if (!isPreviewVisible()) return;
    try {
      const out = lang!.render(resolveAssets(html, editor), activeData(scenarios));
      const y = frame.contentWindow?.scrollY || 0;
      frame.onload = () => {
        frame.contentWindow?.scrollTo(0, y);
        fitFrame();
      };
      frame.srcdoc = out;
      fitFrame();
      setStatus(`<b>Preview with data</b>${scenarios.list.length > 1 ? `<span>${esc(scenarios.active)}</span>` : ''}`);
    } catch (err: any) {
      setStatus(`<b>${lang!.label} error</b> ${esc(firstLine(err?.message))}`, 'error');
    }
  }
  const schedule = (ms = 300) => {
    renderTimer && clearTimeout(renderTimer);
    renderTimer = setTimeout(render, ms);
  };
  statusBar.querySelector('button')!.addEventListener('click', () => setPreview(false));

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
  editor.on('update', () => tabOpen && schedule(isPreviewVisible() ? 300 : 700));
  // Another email opened (workspace): its own data.
  editor.on('workspace:state', async () => {
    if (!tabOpen || getTemplateDataStore(editor).key() === loadedKey) return;
    if (saveTimer) save();
    await loadData();
    schedule(0);
  });
  editor.on('destroy', () => {
    testData.dispose();
    mounted.destroy();
  });

  let mountedShell: Shell | null = null;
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
