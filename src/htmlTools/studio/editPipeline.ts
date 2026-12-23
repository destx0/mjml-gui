/**
 * Studio edit → tools runner → output pipeline, plus tool toggles and copy-output action.
 */
import { downloadFile } from '../../exportFiles';
import { uiIcon } from '../../icons';
import { CodePaneHandle } from '../../codeEditor/codePane';
import { Inspector } from '../devtools/panel';
import { hashString } from '../renderCache';
import { createToolsRunner } from '../runner';
import { PageSettings } from '../store';
import { TOOLS, ToolRun } from '../toolsInfo';
import { Pane } from './dataController';
import { Doc, editDelay, isDirty } from './types';

export interface EditPipelineDeps {
  root: HTMLElement;
  copyBtn: HTMLButtonElement;
  settings: PageSettings;
  isClosed: () => boolean;
  getCode: () => CodePaneHandle;
  getCurrent: () => Doc | null;
  getPane: () => Pane;
  getInspector: () => Inspector | null;
  onDataEdit: (value: string) => void;
  clearMatches: () => void;
  followPins: () => void;
  refreshSearchSoon: () => void;
  refreshOutlineSoon: () => void;
  paintStickySoon: () => void;
  persistUpload: (d: Doc) => void;
  scheduleAutoSave: (d: Doc) => void;
  persistSettings: () => void;
  refreshTree: () => void;
  paintTop: () => void;
  paintTools: () => void;
  paintAll: () => void;
  cancelPrefetch: () => void;
  inspectedView: () => boolean;
  taggedFor: (d: Doc, start: boolean) => unknown;
  renderPreview: () => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createEditPipeline(deps: EditPipelineDeps) {
  const {
    root,
    copyBtn,
    settings,
    isClosed,
    getCode,
    getCurrent,
    getPane,
    getInspector,
    onDataEdit,
    clearMatches,
    followPins,
    refreshSearchSoon,
    refreshOutlineSoon,
    paintStickySoon,
    persistUpload,
    scheduleAutoSave,
    persistSettings,
    refreshTree,
    paintTop,
    paintTools,
    paintAll,
    cancelPrefetch,
    inspectedView,
    taggedFor,
    renderPreview,
    say,
  } = deps;

  const runs = new Map<string, { key: string; run: ToolRun }>();
  const runner = createToolsRunner();
  let editTimer = 0;
  let processGen = 0;

  const run = () => {
    const d = getCurrent();
    return d ? runs.get(d.id)?.run ?? null : null;
  };
  const output = () => run()?.html ?? '';
  const toolsKey = () => JSON.stringify([settings.tools, settings.chars]);

  const applyRun = (d: Doc) => {
    const r = runs.get(d.id)?.run;
    getCode().setOutputValue(r?.html ?? '');
    paintAll();
    renderPreview();
  };

  const process = (delay: number) => {
    clearTimeout(editTimer);
    const go = () => {
      const d = getCurrent();
      if (!d || d.text === null) {
        paintAll();
        renderPreview();
        return;
      }
      const key = `${hashString(d.text)}|${toolsKey()}`;
      const hit = runs.get(d.id);
      if (hit && hit.key === key) {
        applyRun(d);
        return;
      }
      const my = ++processGen;
      const text = d.text;
      root.dataset.busy = '';
      runner.run(text, settings.tools, settings.chars).then((r) => {
        if (isClosed() || my !== processGen) return;
        delete root.dataset.busy;
        if (!r) return;
        runs.set(d.id, { key, run: r });
        if (d === getCurrent()) applyRun(d);
      });
    };
    delay ? (editTimer = window.setTimeout(go, delay)) : go();
  };

  const onEdit = (value: string) => {
    if (getPane() !== 'doc') return onDataEdit(value);
    const d = getCurrent();
    if (!d) return;
    const insp = getInspector();
    const fromInspector = !!insp?.writing();
    if (!fromInspector) insp?.release();
    const wasDirty = isDirty(d);
    d.text = value;
    clearMatches();
    followPins();
    refreshSearchSoon();
    refreshOutlineSoon();
    paintStickySoon();
    if (d.kind === 'upload') persistUpload(d);
    else if (d.kind === 'folder') scheduleAutoSave(d);
    if (wasDirty !== isDirty(d)) {
      refreshTree();
      paintTop();
    }
    cancelPrefetch();
    process(editDelay(value.length));
    if (fromInspector && inspectedView()) taggedFor(d, true);
  };

  const toggleTool = (id: keyof PageSettings['tools']) => {
    settings.tools[id] = !settings.tools[id];
    persistSettings();
    paintTools();
    process(0);
  };

  const toggleAllTools = () => {
    const allOn = TOOLS.every((t) => settings.tools[t.id]);
    TOOLS.forEach((t) => (settings.tools[t.id] = !allOn));
    persistSettings();
    paintTools();
    process(0);
  };

  const toggleCharOpt = (id: keyof PageSettings['chars']) => {
    settings.chars[id] = !settings.chars[id];
    persistSettings();
    paintTools();
    process(0);
  };

  const downloadOutput = () => {
    const d = getCurrent();
    if (!d || !run()) return;
    try {
      downloadFile(output(), d.name, 'text/html');
    } catch {
      // no download API (tests)
    }
  };

  const copyOutput = async () => {
    try {
      await navigator.clipboard.writeText(output());
      copyBtn.innerHTML = uiIcon('check');
      setTimeout(() => !isClosed() && (copyBtn.innerHTML = uiIcon('copy')), 1200);
    } catch {
      say('Couldn’t copy', 'error');
    }
  };

  return {
    runs,
    run,
    output,
    toolsKey,
    process,
    onEdit,
    toggleTool,
    toggleAllTools,
    toggleCharOpt,
    copyOutput,
    downloadOutput,
    dispose: () => {
      clearTimeout(editTimer);
      runner.dispose();
    },
  };
}
