/**
 * Studio top bar, code header, status bar, and preview width-grips controller.
 */
import { ClientVariant } from '../../clientPreview/clients';
import { esc, kb, keyHint as mod } from '../../core/dom';
import { uiIcon } from '../../icons';
import { CodePaneHandle } from '../../codeEditor/codePane';
import { cssIndex } from '../../codeEditor/cssClasses';
import { VELOCITY_SYNTAX_RE } from '../../templating/velocity';
import { DataSet } from '../../testData/dataSet';
import { CID_MAP_NAME, CID_MAP_PATH, ImageIndex, missingCids } from '../imageLibrary';
import { SummaryInfo } from '../renderCache';
import { PageSettings } from '../store';
import { ToolRun, bytesOf } from '../toolsInfo';
import { applies, breakpointsOf, createWidthGrips } from '../widthRuler';
import { StudioDom } from './domBuilder';
import { Pane } from './dataController';
import { CLS, Doc, DocData, Prefs, REAL_IDS, btn, clipBytes, h, isDirty, variantOf } from './types';

export interface StatusPainterDeps {
  dom: StudioDom;
  settings: PageSettings;
  prefs: Prefs;
  getCode: () => CodePaneHandle;
  getCurrent: () => Doc | null;
  getFolder: () => FileSystemDirectoryHandle | null;
  folderName: () => string;
  getSavingNow: () => number;
  getPane: () => Pane;
  getPendingDataEdit: () => unknown;
  getImgLib: () => { cidMapDirty: boolean; cidMapError: string; lib: ImageIndex };
  getRun: () => ToolRun | null;
  dataOf: (d: Doc | null) => DocData | null;
  setOf: (d: Doc | null) => DataSet | null;
  parsedOf: (d: Doc | null) => { error: string } | null;
  missingFor: (d: Doc | null) => string[];
  paneName: (d: Doc, p: Pane) => string;
  caseShown: () => boolean;
  previewError: () => string;
  shownIds: () => string[];
  currentSummary: () => SummaryInfo | null | undefined;
  openPane: (d: Doc, p: Pane) => void;
  visibleSlot: () => HTMLElement | null;
  clearMatches: () => void;
  fitVisible: () => void;
}

