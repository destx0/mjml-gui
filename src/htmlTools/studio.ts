/**
 * Studio (/studio): full-screen workspace for any email HTML (and Velocity .vm),
 * outside the .mah editor. Also handles /check and /minify routes.
 *
 * Composition root orchestrating modular controllers under `./studio/*`.
 */
import type { Editor } from 'grapesjs';
import { DEFAULT_VARIANT } from '../clientPreview/clients';
import { Findings } from '../clientPreview/draw';
import { RealRender } from '../clientPreview/realOutlook';
import { ensureClientPreviewStyles } from '../clientPreview/ui';
import { onEmulators, shownId } from '../clientPreview/emulators';
import { cmdSettings, cmdStudio, evStudio } from '../core/contracts';
import { pref } from '../settings/preferences';
import { plural } from '../core/dom';
import { createCodePane } from '../codeEditor/codePane';
import { loadAddedImages } from './imageLibrary';
import { SessionRenderCache, SummaryInfo, renderCacheKey } from './renderCache';
import { PageSettings, loadSettings } from './store';
import { ensureStudioCss } from './studioCss';
import { createCaseExport } from './studio/caseExport';
import { createTestDataView } from './studio/testDataView';
import { createClientsController } from './studio/clientsController';
import { createCodeChecks } from './studio/codeChecks';
import { createDataController } from './studio/dataController';
import { buildStudioDom } from './studio/domBuilder';
import { createEditPipeline } from './studio/editPipeline';
import { createEventsController } from './studio/eventsController';
import { createFolderController } from './studio/folderController';
import { createImageLibraryController } from './studio/imageLibraryController';
import { createLayoutController } from './studio/layoutController';
import { createOutlineController } from './studio/outlineController';
import { createPinsController } from './studio/pinsController';
import { createPrefetcher } from './studio/prefetch';
import { createPreviewRenderer } from './studio/previewRenderer';
import { createPreviewSync } from './studio/previewSync';
import { provideStudioPlace } from './studio/paletteCommands';
import { createSendModal } from './studio/sendModal';
import { createStatusPainter } from './studio/statusPainter';
import { createTreeController } from './studio/treeController';
import { Doc, LOW_POWER, Studio, StudioOptions, VARIANTS, loadPrefs, variantOf, xmlNameFor } from './studio/types';
import { createStudioVersions } from './studio/versionsController';
import { createWorkerStatus } from './studio/workerStatus';
import { createZoomController } from './studio/zoomController';

export { cmdStudio, evStudio };
export type { Studio, StudioOptions };

