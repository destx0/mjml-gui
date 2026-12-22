/**
 * Pure DOM builder for Studio's full-screen workspace shell.
 * Constructs all panes, toolbars, cards, status bar, send modal markup, and hidden file inputs.
 */
import type { Editor } from 'grapesjs';
import { WORKER_DOWNLOAD } from '../../clientPreview/realOutlook';
import { esc, keyHint as mod } from '../../core/dom';
import { UiIconName, uiIcon } from '../../icons';
import { brandBar } from '../../workspace/ui/appMenu';
import { CodePaneMode } from '../codePane';
import { supportsFolderPicker } from '../folderSync';
import { StatusItem, createStatusBar } from '../statusBar';
import { PageSettings } from '../store';
import { CHAR_GROUPS, TOOLS } from '../tools';
import { CLS, DrawerView, Prefs, btn, h, newId } from './types';

export interface StudioDomCallbacks {
  onClose: () => void;
  onQuickOpen: () => void;
  onSync: () => void;
  onSave: () => void;
  onToggleSend: () => void;
  onCloseSend: () => void;
  onSendAddTyped: () => void;
  onSendGo: () => void;
  onCopyOutput: () => void;
  onDownloadOutput: () => void;
  onOpenAddMenu: (anchor: HTMLElement) => void;
  onOpenFolder: () => void;
  onSetDrawerView: (view: DrawerView) => void;
  onAddLibraryImages: (files: File[]) => void;
  onPickXmlFile: (file: File) => void;
  onAddFiles: (files: File[]) => void;
  onSetCodeMode: (mode: CodePaneMode) => void;
  onToggleWrap: () => void;
  onAddMissing: () => void;
  onCaseFilterInput: () => void;
  onExportCaseEml: () => void;
  onFormatInput: () => void;
  onSetView: (view: 'one' | 'all') => void;
  onRerenderAll: () => void;
  onToggleDark: () => void;
  onToggleRightCard: () => void;
  onStepZoom: (dir: 1 | -1) => void;
  onResetZoom: () => void;
  onCheckWorker: () => void;
  onToggleToolsFold: () => void;
  onToggleAllTools: () => void;
  onToggleTool: (id: keyof PageSettings['tools']) => void;
  onToggleCharsPanel: () => void;
  onToggleCharOpt: (id: keyof PageSettings['chars']) => void;
  onToggleLeft: () => void;
  onToggleDrawer: () => void;
  onStepCase: (dir: 1 | -1) => void;
  onRevealCase: () => void;
  onToggleCaseData: () => void;
  onToggleFindings: () => void;
  onToggleScrollSync: () => void;
  onToggleWidthRuler: () => void;
  onStageScrollForGrips: () => void;
}

