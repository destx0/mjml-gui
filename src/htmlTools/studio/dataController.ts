/**
 * Studio test-data, Velocity preview, inspected tagged copy, and pane-switching controller.
 * Manages per-email XML data, derived.vm preludes, active case selection,
 * and switching the code editor between email HTML, XML, derived.vm, its test data, and cid-map.json.
 */
import { keyHint as mod, plural } from '../../core/dom';
import { dataPaths } from '../../templating/tokens';
import { VELOCITY_SYNTAX_RE } from '../../templating/velocity';
import { CodePaneHandle } from '../../codeEditor/codePane';
import { DataSet, derivedNames, missingNames, parseDataXml, renderCase, suggestDerived } from '../../testData/dataSet';
import { inspectableHtml } from '../devtools/iframeBridge';
import { INSPECT_SANDBOX, Inspector } from '../devtools/panel.svelte';
import { SourceIndex, tagSourceForPreview } from '../devtools/sourceTag';
import { hashString } from '../renderCache';
import { ToolsRunner, createToolsRunner } from '../runner';
import { PageSettings } from '../store';
import { removeEmailDataFromFolder, resolveEmailDataDir } from '../studioFolder';
import { CID_MAP_FILE, DERIVED_NAME, stemOf } from '../studioTree';
import { ToolRun } from '../toolsInfo';
import { FolderFileEntry } from '../folderSync';
import type { StudioIncludes } from './includes';
import { DEFAULT_XML, Doc, DocData, Prefs, REAL_IDS, loadAllData, xmlNameFor } from './types';

export type Pane = 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';

export interface PreviewOf {
  out: string;
  set: DataSet | null;
  on: boolean;
  active: number;
  prelude: string;
  vm: boolean;
  lib: string;
  /** The files its `#parse` brings in. */
  inc: string;
  html: string;
  hash: string;
  error: string;
}