export function openStudio(editor: Editor, opts: StudioOptions = {}, onClose: () => void = () => undefined): Studio {
  ensureClientPreviewStyles();
  ensureStudioCss();

  const settings: PageSettings = loadSettings(DEFAULT_VARIANT);
  if (!variantOf(settings.current)) settings.current = DEFAULT_VARIANT;
  settings.current = shownId(VARIANTS, settings.current);
  const prefs = loadPrefs();
  if (opts.mode) prefs.mode = opts.mode;

  let closed = false;
  let charsOpen = false;
  let xmlTarget: Doc | null = null;
  let msgTimer = 0;
  let place = null as ReturnType<typeof provideStudioPlace> | null;

  const cache = new SessionRenderCache({ maxEmulatedSlots: LOW_POWER ? 8 : 24 });
  const summaries = new Map<string, SummaryInfo>();
  const findingsBy = new Map<string, Findings>();
  const latest = new Map<string, string>();
  const reals = new Map<string, { hash: string; render: RealRender; slot: HTMLElement }>();

  const openEmulators = (setting?: string) => void editor.runCommand(cmdSettings, { section: 'emulators', setting });
  const codeChecks = createCodeChecks({
    editor,
    getCode: () => code,
    variables: () => dataCtrl.variableNames(),
    images: () => imgLib.lib.images.map((i) => `cid:${i.name.replace(/\.[^.]+$/, '')}`),
  });
  const dom = buildStudioDom(editor, prefs, codeChecks, {
    onClose: () => close(),
    onSync: () => void folderCtrl.syncFolder(true),
    onSave: () => void save(),
    onToggleSend: () => sendModal.setOpen(!!dom.sendBg.hidden),
    onCloseSend: () => sendModal.setOpen(false),
    onSendAddTyped: () => sendModal.addTyped(),
    onSendGo: () => void sendModal.send(),
    onCopyOutput: () => void editPipe.copyOutput(),
    onDownloadOutput: () => editPipe.downloadOutput(),
    onOpenAddMenu: (anchor) => treeCtrl.openAddMenu(anchor),
    onOpenFolder: () => void folderCtrl.openFolder(),
    onSetDrawerView: (view) => outlineCtrl.setDrawerView(view),
    onOpenBranches: (anchor) => void versionsCtrl.versions.branches.menu(anchor),
    onAddLibraryImages: (files) => void imgLib.addToLibrary(files),
    onPickXmlFile: (file) => {
      const d = xmlTarget || folderCtrl.getCurrent();
      xmlTarget = null;
      if (d) void dataCtrl.loadXmlFile(file, d);
    },
    onAddFiles: (files) => void folderCtrl.addFiles(files),
    onSetCodeMode: (mode) => code.setMode(mode),
    onToggleWrap: () => toggleWrap(),
    onAddMissing: () => {
      const d = folderCtrl.getCurrent();
      if (dataCtrl.getPane() === 'cidmap') imgLib.addMissingCidsToMap();
      else if (d) dataCtrl.addMissing(d);
    },
    onFormatInput: () => outlineCtrl.formatInput(),
    onSetView: (view) => clientsCtrl.setView(view),
    onRerenderAll: () => prefetcher.rerenderAll(folderCtrl.getCurrent()),
    onToggleDark: () => clientsCtrl.toggleDark(),
    onToggleRightCard: () => layoutCtrl.toggleRight(),
    onStepZoom: (dir) => zoomCtrl.stepZoom(dir),
    onResetZoom: () => zoomCtrl.resetZoom(),
    onCheckWorker: () => void workerCtrl.checkWorker(),
    onSetUpWorker: () => openEmulators('outlookWorker'),
    onToggleToolsFold: () => clientsCtrl.toggleToolsFold(),
    onToggleAllTools: () => editPipe.toggleAllTools(),
    onToggleTool: (id) => editPipe.toggleTool(id),
    onToggleCharsPanel: () => {
      charsOpen = !charsOpen;
      clientsCtrl.paintTools();
    },
    onToggleCharOpt: (id) => editPipe.toggleCharOpt(id),
    onToggleLeft: () => layoutCtrl.toggleLeft(),
    onToggleDrawer: () => layoutCtrl.toggleDrawer(),
    onStepCase: (dir) => dataCtrl.stepCase(dir),
    onRevealCase: () => dataCtrl.revealCase(),
    onToggleCaseData: () => {
      const d = folderCtrl.getCurrent();
      if (d) dataCtrl.toggleCaseData(d);
    },
    onToggleFindings: () => clientsCtrl.toggleFindings(),
    onToggleScrollSync: () => toggleScrollSync(),
    onToggleWidthRuler: () => toggleRuler(),
    onStageScrollForGrips: () => statusPainter.widthGrips.paint(),
  });

  /** Ctrl+S: tidied first where Settings asks for it (the email's own code only). */
  const save = () => {
    if (pref('studioFormatOnSave') && dataCtrl.getPane() === 'doc' && folderCtrl.getCurrent()) outlineCtrl.formatInput();
    return folderCtrl.save();
  };
  const toggleWrap = () => {
    prefs.wrap = !prefs.wrap;
    folderCtrl.persistPrefs();
    code.setWrap(prefs.wrap);
    statusPainter.paintCodeHead();
  };
  const toggleScrollSync = () => {
    prefs.scrollSync = !prefs.scrollSync;
    folderCtrl.persistPrefs();
    dom.scrollSyncBtn.setAttribute('aria-pressed', String(prefs.scrollSync));
    previewRen.renderPreview();
    if (prefs.scrollSync) previewSync.onCodeScroll();
  };
  const toggleRuler = () => {
    prefs.widthRuler = !prefs.widthRuler;
    folderCtrl.persistPrefs();
    statusPainter.paintRuler();
  };

  const say = (text: string, state: '' | 'ok' | 'error' = '') => {
    dom.msgText.textContent = text;
    dom.msgText.title = text;
    state ? (dom.msgText.dataset.state = state) : delete dom.msgText.dataset.state;
    clearTimeout(msgTimer);
    if (state !== 'error') msgTimer = window.setTimeout(() => (dom.msgText.textContent = ''), 4000);
  };
  const visibleSlot = () => (Array.from(dom.slotsHost.children) as HTMLElement[]).find((c) => !c.hidden) || null;
  const showSlot = (slot: HTMLElement | null) => {
    for (const child of Array.from(dom.slotsHost.children) as HTMLElement[]) child.hidden = child !== slot;
    zoomCtrl.fitVisible();
    eventsCtrl.syncInspector();
  };
  const paintAll = () => {
    place?.note();
    outlineCtrl.refreshOutlineSoon();
    outlineCtrl.resetSticky();
    previewSync.clearMatches();
    statusPainter.paintTop();
    statusPainter.paintCodeHead();
    clientsCtrl.paintTools();
    statusPainter.paintStatus();
    if (dataCtrl.dataOf(folderCtrl.getCurrent())) treeCtrl.refreshLabels();
    clientsCtrl.paintCenterBar();
    clientsCtrl.paintClients();
  };

  /* ================= controllers ================= */
  const editPipe = createEditPipeline({
    root: dom.root,
    copyBtn: dom.copyBtn,
    settings,
    isClosed: () => closed,
    getCode: () => code,
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
    getInspector: () => eventsCtrl.getInspector(),
    onDataEdit: (v) => dataCtrl.onDataEdit(v),
    clearMatches: () => previewSync.clearMatches(),
    followPins: () => pinsCtrl.followPins(),
    refreshSearchSoon: () => eventsCtrl.refreshSearchSoon(),
    refreshOutlineSoon: () => outlineCtrl.refreshOutlineSoon(),
    paintStickySoon: () => outlineCtrl.paintStickySoon(),
    persistUpload: (d) => folderCtrl.persistUpload(d),
    scheduleAutoSave: (d) => folderCtrl.scheduleAutoSave(d),
    persistSettings: () => folderCtrl.persistSettings(),
    refreshTree: () => treeCtrl.refreshTree(),
    paintTop: () => statusPainter.paintTop(),
    paintTools: () => clientsCtrl.paintTools(),
    paintAll,
    cancelPrefetch: () => prefetcher.cancelPrefetch(),
    inspectedView: () => dataCtrl.inspectedView(),
    taggedFor: (d, start) => dataCtrl.taggedFor(d, start),
    renderPreview: () => previewRen.renderPreview(),
    say,
  });

  const outlineCtrl = createOutlineController({
    dom,
    getSearchPanel: () => eventsCtrl.searchPanel,
    getVersions: () => versionsCtrl,
    getCode: () => code,
    prefs,
    getDocs: () => folderCtrl.getDocs(),
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
    hasFolder: () => !!folderCtrl.getFolder(),
    folderName: () => folderCtrl.folderName(),
    drawerOn: () => layoutCtrl.drawerOn(),
    isSplit: () => layoutCtrl.isSplit(),
    persistPrefs: () => folderCtrl.persistPrefs(),
    paintLayout: () => layoutCtrl.paintLayout(),
    jumpPreviewTo: (offset) => previewSync.jumpPreviewTo(offset),
    say,
  });

  const code = createCodePane({
    initialMode: prefs.mode,
    initialWrap: prefs.wrap,
    onChange: (value) => editPipe.onEdit(value),
    onSave: () => void save(),
    onFormat: () => outlineCtrl.formatInput(),
    onCursor: (offset) => dataCtrl.getPane() === 'doc' && outlineCtrl.outlinePanel.setCursor(offset),
    onScroll: () => {
      outlineCtrl.scrolled();
      previewSync.onCodeScroll();
    },
    onHover: (offset) => previewSync.onCodeHover(offset),
    onPinToggle: (line) => pinsCtrl.togglePinAt(line),
    onPinStep: (dir) => pinsCtrl.stepPins(dir),
    onSectionWrap: () => outlineCtrl.addSection(),
    onSectionStep: (dir) => outlineCtrl.stepSections(dir),
    onEditor: codeChecks.attach,
    onModeChange: (m) => {
      if (dataCtrl.getPane() === 'doc') {
        prefs.mode = m;
        folderCtrl.persistPrefs();
      }
      statusPainter.paintCodeHead();
      layoutCtrl.paintLayout();
    },
  });
  outlineCtrl.mountSticky(code);

  const pinsCtrl = createPinsController({
    code,
    outlineEl: outlineCtrl.outlinePanel.el,
    getDocs: () => folderCtrl.getDocs(),
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
    hasFolder: () => !!folderCtrl.getFolder(),
    scheduleFolderConfig: () => folderCtrl.scheduleFolderConfig(),
    selectDoc: (d) => folderCtrl.select(d),
    openDocPane: (d) => dataCtrl.openPane(d, 'doc'),
    say,
  });

  const imgLib = createImageLibraryController({
    editor,
    code,
    getFolder: () => folderCtrl.getFolder(),
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
    isClosed: () => closed,
    trackWrite: (p) => folderCtrl.trackWrite(p),
    openCidMap: () => dataCtrl.openCidMap(),
    onLibraryChanged: () => {
      dataCtrl.invalidatePreview();
      treeCtrl.refreshTree();
      statusPainter.paintCodeHead();
      statusPainter.paintStatus();
      previewRen.renderPreview();
    },
    onCidMapErrorChanged: () => {
      treeCtrl.refreshTree();
      statusPainter.paintCodeHead();
    },
    say,
  });

  const dataCtrl = createDataController({
    prefs,
    settings,
    getCode: () => code,
    getCurrent: () => folderCtrl.getCurrent(),
    getFolder: () => folderCtrl.getFolder(),
    getFolderEntries: () => folderCtrl.getFolderEntries(),
    getRuns: () => editPipe.runs,
    getInspector: () => eventsCtrl.getInspector(),
    getImgLib: () => imgLib,
    getTreePaths: () => treeCtrl.treeModel,
    getNewGroups: () => treeCtrl.newGroups,
    isClosed: () => closed,
    drawerOn: () => layoutCtrl.drawerOn(),
    isSplit: () => layoutCtrl.isSplit(),
    output: editPipe.output,
    toolsKey: editPipe.toolsKey,
    trackWrite: (p) => folderCtrl.trackWrite(p),
    persistPrefs: () => folderCtrl.persistPrefs(),
    persistData: (d, o) => folderCtrl.persistData(d, o),
    selectDoc: (d) => folderCtrl.select(d),
    showCaseView: (on) => testData.show(on),
    paintCaseView: () => testData.paint(),
    scheduleAutoSaveCases: (d) => caseExp.scheduleAutoSaveCases(d),
    revealCasePath: (d, active) => treeCtrl.revealCasePath(d, active),
    refreshTree: () => treeCtrl.refreshTree(),
    syncTreeActive: () => treeCtrl.syncTreeActive(),
    paintTop: () => statusPainter.paintTop(),
    paintCodeHead: () => statusPainter.paintCodeHead(),
    paintStatus: () => statusPainter.paintStatus(),
    paintLayout: () => layoutCtrl.paintLayout(),
    renderPreview: () => previewRen.renderPreview(),
    say,
  });

  const folderCtrl = createFolderController({
    opts,
    settings,
    prefs,
    syncBtn: dom.syncBtn,
    banner: dom.banner,
    runs: editPipe.runs,
    cache,
    getCode: () => code,
    getAllData: () => dataCtrl.allData,
    getParsedBy: () => dataCtrl.parsedBy,
    getPinsBy: () => pinsCtrl.pinsBy,
    getPane: () => dataCtrl.getPane(),
    setPane: (p) => dataCtrl.setPane(p),
    getPendingDataEdit: () => dataCtrl.getPendingDataEdit(),
    getCasesTimers: () => caseExp.casesTimers,
    getImgLib: () => imgLib,
    isClosed: () => closed,
    dataOf: dataCtrl.dataOf,
    ensureDataDir: dataCtrl.ensureDataDir,
    paneName: dataCtrl.paneName,
    openPane: dataCtrl.openPane,
    openCidMap: dataCtrl.openCidMap,
    commitDataEdit: dataCtrl.commitDataEdit,
    dataChanged: dataCtrl.dataChanged,
    showCaseView: (on) => testData.show(on),
    scheduleAutoSaveCases: (d) => caseExp.scheduleAutoSaveCases(d),
    closeFindings: () => clientsCtrl.closeFindings(),
    refreshTree: () => treeCtrl.refreshTree(),
    paintTop: () => statusPainter.paintTop(),
    paintLayout: () => layoutCtrl.paintLayout(),
    paintTools: () => clientsCtrl.paintTools(),
    paintClients: () => clientsCtrl.paintClients(),
    paintCenterBar: () => clientsCtrl.paintCenterBar(),
    paintZoom: () => zoomCtrl.paintZoom(),
    paintAll,
    paintEmpty: () => previewRen.paintEmpty(),
    renderPreview: () => previewRen.renderPreview(),
    process: editPipe.process,
    say,
    onDisk: () => versionsCtrl.onDisk(),
  });

  const versionsCtrl = createStudioVersions({
    getFolder: folderCtrl.getFolder,
    getPendingFolder: folderCtrl.getPendingFolder,
    folderName: folderCtrl.folderName,
    getDocs: folderCtrl.getDocs,
    getCurrent: folderCtrl.getCurrent,
    dataOf: dataCtrl.dataOf,
    ensureDataDir: dataCtrl.ensureDataDir,
    previewAssets: imgLib.previewAssets,
    flushSaves: folderCtrl.flushSaves,
    rereadFolder: folderCtrl.rereadFolder,
    openFolder: folderCtrl.openFolder,
    reconnect: folderCtrl.reconnect,
    openPane: dataCtrl.openPane,
    openCidMap: dataCtrl.openCidMap,
    viewShown: (view) => layoutCtrl.drawerOn() && prefs.drawerView === view,
    paint: (changes, branch) => statusPainter.paintVersions(changes, branch),
  });

  const caseExp = createCaseExport({
    settings,
    getDocs: () => folderCtrl.getDocs(),
    getFolder: () => folderCtrl.getFolder(),
    folderName: () => folderCtrl.folderName(),
    isClosed: () => closed,
    fromAddr: () => sendModal.fromAddr(),
    setOf: dataCtrl.setOf,
    dataOf: dataCtrl.dataOf,
    allData: dataCtrl.allData,
    ensureRead: folderCtrl.ensureRead,
    outputFor: (d) => prefetcher.outputFor(d),
    payloadOf: imgLib.payloadOf,
    ensureDataDir: dataCtrl.ensureDataDir,
    trackWrite: folderCtrl.trackWrite,
    persistData: folderCtrl.persistData,
    refreshTree: () => treeCtrl.refreshTree(),
    say,
  });

  const testData = createTestDataView({
    dom,
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
    dataOf: dataCtrl.dataOf,
    setOf: dataCtrl.setOf,
    parsedOf: dataCtrl.parsedOf,
    output: editPipe.output,
    editData: dataCtrl.editData,
    attachXml: dataCtrl.attachXml,
    removeData: dataCtrl.removeData,
    pickCase: dataCtrl.pickCase,
    setDataOn: dataCtrl.setDataOn,
    openPane: dataCtrl.openPane,
    exportCaseEml: caseExp.exportCaseEml,
    exportAllEml: caseExp.exportAllEml,
  });

  const treeCtrl = createTreeController({
    dom,
    allData: dataCtrl.allData,
    getDocs: () => folderCtrl.getDocs(),
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
    getFolder: () => folderCtrl.getFolder(),
    getPendingFolder: () => folderCtrl.getPendingFolder(),
    folderName: () => folderCtrl.folderName(),
    isRestoring: () => folderCtrl.isRestoring(),
    getImgLib: () => imgLib,
    setRevealImages: (v) => (imgLib.revealImages = v),
    dataOf: dataCtrl.dataOf,
    setOf: dataCtrl.setOf,
    parsedOf: dataCtrl.parsedOf,
    missingFor: dataCtrl.missingFor,
    guessesIn: dataCtrl.guessesIn,
    caseShown: dataCtrl.caseShown,
    previewError: () => dataCtrl.preview().error,
    paneName: dataCtrl.paneName,
    ensureDataDir: dataCtrl.ensureDataDir,
    openPane: dataCtrl.openPane,
    openCidMap: dataCtrl.openCidMap,
    pickCase: dataCtrl.pickCase,
    showCaseData: dataCtrl.showCaseData,
    pickXml: (d) => {
      xmlTarget = d;
      dom.xmlInput.click();
    },
    pasteXml: dataCtrl.pasteXml,
    setDataOn: dataCtrl.setDataOn,
    removeData: dataCtrl.removeData,
    addMissingNow: dataCtrl.addMissingNow,
    addMissingCidsToMap: imgLib.addMissingCidsToMap,
    clearLibrary: imgLib.clearLibrary,
    promptMapCidToImage: imgLib.promptMapCidToImage,
    unmapCidKey: imgLib.unmapCidKey,
    dropImage: imgLib.dropImage,
    removeUpload: folderCtrl.removeUpload,
    removeFolderEmail: folderCtrl.removeFolderEmail,
    rerenderAll: (d) => prefetcher.rerenderAll(d),
    saveCasesForDoc: caseExp.saveCasesForDoc,
    setAutoSaveCasesForDoc: caseExp.setAutoSaveCasesForDoc,
    exportAllEml: caseExp.exportAllEml,
    exportCaseEml: caseExp.exportCaseEml,
    newFile: folderCtrl.newFile,
    openFolder: folderCtrl.openFolder,
    reconnect: folderCtrl.reconnect,
    closeFolder: folderCtrl.closeFolder,
    paintDrawerTitle: outlineCtrl.paintDrawerTitle,
    say,
  });

  const layoutCtrl = createLayoutController({
    dom,
    code,
    prefs,
    persistPrefs: () => folderCtrl.persistPrefs(),
    fitVisible: () => zoomCtrl.fitVisible(),
  });

  const outHash = () => dataCtrl.preview().hash;
  const keyFor = (clientId: string) => {
    const current = folderCtrl.getCurrent();
    if (!current) return '';
    const hash = clientId === settings.current && dataCtrl.inspectedView() ? dataCtrl.inspectedPreview(false)?.hash ?? outHash() : outHash();
    return renderCacheKey(dataCtrl.viewId(current), hash, clientId, settings.dark);
  };

  const clientsCtrl = createClientsController({
    dom,
    settings,
    prefs,
    getCharsOpen: () => charsOpen,
    getCurrent: () => folderCtrl.getCurrent(),
    getRun: editPipe.run,
    keyFor,
    realSummaryFor: (id) => previewRen.realState(id)?.summary,
    summaries,
    findingsBy,
    persistSettings: () => folderCtrl.persistSettings(),
    persistPrefs: () => folderCtrl.persistPrefs(),
    paintStatus: () => statusPainter.paintStatus(),
    renderPreview: () => previewRen.renderPreview(),
    openEmulators,
  });
  const offEmulators = onEmulators(clientsCtrl.followEmulators);

  const statusPainter = createStatusPainter({
    dom,
    settings,
    prefs,
    getCode: () => code,
    getCurrent: () => folderCtrl.getCurrent(),
    getFolder: () => folderCtrl.getFolder(),
    folderName: () => folderCtrl.folderName(),
    getSavingNow: () => folderCtrl.getSavingNow(),
    getPane: () => dataCtrl.getPane(),
    getPendingDataEdit: () => dataCtrl.getPendingDataEdit(),
    getImgLib: () => imgLib,
    getRun: editPipe.run,
    dataOf: dataCtrl.dataOf,
    setOf: dataCtrl.setOf,
    parsedOf: dataCtrl.parsedOf,
    missingFor: dataCtrl.missingFor,
    paneName: dataCtrl.paneName,
    caseShown: dataCtrl.caseShown,
    previewError: () => dataCtrl.preview().error,
    shownIds: clientsCtrl.shownIds,
    currentSummary: clientsCtrl.currentSummary,
    openPane: dataCtrl.openPane,
    visibleSlot,
    clearMatches: () => previewSync.clearMatches(),
    fitVisible: () => zoomCtrl.fitVisible(),
  });

  const workerCtrl = createWorkerStatus({
    workerLine: dom.workerLine,
    getWorker: dom.getWorker,
    settings,
    shownIds: clientsCtrl.shownIds,
    isClosed: () => closed,
    onOnlineAgain: () => previewRen.renderPreview(),
  });

  const zoomCtrl = createZoomController({
    dom,
    settings,
    prefs,
    getCurrent: () => folderCtrl.getCurrent(),
    overWidth: statusPainter.overWidth,
    persistPrefs: () => folderCtrl.persistPrefs(),
    paintWidthGrips: () => statusPainter.widthGrips.paint(),
  });

  const previewRen = createPreviewRenderer({
    stage: dom.stage,
    slotsHost: dom.slotsHost,
    empty: dom.empty,
    fileInput: dom.fileInput,
    code,
    settings,
    cache,
    summaries,
    findingsBy,
    latest,
    reals,
    slotIndex: dataCtrl.slotIndex,
    editedSlots: dataCtrl.editedSlots,
    inspectDrawOpts: dataCtrl.INSPECT_DRAW,
    isClosed: () => closed,
    getDocs: () => folderCtrl.getDocs(),
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
    getPendingFolder: () => folderCtrl.getPendingFolder(),
    getRun: editPipe.run,
    getInspector: () => eventsCtrl.getInspector(),
    getOlStatus: () => workerCtrl.getStatus(),
    checkWorker: workerCtrl.checkWorker,
    markWorkerOffline: () => workerCtrl.markOffline(),
    openEmulators,
    viewId: dataCtrl.viewId,
    outHash,
    keyFor,
    previewHtml: dataCtrl.previewHtml,
    previewAssets: imgLib.previewAssets,
    payloadOf: imgLib.payloadOf,
    inspectedView: dataCtrl.inspectedView,
    inspectedPreview: dataCtrl.inspectedPreview,
    shownIds: clientsCtrl.shownIds,
    oneScale: zoomCtrl.oneScale,
    fitSlot: zoomCtrl.fitSlot,
    showSlot,
    visibleSlot,
    syncInspector: () => eventsCtrl.syncInspector(),
    openDocPane: (d) => dataCtrl.openPane(d, 'doc'),
    pickClient: clientsCtrl.pickClient,
    setView: clientsCtrl.setView,
    paintCenterBar: clientsCtrl.paintCenterBar,
    paintClients: clientsCtrl.paintClients,
    autoDraft: dataCtrl.autoDraft,
    dataChanged: dataCtrl.dataChanged,
    takeFresh: (fid, cid) => prefetcher.takeFresh(fid, cid),
    cancelPrefetch: () => prefetcher.cancelPrefetch(),
    schedulePrefetch: () => prefetcher.schedulePrefetch(),
    reconnect: folderCtrl.reconnect,
    openFolder: folderCtrl.openFolder,
    newFile: folderCtrl.newFile,
    addFiles: folderCtrl.addFiles,
    say,
  });

  const prefetcher = createPrefetcher({
    settings,
    isClosed: () => closed,
    getDocs: () => folderCtrl.getDocs(),
    getCurrent: () => folderCtrl.getCurrent(),
    getOlStatus: () => workerCtrl.getStatus(),
    selectDoc: folderCtrl.select,
    readDoc: folderCtrl.readDoc,
    toolsKey: editPipe.toolsKey,
    runs: editPipe.runs,
    dataOf: dataCtrl.dataOf,
    setOf: dataCtrl.setOf,
    caseShown: dataCtrl.caseShown,
    shownIds: clientsCtrl.shownIds,
    realKey: previewRen.realKey,
    reals,
    realBusy: previewRen.realBusy,
    realSums: previewRen.realSums,
    findingsBy,
    oneSlot: previewRen.oneSlot,
    payloadOf: imgLib.payloadOf,
    renderPreview: previewRen.renderPreview,
    say,
  });

  const sendModal = createSendModal({
    dom,
    isClosed: () => closed,
    getCurrent: () => folderCtrl.getCurrent(),
    hasRun: () => !!editPipe.run(),
    previewHtml: dataCtrl.previewHtml,
    payloadOf: imgLib.payloadOf,
    say,
  });

  const previewSync = createPreviewSync({
    stage: dom.stage,
    code,
    prefs,
    getPane: () => dataCtrl.getPane(),
    getCurrent: () => folderCtrl.getCurrent(),
    visibleSlot,
    slotIndex: dataCtrl.slotIndex,
  });

  const eventsCtrl = createEventsController({
    dom,
    prefs,
    settings,
    runs: editPipe.runs,
    cache,
    getCode: () => code,
    getDocs: () => folderCtrl.getDocs(),
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
    getSlotIndex: () => dataCtrl.slotIndex,
    getEditedSlots: () => dataCtrl.editedSlots,
    getInspectSandbox: () => dataCtrl.INSPECT_DRAW.inspect.sandbox,
    getConflicts: () => folderCtrl.getConflicts(),
    getSavingNow: () => folderCtrl.getSavingNow(),
    hasDirtyOrPending: folderCtrl.hasDirtyOrPending,
    drawerOn: layoutCtrl.drawerOn,
    isSplit: layoutCtrl.isSplit,
    isSendOpen: sendModal.isOpen,
    closeSend: () => sendModal.setOpen(false),
    closeFindings: clientsCtrl.closeFindings,
    visibleSlot,
    measurePicked: previewRen.measurePicked,
    setMeasurePick: previewRen.setMeasurePick,
    repaintMeasure: previewRen.repaintMeasure,
    ensureRead: folderCtrl.ensureRead,
    selectDoc: folderCtrl.select,
    openPane: dataCtrl.openPane,
    scheduleAutoSave: folderCtrl.scheduleAutoSave,
    persistUpload: folderCtrl.persistUpload,
    persistPrefs: folderCtrl.persistPrefs,
    save,
    flushSaves: folderCtrl.flushSaves,
    addFiles: folderCtrl.addFiles,
    addToLibrary: imgLib.addToLibrary,
    loadXmlFile: dataCtrl.loadXmlFile,
    attachXml: dataCtrl.attachXml,
    exportBatch: caseExp.exportBatch,
    pickClient: clientsCtrl.pickClient,
    setView: clientsCtrl.setView,
    addSection: outlineCtrl.addSection,
    stepSections: outlineCtrl.stepSections,
    paintDrawerView: outlineCtrl.paintDrawerView,
    paintLayout: layoutCtrl.paintLayout,
    fitVisible: zoomCtrl.fitVisible,
    refreshTree: treeCtrl.refreshTree,
    renderPreview: previewRen.renderPreview,
    say,
  });

  /* ================= DOM mount, lifecycle & startup ================= */
  dom.drawer.append(
    dom.drawerHead,
    dom.reconnectSlot,
    dom.treeMount,
    outlineCtrl.outlinePanel.el,
    eventsCtrl.searchPanel.el,
    versionsCtrl.changesEl,
    versionsCtrl.graphEl,
    dom.drawerFoot,
    dom.fileInput,
    dom.xmlInput,
    dom.imageInput,
    dom.imageDirInput,
  );
  dom.codeBody.append(code.el);
  dom.center.append(dom.stage, statusPainter.widthGrips.el, dom.findingsPop, dom.banner, dom.right);
  dom.root.append(dom.top, dom.body, dom.statusBar.el, dom.sendBg);
  document.body.appendChild(dom.root);
  eventsCtrl.mountInspector();

  const close = () => {
    if (closed) return;
    const conflicts = folderCtrl.getConflicts();
    if (conflicts.length && !window.confirm(`${plural(conflicts.length, 'file')} ${conflicts.length === 1 ? 'has' : 'have'} an unresolved conflict (${conflicts.map((d) => d.name).slice(0, 3).join(', ')}). Close anyway?`)) return;
    if (folderCtrl.hasDirtyOrPending()) void folderCtrl.flushSaves();
    closed = true;
    clearTimeout(msgTimer);
    editPipe.dispose();
    offEmulators();
    place?.off();
    eventsCtrl.dispose();
    previewSync.dispose();
    pinsCtrl.dispose();
    outlineCtrl.dispose();
    dataCtrl.dispose();
    folderCtrl.dispose();
    dom.statusBar.closeMenu();
    caseExp.dispose();
    testData.dispose();
    versionsCtrl.dispose();
    treeCtrl.dispose();
    workerCtrl.dispose();
    prefetcher.dispose();
    zoomCtrl.dispose();
    previewRen.dispose();
    reals.forEach((r) => URL.revokeObjectURL(r.render.url));
    imgLib.dispose();
    cache.clear();
    code.dispose();
    codeChecks.dispose();
    dom.root.remove();
    onClose();
  };

  /** Opens a file by id, at a line; waits for the folder still being read when Studio has just opened. */
  const openDoc = async (id: string, line = 0): Promise<boolean> => {
    const until = Date.now() + 8000;
    let d = folderCtrl.getDocs().find((x) => x.id === id);
    while (!d && !closed && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 80));
      d = folderCtrl.getDocs().find((x) => x.id === id);
    }
    if (!d || closed) return false;
    folderCtrl.select(d);
    if (dataCtrl.getPane() !== 'doc') dataCtrl.openPane(d, 'doc');
    if (line) {
      await folderCtrl.ensureRead([d]);
      if (code.getMode() === 'output') code.setMode('input');
      if (!prefs.left) layoutCtrl.toggleLeft();
      const at = code.offsetOfLine(line);
      code.selectOffsets(at, at);
      code.revealOffset(at, at + code.lineText(line).length);
    }
    code.focus();
    return true;
  };
  place = provideStudioPlace({
    dom,
    prefs,
    settings,
    code,
    folder: folderCtrl,
    data: dataCtrl,
    clients: clientsCtrl,
    layout: layoutCtrl,
    outline: outlineCtrl,
    pins: pinsCtrl,
    zoom: zoomCtrl,
    edit: editPipe,
    cases: caseExp,
    send: sendModal,
    prefetch: prefetcher,
    worker: workerCtrl,
    events: eventsCtrl,
    images: imgLib,
    versions: versionsCtrl,
    toggleWrap,
    showProblems() {
      if (!prefs.left) layoutCtrl.toggleLeft();
      codeChecks.showProblems();
    },
    toggleScrollSync,
    toggleRuler,
    save,
    openDoc,
    close,
  });

  outlineCtrl.paintDrawerView();
  layoutCtrl.paintLayout();
  workerCtrl.paintWorker();
  paintAll();
  previewRen.renderPreview();
  if (workerCtrl.wants('worker')) void workerCtrl.checkWorker();

  loadAddedImages().then((list) => {
    if (closed || !list.length) return;
    imgLib.setLoadedAdded(list);
    if (!folderCtrl.getFolder()) imgLib.libChanged();
  });
  void folderCtrl.bootstrap();

  return {
    close,
    addFiles: folderCtrl.addFiles,
    output: editPipe.output,
    previewHtml: dataCtrl.previewHtml,
    loadData: async (file: File) => {
      const current = folderCtrl.getCurrent();
      if (current) await dataCtrl.loadXmlFile(file, current);
    },
    pasteData: (text: string) => {
      const current = folderCtrl.getCurrent();
      if (current) dataCtrl.attachXml(current, text.trim(), xmlNameFor(text));
    },
    treePaths: () => treeCtrl.treeModel.paths.slice(),
    openPath: (path: string) => treeCtrl.openPath(path),
    openDoc,
    activePath: () => treeCtrl.activePath,
    pane: () => dataCtrl.getPane(),
    setMode: (m) => code.setMode(m),
    addImages: (files) => imgLib.addToLibrary(files),
    message: () => imgLib.payloadOf(dataCtrl.previewHtml()),
    connectFolder: (handle) => folderCtrl.connect(handle),
    createEmail: folderCtrl.createEmail,
    setCode: (text) => {
      code.setInputValue(text);
      editPipe.onEdit(text);
    },
    saveCasesToDisk: () => {
      const current = folderCtrl.getCurrent();
      return current ? caseExp.saveCasesForDoc(current) : Promise.resolve(0);
    },
    setCidMap: (map) => imgLib.applyCidMapObject(map),
    setAutoSaveCases: (on) => {
      const current = folderCtrl.getCurrent();
      return current ? caseExp.setAutoSaveCasesForDoc(current, on) : Promise.resolve();
    },
    flushSaves: folderCtrl.flushSaves,
  };
}

/** The command (`cmdStudio`, options `{ mode }`) and its event, for the address bar. */
export default function loadStudio(editor: Editor) {
  let page: Studio | null = null;
  editor.Commands.add(cmdStudio, {
    run(_ed: Editor, _sender: unknown, opts: StudioOptions = {}) {
      if (page) {
        opts.mode && page.setMode(opts.mode);
        return page;
      }
      page = openStudio(editor, { mode: opts.mode }, () => {
        page = null;
        editor.stopCommand(cmdStudio);
        editor.trigger(evStudio, false);
      });
      editor.trigger(evStudio, true);
      return page;
    },
    stop() {
      page?.close();
    },
  });
}
