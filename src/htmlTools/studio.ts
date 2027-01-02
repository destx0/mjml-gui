/**
 * Studio (/studio): full-screen workspace for any email HTML (and Velocity .vm),
 * outside the .mah editor. Also handles /check and /minify routes.
 *
 * Composition root orchestrating modular controllers under `./studio/*`.
 */
import type { Editor } from 'grapesjs';
import { DEFAULT_VARIANT } from '../clientPreview/clients';
import { Findings } from '../clientPreview/draw';
import { onPicturesOff, picturesOff, setPicturesOff } from '../clientPreview/pictures';
import { RealRender } from '../clientPreview/realOutlook';
import { ensureClientPreviewStyles } from '../clientPreview/ui';
import { onEmulators, shownId } from '../clientPreview/emulators';
import { cmdSettings, cmdStudio, evStudio } from '../core/contracts';
import { pref } from '../settings/preferences';
import { plural } from '../core/dom';
import { pickFiles } from '../core/pickFiles';
import { mountFootArt } from '../ui/footArt';
import { mountComponent } from '../ui/kit';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import { EXAMPLE_DATA, EXAMPLE_EMAIL, EXAMPLE_NAME } from './example';
import { createCodePane } from '../codeEditor/codePane';
import { loadAddedImages } from './imageLibrary';
import { SessionRenderCache, SummaryInfo, renderCacheKey } from './renderCache';
import { loadSettings } from './store';
import { ensureStudioCss } from './studioCss';
import { createCaseExport } from './studio/caseExport';
import { createStudioReview } from './studio/review';
import { createTestDataView } from './studio/testDataView';
import { createClientsController } from './studio/clientsController';
import { createCodeChecks } from './studio/codeChecks';
import { createDataController } from './studio/dataController';
import { createEditPipeline } from './studio/editPipeline';
import { createEventsController } from './studio/eventsController';
import { createFolderController } from './studio/folderController';
import { createImageLibraryController } from './studio/imageLibraryController';
import { createStudioInstanceBridge } from './studio/instanceBridge';
import { createStudioIncludes } from './studio/includes';
import { createLayoutController } from './studio/layoutController';
import { createOutlineController } from './studio/outlineController';
import { createPinsController } from './studio/pinsController';
import { createPrefetcher } from './studio/prefetch';
import { createPreviewRenderer } from './studio/previewRenderer';
import { createPreviewSync } from './studio/previewSync';
import { provideStudioPlace } from './studio/paletteCommands';
import { StudioSend } from './studio/send.svelte';
import { createStatusPainter } from './studio/statusPainter';
import { StudioUi } from './studio/ui.svelte';
import StudioPage from './studio/view/StudioPage.svelte';
import { createTreeController } from './studio/treeController';
import { DEFAULT_XML, Doc, LOW_POWER, Studio, StudioOptions, VARIANTS, loadPrefs, variantOf, xmlNameFor, type DrawerView } from './studio/types';
import { createStudioVersions } from './studio/versionsController';
import { createWorkerStatus } from './studio/workerStatus';
import { createXray } from './studio/xray/overlay';
import { createZoomController } from './studio/zoomController';

export { cmdStudio, evStudio };
export type { Studio, StudioOptions };

