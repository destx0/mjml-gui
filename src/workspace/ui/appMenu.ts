/**
 * The app menu: a chevron beside the mahMail wordmark (projects screen and
 * editor top bar) listing every page (Projects, Send test, Studio, PNG fixer,
 * Email forensics, Compatibility guide, Release log), the open email's own places (Files, Code view,
 * Preview, Save version, Export) with their shortcuts, and the theme. In the
 * portable copy on this PC, also Check for updates (../appUpdate.ts).
 *
 * A page opens in a tab of the header (or goes to the one it has), never in a
 * new browser tab. Projects and Settings have no tab: they show in this window.
 *
 * Home and the top bar are built at different times; both read the context
 * registered here when the menu opens, so the items always match the state.
 */
import type { Editor } from 'grapesjs';
import { isCompatGuideOpen } from '../../compat/guideState';
import { cmdCodeDock, cmdCompatGuide, cmdExportMenu, cmdFinalTouch, cmdForensics, cmdPngFixer, cmdPreview, cmdReleases, cmdReviewPage, cmdSendPanel, cmdSettings, cmdStudio } from '../../core/contracts';
import { daemon } from '../../core/daemon';
import { isCodeMode, setCodeMode } from '../../codeEditor/codeMode';
import { keyHint } from '../../core/dom';
import { warmPages } from '../../core/warm';
import { hasPalette, openPalette } from '../../core/palette';
import { commandInfo } from '../../palette/catalog';
import { chordText, keysFor } from '../../palette/keys';
import { currentThemeInfo } from '../../ui/theme';
import { openThemePicker } from '../../ui/themePicker';
import { getActiveViewController } from '../../ui/views/bridge';
import { canUpdateApp, checkForAppUpdate, probeAppUpdate } from '../appUpdate';
import type { Session } from '../session';
import type { ViewTarget } from '../views/model';
import { el, icon, menu, MenuItem, W } from './kit';
import { ensureWorkspaceStyles } from './styles';

export { keyHint };

export interface AppMenuContext {
  session: Session;
  /** The projects screen is showing. */
  isHome: () => boolean;
  goHome: () => void;
  /** To the projects from any page, whatever is open over them (the router's way: closing the pages one by one goes back to the one under them). */
  toProjects?: () => void;
  /** The open project's files popover, under `anchor`. */
  openFiles?: (anchor: HTMLElement) => void;
  /** Save a version (the top bar's ⌘S). */
  saveVersion?: () => void;
  /** Workspace settings (projects screen). */
  settings?: () => void;
}

/** The app's name, as a typographic wordmark (italic serif + sans + coral i-dot). */
export const BRAND_MARK =
  `<span class="${W}-wordmark" aria-label="mahMail">` +
  `<span class="${W}-wm-mah" aria-hidden="true">mah</span>` +
  `<span class="${W}-wm-mail" aria-hidden="true">Ma<span class="${W}-wm-i">ı</span>l</span>` +
  `</span>`;

const contexts = new WeakMap<Editor, AppMenuContext>();

export function setAppMenuContext(editor: Editor, ctx: Partial<AppMenuContext> & Pick<AppMenuContext, 'session'>) {
  const was = contexts.get(editor);
  contexts.set(editor, { isHome: () => false, goHome: () => undefined, ...was, ...ctx } as AppMenuContext);
}

/** Is a project (not the shared library) open to add files to? */
export const hasOpenProject = (editor: Editor) => {
  const project = contexts.get(editor)?.session.state.project;
  return !!project && !project.isLibrary;
};

/** A palette command's shortcut now (Settings → Keyboard shortcuts can change it). */
const keyOf = (id: string) => chordText(keysFor(id, commandInfo(id)?.keys)[0] || '');

