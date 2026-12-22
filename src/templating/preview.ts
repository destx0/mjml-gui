/**
 * Right-panel "Data" tab (next to History): sample data scenarios, edited as
 * a tree (or as JSON), and a live rendered email preview over the canvas. Updates as you edit the email
 * or the data.
 */
import { templateSource } from '../mah/editor';
import type { Editor } from 'grapesjs';
import { cmdGetHtml } from '../commands';
import { uiIcon } from '../icons';
import { resolveAssets } from '../library/context';
import { Shell, evShellReady, getShell } from '../ui/shell';
import { getTemplateDataStore, getTemplateLanguage } from '.';
import { scaffoldData } from './velocity';
import { Coverage, branchLabel, coverage, dataFor, skeleton } from './coverage';
import { createDataTree, missingPaths, usedPathSet } from './dataTree';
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
  uniqueName,
} from './scenarios';

const P = 'mjtplp';

const CSS = `
.${P} { position: absolute; inset: 0; z-index: 20; display: flex; flex-direction: column; background: var(--mj-canvas); font: 11px/16px var(--mj-font); color: var(--mj-fg); }
.${P}[hidden] { display: none; }
.${P}-status { flex: none; display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 6px 14px; color: var(--mj-fg-2); border-bottom: 1px solid var(--mj-line); }
.${P}-status-text { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; }
.${P}-status[data-kind="error"] .${P}-status-text { color: var(--mj-danger); }
.${P}-status b { color: var(--mj-fg); font-weight: 600; }
.${P}-scroll { flex: 1; min-height: 0; overflow: auto; display: flex; justify-content: center; padding: 24px; }
.${P}-frame { flex: none; height: 100%; min-height: 400px; border: 0; background: #fff; border-radius: 2px; box-shadow: var(--mj-frame-shadow, 0 0 0 1px rgba(0,0,0,.1)); }
.${P}-panel { display: flex; flex-direction: column; overflow: hidden !important; background: var(--mj-bg); font: 11px/16px var(--mj-font); color: var(--mj-fg); }
.${P}-panel[hidden] { display: none; }
.${P}-data-head { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 6px; height: 36px; padding: 0 8px 0 12px; border-bottom: 1px solid var(--mj-line); font-weight: 600; }
.${P}-data-actions { display: inline-flex; align-items: center; gap: 4px; }
.${P}-link { border: 0; background: none; padding: 4px 6px; border-radius: 5px; color: var(--mj-accent); font: 500 11px var(--mj-font); cursor: pointer; }
.${P}-link:hover { background: var(--mj-hover); }
.${P}-toggle { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 7px; border: 0; border-radius: 5px; background: var(--mj-bg-2); color: var(--mj-fg-2); font: 500 11px var(--mj-font); cursor: pointer; }
.${P}-toggle:hover { color: var(--mj-fg); }
.${P}-toggle[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-fg); box-shadow: inset 0 0 0 1px var(--mj-accent); }
.${P}-toggle svg { width: 13px; height: 13px; }
.${P}-json { flex: 1; min-height: 0; resize: none; margin: 0; padding: 10px 12px; border: 0; outline: none; background: var(--mj-bg); color: var(--mj-fg);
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
.${P}-json[hidden], .${P}-panel .mjdt[hidden] { display: none; }
.${P}-missing { flex: none; display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 4px 8px 4px 12px; border-top: 1px solid var(--mj-line); color: var(--mj-fg-2); }
.${P}-missing[hidden] { display: none; }
.${P}-missing-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${P}-missing-text::before { content: ''; display: inline-block; width: 6px; height: 6px; margin: 0 7px 1px 0; border-radius: 50%; background: var(--mj-warn, #dbbc7f); }
.${P}-missing code { font: 10.5px var(--mj-mono, ui-monospace, monospace); color: var(--mj-fg); }
.${P}-cov { flex: none; display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 4px 8px 4px 12px; border-top: 1px solid var(--mj-line); color: var(--mj-fg-2); }
.${P}-cov[hidden], .${P}-cov .${P}-link[hidden] { display: none; }
.${P}-cov-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${P}-cov-text b { color: var(--mj-fg); font-weight: 600; }
.${P}-cov[data-state="missed"] b { color: var(--mj-warn, #dbbc7f); }
.${P}-mode { min-width: 26px; justify-content: center; font-family: var(--mj-mono, ui-monospace, monospace); }
.${P}-err { flex: none; padding: 6px 12px; border-top: 1px solid var(--mj-line); color: var(--mj-danger); font-size: 11px; }
.${P}-err[hidden] { display: none; }
`;