export function buildStudioDom(editor: Editor, prefs: Prefs, compatBtn: HTMLElement, cb: StudioDomCallbacks) {
  const root = h('div', CLS);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Studio');

  /* ================= top bar ================= */
  const top = h('header', `${CLS}-top`);
  const topL = h('div', `${CLS}-top-l`);
  topL.append(brandBar(editor, () => cb.onClose()));
  const crumb = btn(`${CLS}-crumb`, '', `Go to file (${mod('P')})`, () => cb.onQuickOpen());
  const topR = h('div', `${CLS}-top-r`);
  const syncBtn = btn(`${CLS}-btn`, `${uiIcon('reset')}<span>Sync</span>`, 'Pull changes made outside (VS Code…) from the folder', () => cb.onSync());
  const saveBtn = btn(`${CLS}-btn`, `<span class="${CLS}-dot ${CLS}-dot-dirty"></span><span>Save</span>`, `Write your edits to the file on disk (${mod('S')})`, () => cb.onSave());
  const sendBtn = btn(`${CLS}-btn`, `${uiIcon('send')}<span>Send</span>`, 'Send a test of the output', () => cb.onToggleSend());
  sendBtn.setAttribute('aria-haspopup', 'dialog');
  const copyBtn = btn(`${CLS}-btn ${CLS}-btn-icon`, uiIcon('copy'), 'Copy the output (tools applied)', () => cb.onCopyOutput());
  const dlBtn = btn(`${CLS}-btn ${CLS}-btn-icon`, uiIcon('import'), 'Download the output (tools applied)', () => cb.onDownloadOutput());
  const closeBtn = btn(`${CLS}-btn ${CLS}-btn-icon`, uiIcon('close'), 'Close', () => cb.onClose());

  /* Send modal markup */
  const sendBg = h('div', `${CLS}-send-bg`);
  sendBg.hidden = true;
  const sendDlg = h('div', `${CLS}-send`);
  sendDlg.setAttribute('role', 'dialog');
  sendDlg.setAttribute('aria-modal', 'true');
  const sendTitleId = `${CLS}-send-t-${newId()}`;
  sendDlg.setAttribute('aria-labelledby', sendTitleId);
  const sendHead = h('div', `${CLS}-send-head`);
  const sendHeadText = h('div', `${CLS}-send-head-t`);
  const sendTitle = h('h2', `${CLS}-send-title`, 'Send a test');
  sendTitle.id = sendTitleId;
  const sendSubject = h('div', `${CLS}-send-subject`);
  sendHeadText.append(sendTitle, sendSubject);
  sendHead.append(sendHeadText, btn(`${CLS}-btn ${CLS}-btn-icon`, uiIcon('close'), 'Close (Esc)', () => cb.onCloseSend()));
  const toInput = h('input', `${CLS}-send-input`) as HTMLInputElement;
  toInput.type = 'text';
  toInput.placeholder = 'Add an address, or find one';
  toInput.setAttribute('aria-label', 'Add or find an address');
  toInput.setAttribute('autocomplete', 'off');
  toInput.setAttribute('inputmode', 'email');
  toInput.spellcheck = false;
  const sendAddBtn = btn(
    `${CLS}-btn ${CLS}-btn-subtle`,
    `${uiIcon('plus')}<span>Add</span>`,
    'Add the address (Enter). Paste several, separated by commas, to add them all.',
    () => cb.onSendAddTyped(),
  );
  const sendAdd = h('div', `${CLS}-send-add`);
  sendAdd.append(toInput, sendAddBtn);
  const sendAll = h('div', `${CLS}-send-all`);
  sendAll.setAttribute('role', 'checkbox');
  sendAll.tabIndex = 0;
  const sendAllChk = h('span', `${CLS}-chk`);
  const sendCount = h('span', `${CLS}-send-count`);
  sendAll.append(sendAllChk, h('span', `${CLS}-send-all-l`, 'Select all'), sendCount);
  const sendList = h('div', `${CLS}-send-list`);
  sendList.setAttribute('role', 'group');
  sendList.setAttribute('aria-label', 'Recipients');
  const sendErr = h('div', `${CLS}-send-err`);
  sendErr.setAttribute('role', 'alert');
  const fromLine = h('div', `${CLS}-send-from`);
  const sendGo = btn(`${CLS}-btn ${CLS}-btn-primary`, '', `Send the output to the ticked addresses (${mod('Enter')})`, () => cb.onSendGo());
  const sendActs = h('div', `${CLS}-send-acts`);
  sendActs.append(btn(`${CLS}-btn`, 'Cancel', '', () => cb.onCloseSend()), sendGo);
  const sendFoot = h('div', `${CLS}-send-foot`);
  sendFoot.append(fromLine, sendActs);
  sendDlg.append(sendHead, sendAdd, sendAll, sendList, sendErr, sendFoot);
  sendBg.append(sendDlg);

  const cardToggle = btn(`${CLS}-card-toggle`, `${uiIcon('mail')}<span>Clients</span>${uiIcon('chevron')}`, 'Show or hide clients and tools', () => cb.onToggleRightCard());
  topR.append(syncBtn, saveBtn, h('span', `${CLS}-sep`), cardToggle, sendBtn, copyBtn, dlBtn, closeBtn);
  top.append(topL, crumb, topR);

  /* ================= left: drawer + code ================= */
  const left = h('section', `${CLS}-left`);
  const drawer = h('aside', `${CLS}-drawer`);
  const drawerHead = h('div', `${CLS}-pane-head`);
  const drawerTitle = h('span', `${CLS}-drawer-title`);
  const drawerActs = h('span', `${CLS}-drawer-acts`);
  const fileInput = h('input') as HTMLInputElement;
  fileInput.type = 'file';
  fileInput.accept = '.html,.htm,.vm,text/html';
  fileInput.multiple = true;
  fileInput.hidden = true;
  fileInput.addEventListener('change', () => {
    const list = Array.from(fileInput.files || []);
    fileInput.value = '';
    cb.onAddFiles(list);
  });

  const newBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('plus'), 'New email, add files, or add test data', (ev) => cb.onOpenAddMenu(ev.currentTarget as HTMLElement));
  newBtn.setAttribute('aria-haspopup', 'menu');
  const folderBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('import'), 'Open a folder: edit it here or in VS Code, Sync pulls changes, Save writes back', () => cb.onOpenFolder());
  folderBtn.hidden = !supportsFolderPicker();
  drawerActs.append(newBtn, folderBtn);

  const viewTabs = h('div', `${CLS}-view-tabs`);
  viewTabs.setAttribute('role', 'tablist');
  const VIEWS: Array<[DrawerView, UiIconName, string]> = [
    ['files', 'folder', 'Files'],
    ['outline', 'layers', 'Layers: the email’s sections, your own #region sections, #if and Outlook blocks; follows the code'],
    ['search', 'search', 'Search and replace in every email (Ctrl+Shift+F); export them all in a zip'],
  ];
  const viewBtns = VIEWS.map(([view, icon, title]) => {
    const b = btn(`${CLS}-view-tab`, uiIcon(icon), title, () => cb.onSetDrawerView(view));
    b.setAttribute('role', 'tab');
    b.dataset.view = view;
    viewTabs.append(b);
    return b;
  });
  drawerHead.append(viewTabs, drawerTitle, drawerActs);

  const imageInput = h('input') as HTMLInputElement;
  imageInput.type = 'file';
  imageInput.accept = 'image/*,.png,.jpg,.jpeg,.gif,.webp,.svg';
  imageInput.multiple = true;
  imageInput.hidden = true;
  const imageDirInput = h('input') as HTMLInputElement;
  imageDirInput.type = 'file';
  imageDirInput.multiple = true;
  imageDirInput.setAttribute('webkitdirectory', '');
  imageDirInput.hidden = true;
  [imageInput, imageDirInput].forEach((input) =>
    input.addEventListener('change', () => {
      const files = Array.from(input.files || []);
      input.value = '';
      if (files.length) cb.onAddLibraryImages(files);
    }),
  );
  const xmlInput = h('input') as HTMLInputElement;
  xmlInput.type = 'file';
  xmlInput.accept = '.xml,application/xml,text/xml';
  xmlInput.hidden = true;
  xmlInput.addEventListener('change', () => {
    const f = xmlInput.files?.[0];
    xmlInput.value = '';
    if (f) cb.onPickXmlFile(f);
  });

  const reconnectSlot = h('div', `${CLS}-reconnect-slot`);
  const treeMount = h('div', `${CLS}-tree`);
  const drawerFoot = h('div', `${CLS}-drawer-foot`);

  const codeCol = h('div', `${CLS}-code-col`);
  const codeHead = h('div', `${CLS}-pane-head`);
  const codeHeadL = h('div', `${CLS}-code-head-l`);
  const modeSeg = h('div', `${CLS}-seg`);
  modeSeg.setAttribute('role', 'radiogroup');
  modeSeg.setAttribute('aria-label', 'Code');
  const MODES: Array<[CodePaneMode, string, string]> = [
    ['input', 'Input', 'Your HTML (editable)'],
    ['output', 'Minify', 'The HTML with the tools applied (read-only)'],
    ['split', 'Split', 'Input and Minify side by side: the cursor in one highlights the same code in the other'],
  ];
  MODES.forEach(([m, label, title]) => {
    const b = btn('', label, title, () => cb.onSetCodeMode(m));
    b.setAttribute('role', 'radio');
    b.dataset.mode = m;
    modeSeg.appendChild(b);
  });
  const dataCrumb = h('div', `${CLS}-data-crumb`);
  dataCrumb.hidden = true;
  codeHeadL.append(modeSeg, dataCrumb);

  const codeHeadR = h('div', `${CLS}-code-head-r`);
  const wrapBtn = btn(`${CLS}-btn ${CLS}-btn-xs`, 'Wrap', 'Wrap long lines', () => cb.onToggleWrap());
  const addMissingBtn = btn(
    `${CLS}-btn ${CLS}-btn-xs`,
    '',
    'Add a #set line for each value the template reads that neither the XML nor these lines give (guessed from its name)',
    () => cb.onAddMissing(),
  );
  addMissingBtn.hidden = true;
  const caseFilter = h('input', `${CLS}-case-filter`) as HTMLInputElement;
  caseFilter.type = 'search';
  caseFilter.placeholder = 'Filter';
  caseFilter.setAttribute('aria-label', 'Filter this case’s values');
  caseFilter.hidden = true;
  caseFilter.addEventListener('input', () => cb.onCaseFilterInput());
  caseFilter.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && caseFilter.value) {
      e.stopPropagation();
      caseFilter.value = '';
      cb.onCaseFilterInput();
    }
  });
  const caseEmlBtn = btn(`${CLS}-btn ${CLS}-btn-xs`, `${uiIcon('export')}<span>.eml</span>`, 'Export this case as a .eml file (opens in Outlook, Apple Mail…)', () => cb.onExportCaseEml());
  caseEmlBtn.hidden = true;
  const formatBtn = btn(
    `${CLS}-btn ${CLS}-btn-xs`,
    'Format',
    'Format the HTML: a tag a line, indented (Shift+Alt+F). Velocity and Outlook conditional comments stay intact; only whitespace changes',
    () => cb.onFormatInput(),
  );
  codeHeadR.append(caseFilter, caseEmlBtn, addMissingBtn, formatBtn, wrapBtn);
  codeHead.append(codeHeadL, codeHeadR);

  const caseView = h('div', `${CLS}-case-view`);
  caseView.hidden = true;
  const codeBody = h('div', `${CLS}-code-body`);
  codeCol.append(codeHead, codeBody, caseView);
  left.append(drawer, codeCol);

  /* ================= center: preview ================= */
  const center = h('main', `${CLS}-center`);
  const viewSeg = h('div', `${CLS}-seg`);
  viewSeg.setAttribute('role', 'radiogroup');
  viewSeg.setAttribute('aria-label', 'Preview');
  ([
    ['one', 'One', 'One client at a time'],
    ['all', 'All', 'Every ticked client side by side'],
  ] as const).forEach(([view, label, title]) => {
    const b = btn('', label, title, () => cb.onSetView(view));
    b.setAttribute('role', 'radio');
    b.dataset.view = view;
    viewSeg.appendChild(b);
  });
  const summaryEl = h('span', `${CLS}-center-sum`);
  const rerenderBtn = btn(
    `${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`,
    uiIcon('reset'),
    'Render again (real renders skip their cache). With test data: this case now, then every other case',
    () => cb.onRerenderAll(),
  );
  const darkBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon ${CLS}-dark-btn`, uiIcon('moon'), 'Dark mode, where the client’s dark mode is modeled', () => cb.onToggleDark());

  const stage = h('div', `${CLS}-stage`);
  const slotsHost = h('div', `${CLS}-stage-slots`);
  const empty = h('div', `${CLS}-empty`);
  stage.append(slotsHost, empty);
  const findingsPop = h('div', `${CLS}-findings-pop`);
  findingsPop.hidden = true;
  const banner = h('div', `${CLS}-banner`);
  banner.hidden = true;
  const zoomBar = h('div', `${CLS}-zoom`);
  zoomBar.setAttribute('role', 'group');
  zoomBar.setAttribute('aria-label', 'Zoom');
  const zoomOut = btn(`${CLS}-zoom-btn`, uiIcon('minus'), 'Zoom out', () => cb.onStepZoom(-1));
  const zoomLabel = btn(`${CLS}-zoom-label`, '', '', () => cb.onResetZoom());
  const zoomIn = btn(`${CLS}-zoom-btn`, uiIcon('plus'), 'Zoom in', () => cb.onStepZoom(1));
  zoomBar.append(zoomOut, zoomLabel, zoomIn);
  stage.addEventListener('scroll', () => requestAnimationFrame(() => cb.onStageScrollForGrips()), { passive: true });

  /* ================= right: clients + tools ================= */
  const right = h('aside', `${CLS}-right`);
  right.setAttribute('aria-label', 'Clients and tools');
  const clientsBox = h('div', `${CLS}-clients`);
  const clientList = h('div');
  const workers = h('div', `${CLS}-workers`);
  const workerLine = h('div', `${CLS}-worker-line`, `<i class="mjcp-dot" role="img"></i><span class="${CLS}-worker-text"></span>`);
  const getWorker = h('a', `${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('import'));
  getWorker.href = WORKER_DOWNLOAD;
  getWorker.setAttribute('download', '');
  getWorker.setAttribute('aria-label', 'Download the worker');
  getWorker.title = 'Download the worker: one file for a Windows PC with Office. Run mahmail-outlook-worker.bat.';
  const checkWorkerBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('reset'), 'Check the Windows worker now', () => cb.onCheckWorker());
  workerLine.append(getWorker, checkWorkerBtn);
  workers.append(workerLine);
  clientsBox.append(clientList, workers);

  const tools = h('div', `${CLS}-tools`);
  const toolsHead = h('div', `${CLS}-tools-head`);
  const toolsFold = btn(`${CLS}-tools-fold`, `<span class="${CLS}-tools-head-l">${uiIcon('chevron')}<span>Tools</span></span><span class="${CLS}-tools-delta"></span>`, 'Show or hide the tools', () => cb.onToggleToolsFold());
  const allToolsSw = btn(`${CLS}-sw ${CLS}-sw-all`, '', 'Turn every tool on or off', () => cb.onToggleAllTools());
  allToolsSw.setAttribute('role', 'switch');
  toolsHead.append(toolsFold, allToolsSw);
  const toolsBody = h('div', `${CLS}-tools-body`);
  const charsPanel = h('div', `${CLS}-chars-panel`);
  charsPanel.hidden = true;
  const toolRows = TOOLS.map((t) => {
    const row = h('div', `${CLS}-trow`);
    const l = h('div', `${CLS}-trow-l`);
    const label = btn(`${CLS}-tlabel`, esc(t.label), t.title, () => cb.onToggleTool(t.id));
    l.append(label);
    if (t.id === 'chars') {
      const more = btn(`${CLS}-tmore`, uiIcon('chevron'), 'Fix characters settings', () => cb.onToggleCharsPanel());
      l.append(more);
    }
    const delta = h('span', `${CLS}-tdelta`);
    const sw = btn(`${CLS}-sw`, '', t.label, () => cb.onToggleTool(t.id));
    sw.setAttribute('role', 'switch');
    row.append(l, delta, sw);
    toolsBody.append(row);
    if (t.id === 'chars') toolsBody.append(charsPanel);
    return { id: t.id, row, label, delta, sw };
  });
  CHAR_GROUPS.forEach((g) => {
    const grp = h('div', `${CLS}-chars-grp`);
    grp.textContent = g.label;
    charsPanel.append(grp);
    g.items.forEach((info) => {
      const opt = h('div', `${CLS}-chars-opt`);
      const name = h('span', '', esc(info.label));
      opt.title = info.title;
      const sw = btn(`${CLS}-sw`, '', info.label, () => cb.onToggleCharOpt(info.id));
      sw.setAttribute('role', 'switch');
      sw.dataset.opt = info.id;
      opt.append(name, sw);
      charsPanel.append(opt);
    });
  });
  tools.append(toolsHead, toolsBody);

  const cardHead = h('div', `${CLS}-chead`);
  const cardActs = h('div', `${CLS}-chead-acts`);
  cardActs.append(rerenderBtn, darkBtn);
  cardHead.append(viewSeg, cardActs);
  right.append(cardHead, clientsBox, tools);

  /* ================= body, splitters, status ================= */
  const body = h('div', `${CLS}-body`);
  const splitL = h('div', `${CLS}-splitter ${CLS}-split-l`);
  const splitD = h('div', `${CLS}-splitter ${CLS}-split-d`);
  splitD.title = 'Drag to resize the files (double-click: default width)';
  body.append(left, center, splitL, splitD);

  const leftToggle = btn(`${CLS}-st-btn`, `${uiIcon('panelLeft')}<span>Code</span>`, 'Show or hide the code', () => cb.onToggleLeft());
  const drawerToggle = btn(`${CLS}-st-btn`, `${uiIcon('layers')}<span>Files</span>`, 'Show or hide the files', () => cb.onToggleDrawer());
  const folderText = h('span', `${CLS}-st-msg`);
  const msgText = h('span', `${CLS}-st-msg ${CLS}-st-note`);
  const clientStat = h('span', `${CLS}-st-msg`);
  const casePill = h('div', `${CLS}-case-pill`);
  casePill.hidden = true;
  const casePrev = btn(`${CLS}-case-btn ${CLS}-case-prev`, uiIcon('chevron'), 'Previous case', () => cb.onStepCase(-1));
  const caseLabel = btn(`${CLS}-case-label`, '', '', () => cb.onRevealCase());
  const caseNext = btn(`${CLS}-case-btn ${CLS}-case-next`, uiIcon('chevron'), 'Next case', () => cb.onStepCase(1));
  const caseDataBtn = btn(`${CLS}-case-btn ${CLS}-case-data`, uiIcon('data'), 'This case’s data: every value the template gets (again: back to the code)', () => cb.onToggleCaseData());
  casePill.append(casePrev, caseLabel, caseNext, caseDataBtn);
  const sizeStat = h('span', `${CLS}-st-size`);
  const problemsStat = btn(`${CLS}-st-btn`, '', 'Problems the client found', () => cb.onToggleFindings());
  const inspectHost = h('span', `${CLS}-st-insp`);
  const scrollSyncBtn = btn(`${CLS}-st-btn ${CLS}-st-scrollsync`, uiIcon('link'), 'Scroll sync: the code and the preview scroll together (click: on or off)', () => cb.onToggleScrollSync());
  scrollSyncBtn.setAttribute('aria-pressed', String(prefs.scrollSync));
  const widthBtn = btn(`${CLS}-st-btn ${CLS}-st-width`, uiIcon('ruler'), 'Width grips on the preview’s sides: drag to try the email narrower or wider, its @media breakpoints as guides (click: show or hide)', () => cb.onToggleWidthRuler());

  const statusItems: StatusItem[] = [
    { id: 'code', label: 'Code toggle', el: leftToggle, zone: 'codeL' },
    { id: 'files', label: 'Files toggle', el: drawerToggle, zone: 'codeL' },
    { id: 'folder', label: 'Folder', el: folderText, zone: 'codeL' },
    { id: 'messages', label: 'Messages', el: msgText, zone: 'codeL' },
    { id: 'size', label: 'Size: input → output', el: sizeStat, zone: 'codeR' },
    { id: 'compat', label: 'Compatibility', el: compatBtn, zone: 'codeR' },
    { id: 'case', label: 'Test data case', el: casePill, zone: 'viewL' },
    { id: 'client', label: 'Client and width', el: clientStat, zone: 'viewC' },
    { id: 'changes', label: 'What the client changed', el: summaryEl, zone: 'viewC' },
    { id: 'problems', label: 'Problems', el: problemsStat, zone: 'viewC' },
    { id: 'width', label: 'Width scrubber', el: widthBtn, zone: 'viewR' },
    { id: 'sync', label: 'Scroll sync', el: scrollSyncBtn, zone: 'viewR' },
    { id: 'inspect', label: 'Inspect and DevTools', el: inspectHost, zone: 'viewR' },
    { id: 'zoom', label: 'Zoom', el: zoomBar, zone: 'viewR' },
  ];
  const statusBar = createStatusBar(CLS, statusItems);
  const quickBg = h('div', `${CLS}-quick-bg`);
  quickBg.hidden = true;

  return {
    root,
    top,
    crumb,
    syncBtn,
    saveBtn,
    sendBtn,
    copyBtn,
    dlBtn,
    sendBg,
    sendDlg,
    sendSubject,
    toInput,
    sendAll,
    sendAllChk,
    sendCount,
    sendList,
    sendErr,
    fromLine,
    sendGo,
    cardToggle,
    drawer,
    drawerHead,
    drawerTitle,
    drawerActs,
    viewBtns,
    fileInput,
    imageInput,
    imageDirInput,
    xmlInput,
    reconnectSlot,
    treeMount,
    drawerFoot,
    modeSeg,
    dataCrumb,
    wrapBtn,
    addMissingBtn,
    caseFilter,
    caseEmlBtn,
    formatBtn,
    caseView,
    codeBody,
    center,
    viewSeg,
    summaryEl,
    rerenderBtn,
    darkBtn,
    stage,
    slotsHost,
    empty,
    findingsPop,
    banner,
    zoomBar,
    zoomOut,
    zoomLabel,
    zoomIn,
    right,
    clientList,
    workers,
    workerLine,
    getWorker,
    tools,
    toolsHead,
    toolsBody,
    charsPanel,
    allToolsSw,
    toolRows,
    body,
    splitL,
    splitD,
    leftToggle,
    drawerToggle,
    folderText,
    msgText,
    clientStat,
    casePill,
    casePrev,
    caseLabel,
    caseNext,
    caseDataBtn,
    sizeStat,
    problemsStat,
    inspectHost,
    scrollSyncBtn,
    widthBtn,
    statusBar,
    quickBg,
  };
}

export type StudioDom = ReturnType<typeof buildStudioDom>;