export function createStatusPainter(deps: StatusPainterDeps) {
  const {
    dom,
    settings,
    prefs,
    getCode,
    getCurrent,
    getFolder,
    folderName,
    getSavingNow,
    getPane,
    getPendingDataEdit,
    getImgLib,
    getRun,
    dataOf,
    setOf,
    parsedOf,
    missingFor,
    paneName,
    caseShown,
    previewError,
    shownIds,
    currentSummary,
    openPane,
    visibleSlot,
    clearMatches,
    fitVisible,
  } = deps;
  const {
    root,
    stage,
    crumb,
    syncBtn,
    saveBtn,
    copyBtn,
    dlBtn,
    sendBtn,
    modeSeg,
    dataCrumb,
    wrapBtn,
    caseDataBtn,
    addMissingBtn,
    formatBtn,
    clientStat,
    sizeStat,
    casePill,
    casePrev,
    caseLabel,
    caseNext,
    problemsStat,
    widthBtn,
    branchBtn,
    viewBtns,
  } = dom;

  let widthOver: { id: string; width: number } | null = null;
  const overWidth = () => (widthOver && widthOver.id === settings.current ? widthOver.width : null);
  const gripsOn = () => !!getCurrent() && settings.view === 'one' && !REAL_IDS[settings.current] && !!variantOf(settings.current);

  const setPreviewWidth = (w: number | null) => {
    const v = variantOf(settings.current);
    if (!v) return;
    widthOver = w === null || w === v.width ? null : { id: v.id, width: w };
    clearMatches();
    fitVisible();
    paintStatus();
  };

  const widthGrips = createWidthGrips({
    cls: CLS,
    frame: () => {
      if (!gripsOn()) return null;
      const slot = visibleSlot();
      const frame = slot?.dataset.kind === 'one' ? (slot.querySelector('.mjcp-layer:not(.is-pending) iframe:not([data-baseline])') as HTMLIFrameElement | null) : null;
      if (!frame || !frame.offsetWidth) return null;
      const rect = frame.getBoundingClientRect();
      return { rect, scale: rect.width / frame.offsetWidth };
    },
    area: () => {
      const r = stage.getBoundingClientRect();
      return new DOMRect(r.left, r.top, stage.clientWidth, stage.clientHeight);
    },
    state: () => {
      const v = variantOf(settings.current);
      const own = v?.width ?? 600;
      return { width: overWidth() ?? own, clientWidth: own, breakpoints: breakpointsOf(cssIndex(getCurrent()?.text ?? '')) };
    },
    onInput: (w) => setPreviewWidth(w),
    onReset: () => setPreviewWidth(null),
  });

  const paintRuler = () => {
    widthBtn.setAttribute('aria-pressed', String(prefs.widthRuler));
    widthBtn.hidden = !gripsOn();
    widthGrips.setShown(prefs.widthRuler);
  };

  const paintTop = () => {
    const current = getCurrent();
    const folder = getFolder();
    const savingNow = getSavingNow();
    const parts: string[] = [];
    if (current?.kind === 'folder' && folder) {
      parts.push(`<span class="${CLS}-crumb-folder">${esc(folderName())}${current.dir ? `/${esc(current.dir)}` : ''}</span><span class="${CLS}-crumb-slash">/</span>`);
    }
    if (current) parts.push(`<span class="${CLS}-crumb-file">${isDirty(current) ? `<span class="${CLS}-dot ${CLS}-dot-dirty" title="Unsaved"></span>` : ''}${esc(current.name)}</span>`);
    else parts.push(`<span class="${CLS}-crumb-folder">No file open</span>`);
    crumb.innerHTML = parts.join('') + uiIcon('search');
    syncBtn.hidden = !folder;
    saveBtn.hidden = !folder;
    const dirty = !!(current && isDirty(current)) || !!getPendingDataEdit() || getImgLib().cidMapDirty;
    saveBtn.disabled = !dirty && !savingNow;
    saveBtn.innerHTML = savingNow
      ? `<span>Saving…</span>`
      : dirty
        ? `<span class="${CLS}-dot ${CLS}-dot-dirty"></span><span>Save</span>`
        : `${uiIcon('check')}<span>Saved</span>`;
    saveBtn.title = savingNow
      ? 'Writing changes to disk…'
      : dirty
        ? `Write changes to disk now (${mod('S')}; auto-saves automatically)`
        : `All changes saved to ${folderName()} (${mod('S')})`;
    const none = !current || !getRun();
    copyBtn.disabled = none;
    dlBtn.disabled = none;
    sendBtn.disabled = none;
  };

  /** The branch in the status bar and how many files changed on the Changes tab; null: no versions here. */
  const paintVersions = (changes: number | null, branch: string) => {
    branchBtn.hidden = changes === null;
    (branchBtn.querySelector('span') as HTMLElement).textContent = branch;
    branchBtn.title = `Branch: ${branch}. Switch, create, merge or delete branches`;
    const tab = viewBtns.find((b) => b.dataset.view === 'changes')!;
    changes ? (tab.dataset.badge = changes > 99 ? '99+' : String(changes)) : delete tab.dataset.badge;
  };

  const paintCodeHead = () => {
    const code = getCode();
    modeSeg.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === code.getMode())));
    wrapBtn.setAttribute('aria-pressed', String(prefs.wrap));
    const d = getCurrent();
    const pane = getPane();
    const imgLib = getImgLib();
    const onCidMap = pane === 'cidmap';
    const onData = onCidMap || (!!d && pane !== 'doc');
    modeSeg.hidden = onData;
    dataCrumb.hidden = !onData;
    root.dataset.pane = onData ? pane : 'doc';
    caseDataBtn.setAttribute('aria-pressed', String(pane === 'case'));
    dataCrumb.innerHTML = '';
    if (onCidMap) {
      if (d) {
        dataCrumb.append(
          btn(`${CLS}-data-crumb-doc`, esc(d.name), `Back to ${d.name}`, () => openPane(d, 'doc')),
          h('span', `${CLS}-data-crumb-sep`, '›'),
        );
      }
      dataCrumb.append(h('span', `${CLS}-data-crumb-file`, esc(getFolder() ? CID_MAP_PATH : CID_MAP_NAME)));
      if (imgLib.cidMapError) dataCrumb.append(Object.assign(h('span', `${CLS}-data-crumb-err`, 'invalid'), { title: imgLib.cidMapError }));
    } else if (d && onData) {
      dataCrumb.append(
        btn(`${CLS}-data-crumb-doc`, esc(d.name), `Back to ${d.name}`, () => openPane(d, 'doc')),
        h('span', `${CLS}-data-crumb-sep`, '›'),
        h('span', `${CLS}-data-crumb-file`, esc(paneName(d, pane))),
      );
      const p = parsedOf(d);
      if (pane === 'xml' && p?.error) dataCrumb.append(Object.assign(h('span', `${CLS}-data-crumb-err`, 'invalid'), { title: p.error }));
    }
    const missing = onCidMap ? (d?.text ? missingCids(d.text, imgLib.lib).length : 0) : d && pane === 'derived' ? missingFor(d).length : 0;
    addMissingBtn.hidden = !missing;
    formatBtn.hidden = onData || !d || code.getMode() === 'output';
    addMissingBtn.title = onCidMap
      ? `Add entries to ${CID_MAP_NAME} for each missing cid: image ID in ${d?.name || 'this email'}`
      : 'Add a #set line for each value the template reads that neither the XML nor these lines give (guessed from its name)';
    addMissingBtn.innerHTML = missing ? `${uiIcon('plus')}<span>Add ${missing} missing</span>` : '';
  };

  const paintClientStat = (v: ClientVariant) => {
    if (settings.view !== 'one') {
      clientStat.textContent = `${shownIds().length} clients`;
      clientStat.title = '';
      return;
    }
    const w = overWidth();
    clientStat.textContent = `${v.name} · ${w ?? v.width}px`;
    clientStat.title = '';
    if (w === null) return;
    const on = breakpointsOf(cssIndex(getCurrent()?.text ?? '')).filter((b) => applies(b, w));
    const media = on.map((b) => `${b.kind === 'max' ? '≤' : '≥'}${b.px}`).join(' ');
    if (on.length) clientStat.append(' ', h('span', `${CLS}-st-media`, esc(media)));
    clientStat.title = `${w}px instead of the client’s ${v.width}px${on.length ? ` · @media ${media} apply` : ''} (the preview’s side grips; double-click one to go back)`;
    clientStat.append(btn(`${CLS}-st-reset`, '↺', `Back to the client’s own width, ${v.width}px`, () => setPreviewWidth(null)));
  };

  const paintStatus = () => {
    const current = getCurrent();
    const r = getRun();
    const v = variantOf(settings.current)!;
    paintClientStat(v);
    paintRuler();
    const inBytes = current ? bytesOf(current.text ?? '') : 0;
    sizeStat.innerHTML = '';
    if (current) {
      sizeStat.append(h('span', `${CLS}-st-in`, esc(kb(inBytes))));
      if (r) {
        const out = h('span', `${CLS}-st-out`, esc(kb(r.bytes)));
        out.dataset.level = r.bytes > clipBytes() ? 'error' : r.bytes > 85 * 1024 ? 'warn' : 'ok';
        sizeStat.append(h('span', `${CLS}-st-arrow`, '→'), out);
      }
    }
    sizeStat.title = !r
      ? 'Input size'
      : r.bytes > clipBytes()
        ? 'Input → output · over 102 KB: Gmail clips this email behind “View entire message”'
        : 'Input → output size · Gmail clips at 102 KB';
    const set = setOf(current);
    const dd = dataOf(current);
    // An email with Velocity and no data yet: where to give it some.
    const none = !!current && !dd && VELOCITY_SYNTAX_RE.test(current.text ?? '');
    casePill.hidden = !none && !(current && set && dd && caseShown());
    casePrev.hidden = caseNext.hidden = caseDataBtn.hidden = none;
    if (none) {
      caseLabel.innerHTML = `<span class="${CLS}-case-name">Add test data</span>`;
      caseLabel.title = 'Values for the email’s Velocity: written by hand or from an XML file';
      delete casePill.dataset.level;
    } else if (!casePill.hidden && set && dd) {
      const c = set.cases[dd.active];
      const err = previewError();
      caseLabel.innerHTML = `<span class="${CLS}-case-name">${esc(c.label)}</span><span class="${CLS}-case-n">${dd.active + 1}/${set.cases.length}</span>`;
      caseLabel.title = err ? `This case doesn’t render: ${err}` : `${c.title}\nShow it in the files`;
      err ? (casePill.dataset.level = 'error') : delete casePill.dataset.level;
      const one = set.cases.length < 2;
      casePrev.disabled = one;
      caseNext.disabled = one;
    }
    const n = currentSummary()?.issues ?? 0;
    problemsStat.hidden = !n;
    problemsStat.innerHTML = `${uiIcon('alert')}<span>${n}</span>`;
  };

  return {
    widthGrips,
    overWidth,
    paintRuler,
    paintTop,
    paintCodeHead,
    paintVersions,
    paintStatus,
  };
}