/** The menu's items for the current state. */
export function appMenuItems(editor: Editor, anchor: HTMLElement): MenuItem[] {
  // One of them is opened next.
  void warmPages();
  const ctx = contexts.get(editor);
  const home = ctx?.isHome() ?? false;
  const project = ctx?.session.state.project;
  const run = (cmd: string, opts?: Record<string, unknown>) => () => editor.runCommand(cmd, opts);
  const theme = currentThemeInfo();
  // A full-screen page (Studio, PNG fixer, Send test, the guide) covers the projects list.
  const pages = [cmdStudio, cmdPngFixer, cmdForensics, cmdFinalTouch, cmdReviewPage, cmdSendPanel, cmdSettings, cmdReleases].filter((c) => editor.Commands.isActive(c));
  const covered = pages.length > 0 || isCompatGuideOpen();
  const page = (target: ViewTarget, cmd: string) => () => {
    const views = getActiveViewController();
    return views ? void views.openTarget(target) : editor.runCommand(cmd);
  };
  const items: MenuItem[] = [
    { label: 'Projects', icon: 'folder', checked: home && !covered, run: () => (ctx?.toProjects ?? ctx?.goHome)?.() },
    // Send test sends the open design (or .eml files) and sits over an open email.
    { label: 'Send test', icon: 'send', disabled: !project, run: page({ kind: 'send' }, cmdSendPanel) },
    { label: 'Studio', icon: 'studio', run: page({ kind: 'studio' }, cmdStudio) },
    { label: 'Final Touch', icon: 'star', run: page({ kind: 'final' }, cmdFinalTouch) },
    { label: 'PNG fixer', icon: 'tImage', run: page({ kind: 'png' }, cmdPngFixer) },
    { label: 'Email forensics', icon: 'inspect', run: page({ kind: 'forensics' }, cmdForensics) },
    // Emails gone through with an agent, on this computer only (tools/reviews/).
    ...(daemon() ? [{ label: 'Review', icon: 'review' as const, run: page({ kind: 'review' }, cmdReviewPage) }] : []),
    { label: 'Compatibility guide', icon: 'guide', run: page({ kind: 'compat', tab: 'features' }, cmdCompatGuide) },
  ];
  hasPalette() &&
    items.unshift(
      { label: 'Search…', icon: 'search', hint: keyOf('palette.files'), run: () => openPalette('') },
      { label: 'All commands…', icon: 'more', hint: keyOf('palette.commands'), run: () => openPalette('>') },
      { separator: true, label: '' },
    );
  // The open email's own places, while it is what shows.
  if (project && !home && !covered) {
    items.push(
      { separator: true, label: '' },
      { label: 'Files…', icon: 'layers', run: () => ctx?.openFiles?.(anchor) },
      { label: 'Code view', icon: 'code', hint: keyHint('`'), checked: editor.Commands.isActive(cmdCodeDock), run: () => (editor.Commands.isActive(cmdCodeDock) ? editor.stopCommand(cmdCodeDock) : editor.runCommand(cmdCodeDock)) },
      { label: 'Full-page code', icon: 'fullscreen', hint: keyOf('code.full'), checked: isCodeMode(editor), run: () => setCodeMode(editor, !isCodeMode(editor)) },
      { label: 'Preview', icon: 'eye', checked: editor.Commands.isActive(cmdPreview), hint: keyOf('view.preview'), run: () => (editor.Commands.isActive(cmdPreview) ? editor.stopCommand(cmdPreview) : editor.runCommand(cmdPreview)) },
      { label: 'Save version', icon: 'history', hint: keyHint('S'), run: () => ctx?.saveVersion?.() },
      { label: 'Export…', icon: 'export', run: run(cmdExportMenu) },
    );
  }
  items.push({ separator: true, label: '' }, { label: 'Theme…', icon: 'palette', hint: theme.name, run: () => void openThemePicker() });
  items.push({ label: 'Settings…', icon: 'settings', checked: editor.Commands.isActive(cmdSettings), run: run(cmdSettings) });
  items.push({ label: 'Release log', icon: 'release', checked: editor.Commands.isActive(cmdReleases), run: page({ kind: 'releases' }, cmdReleases) });
  // The portable copy on this PC (node serve.js): update it in place.
  canUpdateApp() && items.push({ label: 'Check for updates', icon: 'import', run: () => void checkForAppUpdate() });
  // How to put mahMail on a Windows PC (the one-line installs; a static page beside the app).
  items.push({ label: 'Install on a PC…', icon: 'desktop', run: () => void window.open('/install', '_blank', 'noopener') });
  return items;
}

/**
 * The wordmark (to Projects) and the app menu chevron, for full-screen pages.
 * `leave` closes the page first.
 */
export function brandBar(editor: Editor, leave: () => void = () => undefined): HTMLElement {
  ensureWorkspaceStyles();
  const logo = el('button', { type: 'button', class: `${W}-brand`, title: 'All projects', 'aria-label': 'mahMail — all projects' }) as HTMLButtonElement;
  logo.innerHTML = BRAND_MARK;
  logo.addEventListener('click', () => {
    leave();
    contexts.get(editor)?.goHome();
  });
  return el('div', { class: `${W}-brandbar` }, logo, appMenuButton(editor));
}

/**
 * The shared header's wordmark and chevron (src/ui/kit/AppHeader.svelte), wired
 * to Projects and the app menu. `leave` closes the page first.
 */
export function appHeaderLinks(editor: Editor, leave: () => void = () => undefined) {
  void probeAppUpdate();
  return {
    onHome: () => {
      leave();
      contexts.get(editor)?.goHome();
    },
    onMenu: (anchor: HTMLElement) => menu(anchor, appMenuItems(editor, anchor)),
  };
}

/** The chevron that opens the app menu. */
export function appMenuButton(editor: Editor): HTMLButtonElement {
  const btn = el('button', { type: 'button', class: `${W}-appmenu`, title: 'Pages and shortcuts', 'aria-label': 'Pages and shortcuts', 'aria-haspopup': 'menu' }, icon('chevron')) as HTMLButtonElement;
  void probeAppUpdate();
  btn.addEventListener('click', () => {
    if (btn.getAttribute('aria-expanded') === 'true') return;
    // The update probe (started with the button) has answered long before a click.
    menu(btn, appMenuItems(editor, btn));
  });
  return btn;
}
