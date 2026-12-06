/**
 * "Preview with data": the email rendered by the template language with
 * sample data, over the canvas, next to the data (JSON) it uses. Updates as
 * you edit the email or the data.
 */
import type { Editor } from 'grapesjs';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../commands';
import { uiIcon } from '../icons';
import { resolveAssets } from '../library/context';
import { getTemplateDataStore, getTemplateLanguage } from '.';
import { scaffoldData } from './velocity';
import {
  activeData,
  addScenario,
  DEFAULT_SCENARIO,
  parseScenarios,
  removeScenario,
  renameScenario,
  Scenarios,
  serializeScenarios,
  setScenarioData,
} from './scenarios';

const P = 'mjtplp';

const CSS = `
.${P}-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 30px; height: 30px; margin-right: 4px; padding: 0 8px; border: 0; border-radius: 6px; font: 500 11px var(--mj-font);
  background: none; color: var(--mj-fg-2); font: 500 11px var(--mj-font); cursor: pointer; vertical-align: middle; }
.${P}-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${P}-btn[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-fg); }
.${P}-btn svg { width: 16px; height: 16px; }
@media (max-width: 1240px) { .${P}-btn { padding: 0; } .${P}-btn span { display: none; } }
.${P} { position: absolute; inset: 0; z-index: 20; display: flex; background: var(--mj-canvas); font: 11px/16px var(--mj-font); color: var(--mj-fg); }
.${P}[hidden] { display: none; }
.${P}-stage { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.${P}-status { flex: none; display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 6px 14px; color: var(--mj-fg-2); border-bottom: 1px solid var(--mj-line); }
.${P}-status[data-kind="error"] { color: var(--mj-danger); }
.${P}-status b { color: var(--mj-fg); font-weight: 600; }
.${P}-scroll { flex: 1; min-height: 0; overflow: auto; display: flex; justify-content: center; padding: 24px; }
.${P}-frame { flex: none; height: 100%; min-height: 400px; border: 0; background: #fff; border-radius: 2px; box-shadow: var(--mj-frame-shadow, 0 0 0 1px rgba(0,0,0,.1)); }
.${P}-data { flex: none; width: 300px; display: flex; flex-direction: column; border-left: 1px solid var(--mj-line); background: var(--mj-bg); }
.${P}-data-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 40px; padding: 0 8px 0 14px; border-bottom: 1px solid var(--mj-line); font-weight: 600; }
.${P}-link { border: 0; background: none; padding: 4px 6px; border-radius: 5px; color: var(--mj-accent); font: 500 11px var(--mj-font); cursor: pointer; }
.${P}-link:hover { background: var(--mj-hover); }
.${P}-json { flex: 1; min-height: 0; resize: none; margin: 0; padding: 10px 14px; border: 0; outline: none; background: var(--mj-bg); color: var(--mj-fg);
  font: 11.5px/17px var(--mj-mono, ui-monospace, monospace); font-variant-ligatures: none; tab-size: 2; user-select: text; }
.${P}-json:focus { box-shadow: inset 0 0 0 1px var(--mj-accent); }
.${P}-scns { flex: none; display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 10px; border-bottom: 1px solid var(--mj-line); }
.${P}-scn { display: inline-flex; align-items: center; gap: 2px; max-width: 100%; height: 24px; padding: 0 8px; border: 0; border-radius: 5px; cursor: pointer;
  background: var(--mj-bg-2); color: var(--mj-fg-2); font: 500 11px var(--mj-font); }
.${P}-scn:hover { color: var(--mj-fg); }
.${P}-scn[aria-selected="true"] { background: var(--mj-accent-soft); color: var(--mj-fg); box-shadow: inset 0 0 0 1px var(--mj-accent); }
.${P}-scn > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${P}-scn-x { display: inline-grid; place-items: center; width: 16px; height: 16px; margin-right: -4px; border-radius: 3px; color: var(--mj-fg-3); }
.${P}-scn-x:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${P}-scn-x svg, .${P}-scn-add svg { width: 12px; height: 12px; }
.${P}-scn-add { padding: 0 6px; background: none; color: var(--mj-fg-3); }
.${P}-scn-in { width: 120px; height: 24px; padding: 0 7px; border: 0; border-radius: 5px; outline: none; background: var(--mj-bg-2); color: var(--mj-fg);
  box-shadow: inset 0 0 0 1px var(--mj-accent); font: 500 11px var(--mj-font); }
.${P}-note { flex: none; padding: 8px 14px 12px; color: var(--mj-fg-3); border-top: 1px solid var(--mj-line); }
@media (max-width: 900px) { .${P}-data { width: 220px; } }
`;

const firstLine = (s: string) => String(s || '').split('\n').filter(Boolean).slice(0, 2).join(' — ');