export function openStudio(editor: Editor, opts: StudioOptions = {}, onClose: () => void = () => undefined): Studio {
  ensureClientPreviewStyles();
  ensureStudioCss();
  const offArt = mountFootArt();

  const savedSettings = loadSettings(DEFAULT_VARIANT);
  if (!variantOf(savedSettings.current)) savedSettings.current = DEFAULT_VARIANT;
  savedSettings.current = shownId(VARIANTS, savedSettings.current);
  const savedPrefs = loadPrefs();
  if (opts.mode) savedPrefs.mode = opts.mode;

  let closed = false;
  let msgTimer = 0;
  let place = null as ReturnType<typeof provideStudioPlace> | null;

  const cache = new SessionRenderCache({ maxEmulatedSlots: LOW_POWER ? 8 : 24 });
  const summaries = new Map<string, SummaryInfo>();
  const findingsBy = new Map<string, Findings>();
  const latest = new Map<string, string>();
  const reals = new Map<string, { hash: string; render: RealRender; slot: HTMLElement }>();

  const openEmulators = (setting?: string) => void editor.runCommand(cmdSettings, { section: 'emulators', setting });
  const includes = createStudioIncludes({
    getDocs: () => folderCtrl.getDocs(),
    ensureRead: (docs) => folderCtrl.ensureRead(docs),
    changed: () => {
      dataCtrl.invalidatePreview();
      previewRen.renderPreview();
    },
    isClosed: () => closed,
  });
  const codeChecks = createCodeChecks({
    includes: (src) => includes.problems(folderCtrl.getCurrent(), src),
    editor,
    getCode: () => code,
    variables: () => dataCtrl.variableNames(),
    images: () => imgLib.lib.images.map((i) => `cid:${i.name.replace(/\.[^.]+$/, '')}`),
    say: (message, level) => say(message, level),
  });
  const links = appHeaderLinks(editor, () => close());
  const withDoc = (run: (d: Doc) => unknown) => () => {
    const d = folderCtrl.getCurrent();
    if (d) run(d);
  };
  const addFiles = () => pickFiles({ accept: '.html,.htm,.vm,text/html', multiple: true }, (files) => void folderCtrl.addFiles(files));
  const ui = new StudioUi(savedPrefs, savedSettings, {
    close: () => close(),
    home: links.onHome,
    appMenu: links.onMenu,
    sync: () => void folderCtrl.syncFolder(true),
    save: () => void save(),
    send: () => send.open(),
    copyOutput: () => void editPipe.copyOutput(),
    downloadOutput: () => editPipe.downloadOutput(),
    shareReview: () => void review.share(),
    addMenu: (anchor) => treeCtrl.openAddMenu(anchor),
    addFiles,
    newFile: () => void folderCtrl.newFile(),
    example: async () => {
      await folderCtrl.addFiles([new File([EXAMPLE_EMAIL], EXAMPLE_NAME, { type: 'text/html' })]);
      const d = folderCtrl.getCurrent();
      if (d?.name === EXAMPLE_NAME && !dataCtrl.dataOf(d)) dataCtrl.attachXml(d, EXAMPLE_DATA, DEFAULT_XML);
    },
    openFolder: () => void folderCtrl.openFolder(),
    closeFolder: () => void folderCtrl.closeFolder(),
    reconnect: () => void folderCtrl.reconnect(),
    branches: (anchor) => void versionsCtrl.versions.branches.menu(anchor),
    saveVersion: () => void versionsCtrl.versions.actions.saveVersion(),
    showFile: (path) => versionsCtrl.showFile(path),
    drawerView: (view) => outlineCtrl.setDrawerView(view),
    codeMode: (mode) => code.setMode(mode),
    toggleWrap: () => toggleWrap(),
    addMissing: () => {
      if (dataCtrl.getPane() === 'cidmap') imgLib.addMissingCidsToMap();
      else withDoc((d) => dataCtrl.addMissing(d))();
    },
    format: () => outlineCtrl.formatInput(),
    backToEmail: withDoc((d) => dataCtrl.openPane(d, 'doc')),
    view: (view) => clientsCtrl.setView(view),
    rerender: () => prefetcher.rerenderAll(folderCtrl.getCurrent()),
    toggleDark: () => clientsCtrl.toggleDark(),
    toggleImages: () => setPicturesOff(!picturesOff()),
    client: (id) => (settings.view === 'one' ? clientsCtrl.pickClient(id) : clientsCtrl.toggleShown(id)),
    emulatorSettings: (setting) => openEmulators(setting),
    checkWorker: () => void workerCtrl.checkWorker(),
    toggleRight: () => layoutCtrl.toggleRight(),
    toggleClientsPlace: () => layoutCtrl.toggleClientsPlace(),
    toggleLeft: () => layoutCtrl.toggleLeft(),
    toggleDrawer: () => layoutCtrl.toggleDrawer(),
    resize: (what, from, dx) => layoutCtrl.resize(what, from, dx),
    resized: (what, reset) => layoutCtrl.resized(what, reset),
    zoom: (dir) => zoomCtrl.stepZoom(dir),
    resetZoom: () => zoomCtrl.resetZoom(),
    resetWidth: () => statusPainter.resetWidth(),
    toolsFold: () => clientsCtrl.toggleFold('toolsOpen'),
    tool: (id) => editPipe.toggleTool(id),
    allTools: () => editPipe.toggleAllTools(),
    char: (id) => editPipe.toggleCharOpt(id),
    stepCase: (dir) => dataCtrl.stepCase(dir),
    revealCase: () => dataCtrl.revealCase(),
    caseData: withDoc((d) => dataCtrl.toggleCaseData(d)),
    findings: () => {
      layoutCtrl.showPreview();
      clientsCtrl.toggleFindings();
    },
    scrollSync: () => toggleScrollSync(),
    widthRuler: () => toggleRuler(),
    xray: () => xray.toggle(),
    xrayFold: () => clientsCtrl.toggleFold('xrayOpen'),
    xrayLayer: (layer) => xray.toggleLayer(layer),
  });
  // Until the last folder has been looked at: an outline, never the empty screen first.
  ui.opening = true;
  const { prefs, settings } = ui;
  const send = new StudioSend({
    ui,
    isClosed: () => closed,
    getCurrent: () => folderCtrl.getCurrent(),
    previewHtml: () => dataCtrl.previewHtml(),
    payloadOf: (html) => imgLib.payloadOf(html),
    say: (text, state) => say(text, state),
  });
  // The page first: what the controllers draw into is there from the start.
  const page = mountComponent(StudioPage, { ui, send });
  const { slots } = ui.els;

  /** Ctrl+S: tidied first where Settings asks for it (the email's own code only). */
  const save = () => {
    if (pref('studioFormatOnSave') && dataCtrl.getPane() === 'doc' && folderCtrl.getCurrent()) outlineCtrl.formatInput();
    return folderCtrl.save();
  };
  const toggleWrap = () => {
    prefs.wrap = !prefs.wrap;
    folderCtrl.persistPrefs();
    code.setWrap(prefs.wrap);
  };
  const toggleScrollSync = () => {
    ui.flipSync();
    folderCtrl.persistPrefs();
    previewRen.renderPreview();
    if (ui.scrollsTogether) previewSync.onCodeScroll();
  };
  const toggleRuler = () => {
    prefs.widthRuler = !prefs.widthRuler;
    folderCtrl.persistPrefs();
    statusPainter.paintRuler();
  };

  const say = (text: string, state: '' | 'ok' | 'error' = '') => {
    ui.message = { text, state };
    clearTimeout(msgTimer);
    if (state !== 'error') msgTimer = window.setTimeout(() => (ui.message = { text: '', state: '' }), 4000);
  };
  const visibleSlot = () => (Array.from(slots.children) as HTMLElement[]).find((c) => !c.hidden) || null;
  const showSlot = (slot: HTMLElement | null) => {
    for (const child of Array.from(slots.children) as HTMLElement[]) child.hidden = child !== slot;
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
    statusPainter.paintStatus();
    if (dataCtrl.dataOf(folderCtrl.getCurrent())) treeCtrl.refreshLabels();
    clientsCtrl.paintClients();
  };

  /* ================= controllers ================= */
  const editPipe = createEditPipeline({
    ui,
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
    paintAll,
    cancelPrefetch: () => prefetcher.cancelPrefetch(),
    inspectedView: () => dataCtrl.inspectedView(),
    taggedFor: (d, start) => dataCtrl.taggedFor(d, start),
    renderPreview: () => previewRen.renderPreview(),
    say,
  });

  const outlineCtrl = createOutlineController({
    ui,
    getSearchPanel: () => eventsCtrl.searchPanel,
    getVersions: () => versionsCtrl,
    getCode: () => code,
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
    persistPrefs: () => folderCtrl.persistPrefs(),
    paintLayout: () => layoutCtrl.paintLayout(),
    jumpPreviewTo: (offset) => previewSync.jumpPreviewTo(offset),
    say,
  });

  const code = createCodePane({
    initialMode: prefs.mode,
    initialWrap: prefs.wrap,
    onChange: (value) => {
      editPipe.onEdit(value);
      versionsCtrl.marks.soon();
    },
    changes: () => versionsCtrl.marks,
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
      ui.mode = m;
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
    shown: () => versionsCtrl.fileShown(),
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
    includes,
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
    ui,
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
    paintClients: () => clientsCtrl.paintClients(),
    paintStatus: () => statusPainter.paintStatus(),
    paintZoom: () => zoomCtrl.paintZoom(),
    paintAll,
    paintEmpty: () => previewRen.paintEmpty(),
    renderPreview: () => previewRen.renderPreview(),
    process: editPipe.process,
    say,
    onDisk: () => versionsCtrl.onDisk(),
  });

  const showDrawer = (view: DrawerView) => {
    if (!layoutCtrl.drawerOn()) layoutCtrl.toggleDrawer();
    if (prefs.drawerView !== view) outlineCtrl.setDrawerView(view);
  };
  const versionsCtrl = createStudioVersions({
    getFolder: folderCtrl.getFolder,
    getPendingFolder: folderCtrl.getPendingFolder,
    folderName: folderCtrl.folderName,
    getDocs: folderCtrl.getDocs,
    getCurrent: folderCtrl.getCurrent,
    getPane: () => dataCtrl.getPane(),
    getCode: () => code,
    dataOf: dataCtrl.dataOf,
    ensureDataDir: dataCtrl.ensureDataDir,
    previewAssets: imgLib.previewAssets,
    filesFor: includes.filesFor,
    flushSaves: folderCtrl.flushSaves,
    rereadFolder: folderCtrl.rereadFolder,
    openFolder: folderCtrl.openFolder,
    reconnect: folderCtrl.reconnect,
    openPane: dataCtrl.openPane,
    openCidMap: dataCtrl.openCidMap,
    viewShown: (view) => layoutCtrl.drawerOn() && prefs.drawerView === view,
    showView: showDrawer,
    paint: (changes, branch) => {
      statusPainter.paintVersions(changes, branch);
      treeCtrl.refreshTree();
    },
  });

  const caseExp = createCaseExport({
    settings,
    getDocs: () => folderCtrl.getDocs(),
    getFolder: () => folderCtrl.getFolder(),
    folderName: () => folderCtrl.folderName(),
    isClosed: () => closed,
    fromAddr: () => send.from,
    setOf: dataCtrl.setOf,
    dataOf: dataCtrl.dataOf,
    allData: dataCtrl.allData,
    ensureRead: folderCtrl.ensureRead,
    outputFor: (d) => prefetcher.outputFor(d),
    includes,
    previewAssets: imgLib.previewAssets,
    payloadOf: imgLib.payloadOf,
    ensureDataDir: dataCtrl.ensureDataDir,
    trackWrite: folderCtrl.trackWrite,
    persistData: folderCtrl.persistData,
    refreshTree: () => treeCtrl.refreshTree(),
    say,
  });

  const testData = createTestDataView({
    ui,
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
    ui,
    getVersions: () => versionsCtrl,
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
    pickXml: (d) => pickFiles({ accept: '.xml,application/xml,text/xml' }, ([file]) => void dataCtrl.loadXmlFile(file, d)),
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
    addFiles,
    addImages: (folder) => pickFiles({ accept: folder ? '' : 'image/*,.png,.jpg,.jpeg,.gif,.webp,.svg', multiple: true, folder }, (files) => void imgLib.addToLibrary(files)),
    say,
  });

  const layoutCtrl = createLayoutController({
    ui,
    code,
    persistPrefs: () => folderCtrl.persistPrefs(),
    fitVisible: () => zoomCtrl.fitVisible(),
    say,
  });

  const outHash = () => dataCtrl.preview().hash;
  const keyFor = (clientId: string) => {
    const current = folderCtrl.getCurrent();
    if (!current) return '';
    const hash = clientId === settings.current && dataCtrl.inspectedView() ? dataCtrl.inspectedPreview(false)?.hash ?? outHash() : outHash();
    return renderCacheKey(dataCtrl.viewId(current), hash, clientId, settings.dark, picturesOff());
  };

  const clientsCtrl = createClientsController({
    ui,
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
  });
  const offEmulators = onEmulators(clientsCtrl.followEmulators);
  const offPictures = onPicturesOff(() => {
    ui.noPictures = picturesOff();
    clientsCtrl.paintClients();
    previewRen.renderPreview();
  });

  const statusPainter = createStatusPainter({
    ui,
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
    visibleSlot,
    clearMatches: () => previewSync.clearMatches(),
    fitVisible: () => zoomCtrl.fitVisible(),
  });

  const workerCtrl = createWorkerStatus({
    ui,
    shownIds: clientsCtrl.shownIds,
    isClosed: () => closed,
    onOnlineAgain: () => previewRen.renderPreview(),
  });

  const zoomCtrl = createZoomController({
    ui,
    getCurrent: () => folderCtrl.getCurrent(),
    overWidth: statusPainter.overWidth,
    persistPrefs: () => folderCtrl.persistPrefs(),
    paintWidthGrips: () => statusPainter.widthGrips.paint(),
    xrayLabels: () => xray.labelled(),
    fitted: () => xray.soon(),
  });
  const xray = createXray({
    ui,
    getCurrent: () => folderCtrl.getCurrent(),
    target: () => previewRen.measureTarget()?.el ?? null,
    reveal: (el) => previewRen.revealElement(el),
    showPreview: () => layoutCtrl.showPreview(),
    showOne: () => clientsCtrl.setView('one'),
    refit: () => zoomCtrl.fitVisible(),
    persistPrefs: () => folderCtrl.persistPrefs(),
    say,
  });

  const previewRen = createPreviewRenderer({
    ui,
    code,
    cache,
    summaries,
    findingsBy,
    latest,
    reals,
    slotIndex: dataCtrl.slotIndex,
    editedSlots: dataCtrl.editedSlots,
    inspectDrawOpts: dataCtrl.INSPECT_DRAW,
    isClosed: () => closed,
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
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
    payloadOf: imgLib.renderPayloadOf,
    inspectedView: dataCtrl.inspectedView,
    slotHtml: dataCtrl.slotHtml,
    inspectedPreview: dataCtrl.inspectedPreview,
    tagging: dataCtrl.tagging,
    shownIds: clientsCtrl.shownIds,
    oneScale: zoomCtrl.oneScale,
    fitSlot: zoomCtrl.fitSlot,
    showSlot,
    visibleSlot,
    syncInspector: () => eventsCtrl.syncInspector(),
    openDocPane: (d) => dataCtrl.openPane(d, 'doc'),
    pickClient: clientsCtrl.pickClient,
    setView: clientsCtrl.setView,
    paintStatus: statusPainter.paintStatus,
    paintClients: clientsCtrl.paintClients,
    autoDraft: dataCtrl.autoDraft,
    dataChanged: dataCtrl.dataChanged,
    takeFresh: (fid, cid) => prefetcher.takeFresh(fid, cid),
    cancelPrefetch: () => prefetcher.cancelPrefetch(),
    schedulePrefetch: () => prefetcher.schedulePrefetch(),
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
    filesFor: includes.filesFor,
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
    payloadOf: imgLib.renderPayloadOf,
    renderPreview: previewRen.renderPreview,
    say,
  });

  const previewSync = createPreviewSync({
    stage: ui.els.stage,
    code,
    prefs,
    syncing: () => ui.scrollsTogether,
    getPane: () => dataCtrl.getPane(),
    getCurrent: () => folderCtrl.getCurrent(),
    visibleSlot,
    slotIndex: dataCtrl.slotIndex,
  });

  const eventsCtrl = createEventsController({
    ui, isActive: opts.isActive, runs: editPipe.runs, cache,
    getCode: () => code,
    getDocs: () => folderCtrl.getDocs(),
    getCurrent: () => folderCtrl.getCurrent(),
    getPane: () => dataCtrl.getPane(),
    getSlotIndex: () => dataCtrl.slotIndex,
    getSlotHtml: () => dataCtrl.slotHtml,
    getEditedSlots: () => dataCtrl.editedSlots,
    getInspectSandbox: () => dataCtrl.INSPECT_DRAW.inspect.sandbox,
    getConflicts: () => folderCtrl.getConflicts(),
    getSavingNow: () => folderCtrl.getSavingNow(),
    hasDirtyOrPending: folderCtrl.hasDirtyOrPending,
    isSendOpen: () => !!send.to,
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
    showPreview: layoutCtrl.showPreview,
    fitVisible: zoomCtrl.fitVisible,
    refreshTree: treeCtrl.refreshTree,
    renderPreview: previewRen.renderPreview,
    say,
  });

  /* ================= lifecycle & startup ================= */
  ui.els.code.append(code.el);
  ui.versions = versionsCtrl.versions;
  ui.parts = {
    outline: outlineCtrl.outlinePanel.el,
    search: eventsCtrl.searchPanel.el,
    grips: statusPainter.widthGrips.el,
    compat: codeChecks.compatButton,
    errors: codeChecks.problemsButton,
    inspect: eventsCtrl.inspectButtons,
  };
  eventsCtrl.searchPanel.el.hidden = false;
  eventsCtrl.mountInspector();
  const bridge = createStudioInstanceBridge({ ui, code, layoutCtrl, outlineCtrl, folderCtrl, eventsCtrl, persistPrefs: folderCtrl.persistPrefs, trimPreviews: () => cache.trim() });

  const close = () => {
    if (closed) return;
    const conflicts = folderCtrl.getConflicts();
    if (conflicts.length && !window.confirm(`${plural(conflicts.length, 'file')} ${conflicts.length === 1 ? 'has' : 'have'} an unresolved conflict (${conflicts.map((d) => d.name).slice(0, 3).join(', ')}). Close anyway?`)) return;
    if (folderCtrl.hasDirtyOrPending()) void folderCtrl.flushSaves();
    closed = true;
    clearTimeout(msgTimer);
    bridge.dispose(); editPipe.dispose(); offEmulators(); offPictures(); place?.off(); eventsCtrl.dispose(); previewSync.dispose();
    pinsCtrl.dispose(); outlineCtrl.dispose(); dataCtrl.dispose(); folderCtrl.dispose(); caseExp.dispose();
    testData.dispose(); versionsCtrl.dispose(); treeCtrl.dispose(); workerCtrl.dispose(); prefetcher.dispose();
    zoomCtrl.dispose(); xray.dispose(); previewRen.dispose(); reals.forEach((r) => URL.revokeObjectURL(r.render.url));
    imgLib.dispose(); cache.clear(); code.dispose(); codeChecks.dispose(); page.destroy(); offArt(); onClose();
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
  const review = createStudioReview({ editor, getDocs: folderCtrl.getDocs, getCurrent: folderCtrl.getCurrent, ensureRead: folderCtrl.ensureRead, casesOf: caseExp.casesOf, openDoc, say });
  place = provideStudioPlace({
    review,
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
    send,
    addFiles,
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
    fixVelocity() {
      if (!prefs.left) layoutCtrl.toggleLeft();
      codeChecks.fixVelocity();
    },
    isSyncing: () => ui.scrollsTogether, toggleScrollSync, toggleRuler, xray, save, openDoc, close, isActive: opts.isActive,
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
  void folderCtrl.bootstrap().finally(() => {
    // Nothing to open after all, or a folder that asks first.
    if (!folderCtrl.getCurrent()) ui.opening = false;
    previewRen.paintEmpty();
  });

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
    showWords: review.showWords,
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
    setVisible: bridge.setVisible,
    getViewState: bridge.getViewState,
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
