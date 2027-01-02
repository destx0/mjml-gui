/**
 * Studio global keyboard/clipboard/drag-drop/beforeunload events,
 * folder search panel wiring, and DevTools Inspector bridge.
 */
import { flushSync } from 'svelte';
import { plural } from '../../core/dom';
import { undoToast } from '../../workspace/ui/kit';
import { CodePaneHandle } from '../../codeEditor/codePane';
import { Inspector, createInspector } from '../devtools/panel.svelte';
import { EL_PATH_ATTR, SourceIndex } from '../devtools/sourceTag';
import { replaceAll } from '../../codeEditor/textSearch';
import { isImageFile } from '../imageLibrary';
import { SessionRenderCache } from '../renderCache';
import { createSearchPanel } from '../../codeEditor/searchPanel';
import { ToolRun } from '../toolsInfo';
import { Pane } from './dataController';
import { CLS, Doc, REAL_IDS, h, isXmlFile, variantOf, xmlNameFor } from './types';
import type { StudioUi } from './ui.svelte';

export interface EventsControllerDeps {
  ui: StudioUi;
  isActive?: () => boolean;
  runs: Map<string, { key: string; run: ToolRun }>;
  cache: SessionRenderCache;
  getCode: () => CodePaneHandle;
  getDocs: () => Doc[];
  getCurrent: () => Doc | null;
  getPane: () => Pane;
  getSlotIndex: () => WeakMap<HTMLElement, SourceIndex>;
  getSlotHtml: () => WeakMap<HTMLElement, string>;
  getEditedSlots: () => WeakSet<HTMLElement>;
  getInspectSandbox: () => string;
  getConflicts: () => Doc[];
  getSavingNow: () => number;
  hasDirtyOrPending: () => boolean;
  isSendOpen: () => boolean;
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
  showPreview: () => void;
  fitVisible: () => void;
  refreshTree: () => void;
  renderPreview: () => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createEventsController(deps: EventsControllerDeps) {
  const {
    ui,
    isActive,
    runs,
    cache,
    getCode,
    getDocs,
    getCurrent,
    getPane,
    getSlotIndex,
    getSlotHtml,
    getEditedSlots,
    getInspectSandbox,
    getConflicts,
    getSavingNow,
    hasDirtyOrPending,
    isSendOpen,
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
    showPreview,
    fitVisible,
    refreshTree,
    renderPreview,
    say,
  } = deps;
  const { prefs, settings } = ui;

  /* ================= folder search panel ================= */
  const showCode = () => {
    if (!prefs.left) {
      prefs.left = true;
      persistPrefs();
      paintLayout();
    }
  };

  /** A whole new text for one email: the open one through its code, as one undo step. */
  const putText = (d: Doc, text: string) => {
    if (d === getCurrent() && getPane() === 'doc') {
      const code = getCode();
      code.applySourceEdits([{ start: 0, end: code.getInputValue().length, text }]);
    } else {
      d.text = text;
      runs.delete(d.id);
      cache.invalidateFile(d.id);
      if (d.kind === 'folder') scheduleAutoSave(d);
      else persistUpload(d);
    }
    refreshTree();
  };

  const searchPanel = createSearchPanel({
    cls: CLS,
    label: 'Search all emails',
    batch: { count: () => getDocs().length, exportZip: (keys, minify) => void exportBatch(keys, minify) },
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
      if (!d) return null;
      await ensureRead([d]);
      const before = d.text ?? '';
      const r = replaceAll(before, re, replacement, regex);
      if (!r.count) return null;
      putText(d, r.text);
      const undo = async () => {
        // Edited, saved over or removed since: what is there now stays.
        const now = getDocs().find((x) => x.id === key);
        if (!now || now.text !== r.text) return false;
        putText(now, before);
        return true;
      };
      return { count: r.count, undo };
    },
    replaced: (n, files, undo) =>
      files &&
      undoToast(`Replaced ${n} in ${plural(files, 'file')}`, async () => {
        const kept = await undo();
        say(kept ? `${plural(kept, 'file')} changed since and stayed as ${kept === 1 ? 'it is' : 'they are'}` : 'Put back', kept ? '' : 'ok');
      }),
  });