const firstLine = (s: string) => String(s || '').split('\n').filter(Boolean).slice(0, 2).join(' — ');

export default function mountDataPreview(editor: Editor) {
  const lang = getTemplateLanguage(editor);
  if (!lang || typeof document === 'undefined') return;
  if (!document.getElementById(`${P}-css`)) {
    const style = document.createElement('style');
    style.id = `${P}-css`;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  // Right-panel tab body: scenarios + JSON editor.
  const panel = document.createElement('div');
  panel.className = `mjf-tabpanel ${P}-panel`;
  panel.setAttribute('aria-label', 'Sample data');
  panel.innerHTML = `
    <div class="${P}-data-head">
      <span title="Starts from the variables this email uses. Add a scenario (+) per case to check each branch. Saved with the email.">Sample data</span>
      <span class="${P}-data-actions">
        <button type="button" class="${P}-toggle ${P}-mode" aria-pressed="false" title="Edit as JSON">{ }</button>
        <button type="button" class="${P}-toggle ${P}-eye" aria-pressed="true" title="Preview the email rendered with this data">${uiIcon('eye')}<span>Preview</span></button>
      </span>
    </div>
    <div class="${P}-scns" role="tablist" aria-label="Scenarios"></div>
    <div class="mjf-search ${P}-find"><label class="mjf-input"><span class="mjf-lab mjf-lab-static">${uiIcon('search')}</span><input type="search" placeholder="Search data" aria-label="Search data" spellcheck="false"></label></div>
    <textarea class="${P}-json" spellcheck="false" aria-label="Sample data (JSON)" hidden></textarea>
    <div class="${P}-missing" hidden>
      <span class="${P}-missing-text"></span>
      <button type="button" class="${P}-link" title="Add every variable the email uses that the data doesn't have yet">Add</button>
    </div>
    <div class="${P}-cov" hidden>
      <span class="${P}-cov-text"></span>
      <button type="button" class="${P}-link" title="Add scenarios with data that reaches the branches no scenario does">Cover</button>
    </div>
    <div class="${P}-err" role="alert" hidden></div>`;

  // Rendered preview overlay over the canvas (shown while Data tab + Preview toggle are on).
  const overlay = document.createElement('div');
  overlay.className = P;
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="${P}-status" role="status">
      <div class="${P}-status-text"></div>
      <button type="button" class="${P}-link" title="Return to the editable canvas">Edit canvas</button>
    </div>
    <div class="${P}-scroll"><iframe class="${P}-frame" title="Email rendered with sample data" sandbox="allow-same-origin"></iframe></div>`;

  const statusBar = overlay.querySelector(`.${P}-status`) as HTMLElement;
  const statusText = overlay.querySelector(`.${P}-status-text`) as HTMLElement;
  const closePreviewBtn = overlay.querySelector(`.${P}-status .${P}-link`) as HTMLButtonElement;
  const frame = overlay.querySelector('iframe') as HTMLIFrameElement;
  const area = panel.querySelector('textarea') as HTMLTextAreaElement;
  const missingBar = panel.querySelector(`.${P}-missing`) as HTMLElement;
  const missingText = panel.querySelector(`.${P}-missing-text`) as HTMLElement;
  const fill = missingBar.querySelector(`.${P}-link`) as HTMLButtonElement;
  const previewToggle = panel.querySelector(`.${P}-eye`) as HTMLButtonElement;
  const modeToggle = panel.querySelector(`.${P}-mode`) as HTMLButtonElement;
  const tabs = panel.querySelector(`.${P}-scns`) as HTMLElement;
  const panelErr = panel.querySelector(`.${P}-err`) as HTMLElement;
  const covBar = panel.querySelector(`.${P}-cov`) as HTMLElement;
  const covText = panel.querySelector(`.${P}-cov-text`) as HTMLElement;
  const coverBtn = covBar.querySelector(`.${P}-link`) as HTMLButtonElement;
  area.addEventListener('keydown', (e) => e.stopPropagation());

  let tabOpen = false;
  let previewOn = true;
  let loadedKey: string | null = null;
  let scenarios: Scenarios = { list: [{ name: DEFAULT_SCENARIO, data: {} }], active: DEFAULT_SCENARIO };
  let renderTimer: ReturnType<typeof setTimeout> | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let mountedShell: Shell | null = null;
  /** Tree (default) or JSON text; remembered in this browser. */
  const MODE_KEY = 'mjml-data-mode';
  let mode: 'tree' | 'json' = (() => {
    try {
      return localStorage.getItem(MODE_KEY) === 'json' ? 'json' : 'tree';
    } catch {
      return 'tree';
    }
  })();
  /** Variables the email reads (cached until the email changes). */
  let varsCache: string[] | null = null;
  const vars = () => (varsCache ??= lang!.variables(source()));

  const tree = createDataTree({
    onChange: (data) => {
      scenarios = setScenarioData(scenarios, data);
      schedule(200);
      saveTimer && clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 500);
      paintMissing();
    },
    used: () => usedPathSet(vars()),
  });
  area.before(tree.el);
  const find = panel.querySelector(`.${P}-find`) as HTMLElement;
  const findInput = find.querySelector('input')!;
  findInput.addEventListener('input', () => tree.filter(findInput.value));
  findInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      if (!findInput.value) return findInput.blur();
      findInput.value = '';
      tree.filter('');
    } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      tree.el.querySelector<HTMLElement>('input')?.focus();
    }
  });

  const isPreviewVisible = () => tabOpen && previewOn;
  const syncOverlay = () => {
    overlay.hidden = !isPreviewVisible();
    previewToggle.setAttribute('aria-pressed', String(previewOn));
    previewToggle.title = previewOn ? 'Hide live rendered preview' : 'Preview the email rendered with this data';
  };

  const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const setStatus = (html: string, kind: 'ok' | 'error' = 'ok') => {
    statusText.innerHTML = html;
    statusBar.dataset.kind = kind;
    if (kind === 'error') {
      panelErr.innerHTML = html;
      panelErr.hidden = false;
    } else {
      panelErr.hidden = true;
      panelErr.textContent = '';
    }
  };
  const source = () => templateSource(editor);
  /** The data shown now (JSON mode: what the text says). */
  const current = (): Record<string, any> | Error => (mode === 'json' ? parse() : activeData(scenarios));
  function paintMissing() {
    const data = current();
    const miss = data instanceof Error ? [] : missingPaths(vars(), data);
    missingBar.hidden = !miss.length;
    if (!miss.length) return;
    const shown = miss.slice(0, 3);
    missingText.innerHTML = `${miss.length} not set: ${shown.map((m) => `<code>${esc(m)}</code>`).join(', ')}${miss.length > shown.length ? ` +${miss.length - shown.length}` : ''}`;
    missingText.title = `Used in this email, missing from the data:\n${miss.join('\n')}`;
  }
  const paintMode = () => {
    tree.el.hidden = mode !== 'tree';
    find.hidden = mode !== 'tree';
    area.hidden = mode !== 'json';
    modeToggle.setAttribute('aria-pressed', String(mode === 'json'));
    modeToggle.title = mode === 'json' ? 'Back to the tree' : 'Edit as JSON';
  };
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
    const store = getTemplateDataStore(editor);
    const key = store.key();
    if (key === loadedKey) return;
    loadedKey = key;
    const saved = await store.load().catch(() => null);
    const parsed = parseScenarios(saved);
    scenarios = parsed || { list: [{ name: DEFAULT_SCENARIO, data: scaffoldData(vars()) }], active: DEFAULT_SCENARIO };
    showActive(true);
  }

  const save = () => {
    saveTimer && clearTimeout(saveTimer);
    saveTimer = null;
    const store = getTemplateDataStore(editor);
    // Another email is open now: never write this one's data into its file.
    if (store.key() !== loadedKey) return;
    store.save(serializeScenarios(scenarios)).catch(() => setStatus("Couldn't save the test data", 'error'));
  };
  /** Shows the active scenario's data and the tabs (`fresh`: another email, fold the tree again). */
  function showActive(fresh = false) {
    paintMode();
    if (mode === 'json') area.value = JSON.stringify(activeData(scenarios), null, 2);
    else tree.set(activeData(scenarios), fresh);
    paintTabs();
    paintMissing();
  }
  /** JSON mode: keeps unsaved, valid JSON before switching; refuses on invalid JSON. */
  const commit = () => {
    if (mode === 'tree') return true;
    const data = parse();
    if (data instanceof Error) {
      setStatus(`Fix the data first: ${esc(data.message)}`, 'error');
      return false;
    }
    scenarios = setScenarioData(scenarios, data);
    return true;
  };
  const change = (next: Scenarios, rename = false) => {
    const switched = next.active !== scenarios.active;
    scenarios = next;
    showActive(switched);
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

  let renderSeq = 0;
  async function render() {
    renderTimer = null;
    const seq = ++renderSeq;
    const data = current();
    if (data instanceof Error) return setStatus(esc(data.message), 'error');
    if (!isPreviewVisible()) {
      panelErr.hidden = true;
      return;
    }
    let html = '';
    try {
      html = ((await editor.runCommand(cmdGetHtml)) as any)?.html || '';
    } catch (err: any) {
      if (seq !== renderSeq) return;
      return setStatus(`The email doesn't compile: ${esc(firstLine(err?.message))}`, 'error');
    }
    if (seq !== renderSeq) return;
    paintCoverage(html, data);
    try {
      const out = lang!.render(resolveAssets(html, editor), data);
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
      const name = scenarios.active;
      setStatus(`<b>Preview with data</b>${many ? `<span>${esc(name)}</span>` : ''}`);
    } catch (err: any) {
      setStatus(`<b>${lang!.label} error</b> ${esc(firstLine(err?.message))}`, 'error');
    }
  }
  /** Branch coverage of all scenarios (the active one as shown now). */
  let lastHtml = '';
  let lastCov: Coverage | null = null;
  const scenarioList = (data: Record<string, any>) => scenarios.list.map((x) => ({ name: x.name, data: x.name === scenarios.active ? data : x.data }));
  function paintCoverage(html: string, data: Record<string, any>) {
    lastHtml = html;
    const cov = (lastCov = coverage(lang!, html, scenarioList(data)));
    const total = cov.branches.length;
    covBar.hidden = !total;
    if (!total) return;
    const missed = cov.missed.length;
    covBar.dataset.state = missed ? 'missed' : 'all';
    covText.innerHTML = missed ? `Branches: <b>${total - missed} of ${total}</b> reached` : `All <b>${total}</b> branches reached`;
    covText.title = missed
      ? `No scenario reaches:\n${cov.missed.slice(0, 12).map((b) => b.text).join('\n')}${missed > 12 ? `\n+${missed - 12} more` : ''}`
      : 'Every #if, #elseif and #else body is reached by at least one scenario.';
    coverBtn.hidden = !missed;
  }
  coverBtn.addEventListener('click', () => {
    if (!lastCov || !lastHtml || !commit()) return;
    coverBtn.disabled = true;
    coverBtn.textContent = 'Working…';
    // Let the label paint before the search (a few hundred tiny renders).
    setTimeout(() => {
      const skel = skeleton(lang!, lastHtml);
      const bases = scenarios.list.map((x) => x.data);
      let next = scenarios;
      const reachedNow = new Set(lastCov!.hits.keys());
      const unreachable: string[] = [];
      let added = 0;
      for (const b of lastCov!.missed) {
        if (reachedNow.has(b.index) || added >= 8) continue;
        const data = dataFor(lang!, skel, b, bases);
        if (!data) {
          unreachable.push(b.text);
          continue;
        }
        const name = uniqueName(next, branchLabel(lang!, b).slice(0, 24));
        next = { ...next, list: [...next.list, { name, data }] };
        added++;
        coverage(lang!, lastHtml, [{ name, data }]).hits.forEach((_, i) => reachedNow.add(i));
      }
      coverBtn.disabled = false;
      coverBtn.textContent = 'Cover';
      if (added) change(next);
      if (unreachable.length) {
        covText.title = `Changing the data doesn't reach:\n${unreachable.join('\n')}`;
        setStatus(`${added ? `Added ${added} scenario${added === 1 ? '' : 's'}. ` : ''}${unreachable.length} branch${unreachable.length === 1 ? '' : 'es'} can't be reached by changing the data`, 'error');
      }
    }, 30);
  });
  const schedule = (ms = 300) => {
    renderTimer && clearTimeout(renderTimer);
    renderTimer = setTimeout(render, ms);
  };

  area.addEventListener('input', () => {
    schedule(250);
    saveTimer && clearTimeout(saveTimer);
    saveTimer = setTimeout(() => commit() && (save(), paintMissing()), 600);
  });
  fill.addEventListener('click', () => {
    const data = current();
    if (data instanceof Error) return setStatus(esc(data.message), 'error');
    scenarios = setScenarioData(scenarios, scaffoldData(vars(), data));
    showActive();
    save();
    schedule(0);
  });
  modeToggle.addEventListener('click', () => {
    // JSON → tree only with valid JSON (the tree can't show a typo).
    if (mode === 'json' && !commit()) return;
    mode = mode === 'json' ? 'tree' : 'json';
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      // per-browser convenience only
    }
    panelErr.hidden = true;
    showActive();
    (mode === 'json' ? area : tree.el.querySelector<HTMLElement>('input, button') || tree.el)?.focus();
  });
  previewToggle.addEventListener('click', () => {
    previewOn = !previewOn;
    syncOverlay();
    previewOn && render();
  });
  closePreviewBtn.addEventListener('click', () => {
    previewOn = false;
    syncOverlay();
  });

  async function onTabShow() {
    tabOpen = true;
    syncOverlay();
    await loadData();
    render();
  }
  function onTabHide() {
    if (saveTimer) {
      commit() && save();
    }
    tabOpen = false;
    syncOverlay();
  }

  let usageTimer: ReturnType<typeof setTimeout> | null = null;
  editor.on('update', () => {
    varsCache = null;
    isPreviewVisible() && schedule();
    if (!tabOpen) return;
    // The email changed: re-dim unused keys, recount what's missing.
    usageTimer && clearTimeout(usageTimer);
    usageTimer = setTimeout(() => {
      mode === 'tree' && tree.refresh();
      paintMissing();
    }, 700);
  });
  // Another email opened (workspace): its own data.
  editor.on('workspace:state', async () => {
    varsCache = null;
    if (!tabOpen || getTemplateDataStore(editor).key() === loadedKey) return;
    await loadData();
    schedule(0);
  });
  editor.Commands.add('mjml-template-preview', {
    /** `scenario`: switch to that one too. */
    run: async (_ed: Editor, _sender: unknown, opts: { scenario?: string } = {}) => {
      previewOn = true;
      mountedShell ? (mountedShell.setRightOpen(true), mountedShell.setRightTab('data')) : onTabShow();
      if (!opts.scenario) return;
      await loadData();
      if (scenarios.active !== opts.scenario && scenarios.list.some((s) => s.name === opts.scenario) && commit()) change({ ...scenarios, active: opts.scenario });
    },
    stop: () => {
      if (mountedShell && mountedShell.getRightTab() === 'data') mountedShell.setRightTab('design');
      else onTabHide();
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
