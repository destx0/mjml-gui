/**
 * Studio global keyboard/clipboard/drag-drop/beforeunload events,
 * folder search panel wiring, and DevTools Inspector bridge.
 */
import { plural } from '../../core/dom';
import { CodePaneHandle } from '../codePane';
import { Inspector, createInspector } from '../devtools/panel';
import { EL_PATH_ATTR, SourceIndex } from '../devtools/sourceTag';
import { replaceAll } from '../folderSearch';
import { isImageFile } from '../imageLibrary';
import { SessionRenderCache } from '../renderCache';
import { createSearchPanel } from '../searchPanel';
import { PageSettings } from '../store';
import { ToolRun } from '../tools';
import { StudioDom } from './domBuilder';
import { Pane } from './dataController';
import { CLS, Doc, Prefs, REAL_IDS, isXmlFile, xmlNameFor } from './types';

export interface EventsControllerDeps {
  dom: StudioDom;
  prefs: Prefs;
  settings: PageSettings;
  runs: Map<string, { key: string; run: ToolRun }>;
  cache: SessionRenderCache;
  getCode: () => CodePaneHandle;
  getDocs: () => Doc[];
  getCurrent: () => Doc | null;
  getPane: () => Pane;
  getSlotIndex: () => WeakMap<HTMLElement, SourceIndex>;
  getEditedSlots: () => WeakSet<HTMLElement>;
  getInspectSandbox: () => string;
  getConflicts: () => Doc[];
  getSavingNow: () => number;
  hasDirtyOrPending: () => boolean;
  drawerOn: () => boolean;
  isSplit: () => boolean;
  isQuickOpen: () => boolean;
  toggleQuickOpen: () => void;
  closeQuickOpen: () => void;
  isSendOpen: () => boolean;
  closeSend: () => void;
  closeFindings: () => void;
  visibleSlot: () => HTMLElement | null;
  measurePicked: () => Element | null;
  setMeasurePick: (pick: { el: Element; id: string | null }) => void;
  repaintMeasure: () => void;
  ensureRead: (list: Doc[]) => Promise<void>;
  selectDoc: (d: Doc | null) => void;
  openPane: (d: Doc, p: Pane) => void;
  scheduleAutoSave: (d: Doc) => void;
  persistUpload: (d: Doc) => void;
  persistPrefs: () => void;
  save: () => Promise<void>;
  flushSaves: () => Promise<void>;
  addFiles: (files: File[]) => Promise<void>;
  addToLibrary: (files: File[]) => Promise<void>;
  loadXmlFile: (f: File, d: Doc) => Promise<void>;
  attachXml: (d: Doc, text: string, name: string) => boolean;
  exportBatch: (keys: string[] | null, minify: boolean) => Promise<void>;
  pickClient: (id: string) => void;
  setView: (v: 'one' | 'all') => void;
  addSection: () => void;
  stepSections: (dir: 1 | -1) => void;
  paintDrawerView: () => void;
  paintLayout: () => void;
  fitVisible: () => void;
  refreshTree: () => void;
  renderPreview: () => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createEventsController(deps: EventsControllerDeps) {
  const {
    dom,
    prefs,
    settings,
    runs,
    cache,
    getCode,
    getDocs,
    getCurrent,
    getPane,
    getSlotIndex,
    getEditedSlots,
    getInspectSandbox,
    getConflicts,
    getSavingNow,
    hasDirtyOrPending,
    drawerOn,
    isSplit,
    isQuickOpen,
    toggleQuickOpen,
    closeQuickOpen,
    isSendOpen,
    closeSend,
    closeFindings,
    visibleSlot,
    measurePicked,
    setMeasurePick,
    repaintMeasure,
    ensureRead,
    selectDoc,
    openPane,
    scheduleAutoSave,
    persistUpload,
    persistPrefs,
    save,
    flushSaves,
    addFiles,
    addToLibrary,
    loadXmlFile,
    attachXml,
    exportBatch,
    pickClient,
    setView,
    addSection,
    stepSections,
    paintDrawerView,
    paintLayout,
    fitVisible,
    refreshTree,
    renderPreview,
    say,
  } = deps;
  const { root, center, stage, inspectHost, findingsPop, problemsStat, sendBg } = dom;

  /* ================= folder search panel ================= */
  const showCode = () => {
    if (!prefs.left) {
      prefs.left = true;
      persistPrefs();
      paintLayout();
    }
  };

  const searchPanel = createSearchPanel({
    cls: CLS,
    count: () => getDocs().length,
    files: async () => {
      const docs = getDocs();
      await ensureRead(docs);
      return docs.map((d) => {
        const path = d.kind === 'folder' ? d.path : d.name;
        const cut = path.lastIndexOf('/');
        return { key: d.id, name: d.name, dir: cut > 0 ? path.slice(0, cut) : '', text: d.text ?? '' };
      });
    },
    open: (key, start, end) => {
      const d = getDocs().find((x) => x.id === key);
      if (!d) return;
      showCode();
      if (d !== getCurrent()) selectDoc(d);
      if (getPane() !== 'doc') openPane(d, 'doc');
      const go = (tries = 40) =>
        getCurrent() === d && d.text !== null
          ? getCode().revealOffset(start, end)
          : tries > 0 && window.setTimeout(() => go(tries - 1), 50);
      go();
    },
    replaceIn: async (key, re, replacement, regex) => {
      const d = getDocs().find((x) => x.id === key);
      if (!d) return 0;
      await ensureRead([d]);
      const r = replaceAll(d.text ?? '', re, replacement, regex);
      if (!r.count) return 0;
      if (d === getCurrent() && getPane() === 'doc') {
        const code = getCode();
        code.applySourceEdits([{ start: 0, end: code.getInputValue().length, text: r.text }]);
      } else {
        d.text = r.text;
        runs.delete(d.id);
        cache.invalidateFile(d.id);
        if (d.kind === 'folder') scheduleAutoSave(d);
        else persistUpload(d);
      }
      refreshTree();
      return r.count;
    },
    exportZip: (keys, minify) => void exportBatch(keys, minify),
    replaced: (n, files) => say(`Replaced ${n} in ${plural(files, 'file')} (the open email: Ctrl+Z undoes it)`, 'ok'),
  });

  let searchTimer = 0;
  const refreshSearchSoon = () => {
    if (prefs.drawerView !== 'search' || !drawerOn()) return;
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => searchPanel.refresh(), 600);
  };