  let searchTimer = 0;
  const refreshSearchSoon = () => {
    if (prefs.drawerView !== 'search' || !ui.drawerOn) return;
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => searchPanel.refresh(), 600);
  };

  const openSearch = () => {
    prefs.drawerView = 'search';
    ui.drawerOn = true;
    persistPrefs();
    paintDrawerView();
    paintLayout();
    // On screen before it takes the focus.
    flushSync();
    searchPanel.focus(getCode().getSelectionText());
  };

  /* ================= DevTools Inspector ================= */
  let inspector: Inspector | null = null;
  let inspectorWasOpen = false;
  let inspectorReady = false;

  const syncInspector = () => {
    if (!inspector?.isOpen()) return;
    if (!getCurrent()) return inspector.show('none', null, null);
    if (settings.view === 'all') return inspector.show('all', null, null);
    if (REAL_IDS[settings.current]) return inspector.show('real', null, null);
    const slot = visibleSlot();
    const frame = slot?.querySelector('.mjcp-layer:not(.is-pending) iframe:not([data-baseline])') as HTMLIFrameElement | null;
    const index = slot ? getSlotIndex().get(slot) : undefined;
    if (frame && index && frame.getAttribute('sandbox') === getInspectSandbox()) {
      inspector.show('ok', frame, index, getSlotHtml().get(slot!));
      if (!inspector.pickedElement()) {
        const el = measurePicked();
        if (el && el.ownerDocument === frame.contentDocument) inspector.pick(el);
      }
    } else inspector.show('drawing', null, null);
  };

  /** Its buttons, in the status bar. */
  const inspectButtons = h('span', 'flex items-center gap-0.5');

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
          ui.els.center.style.setProperty('--mhw-insp-h', open && inspector ? `${inspector.el.offsetHeight}px` : '0px');
          fitVisible();
          if (open !== inspectorWasOpen) {
            inspectorWasOpen = open;
            // What is being inspected must not scroll away with the code.
            ui.syncPaused = open;
            // Opened by someone, not brought back with the page.
            if (open && inspectorReady) showPreview();
            renderPreview();
          }
          syncInspector();
        },
        refresh: () => renderPreview(),
        edited(index) {
          const slot = visibleSlot();
          if (!slot) return;
          getEditedSlots().add(slot);
          getSlotIndex().set(slot, index);
        },
        useEmulatedOutlook: () => pickClient('outlook'),
        showOne: () => setView('one'),
        undo: () => getCode().undo(),
        redo: () => getCode().redo(),
        inbox: () => variantOf(settings.current)?.name ?? '',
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
    ui.els.stage.after(inspector.el);
    inspectButtons.append(...inspector.buttons());
    if (prefs.inspectorOpen) inspector.open();
    inspectorReady = true;
  };

  /* ================= global listeners ================= */
  const active = () => !isActive || isActive();
  const onKey = (ev: KeyboardEvent) => {
    if (!active()) return;
    const k = ev.key.toLowerCase();
    if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && k === 's') {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.shiftKey && ui.branch !== null) ui.act.saveVersion();
      else void save();
    } else if ((ev.metaKey || ev.ctrlKey) && ev.shiftKey && !ev.altKey && k === 'f') {
      ev.preventDefault();
      ev.stopPropagation();
      openSearch();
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
      if (!ui.findings || isSendOpen()) return;
      closeFindings();
      ev.preventDefault();
      ev.stopPropagation();
    }
  };
  document.addEventListener('keydown', onKey, true);

  const onPaste = (ev: ClipboardEvent) => {
    if (!active()) return;
    const t = ev.target as HTMLElement | null;
    const current = getCurrent();
    if (isSendOpen() || !current) return;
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
    if (!active() || !hasFiles(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    ui.dragging = true;
    clearTimeout(dragTimer);
    dragTimer = window.setTimeout(() => (ui.dragging = false), 250);
  };
  const onDrop = (ev: DragEvent) => {
    if (!active() || !hasFiles(ev)) return;
    ev.preventDefault();
    ui.dragging = false;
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
    inspectButtons,
    openSearch,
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
      window.removeEventListener('dragenter', onDragOver);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('beforeunload', onUnload);
    },
  };
}
