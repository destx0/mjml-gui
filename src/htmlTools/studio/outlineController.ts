/**
 * Studio outline (Layers), sticky header, section marking/navigation,
 * drawer view switching (Files | Layers | Search | Changes | Graph), and HTML formatting.
 */
import { beautifyHtml } from '../../codeEditor/beautify';
import { repairStrayBrackets } from '../../codeEditor/htmlChecks';
import { repairOutlookComments } from '../../codeEditor/outlookComments';
import { CodePaneHandle } from '../../codeEditor/codePane';
import type { OutlineNode } from '../../codeEditor/outline';
import { createSections } from '../../codeEditor/sections';
import { CLS, Doc, DrawerView } from './types';
import type { StudioUi } from './ui.svelte';

export interface OutlineControllerDeps {
  ui: StudioUi;
  getSearchPanel: () => { refresh: () => void };
  getVersions: () => { shown: (view: DrawerView) => void };
  getCode: () => CodePaneHandle;
  getCurrent: () => Doc | null;
  getPane: () => 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  persistPrefs: () => void;
  paintLayout: () => void;
  jumpPreviewTo: (offset: number) => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createOutlineController(deps: OutlineControllerDeps) {
  const { ui, getSearchPanel, getVersions, getCode, getCurrent, getPane, persistPrefs, paintLayout, jumpPreviewTo, say } = deps;
  const { prefs } = ui;

  const outlineShown = () => ui.drawerOn && prefs.drawerView === 'outline';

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
    // Broken Outlook comments first: they would read as text.
    const outlook = repairOutlookComments(code.getInputValue());
    const extra = repairStrayBrackets(outlook.text);
    const r = beautifyHtml(extra.text);
    if (!r.ok) return say(r.error, 'error');
    if (!r.changed && !outlook.count && !extra.count) return say('Already formatted');
    const fixed = [
      outlook.count && `${outlook.count} broken Outlook comment${outlook.count > 1 ? 's' : ''} repaired`,
      extra.count && `${extra.count} extra > removed`,
    ].filter(Boolean);
    if (code.replaceInputKeepingCursor(r.text)) say(`Formatted: ${fixed.length ? `${fixed.join(', ')}, otherwise ` : ''}only whitespace changed (Ctrl+Z undoes it)`, 'ok');
    else say('Couldn’t format: the code changed meanwhile, try again', 'error');
  };

  /** The view just shown reads what it lists. */
  const paintDrawerView = () => {
    const v = prefs.drawerView;
    if (v === 'search') getSearchPanel().refresh();
    getVersions().shown(v);
    if (outlineShown()) sections.show();
  };

  /** Shows it; again: closes the drawer. */
  const setDrawerView = (view: DrawerView) => {
    ui.drawerOn = prefs.drawerView !== view || !ui.drawerOn;
    prefs.drawerView = view;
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
    paintDrawerView,
    refreshOutlineSoon: sections.refreshSoon,
    scrolled: sections.scrolled,
    paintStickySoon: sections.paintStickySoon,
    addSection: sections.add,
    stepSections: sections.step,
    dispose: sections.dispose,
  };
}