  const openSearch = () => {
    prefs.drawerView = 'search';
    if (!drawerOn()) isSplit() ? (prefs.drawerSplit = true) : (prefs.drawer = true);
    persistPrefs();
    paintDrawerView();
    paintLayout();
    searchPanel.focus(getCode().getSelectionText());
  };

  /* ================= DevTools Inspector ================= */
  let inspector: Inspector | null = null;
  let inspectorWasOpen = false;

  const syncInspector = () => {
    if (!inspector?.isOpen()) return;
    if (!getCurrent()) return inspector.show('none', null, null);
    if (settings.view === 'all') return inspector.show('all', null, null);
    if (REAL_IDS[settings.current]) return inspector.show('real', null, null);
    const slot = visibleSlot();
    const frame = slot?.querySelector('.mjcp-layer:not(.is-pending) iframe:not([data-baseline])') as HTMLIFrameElement | null;
    const index = slot ? getSlotIndex().get(slot) : undefined;
    if (frame && index && frame.getAttribute('sandbox') === getInspectSandbox()) {
      inspector.show('ok', frame, index);
      if (!inspector.pickedElement()) {
        const el = measurePicked();
        if (el && el.ownerDocument === frame.contentDocument) inspector.pick(el);
      }
    } else inspector.show('drawing', null, null);
  };

  const mountInspector = () => {
    inspector = createInspector(
      {
        source: () => {
          const d = getCurrent();
          return d && d.text !== null ? d.text : null;
        },
        applyEdits(edits) {
          const d = getCurrent();
          if (!d || d.text === null) return false;
          if (getPane() !== 'doc') openPane(d, 'doc');
          if (getPane() !== 'doc' || getCode().getInputValue() !== d.text) return false;
          return getCode().applySourceEdits(edits);
        },
        reveal(start, end) {
          const d = getCurrent();
          if (!d) return;
          if (getPane() !== 'doc') openPane(d, 'doc');
          const code = getCode();
          if (code.getMode() === 'output') code.setMode('input');
          code.revealOffset(start, end);
        },
        say: (text, level) => say(text, level || ''),
        changed() {
          const open = !!inspector?.isOpen();
          center.style.setProperty('--mhw-insp-h', open && inspector ? `${inspector.el.offsetHeight}px` : '0px');
          fitVisible();
          if (open !== inspectorWasOpen) {
            inspectorWasOpen = open;
            renderPreview();
          }
          syncInspector();
        },
        refresh: () => renderPreview(),
        edited() {
          const slot = visibleSlot();
          if (slot) getEditedSlots().add(slot);
        },
        useEmulatedOutlook: () => pickClient('outlook'),
        showOne: () => setView('one'),
        persist(open, height) {
          prefs.inspectorOpen = open;
          prefs.inspectorH = height;
          persistPrefs();
        },
        picked(el) {
          if (!el || el === el.ownerDocument.body || el === el.ownerDocument.documentElement) return;
          setMeasurePick({ el, id: el.getAttribute(EL_PATH_ATTR) });
          repaintMeasure();
        },
      },
      { open: false, height: prefs.inspectorH },
    );
    center.insertBefore(inspector.el, stage.nextSibling);
    inspectHost.append(...inspector.buttons());
    if (prefs.inspectorOpen) inspector.open();
  };