export default function mountDataPreview(editor: Editor) {
  const lang = getTemplateLanguage();
  if (!lang || typeof document === 'undefined') return;
  if (!document.getElementById(`${P}-css`)) {
    const style = document.createElement('style');
    style.id = `${P}-css`;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${P}-btn`;
  button.setAttribute('aria-pressed', 'false');
  button.title = `Render the email with sample data (${lang.label})`;
  button.setAttribute('aria-label', 'Preview with data');
  button.innerHTML = `${uiIcon('data')}<span>Test data</span>`;

  const overlay = document.createElement('div');
  overlay.className = P;
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="${P}-stage">
      <div class="${P}-status" role="status"></div>
      <div class="${P}-scroll"><iframe class="${P}-frame" title="Email rendered with sample data" sandbox="allow-same-origin"></iframe></div>
    </div>
    <aside class="${P}-data" aria-label="Sample data">
      <div class="${P}-data-head"><span>Sample data</span><button type="button" class="${P}-link" title="Add every variable the email uses that the data doesn't have yet">Add missing</button></div>
      <div class="${P}-scns" role="tablist" aria-label="Scenarios"></div>
      <textarea class="${P}-json" spellcheck="false" aria-label="Sample data (JSON)"></textarea>
      <div class="${P}-note"></div>
    </aside>`;
  const status = overlay.querySelector(`.${P}-status`) as HTMLElement;
  const frame = overlay.querySelector('iframe') as HTMLIFrameElement;
  const area = overlay.querySelector('textarea') as HTMLTextAreaElement;
  const fill = overlay.querySelector(`.${P}-link`) as HTMLButtonElement;
  const note = overlay.querySelector(`.${P}-note`) as HTMLElement;
  const tabs = overlay.querySelector(`.${P}-scns`) as HTMLElement;
  area.addEventListener('keydown', (e) => e.stopPropagation());

  let open = false;
  let loadedKey: string | null = null;
  let scenarios: Scenarios = { list: [{ name: DEFAULT_SCENARIO, data: {} }], active: DEFAULT_SCENARIO };
  let renderTimer: ReturnType<typeof setTimeout> | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  const setStatus = (html: string, kind: 'ok' | 'error' = 'ok') => {
    status.innerHTML = html;
    status.dataset.kind = kind;
  };
  const mjml = () => String(editor.runCommand(cmdGetMjml) || '');
  const parse = (): Record<string, any> | Error => {
    if (!area.value.trim()) return {};
    try {
      const data = JSON.parse(area.value);
      return data && typeof data === 'object' && !Array.isArray(data) ? data : new Error('Sample data must be a JSON object { … }');
    } catch (err: any) {
      return new Error(`Sample data isn't valid JSON: ${err?.message || err}`);
    }
  };

  async function loadData() {
    const store = getTemplateDataStore();
    const key = store.key();
    if (key === loadedKey) return;
    loadedKey = key;
    const saved = await store.load().catch(() => null);
    const parsed = parseScenarios(saved);
    scenarios = parsed || { list: [{ name: DEFAULT_SCENARIO, data: scaffoldData(lang!.variables(mjml())) }], active: DEFAULT_SCENARIO };
    showActive();
    note.textContent = parsed
      ? 'Saved with this email.'
      : 'Generated from the variables this email uses. Edit it, or add a scenario (+) per case to check each branch. Saved with the email.';
  }

  const save = () => {
    saveTimer && clearTimeout(saveTimer);
    saveTimer = null;
    getTemplateDataStore().save(serializeScenarios(scenarios));
    note.textContent = 'Saved with this email.';
  };
  /** Shows the active scenario's data and the tabs. */
  function showActive() {
    area.value = JSON.stringify(activeData(scenarios), null, 2);
    paintTabs();
  }
  /** Keeps unsaved, valid JSON before switching; refuses on invalid JSON. */
  const commit = () => {
    const data = parse();
    if (data instanceof Error) {
      setStatus(`Fix the data first: ${data.message.replace(/</g, '&lt;')}`, 'error');
      return false;
    }
    scenarios = setScenarioData(scenarios, data);
    return true;
  };
  const change = (next: Scenarios, rename = false) => {
    scenarios = next;
    showActive();
    save();
    schedule(0);
    rename && startRename(scenarios.active);
  };

  function paintTabs() {
    tabs.textContent = '';
    const many = scenarios.list.length > 1;
    scenarios.list.forEach(({ name }) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = `${P}-scn`;
      tab.setAttribute('role', 'tab');
      tab.dataset.name = name;
      const active = name === scenarios.active;
      tab.setAttribute('aria-selected', String(active));
      tab.title = active ? 'Double-click to rename' : `Preview with “${name}”`;
      const label = document.createElement('span');
      label.textContent = name;
      tab.appendChild(label);
      if (active && many) {
        const x = document.createElement('span');
        x.className = `${P}-scn-x`;
        x.title = `Delete “${name}”`;
        x.innerHTML = uiIcon('close');
        x.addEventListener('click', (e) => {
          e.stopPropagation();
          change(removeScenario(scenarios, name));
        });
        tab.appendChild(x);
      }
      tab.addEventListener('click', () => !active && commit() && change({ ...scenarios, active: name }));
      tab.addEventListener('dblclick', () => active && startRename(name));
      tabs.appendChild(tab);
    });
    const add = document.createElement('button');
    add.type = 'button';
    add.className = `${P}-scn ${P}-scn-add`;
    add.title = 'New scenario (a copy of this one)';
    add.setAttribute('aria-label', 'New scenario');
    add.innerHTML = uiIcon('plus');
    add.addEventListener('click', () => commit() && change(addScenario(scenarios), true));
    tabs.appendChild(add);
  }

  function startRename(name: string) {
    const tab = Array.from(tabs.children).find((el) => (el as HTMLElement).dataset.name === name) as HTMLElement | undefined;
    if (!tab) return;
    const input = document.createElement('input');
    input.className = `${P}-scn-in`;
    input.value = name;
    input.setAttribute('aria-label', 'Scenario name');
    let done = false;
    const finish = (keep: boolean) => {
      if (done) return;
      done = true;
      const next = keep ? renameScenario(scenarios, name, input.value) : scenarios;
      next === scenarios ? paintTabs() : change(next);
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    tab.replaceWith(input);
    input.focus();
    input.select();
  }

  function render() {
    renderTimer = null;
    if (!open) return;
    const data = parse();
    if (data instanceof Error) return setStatus(data.message.replace(/</g, '&lt;'), 'error');
    let html = '';
    try {
      html = (editor.runCommand(cmdGetMjmlToHtml) as any)?.html || '';
    } catch (err: any) {
      return setStatus(`The email doesn't compile: ${firstLine(err?.message).replace(/</g, '&lt;')}`, 'error');
    }
    try {
      const out = lang!.render(resolveAssets(html), data);
      const y = frame.contentWindow?.scrollY || 0;
      frame.onload = () => {
        frame.contentWindow?.scrollTo(0, y);
        const h = frame.contentDocument?.documentElement.scrollHeight || 0;
        frame.style.height = `${Math.max(400, h)}px`;
      };
      frame.srcdoc = out;
      const width = (editor.Canvas.getFrameEl?.() as HTMLElement | undefined)?.offsetWidth || 600;
      frame.style.width = `${width}px`;
      const many = scenarios.list.length > 1;
      const name = scenarios.active.replace(/</g, '&lt;');
      setStatus(many ? `<b>${name}</b> What this recipient gets. Switch scenarios on the right to check each case.` : `<b>Preview with data</b> What recipients get with this sample data. Edits to the email and the data show here.`);
    } catch (err: any) {
      setStatus(`<b>${lang!.label} error</b> ${firstLine(err?.message).replace(/</g, '&lt;')}`, 'error');
    }
  }
  const schedule = (ms = 300) => {
    renderTimer && clearTimeout(renderTimer);
    renderTimer = setTimeout(render, ms);
  };

  area.addEventListener('input', () => {
    schedule(250);
    saveTimer && clearTimeout(saveTimer);
    saveTimer = setTimeout(() => commit() && save(), 600);
  });
  fill.addEventListener('click', () => {
    const data = parse();
    if (data instanceof Error) return setStatus(data.message, 'error');
    area.value = JSON.stringify(scaffoldData(lang!.variables(mjml()), data), null, 2);
    area.dispatchEvent(new Event('input'));
  });

  async function setOpen(next: boolean) {
    open = next;
    button.setAttribute('aria-pressed', String(next));
    overlay.hidden = !next;
    if (!next) return;
    await loadData();
    render();
  }
  button.addEventListener('click', () => setOpen(!open));

  editor.on('update', () => open && schedule());
  // Another email opened (workspace): its own data.
  editor.on('workspace:state', async () => {
    if (!open || getTemplateDataStore().key() === loadedKey) return;
    await loadData();
    schedule(0);
  });
  editor.Commands.add('mjml-template-preview', { run: () => setOpen(true), stop: () => setOpen(false) });

  editor.onReady(() => {
    const canvasEl = editor.Canvas.getElement?.() as HTMLElement | undefined;
    canvasEl?.appendChild(overlay);
    const options = editor.Panels.getPanel('options')?.view?.el as HTMLElement | undefined;
    options?.prepend(button);
  });
}