export interface DataControllerDeps {
  prefs: Prefs;
  settings: PageSettings;
  getCode: () => CodePaneHandle;
  getCurrent: () => Doc | null;
  getFolder: () => FileSystemDirectoryHandle | null;
  getFolderEntries: () => FolderFileEntry[];
  getRuns: () => Map<string, { key: string; run: ToolRun }>;
  getInspector: () => Inspector | null;
  getImgLib: () => {
    libSig: string;
    cidMapText: string;
    onCidMapInput: (value: string) => void;
  };
  getTreePaths: () => { xmlPath: Map<string, string>; derivedPath: Map<string, string> };
  getNewGroups: () => Set<string>;
  isClosed: () => boolean;
  drawerOn: () => boolean;
  isSplit: () => boolean;
  output: () => string;
  toolsKey: () => string;
  trackWrite: <T>(p: Promise<T>) => Promise<T>;
  includes: StudioIncludes;
  persistPrefs: () => void;
  persistData: (d?: Doc | null, opts?: { xml?: boolean; derived?: boolean; prevXmlName?: string }) => void;
  selectDoc: (d: Doc | null) => void;
  showCaseView: (on: boolean) => void;
  paintCaseView: () => void;
  scheduleAutoSaveCases: (d: Doc) => void;
  revealCasePath: (d: Doc, active: number) => void;
  refreshTree: () => void;
  syncTreeActive: () => void;
  paintTop: () => void;
  paintCodeHead: () => void;
  paintStatus: () => void;
  paintLayout: () => void;
  renderPreview: () => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createDataController(deps: DataControllerDeps) {
  const {
    prefs,
    settings,
    getCode,
    getCurrent,
    getFolder,
    getFolderEntries,
    getRuns,
    getInspector,
    getImgLib,
    getTreePaths,
    getNewGroups,
    isClosed,
    drawerOn,
    isSplit,
    output,
    toolsKey,
    trackWrite,
    includes,
    persistPrefs,
    persistData,
    selectDoc,
    showCaseView,
    paintCaseView,
    scheduleAutoSaveCases,
    revealCasePath,
    refreshTree,
    syncTreeActive,
    paintTop,
    paintCodeHead,
    paintStatus,
    paintLayout,
    renderPreview,
    say,
  } = deps;

  const allData = loadAllData(prefs.last);
  const parsedBy = new Map<string, { xml: string; name: string; set: DataSet | null; error: string }>();
  let pane: Pane = 'doc';

  const dataOf = (d: Doc | null) => (d ? allData[d.id] ?? null : null);

  const parsedOf = (d: Doc | null) => {
    const dd = dataOf(d);
    if (!d || !dd) return null;
    let p = parsedBy.get(d.id);
    if (!p || p.xml !== dd.xml || p.name !== dd.xmlName) {
      p = { xml: dd.xml, name: dd.xmlName, set: null, error: '' };
      if (dd.xml.trim()) {
        try {
          p.set = parseDataXml(dd.xml, dd.xmlName);
        } catch (err) {
          p.error = err instanceof Error ? err.message : String(err);
        }
      }
      parsedBy.set(d.id, p);
    }
    if (p.set) dd.active = Math.max(0, Math.min(dd.active, p.set.cases.length - 1));
    return p;
  };

  const setOf = (d: Doc | null) => {
    const set = parsedOf(d)?.set;
    return set && set.cases.length ? set : null;
  };

  const ensureDataDir = (d: Doc, dd: DocData): string => {
    if (!dd.dataDir && d.entry) dd.dataDir = resolveEmailDataDir(d.entry, getFolderEntries());
    return dd.dataDir || stemOf(d.name);
  };

  let pv: PreviewOf | null = null;
  const previewOf = (out: string, prev: PreviewOf | null): PreviewOf => {
    const current = getCurrent();
    const dd = dataOf(current);
    const set = setOf(current);
    const on = !!(set && dd?.on);
    const active = dd?.active ?? 0;
    const prelude = dd?.prelude ?? '';
    const libSig = getImgLib().libSig;
    const inc = on ? includes.signature(current, out) : '';
    if (prev && prev.out === out && prev.set === set && prev.on === on && prev.active === active && prev.prelude === prelude && prev.lib === libSig && prev.inc === inc) {
      return prev;
    }
    const vm = prev && prev.out === out ? prev.vm : VELOCITY_SYNTAX_RE.test(out);
    let html = out;
    let error = '';
    if (on && vm && out) {
      try {
        html = renderCase(out, set!.cases[active], prelude, includes.filesFor(current));
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
    }
    return {
      out,
      set,
      on,
      active,
      prelude,
      vm,
      lib: libSig,
      inc,
      html,
      hash: hashString(libSig ? `${html}\u0000${libSig}` : html),
      error,
    };
  };

  const preview = () => (pv = previewOf(output(), pv));
  const previewHtml = () => preview().html;
  const invalidatePreview = () => {
    pv = null;
  };

  /* --- Inspector's tagged copy --- */
  const tagged = new Map<string, { key: string; index: SourceIndex; run: ToolRun | null; failed?: boolean }>();
  let inspRunner: ToolsRunner | null = null;
  let ipv: PreviewOf | null = null;
  const slotIndex = new WeakMap<HTMLElement, SourceIndex>();
  /** The page each was drawn from, before its inbox changed it. */
  const slotHtml = new WeakMap<HTMLElement, string>();
  const editedSlots = new WeakSet<HTMLElement>();
  const INSPECT_DRAW = { inspect: { sandbox: INSPECT_SANDBOX, prepare: (html: string) => inspectableHtml(html) } };

  const inspectedView = () => (!!getInspector()?.isOpen() || prefs.scrollSync) && settings.view === 'one' && !REAL_IDS[settings.current];

  const taggedFor = (d: Doc | null, start: boolean) => {
    if (!d || d.text === null) return null;
    const key = `${hashString(d.text)}|${toolsKey()}`;
    const have = tagged.get(d.id);
    if (have && have.key === key) return have.run ? have : null;
    if (!start) return null;
    const { taggedHtml, index } = tagSourceForPreview(d.text);
    const entry: { key: string; index: SourceIndex; run: ToolRun | null; failed?: boolean } = { key, index, run: null };
    tagged.set(d.id, entry);
    // The source's own class names: edits made in DevTools find their rule by its selector.
    (inspRunner = inspRunner || createToolsRunner()).run(taggedHtml, { ...settings.tools, names: false }, settings.chars).then((r) => {
      if (isClosed() || tagged.get(d.id) !== entry) return;
      if (r) entry.run = r;
      else entry.failed = true;
      if (d === getCurrent() && inspectedView()) renderPreview();
    });
    return null;
  };

  const inspectedPreview = (start = true) => {
    const t = taggedFor(getCurrent(), start);
    if (!t) return null;
    ipv = previewOf(t.run!.html, ipv);
    return { html: ipv.html, hash: ipv.hash, index: t.index };
  };

  /** The tagged copy is on its way: worth waiting for, rather than drawing the email twice. */
  const tagging = () => {
    const d = getCurrent();
    const t = d && tagged.get(d.id);
    return !!t && !t.run && !t.failed;
  };

  const caseShown = () => {
    const p = preview();
    return p.on && p.vm && !!p.out;
  };

  const viewId = (d: Doc) => (caseShown() ? `${d.id}~${dataOf(d)?.active ?? 0}` : d.id);

  const missingFor = (d: Doc | null) => {
    const set = setOf(d);
    const dd = dataOf(d);
    const text = d?.text || '';
    return set && dd && VELOCITY_SYNTAX_RE.test(text) ? missingNames(text, set, dd.prelude) : [];
  };

  const guessesIn = (prelude: string) => (prelude.match(/## (guess|unknown)/g) || []).length;

  const addMissing = (d: Doc) => {
    const names = missingFor(d);
    const dd = dataOf(d);
    const set = setOf(d);
    if (!dd || !set || !names.length) return false;
    const lines = suggestDerived(names, d.text || '', set);
    if (!lines.trim()) return false;
    dd.prelude = dd.prelude.trim() ? `${dd.prelude.replace(/\s+$/, '')}\n${lines}` : lines;
    persistData(d, { derived: true });
    if (d === getCurrent() && pane === 'derived') getCode().setInputValue(dd.prelude);
    if (dd.autoSaveCases) scheduleAutoSaveCases(d);
    return true;
  };

  const autoDraft = (d: Doc | null) => {
    const dd = dataOf(d);
    // Cases written by hand get their values by hand.
    return !!(d && dd && !dd.prelude.trim() && !setOf(d)?.own && addMissing(d));
  };

  const dataChanged = () => {
    refreshTree();
    paintTop();
    paintCodeHead();
    paintStatus();
    paintCaseView();
    renderPreview();
  };

  const paneName = (d: Doc, p: Pane) => {
    if (p === 'cidmap') return CID_MAP_FILE;
    if (p === 'case') {
      const c = setOf(d)?.cases[dataOf(d)?.active ?? 0];
      return c ? c.label : 'Test data';
    }
    const { xmlPath, derivedPath } = getTreePaths();
    const path = p === 'xml' ? xmlPath.get(d.id) : p === 'derived' ? derivedPath.get(d.id) : null;
    return path ? path.slice(path.lastIndexOf('/') + 1) : p === 'xml' ? dataOf(d)?.xmlName || 'test-data.xml' : p === 'derived' ? DERIVED_NAME : d.name;
  };

  const openCidMap = () => {
    pane = 'cidmap';
    showCaseView(false);
    const code = getCode();
    code.setFile('__cidmap__', getImgLib().cidMapText, '', 'json');
    if (code.getMode() !== 'input') code.setMode('input');
    if (!prefs.left) {
      prefs.left = true;
      paintLayout();
    }
    persistPrefs();
    paintCodeHead();
    syncTreeActive();
  };

  const openPane = (d: Doc, p: Pane) => {
    if (p === 'cidmap') return openCidMap();
    if (p !== 'doc' && p !== 'case' && !dataOf(d)) p = 'doc';
    if (d !== getCurrent()) selectDoc(d);
    if (getCurrent() !== d) return;
    pane = p;
    showCaseView(p === 'case');
    const code = getCode();
    if (p === 'case') {
      const dd = dataOf(d);
      if (dd && !dd.on) {
        dd.on = true;
        persistData(d);
        dataChanged();
      }
      paintCaseView();
    } else if (p === 'doc') {
      code.setFile(d.id, d.text ?? '', getRuns().get(d.id)?.run.html ?? '');
      if (code.getMode() !== prefs.mode) code.setMode(prefs.mode);
    } else {
      const dd = dataOf(d)!;
      code.setFile(`${d.id}#${p}`, p === 'xml' ? dd.xml : dd.prelude, '', p === 'xml' ? 'xml' : 'html');
      if (code.getMode() !== 'input') code.setMode('input');
    }
    if (!prefs.left) {
      prefs.left = true;
      paintLayout();
    }
    persistPrefs();
    paintCodeHead();
    syncTreeActive();
  };

  let dataTimer = 0;
  let pendingDataEdit: { doc: Doc; kind: 'xml' | 'derived'; prevXmlName?: string } | null = null;

  const commitDataEdit = () => {
    clearTimeout(dataTimer);
    dataTimer = 0;
    const job = pendingDataEdit;
    pendingDataEdit = null;
    if (!job || isClosed()) return;
    const { doc: d, kind: p } = job;
    const dd = dataOf(d);
    if (!dd) return;
    let prevXmlName = job.prevXmlName;
    if (p === 'xml' && dd.xmlName === DEFAULT_XML && dd.xml.trim()) {
      const named = xmlNameFor(dd.xml);
      const set = parsedOf(d)?.set;
      if (named !== DEFAULT_XML && set && !set.own) {
        prevXmlName = dd.xmlName;
        dd.xmlName = named;
      }
    }
    persistData(d, p === 'xml' ? { xml: true, prevXmlName } : { derived: true });
    const p2 = parsedOf(d);
    if (p === 'xml' && p2?.set && autoDraft(d)) say(`${plural(p2.set.cases.length, 'case')} · derived values drafted in ${DERIVED_NAME}`, 'ok');
    if (dd.autoSaveCases) scheduleAutoSaveCases(d);
    dataChanged();
  };

  const onDataEdit = (value: string) => {
    if (pane === 'cidmap') {
      getImgLib().onCidMapInput(value);
      return;
    }
    const d = getCurrent();
    const dd = dataOf(d);
    if (!d || !dd) return;
    if (pane !== 'case' && pane !== 'doc') editData(d, pane, value);
  };

  /** Changes the XML or `derived.vm` now; saved and drawn a moment later. */
  const editData = (d: Doc, p: 'xml' | 'derived', value: string) => {
    const dd = dataOf(d);
    if (!dd) return;
    // One file at a time waits to be saved.
    if (pendingDataEdit && (pendingDataEdit.doc !== d || pendingDataEdit.kind !== p)) commitDataEdit();
    if (p === 'xml') dd.xml = value;
    else dd.prelude = value;
    pendingDataEdit = { doc: d, kind: p, prevXmlName: pendingDataEdit?.prevXmlName };
    clearTimeout(dataTimer);
    dataTimer = window.setTimeout(commitDataEdit, 300);
  };

  const attachXml = (d: Doc, text: string, name: string) => {
    if (text.trim()) {
      try {
        parseDataXml(text, name);
      } catch (err) {
        say(err instanceof Error ? err.message : 'Couldn’t read that XML', 'error');
        return false;
      }
    }
    const was = allData[d.id];
    const folder = getFolder();
    const dataDir = was?.dataDir || (folder && d.entry ? resolveEmailDataDir(d.entry, getFolderEntries()) : undefined);
    allData[d.id] = {
      xmlName: name,
      xml: text,
      prelude: was?.prelude ?? '',
      active: was && was.xmlName === name ? was.active : 0,
      on: true,
      ...(dataDir ? { dataDir } : {}),
      ...(was?.autoSaveCases ? { autoSaveCases: true } : {}),
    };
    persistData(d, { xml: true, prevXmlName: was?.xmlName });
    if (d !== getCurrent()) selectDoc(d);
    const set = setOf(d);
    if (set && !set.own) say(`${plural(set.cases.length, 'case')} from ${name}`, 'ok');
    autoDraft(d);
    getNewGroups().add(d.id);
    if (pane !== 'doc' && pane !== 'cidmap' && getCurrent() === d) openPane(d, pane);
    if (allData[d.id]?.autoSaveCases) scheduleAutoSaveCases(d);
    dataChanged();
    return true;
  };

  const loadXmlFile = async (f: File, d: Doc) => {
    try {
      attachXml(d, await f.text(), f.name);
    } catch (err) {
      say(err instanceof Error ? err.message : 'Couldn’t read that XML', 'error');
    }
  };

  const pasteXml = (d: Doc) => {
    if (!dataOf(d)) attachXml(d, '', DEFAULT_XML);
    openPane(d, 'xml');
    say(`Paste the XML into ${paneName(d, 'xml')} (${mod('V')})`);
    setTimeout(() => getCode().focus(), 30);
  };

  const removeData = (d: Doc) => {
    const old = allData[d.id];
    if (!old) return;
    delete allData[d.id];
    parsedBy.delete(d.id);
    const folder = getFolder();
    if (folder && d.kind === 'folder' && old.dataDir) {
      void trackWrite(removeEmailDataFromFolder(folder, old.dataDir, old.xmlName));
    }
    persistData();
    if (d === getCurrent() && pane !== 'doc' && pane !== 'cidmap') openPane(d, 'doc');
    say(`Test data removed from ${d.name}`);
    dataChanged();
  };

  const setDataOn = (d: Doc, on: boolean) => {
    const dd = dataOf(d);
    if (!dd) return;
    dd.on = on;
    persistData(d);
    if (d !== getCurrent()) selectDoc(d);
    dataChanged();
  };

  const pickCase = (d: Doc, i: number) => {
    const dd = dataOf(d);
    const set = setOf(d);
    if (!dd || !set) return;
    dd.active = Math.max(0, Math.min(i, set.cases.length - 1));
    dd.on = true;
    persistData(d);
    if (d !== getCurrent()) selectDoc(d);
    dataChanged();
  };

  const stepCase = (dir: 1 | -1) => {
    const current = getCurrent();
    const set = setOf(current);
    const dd = dataOf(current);
    if (current && set && dd) pickCase(current, (dd.active + dir + set.cases.length) % set.cases.length);
  };

  const revealCase = () => {
    const d = getCurrent();
    const dd = dataOf(d);
    if (d && !dd) return openPane(d, 'case');
    if (!d || !dd) return;
    if (!drawerOn()) {
      isSplit() ? (prefs.drawerSplit = true) : (prefs.drawer = true);
      persistPrefs();
      paintLayout();
    }
    revealCasePath(d, dd.active);
  };

  const toggleCaseData = (d: Doc) => (pane === 'case' && getCurrent() === d ? openPane(d, 'doc') : openPane(d, 'case'));

  const showCaseData = (d: Doc, i: number) => {
    pickCase(d, i);
    openPane(d, 'case');
  };

  const addMissingNow = (d: Doc) => {
    if (d !== getCurrent()) selectDoc(d);
    if (addMissing(d)) dataChanged();
    if (pane !== 'derived') openPane(d, 'derived');
  };

  /** What `$name`s the open email can use: its data's, then the derived ones. */
  const variableNames = (): { token: string; detail: string }[] => {
    const d = getCurrent();
    const set = d ? setOf(d) : null;
    if (!d || !set) return [];
    const from = new Map<string, string>();
    derivedNames(dataOf(d)?.prelude ?? '').forEach((n) => from.set(n, DERIVED_NAME));
    set.cases.forEach((c) => dataPaths(c.values).forEach((n) => from.has(n) || from.set(n, 'Test data')));
    return Array.from(from, ([name, detail]) => ({ token: `$${name}`, detail }));
  };

  return {
    allData,
    variableNames,
    parsedBy,
    slotIndex,
    slotHtml,
    editedSlots,
    INSPECT_DRAW,
    tagging,
    getPane: () => pane,
    setPane: (p: Pane) => {
      pane = p;
    },
    getPendingDataEdit: () => pendingDataEdit,
    dataOf,
    parsedOf,
    setOf,
    ensureDataDir,
    invalidatePreview,
    preview,
    previewHtml,
    inspectedView,
    taggedFor,
    inspectedPreview,
    caseShown,
    viewId,
    missingFor,
    guessesIn,
    addMissing,
    addMissingNow,
    autoDraft,
    dataChanged,
    paneName,
    openCidMap,
    openPane,
    commitDataEdit,
    onDataEdit,
    editData,
    attachXml,
    loadXmlFile,
    pasteXml,
    removeData,
    setDataOn,
    pickCase,
    stepCase,
    revealCase,
    toggleCaseData,
    showCaseData,
    dispose: () => {
      clearTimeout(dataTimer);
      inspRunner?.dispose();
    },
  };
}