  /* ================= global listeners ================= */
  const onOutside = (ev: PointerEvent) => {
    const t = ev.target as Node;
    if (!findingsPop.hidden && !findingsPop.contains(t) && !problemsStat.contains(t)) closeFindings();
  };
  document.addEventListener('pointerdown', onOutside, true);

  const onKey = (ev: KeyboardEvent) => {
    const k = ev.key.toLowerCase();
    if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && k === 's') {
      ev.preventDefault();
      ev.stopPropagation();
      void save();
    } else if ((ev.metaKey || ev.ctrlKey) && ev.shiftKey && !ev.altKey && k === 'f') {
      ev.preventDefault();
      ev.stopPropagation();
      openSearch();
    } else if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && k === 'p') {
      ev.preventDefault();
      ev.stopPropagation();
      toggleQuickOpen();
    } else if (
      (ev.metaKey || ev.ctrlKey) && ev.altKey && !ev.shiftKey &&
      (ev.code === 'KeyR' || ev.key === 'PageDown' || ev.key === 'PageUp') &&
      !(ev.target instanceof Element && ev.target.closest('.monaco-editor'))
    ) {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.code === 'KeyR') addSection();
      else stepSections(ev.key === 'PageDown' ? 1 : -1);
    } else if (ev.key === 'Escape') {
      if (isQuickOpen()) closeQuickOpen();
      else if (isSendOpen()) closeSend();
      else if (!findingsPop.hidden) closeFindings();
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    }
  };
  document.addEventListener('keydown', onKey, true);

  const onPaste = (ev: ClipboardEvent) => {
    const t = ev.target as HTMLElement | null;
    const current = getCurrent();
    if (!sendBg.hidden || !current) return;
    if (t?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"], .monaco-editor')) return;
    const text = ev.clipboardData?.getData('text/plain')?.trim() || '';
    if (!/^(<\?xml|This XML file)/.test(text) && !(text.startsWith('<') && !/^<(!doctype|html)\b/i.test(text) && /<!\[CDATA\[|<\/\w+>\s*$/.test(text))) return;
    ev.preventDefault();
    attachXml(current, text, xmlNameFor(text));
  };
  document.addEventListener('paste', onPaste, true);

  const hasFiles = (ev: DragEvent) => Array.from(ev.dataTransfer?.types || []).includes('Files');
  let dragTimer = 0;
  const onDragOver = (ev: DragEvent) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    root.classList.add('is-dragging');
    clearTimeout(dragTimer);
    dragTimer = window.setTimeout(() => root.classList.remove('is-dragging'), 250);
  };
  const onDrop = (ev: DragEvent) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    root.classList.remove('is-dragging');
    const files = Array.from(ev.dataTransfer?.files || []);
    const xml = files.find(isXmlFile);
    const current = getCurrent();
    if (xml && current) void loadXmlFile(xml, current);
    else if (xml) say('Open an email first: the XML becomes its test data', 'error');
    const imgs = files.filter((f) => !isXmlFile(f) && isImageFile(f));
    if (imgs.length) void addToLibrary(imgs);
    const rest = files.filter((f) => !isXmlFile(f) && !isImageFile(f));
    if (rest.length || (!xml && !imgs.length)) void addFiles(rest);
  };
  window.addEventListener('dragenter', onDragOver);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);

  const onUnload = (ev: BeforeUnloadEvent) => {
    if (hasDirtyOrPending()) void flushSaves();
    if (getConflicts().length || getSavingNow() > 0) {
      ev.preventDefault();
      ev.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', onUnload);

  return {
    searchPanel,
    refreshSearchSoon,
    mountInspector,
    syncInspector,
    getInspector: () => inspector,
    dispose: () => {
      clearTimeout(searchTimer);
      clearTimeout(dragTimer);
      inspector?.dispose();
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('paste', onPaste, true);
      document.removeEventListener('pointerdown', onOutside, true);
      window.removeEventListener('dragenter', onDragOver);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('beforeunload', onUnload);
    },
  };
}
