/**
 * Studio outline (Layers), sticky header, section marking/navigation,
 * drawer view switching (Files | Layers | Search), and HTML formatting.
 */
import { plural } from '../../core/dom';
import { beautifyHtml } from '../beautify';
import { CodePaneHandle, SectionLine } from '../codePane';
import { outlineOf } from '../monacoStudio';
import { OutlineNode, flatten, lineIndex, moveBlock, pathAt, sectionLines, stepSection, wrapSection } from '../outline';
import { createOutlinePanel } from '../outlinePanel';
import { createStickyHeader } from '../stickyHeader';
import { StudioDom } from './domBuilder';
import { CLS, Doc, DrawerView, Prefs } from './types';

export interface OutlineControllerDeps {
  dom: StudioDom;
  getSearchPanel: () => { el: HTMLElement; refresh: () => void };
  getCode: () => CodePaneHandle;
  prefs: Prefs;
  getDocs: () => Doc[];
  getCurrent: () => Doc | null;
  getPane: () => 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  hasFolder: () => boolean;
  folderName: () => string;
  drawerOn: () => boolean;
  isSplit: () => boolean;
  persistPrefs: () => void;
  paintLayout: () => void;
  jumpPreviewTo: (offset: number) => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createOutlineController(deps: OutlineControllerDeps) {
  const {
    dom,
    getSearchPanel,
    getCode,
    prefs,
    getDocs,
    getCurrent,
    getPane,
    hasFolder,
    folderName,
    drawerOn,
    isSplit,
    persistPrefs,
    paintLayout,
    jumpPreviewTo,
    say,
  } = deps;
  const { root, drawerTitle, drawerActs, viewBtns, treeMount } = dom;

  const outlineShown = () => drawerOn() && prefs.drawerView === 'outline';

  const revealBlock = (n: OutlineNode) => {
    if (!prefs.left) {
      prefs.left = true;
      persistPrefs();
      paintLayout();
    }
    getCode().revealOffset(n.headStart, n.headEnd);
    jumpPreviewTo(n.headStart);
  };

  const moveSection = (n: OutlineNode, target: OutlineNode, where: 'before' | 'after') => {
    const code = getCode();
    const text = code.getInputValue();
    const r = moveBlock(text, n, target, where);
    if (!r) return say('Only a whole block (its tags and #end inside it) can move, and not into itself', 'error');
    if (!code.applySourceEdits([{ start: 0, end: text.length, text: r.text }])) return say('Couldn’t move it: the code changed meanwhile', 'error');
    code.revealOffset(r.start, r.start);
    say(`Moved ${n.label} ${where} ${target.label} (Ctrl+Z undoes it)`, 'ok');
  };

  const addSection = () => {
    const current = getCurrent();
    if (!current || getPane() !== 'doc' || current.text === null) return say('Open an email to mark a section in it');
    const code = getCode();
    if (code.getMode() === 'output') code.setMode('input');
    const text = code.getInputValue();
    const sel = code.getSelectionLines();
    let { start, end } = sel;
    let name = 'Section';
    if (sel.empty) {
      const path = pathAt(outlineOf(text), code.getCursorOffset());
      const n = [...path].reverse().find((x) => x.whole && (x.kind === 'section' || x.kind === 'mso' || x.kind === 'if' || x.kind === 'loop'));
      if (n) {
        const lineOf = lineIndex(text);
        start = lineOf(n.start);
        end = lineOf(Math.max(n.start, n.end - 1));
        if (n.kind === 'section' && !/^<|^(table|tr|td|div)\b/i.test(n.label)) name = n.label.replace(/[^\w .:&'()-]/g, '').trim() || name;
      }
    }
    ({ start, end } = sectionLines(text, start, end));
    if (!code.wrapLinesAsSection(start, end, name)) {
      const r = wrapSection(text, start, end, name);
      if (!code.applySourceEdits([{ start: 0, end: text.length, text: r.text }])) return say('Couldn’t mark it: the code changed meanwhile', 'error');
      code.selectOffsets(r.nameStart, r.nameEnd);
    }
    say(`Section marked (lines ${start}–${end + 2}): type its name, Tab when done. Ctrl+Alt+PageDown / PageUp step through sections`, 'ok');
  };

  const stepSections = (dir: 1 | -1) => {
    const current = getCurrent();
    if (!current || getPane() !== 'doc' || current.text === null) return;
    const code = getCode();
    const n = stepSection(outlineOf(code.getInputValue()), code.getCursorOffset(), dir);
    if (!n) return say('No sections here: Ctrl+Alt+R marks the selected lines as one');
    revealBlock(n);
  };

  const formatInput = () => {
    const current = getCurrent();
    if (!current || getPane() !== 'doc') return say('Format works on the email’s HTML');
    const code = getCode();
    const r = beautifyHtml(code.getInputValue());
    if (!r.ok) return say(r.error, 'error');
    if (!r.changed) return say('Already formatted');
    if (code.replaceInputKeepingCursor(r.text)) say('Formatted: only whitespace changed (Ctrl+Z undoes it)', 'ok');
    else say('Couldn’t format: the code changed meanwhile, try again', 'error');
  };

  const outlinePanel = createOutlinePanel({
    cls: CLS,
    outline: () => {
      const current = getCurrent();
      return current && getPane() === 'doc' && current.text !== null ? outlineOf(getCode().getInputValue()) : null;
    },
    reveal: (n) => revealBlock(n),
    fold: (n) => getCode().toggleFoldAt(n.headStart),
    move: (n, target, where) => moveSection(n, target, where),
    addSection,
  });

  const paintDrawerTitle = () => {
    const v = prefs.drawerView;
    drawerTitle.textContent = v === 'outline' ? 'Layers' : v === 'search' ? 'Search' : hasFolder() ? folderName() : 'Files';
    drawerTitle.title = v === 'files' && hasFolder() ? `${folderName()} · ${plural(getDocs().filter((x) => x.kind === 'folder').length, 'file')}` : '';
    drawerActs.hidden = v !== 'files';
  };

  const syncOutlineView = () => {
    if (!outlineShown()) return;
    const code = getCode();
    const { first, last } = code.getVisibleLines();
    if (!first) return;
    outlinePanel.setView(code.offsetOfLine(first), code.offsetOfLine(last + 1));
  };

  const paintDrawerView = () => {
    const v = prefs.drawerView;
    paintDrawerTitle();
    viewBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
    root.dataset.drawer = v;
    treeMount.hidden = v !== 'files';
    outlinePanel.el.hidden = v !== 'outline';
    const sp = getSearchPanel();
    sp.el.hidden = v !== 'search';
    if (v === 'search') sp.refresh();
    if (outlineShown()) {
      outlinePanel.refresh();
      outlinePanel.setCursor(getCode().getCursorOffset());
      syncOutlineView();
    }
  };

  const setDrawerView = (view: DrawerView) => {
    if (prefs.drawerView === view && drawerOn()) {
      isSplit() ? (prefs.drawerSplit = false) : (prefs.drawer = false);
    } else {
      prefs.drawerView = view;
      if (!drawerOn()) isSplit() ? (prefs.drawerSplit = true) : (prefs.drawer = true);
    }
    persistPrefs();
    paintDrawerView();
    paintLayout();
  };

  const paintSectionLines = () => {
    const code = getCode();
    const current = getCurrent();
    if (getPane() !== 'doc' || !current || current.text === null) return code.setSectionLines([]);
    const text = code.getInputValue();
    const lineOf = lineIndex(text);
    const marks: SectionLine[] = [];
    for (const n of flatten(outlineOf(text))) {
      if (n.kind !== 'region') continue;
      marks.push({ line: lineOf(n.headStart), kind: 'open', label: n.label });
      if (n.whole) marks.push({ line: lineOf(Math.max(n.headStart, n.end - 1)), kind: 'close', label: n.label });
    }
    code.setSectionLines(marks);
  };

  let outlineTimer = 0;
  const refreshOutlineSoon = () => {
    clearTimeout(outlineTimer);
    outlineTimer = window.setTimeout(() => {
      paintSectionLines();
      if (!outlineShown()) return;
      outlinePanel.refresh();
      syncOutlineView();
    }, 250);
  };

  let sticky: ReturnType<typeof createStickyHeader> | null = null;
  let outlineFrame = 0;
  let stickyFrame = 0;

  const mountSticky = (code: CodePaneHandle) => {
    sticky = createStickyHeader({
      cls: CLS,
      host: code.el.querySelector(`.${CLS}-input-box`) as HTMLElement,
      outline: () => {
        const current = getCurrent();
        return current && getPane() === 'doc' && current.text !== null && code.getMode() !== 'output' ? outlineOf(code.getInputValue()) : null;
      },
      topLine: () => code.getTopLine(),
      lineOf: (o) => code.lineOfOffset(o),
      offsetOf: (l) => code.offsetOfLine(l),
      reveal: (n) => revealBlock(n),
    });
  };

  const syncOutlineSoon = () => {
    cancelAnimationFrame(outlineFrame);
    outlineFrame = requestAnimationFrame(() => syncOutlineView());
  };

  const paintStickySoon = () => {
    cancelAnimationFrame(stickyFrame);
    stickyFrame = requestAnimationFrame(() => sticky?.paint());
  };

  return {
    outlinePanel,
    mountSticky,
    resetSticky: () => sticky?.reset(),
    formatInput,
    setDrawerView,
    paintDrawerTitle,
    paintDrawerView,
    refreshOutlineSoon,
    syncOutlineSoon,
    paintStickySoon,
    addSection,
    stepSections,
    dispose: () => {
      clearTimeout(outlineTimer);
      cancelAnimationFrame(outlineFrame);
      cancelAnimationFrame(stickyFrame);
    },
  };
}
