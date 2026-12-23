/**
 * Studio outline (Layers), sticky header, section marking/navigation,
 * drawer view switching (Files | Layers | Search | Changes | Graph), and HTML formatting.
 */
import { plural } from '../../core/dom';
import { beautifyHtml } from '../../codeEditor/beautify';
import { CodePaneHandle } from '../../codeEditor/codePane';
import type { OutlineNode } from '../../codeEditor/outline';
import { createSections } from '../../codeEditor/sections';
import { StudioDom } from './domBuilder';
import { CLS, Doc, DrawerView, Prefs } from './types';

export interface OutlineControllerDeps {
  dom: StudioDom;
  getSearchPanel: () => { el: HTMLElement; refresh: () => void };
  getVersions: () => { changesEl: HTMLElement; graphEl: HTMLElement; shown: (view: DrawerView) => void };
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
    getVersions,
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

  const isEmail = () => !!getCurrent() && getPane() === 'doc' && getCurrent()!.text !== null;

  const revealBlock = (n: OutlineNode) => {
    if (!prefs.left) {
      prefs.left = true;
      persistPrefs();
      paintLayout();
    }
    getCode().revealOffset(n.headStart, n.headEnd);
    jumpPreviewTo(n.headStart);
  };

  const sections = createSections({
    code: getCode,
    active: isEmail,
    editable: () => getCode().getMode() === 'output' && getCode().setMode('input'),
    reveal: revealBlock,
    shown: outlineShown,
    say,
  });
  const outlinePanel = sections.panel;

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

  const paintDrawerTitle = () => {
    const v = prefs.drawerView;
    drawerTitle.textContent = v === 'outline' ? 'Layers' : v === 'search' ? 'Search' : v === 'changes' ? 'Changes' : v === 'graph' ? 'Graph' : hasFolder() ? folderName() : 'Files';
    drawerTitle.title = v === 'files' && hasFolder() ? `${folderName()} · ${plural(getDocs().filter((x) => x.kind === 'folder').length, 'file')}` : '';
    drawerActs.hidden = v !== 'files';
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
    const { changesEl, graphEl, shown } = getVersions();
    changesEl.hidden = v !== 'changes';
    graphEl.hidden = v !== 'graph';
    shown(v);
    if (outlineShown()) sections.show();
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

  return {
    outlinePanel,
    mountSticky: (code: CodePaneHandle) => sections.mountSticky(code.el.querySelector(`.${CLS}-input-box`) as HTMLElement, () => code.getMode() !== 'output'),
    resetSticky: sections.resetSticky,
    formatInput,
    setDrawerView,
    paintDrawerTitle,
    paintDrawerView,
    refreshOutlineSoon: sections.refreshSoon,
    scrolled: sections.scrolled,
    paintStickySoon: sections.paintStickySoon,
    addSection: sections.add,
    stepSections: sections.step,
    dispose: sections.dispose,
  };
}
