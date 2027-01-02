/** What Studio's header, code header and status bar say (written to ui.svelte.ts), and the grips that set the preview's width. */
import { ClientVariant, darkWord, whyLight } from '../../clientPreview/clients';
import { CodePaneHandle } from '../../codeEditor/codePane';
import { cssIndex } from '../../codeEditor/cssClasses';
import { VELOCITY_SYNTAX_RE } from '../../templating/velocity';
import { DataSet } from '../../testData/dataSet';
import { CID_MAP_NAME, CID_MAP_PATH, ImageIndex, missingCids } from '../imageLibrary';
import { SummaryInfo } from '../renderCache';
import { ToolRun, bytesOf, deltaText } from '../toolsInfo';
import { applies, breakpointsOf, createWidthGrips } from '../widthRuler';
import { Pane } from './dataController';
import { CLS, Doc, DocData, REAL_IDS, isDirty, variantOf } from './types';
import type { StudioUi } from './ui.svelte';

export interface StatusPainterDeps {
  ui: StudioUi;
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
  visibleSlot: () => HTMLElement | null;
  clearMatches: () => void;
  fitVisible: () => void;
}

export function createStatusPainter(deps: StatusPainterDeps) {
  const { ui, getCode, getCurrent, getFolder, folderName, getSavingNow, getPane, getPendingDataEdit, getImgLib, getRun, dataOf, setOf, parsedOf, missingFor, paneName, caseShown, previewError, shownIds, currentSummary, visibleSlot, clearMatches, fitVisible } = deps;
  const { prefs, settings } = ui;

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
      const { stage } = ui.els;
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
    ui.gripsOn = gripsOn();
    widthGrips.setShown(prefs.widthRuler);
  };

  const paintTop = () => {
    const d = getCurrent();
    const conn = getFolder();
    ui.folder = conn ? folderName() : '';
    ui.file = d && { dir: d.kind === 'folder' && conn ? `${folderName()}${d.dir ? `/${d.dir}` : ''}` : '', name: d.name, dirty: isDirty(d) };
    const dirty = (!!d && isDirty(d)) || !!getPendingDataEdit() || getImgLib().cidMapDirty;
    ui.save = getSavingNow() ? 'saving' : dirty ? 'dirty' : 'saved';
    ui.ready = !!d && !!getRun();
  };

  /** The branch, and how many files changed since the last version; null: no versions here. */
  const paintVersions = (changes: number | null, branch: string) => {
    ui.branch = changes === null ? null : branch;
    ui.changes = changes ?? 0;
  };

  const paintCodeHead = () => {
    const d = getCurrent();
    const pane = getPane();
    const imgLib = getImgLib();
    const onCidMap = pane === 'cidmap';
    const onData = onCidMap || (!!d && pane !== 'doc');
    ui.mode = getCode().getMode();
    ui.pane = pane;
    if (onCidMap) ui.crumb = { email: d?.name ?? '', file: getFolder() ? CID_MAP_PATH : CID_MAP_NAME, error: imgLib.cidMapError };
    else if (d && onData) ui.crumb = { email: d.name, file: paneName(d, pane), error: (pane === 'xml' && parsedOf(d)?.error) || '' };
    else ui.crumb = null;
    const count = onCidMap ? (d?.text ? missingCids(d.text, imgLib.lib).length : 0) : d && pane === 'derived' ? missingFor(d).length : 0;
    ui.missing = {
      count,
      title: onCidMap
        ? `Add entries to ${CID_MAP_NAME} for each missing cid: image ID in ${d?.name || 'this email'}`
        : 'Add a #set line for each value the template reads that neither the XML nor these lines give (guessed from its name)',
    };
    ui.canFormat = !onData && !!d && ui.mode !== 'output';
  };

  const clientStat = (v: ClientVariant): StudioUi['client'] => {
    if (settings.view !== 'one') return { text: `${shownIds().length} inboxes`, media: '', title: '', own: null };
    const w = overWidth();
    const real = !!REAL_IDS[v.id];
    // Dark is only said where it isn't simply that.
    const lens = !real && settings.dark && (!v.dark || v.simulated) ? ` · ${darkWord(v).toLowerCase()}` : '';
    const text = `${v.name}${lens} · ${v.width}px${!real && ui.noPictures ? ' · images off' : ''}`;
    if (w === null) return { text, media: '', title: lens && !v.dark ? whyLight(v) : lens ? text : '', own: null };
    const media = breakpointsOf(cssIndex(getCurrent()?.text ?? ''))
      .filter((b) => applies(b, w))
      .map((b) => `${b.kind === 'max' ? '≤' : '≥'}${b.px}`)
      .join(' ');
    return {
      text: `${v.name}${lens} · ${w}px`,
      media,
      title: `${w}px instead of the inbox’s ${v.width}px${media ? ` · @media ${media} apply` : ''} (the preview’s side grips; double-click one to go back)`,
      own: v.width,
    };
  };

  const caseStat = (): StudioUi['case'] => {
    const d = getCurrent();
    if (!d) return null;
    const set = setOf(d);
    const dd = dataOf(d);
    // An email with Velocity and no data yet: where to give it some.
    if (!dd) return VELOCITY_SYNTAX_RE.test(d.text ?? '') ? 'add' : null;
    if (!set || !caseShown()) return null;
    const c = set.cases[dd.active];
    const err = previewError();
    return { name: c.label, at: dd.active, of: set.cases.length, title: err ? `This case doesn’t render: ${err}` : `${c.title}\nShow it in the files`, failed: !!err };
  };

  const paintStatus = () => {
    const d = getCurrent();
    const r = getRun();
    ui.client = clientStat(variantOf(settings.current)!);
    paintRuler();
    ui.size = d && { input: bytesOf(d.text ?? ''), output: r?.bytes ?? null, steps: Object.fromEntries(r?.steps.map((step) => [step.id, deltaText(step)]) ?? []) };
    ui.case = caseStat();
    ui.summary = currentSummary() ?? null;
  };

  return { widthGrips, overWidth, resetWidth: () => setPreviewWidth(null), paintRuler, paintTop, paintCodeHead, paintVersions, paintStatus };
}
