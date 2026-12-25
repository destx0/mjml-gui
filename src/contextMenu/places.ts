/**
 * What every place of the app offers: the header's parts, the status bar, the
 * panels, and the pages themselves. The innermost place under the pointer
 * answers, and says on top what it is; one with nothing to offer now leaves it
 * to what is around it, in the end to the page. Things with a list of their
 * own (files, versions, emails to send) say theirs with `setContext`.
 */
import { type MenuAt, type MenuItem, titled } from '../core/contextMenu';
import { type PaletteItem, activePlaces, availableCommands } from '../core/palette';
import type { UiIconName } from '../icons';
import { type CommandId, commandInfo } from '../palette/catalog';
import { recordKeys } from '../palette/recorder';
import { ALL_COMMANDS, type Entry, choicesOf, commandItems } from './commands';
import { copyText } from './text';

type Entries = Entry[] | ((el: HTMLElement, now: PaletteItem[]) => Entry[]);
interface Part {
  at: string;
  name: string | ((el: HTMLElement) => string);
  icon: UiIconName;
  list: Entries;
}

/* ---------- entries used in more places ---------- */

/** The shortcut of what this button does. */
const keys = (id: CommandId): Entry => ({ label: 'Change its shortcut…', icon: 'keyboard', run: () => recordKeys({ ...commandInfo(id)!, id }) });
/** What a click on the thing itself does. */
const press = (el: HTMLElement, label: string, icon?: UiIconName, disabled?: boolean): Entry => ({ label, icon, disabled, run: () => el.click() });
const textOf = (el: Element) => (el.textContent || '').replace(/\s+/g, ' ').trim();
const nameOf = (el: Element) => el.getAttribute('aria-label') || textOf(el);
const isOn = (el: Element) => ['aria-checked', 'aria-pressed', 'aria-selected'].some((a) => el.getAttribute(a) === 'true') || el.getAttribute('data-state') === 'on' || el.getAttribute('data-state') === 'checked';
/** A command's choices, here and now. */
const choices = (id: CommandId, now: PaletteItem[]): MenuItem[] => {
  const got = choicesOf(id, '', now)?.items;
  return Array.isArray(got) ? got : [];
};

const PAGES: Entry[] = ['go.editor', 'go.projects', 'go.studio', 'go.send', 'go.png', 'go.compat', 'go.settings', 'go.shortcuts', 'go.library'];
const GO: Entry = { sub: 'Go to', icon: 'arrowLeft', list: PAGES };
const tail = (): Entry[] => ['-', ['palette.files', 'Search…'], ALL_COMMANDS(), GO, ['app.close', 'Close this page']];

const NEW: Entry = { sub: 'New', icon: 'plus', list: ['file.newEmail', 'file.newComponent', 'file.newStylesheet', 'file.newShared', '-', 'file.import', 'file.paste'] };
const EXPORTS: Entry[] = ['export.copy', '-', 'export.html', 'export.vm', 'export.eml', 'export.emlAll', 'export.source', '-', 'export.urls', ['export.menu', 'Everything about it…']];
const EXPORT: Entry = { sub: 'Export', icon: 'export', list: EXPORTS };
const BRANCH: Entry[] = ['branch.switch', 'branch.new', 'branch.merge', '-', 'version.changes', 'version.graph', '-', 'branch.delete'];
const VERSIONS: Entry = { sub: 'Versions', icon: 'history', list: ['version.save', 'version.changes', 'version.history', 'version.graph', '-', 'branch.switch', 'branch.new', 'branch.merge'] };
const WIDTHS: Entry[] = ['view.desktop', 'view.tablet', 'view.mobile', '-', ['view.width', 'Another width…']];
const PANELS: Entry[] = [['view.code', 'Code sidebar'], ['view.design', 'Design panel']];
const STUDIO_FILES: Entry[] = ['studio.new', 'studio.add', '-', 'studio.folder', 'studio.sync', '-', 'studio.dataAdd', 'studio.cidMap', '-', 'studio.zip', '-', 'studio.closeFolder'];
const STUDIO_CASE: Entry[] = ['studio.case', 'studio.caseNext', 'studio.casePrev', '-', 'studio.data', 'studio.dataPanel', 'studio.dataOpen', 'studio.derived', '-', 'studio.dataAdd', '-', 'studio.eml', 'studio.emlAll', 'studio.casesSave', '-', 'studio.dataRemove'];
const STUDIO_ZOOM: Entry[] = ['studio.zoomIn', 'studio.zoomOut', 'studio.zoomFit'];

const VIEWS: Record<string, [string, Entry[]]> = {
  files: ['Files', ['code.files', '-', 'file.newEmail', 'file.newComponent', 'file.newStylesheet', 'file.newShared', '-', 'file.import', 'file.paste', '-', 'project.vscode']],
  layers: ['Layers', ['code.layers', ['palette.symbols', 'Go to an element…'], '-', 'code.section', 'code.sectionNext', 'code.sectionPrev', '-', 'code.pin', 'code.pinNext', 'code.pinPrev']],
  search: ['Search', ['code.search', '-', ['palette.text', 'Search from the palette…'], 'palette.classes', 'palette.last']],
  changes: ['Changes', ['version.changes', 'version.save', '-', 'version.history']],
  graph: ['Graph', ['version.graph', 'version.file', '-', ...BRANCH.slice(0, 3)]],
};
const STUDIO_VIEWS: Record<string, [string, Entry[]]> = {
  files: ['Files', ['studio.files', '-', ...STUDIO_FILES]],
  outline: ['Layers', ['studio.outline', '-', 'studio.section', 'studio.sectionNext', 'studio.sectionPrev', '-', 'studio.pin', 'studio.pinNext', 'studio.pinPrev']],
  search: ['Search', ['studio.search', '-', 'studio.zip']],
  changes: VIEWS.changes,
  graph: VIEWS.graph,
};
const viewIcon: Record<string, UiIconName> = { files: 'folder', layers: 'layers', outline: 'layers', search: 'search', changes: 'compare', graph: 'branch' };
const viewPart = (at: string, views: Record<string, [string, Entry[]]>): Part[] => Object.entries(views).map(([id, [name, list]]) => ({ at: `${at}[data-view="${id}"]`, name, icon: viewIcon[id], list }));

const RIGHT_TABS: [string, string, UiIconName, Entries][] = [
  ['design', 'Design', 'settings', ['view.tab.design', ['view.find.design', 'Search it'], '-', 'edit.class', 'edit.replace']],
  ['elements', 'Elements', 'blocks', ['view.tab.elements', ['view.find.elements', 'Search it'], '-', 'edit.insert', 'file.newComponent', 'go.library']],
  ['history', 'History', 'history', ['version.history', '-', 'version.save', 'version.changes', 'version.graph', '-', 'branch.switch']],
  ['data', 'Data', 'data', ['view.tab.data', 'view.data', '-', 'view.scenario', 'view.scenarioNext', 'view.scenarioPrev', '-', 'view.dataImport', 'export.emlAll']],
  ['inspector', 'Inspector', 'inspect', ['view.tab.inspector', 'view.inspect', '-', keys('view.tab.inspector')]],
];

/* ---------- every page's header ---------- */

const HEADER: Part[] = [
  { at: '.mjws-brand, button[aria-label^="mahMail"], a[aria-label^="mahMail"]', name: 'mahMail', icon: 'mail', list: ['go.projects', 'project.new', 'project.open', '-', 'app.update', 'go.install', 'app.reload', { label: 'Open in another tab', icon: 'fullscreen', run: () => void window.open(location.href, '_blank', 'noopener') }] },
  { at: '.mjws-appmenu, [aria-label="Pages and shortcuts"]', name: 'Pages', icon: 'layers', list: [...PAGES, '-', 'app.theme'] },
  { at: '.mah-search', name: 'Search', icon: 'search', list: ['palette.files', 'palette.commands', 'palette.symbols', 'palette.classes', 'palette.text', '-', 'palette.last', 'palette.help', '-', keys('palette.files')] },
  { at: 'header [aria-label^="Close"]', name: 'Close', icon: 'close', list: [['app.close', 'Close this page'], 'go.editor', 'go.projects'] },
];

/** Between the parts of a header: the page as a whole. */
const APPEARANCE: Entry[] = ['app.theme', 'view.fullscreen', '-', ['palette.files', 'Search…'], GO, '-', ['go.settings', 'Settings'], ['app.close', 'Close this page']];

/* ---------- the email editor ---------- */

const EDITOR: Part[] = [
  { at: '.mjws-trail-step', name: textOf, icon: 'mail', list: (el) => [press(el, 'Go back to it', 'arrowLeft'), 'go.previous'] },
  { at: '.mjws-crumb, .mjws-trail', name: (el) => textOf(el.querySelector('.mjws-crumb-name') || el), icon: 'mail', list: ['go.back', 'go.previous', '-', ['file.rename', 'Rename…'], ['file.duplicate', 'Duplicate'], ['file.toLibrary', 'Share in the library'], ['file.vscode', 'Open in VS Code'], '-', NEW, EXPORT, VERSIONS, '-', ['file.delete', 'Delete…']] },
  { at: '.mjws-branch', name: textOf, icon: 'branch', list: BRANCH },
  { at: '.mjws-save', name: 'Versions', icon: 'history', list: ['version.save', 'version.changes', '-', 'version.history', 'version.graph', '-', 'branch.switch', 'branch.new'] },
  { at: '.mjws-mode', name: 'Canvas, code or preview', icon: 'eye', list: (el) => [...Array.from(el.querySelectorAll<HTMLElement>('button')).map((b): Entry => ({ label: textOf(b), checked: isOn(b), run: () => b.click() })), '-', ['view.code', 'Code beside the canvas'], '-', keys('code.full')] },
  { at: '[role="button"][aria-label="Undo"], [role="button"][aria-label="Redo"]', name: 'Undo and redo', icon: 'undo', list: ['edit.undo', 'edit.redo', '-', 'version.changes', 'version.history'] },
  { at: '.mjml-export-btn', name: 'Export', icon: 'export', list: [...EXPORTS, '-', 'go.send'] },
  { at: '.mjml-more-btn', name: 'View', icon: 'more', list: ['view.preview', 'view.fullscreen', 'view.outlines', '-', ['file.vscode', 'Open in VS Code'], 'project.vscode'] },
  { at: '.gjs-pn-commands, .gjs-pn-options', name: 'mahMail', icon: 'mail', list: [...PANELS, 'view.preview', '-', ...APPEARANCE] },

  // The right panel.
  ...RIGHT_TABS.map(([id, name, icon, list]): Part => ({ at: `.mjf-tab[data-tab="${id}"]`, name, icon, list: [...(list as Entry[]), '-', ['view.design', 'Panel open']] })),
  { at: '.mjf-tabs-act', name: 'Pick an element to inspect', icon: 'inspect', list: ['view.inspect', 'view.tab.inspector', '-', keys('view.inspect')] },
  { at: '[data-test-data]', name: 'Test data', icon: 'data', list: ['view.data', 'view.scenario', 'view.scenarioNext', 'view.scenarioPrev', '-', 'view.dataImport', '-', 'export.eml', 'export.emlAll'] },
  { at: '.mjf-right', name: 'Side panel', icon: 'panelRight', list: ['view.tab.design', 'view.tab.elements', 'version.history', 'view.tab.data', 'view.tab.inspector', '-', ['view.design', 'Panel open']] },

  // The status bar.
  ...viewPart('.mjml-dock-act', VIEWS),
  { at: '.mjf-status-pane-l .mjf-status-toggle', name: 'Code sidebar', icon: 'panelLeft', list: ['view.code', 'code.full', '-', 'code.source', 'code.html', '-', 'code.files', 'code.layers', '-', keys('view.code')] },
  { at: '.mjf-status-toggle', name: 'Design panel', icon: 'panelRight', list: ['view.design', '-', 'view.tab.design', 'view.tab.elements', 'view.tab.data', 'view.tab.inspector', '-', keys('view.design')] },
  { at: '.mjd-tier', name: (el) => textOf(el), icon: 'mobile', list: (el) => [press(el, 'Show the email at this size', 'eye'), '-', ['view.width', 'Another width…'], 'view.scale', '-', ['view.client', 'See it in an inbox'], '-', keys(`view.${(el.dataset.tier || 'mobile') as 'mobile'}`)] },
  { at: '.mjd-scale-chip', name: 'Zoom', icon: 'search', list: (_, now) => choices('view.scale', now) },
  { at: '.mjd-chip', name: 'Canvas width', icon: 'ruler', list: WIDTHS },
  { at: '.mjd-client-btn', name: 'Inboxes', icon: 'inbox', list: ['view.client', '-', 'emu.shown', 'emu.order', 'emu.reset', '-', 'emu.worker', '-', 'compat.email'] },
  { at: '.mjd-dark-btn', name: 'Dark mode', icon: 'moon', list: ['view.dark', '-', ['view.client', 'See it in an inbox'], '-', keys('view.dark')] },
  { at: '.mjml-dock-compat', name: 'Compatibility', icon: 'guide', list: ['compat.email', 'compat.feature', '-', 'compat.level', 'compat.rules', '-', 'go.compat'] },
  { at: '.mjml-dock-problems', name: 'Problems', icon: 'alert', list: ['code.problems', 'studio.problems', '-', 'compat.level', 'compat.rules', '-', 'code.format', 'studio.format'] },
  { at: '.mjf-status', name: 'Status bar', icon: 'panelLeft', list: [...PANELS, '-', ['view.preview', 'Preview alone'], 'view.fullscreen', '-', 'app.theme'] },

  // The code sidebar.
  { at: '.mjml-dock-style-tab', name: (el) => textOf(el).replace(/×$/, ''), icon: 'style', list: ['code.format', '-', ['palette.classes', 'Find a CSS class…'], 'file.newStylesheet', '-', ['code.closeStyle', 'Close it']] },
  { at: '.mjml-dock-tab', name: textOf, icon: 'code', list: (el) => (/^html$/i.test(textOf(el)) ? ['code.html', 'export.copy', 'export.html', '-', 'export.urls', '-', 'code.full'] : ['code.source', 'code.format', 'code.problems', '-', ['export.source', 'Download it'], ['file.vscode', 'Open in VS Code'], '-', 'code.full']) },
  { at: '.mjml-dock-format', name: 'Format', icon: 'code', list: ['code.format', '-', keys('code.format')] },
  { at: '.mjml-dock-apply', name: 'Apply', icon: 'check', list: ['code.apply', '-', keys('code.apply')] },
  { at: '.mjml-dock-fullscreen', name: 'Code on the whole page', icon: 'fullscreen', list: ['code.full', '-', keys('code.full')] },
  { at: '.mjml-dock-copy', name: 'Copy', icon: 'copy', list: ['export.copy', '-', 'export.html', 'export.vm'] },
  { at: '.mjml-dock-bar', name: 'Code', icon: 'code', list: ['code.source', 'code.html', '-', 'code.format', 'code.problems', 'code.colors', '-', 'code.full', ['view.code', 'Code sidebar']] },
  { at: '.mjws-uses', name: 'Used by this file', icon: 'link', list: (el) => [press(el.querySelector<HTMLElement>('.mjws-uses-head')!, 'Show or hide the list', 'eye'), '-', ['palette.classes', 'Find a CSS class…'], 'file.newComponent'] },
  { at: '.mjf-left .mjws-tree-wrap', name: 'Files', icon: 'folder', list: VIEWS.files[1].slice(2) },
];

/** In the editor's code sidebar and in Studio alike. */
const SHARED: Part[] = [
  { at: '.mhw-outline', name: 'Layers', icon: 'layers', list: ['code.section', 'code.sectionNext', 'code.sectionPrev', '-', 'code.pin', 'code.pinNext', 'code.pinPrev', 'studio.section', 'studio.sectionNext', 'studio.sectionPrev', '-', 'studio.pin', 'studio.pinNext', 'studio.pinPrev'] },
  { at: '.mhw-search', name: 'Search', icon: 'search', list: (el) => [press(el.querySelector<HTMLElement>('.mhw-search-twist')!, 'Replace as well', 'swap'), '-', ['palette.text', 'Search from the palette…'], 'palette.last', '-', 'studio.zip'] },
  { at: '[data-changes]', name: 'Changes', icon: 'compare', list: ['version.save', 'version.history', '-', ...BRANCH.slice(0, 3)] },
  { at: '[data-branch]', name: textOf, icon: 'branch', list: BRANCH },
  { at: '[data-graph]', name: 'Versions', icon: 'history', list: ['version.save', 'version.changes', '-', ...BRANCH.slice(0, 3)] },
  { at: '[data-no-versions]', name: 'Versions', icon: 'history', list: ['studio.folder'] },
];

/* ---------- the other pages ---------- */

const STUDIO: Part[] = [
  { at: '[data-top] [data-file]', name: textOf, icon: 'mail', list: [['palette.files', 'Go to another file…'], 'studio.recent', '-', 'studio.save', 'studio.copy', 'studio.download', 'studio.send', '-', 'studio.new', 'studio.add', '-', 'version.file', '-', 'studio.remove'] },
  { at: '[data-top] [data-version-save]', name: 'Version', icon: 'branch', list: ['version.save', 'version.changes', 'version.file', 'version.graph', '-', ...BRANCH.slice(0, 3), '-', keys('version.save')] },
  { at: '[data-top] [data-clients]', name: 'Clients and tools', icon: 'panelRight', list: ['studio.right', 'studio.left', 'studio.drawer', '-', keys('studio.right')] },
  { at: '[data-top] [aria-label^="Copy the output"]', name: 'Copy', icon: 'copy', list: ['studio.copy', 'studio.output', '-', 'studio.tools', '-', keys('studio.copy')] },
  { at: '[data-top] [aria-label^="Download the output"]', name: 'Download', icon: 'export', list: ['studio.download', 'studio.zip', '-', 'studio.eml', 'studio.emlAll', '-', keys('studio.download')] },
  { at: '[data-top]', name: 'Studio', icon: 'studio', list: ['studio.left', 'studio.right', 'studio.drawer', '-', ...APPEARANCE] },
  ...viewPart('[data-drawer] ', STUDIO_VIEWS),
  { at: '[data-drawer] [data-add]', name: 'New', icon: 'plus', list: ['studio.new', 'studio.add', '-', 'studio.dataAdd'] },
  { at: '.mhw-tree', name: 'Files', icon: 'folder', list: STUDIO_FILES },
  { at: '[data-drawer]', name: 'Side panel', icon: 'panelLeft', list: ['studio.files', 'studio.outline', 'studio.search', 'version.changes', 'version.graph', '-', 'studio.drawer'] },
  { at: '[data-code-head]', name: 'Code', icon: 'code', list: ['studio.input', 'studio.output', 'studio.split', '-', 'studio.format', 'studio.wrap', 'studio.problems', '-', 'studio.sync.scroll', 'studio.left'] },
  { at: '.mhw-out-sub', name: 'Output', icon: 'code', list: ['studio.copy', 'studio.download', '-', 'studio.tools', 'studio.split'] },
  { at: '[data-case-view]', name: 'Test data', icon: 'data', list: STUDIO_CASE },
  { at: '.mhw-insp', name: 'Inspector', icon: 'inspect', list: ['studio.pick', '-', ['studio.inspector', 'Inspector open']] },
  { at: '.mhw-wg-grip', name: 'Preview width', icon: 'ruler', list: ['studio.ruler', '-', ...STUDIO_ZOOM] },
  { at: '.mhw [data-empty]', name: 'No email open', icon: 'mail', list: ['studio.folder', 'studio.add', 'studio.new'] },
  { at: '.mhw-stage', name: 'Preview', icon: 'eye', list: ['studio.client', 'studio.all', 'studio.clients', 'studio.dark', '-', ...STUDIO_ZOOM, 'studio.ruler', '-', 'studio.findings', 'studio.rerender', 'studio.pick', '-', 'studio.send'] },
  { at: '[data-worker]', name: 'Outlook worker', icon: 'desktop', list: ['studio.worker', 'studio.engine', '-', 'emu.workerStart', 'emu.workerStop', 'emu.workerRestart', 'emu.worker'] },
  {
    at: '[data-tool]',
    name: (el) => textOf(el.querySelector('button')!),
    icon: 'settings',
    list: (el, now) => {
      const id = `studio.tool.${el.dataset.tool}` as CommandId;
      const more = el.querySelector<HTMLElement>('[aria-label$=" settings"]');
      return [now.some((c) => c.id === id) && ([id, isOn(el.querySelector('[role="switch"]')!) ? 'Turn it off' : 'Turn it on'] as [CommandId, string]), more && press(more, 'Its settings…', 'settings'), '-', 'studio.tools', '-', ...(commandInfo(id) ? [keys(id)] : [])];
    },
  },
  { at: '[data-tools]', name: 'Tools', icon: 'settings', list: ['studio.tools', '-', 'studio.output', 'studio.copy', 'studio.download'] },
  { at: '[data-clients-card] [role="tab"]', name: nameOf, icon: 'inbox', list: (el) => [press(el, 'Show its inboxes', 'eye'), '-', 'emu.shown', 'emu.order', 'emu.reset'] },
  { at: '[data-clients-card]', name: 'Clients', icon: 'inbox', list: ['studio.all', 'studio.clients', 'studio.dark', 'studio.rerender', '-', 'emu.shown', 'emu.order', 'emu.reset', '-', ['studio.right', 'Panel open']] },
];

const SEND: Part[] = [
  { at: '[data-send] [data-emails]', name: 'Emails', icon: 'mail', list: ['send.all', 'send.none', '-', 'send.add', 'send.folder', 'send.refresh', '-', 'send.closeFolder'] },
  { at: '[data-send] [data-to]', name: 'Send to', icon: 'mail', list: ['send.to', '-', 'send.go'] },
  { at: '[data-send] [data-go]', name: 'Send', icon: 'send', list: ['send.go', 'send.to', '-', ['go.settings', 'Sending settings']] },
  { at: '[data-send] [data-note]', name: 'Sending', icon: 'send', list: [['go.settings', 'Settings…']] },
  { at: '[data-send] iframe, [data-send] [aria-label="View"]', name: 'Message', icon: 'eye', list: (_, now) => [...choices('send.view', now), '-', 'send.go'] },
  { at: '[data-send] header', name: 'Send', icon: 'send', list: APPEARANCE },
];

const PNG: Part[] = [
  { at: '[data-page="png"] [aria-label="Sources"] [role="option"]', name: (el) => textOf(el.querySelector('.truncate-1') || el).slice(0, 40), icon: 'tImage', list: ['png.copy', 'png.download', '-', ['png.fit', 'Fit inside'], ['png.fill', 'Fill'], 'png.applyAll', 'png.reset', '-', 'png.remove'] },
  { at: '[data-page="png"] [aria-label="Sources"]', name: 'Images', icon: 'tImage', list: ['png.add', 'png.zip', '-', 'png.applyAll', 'png.next'] },
  { at: '[data-page="png"] [data-section="Canvas"]', name: 'Canvas', icon: 'ruler', list: ['png.size', '-', 'png.fit', 'png.fill', 'png.align', '-', 'png.grid'] },
  { at: '[data-page="png"] [data-section="Export"]', name: 'Export', icon: 'export', list: ['png.download', 'png.copy', 'png.zip'] },
  { at: '[data-page="png"] [data-section]:not([data-section="Export"])', name: (el) => textOf(el.querySelector('h3') || el), icon: 'settings', list: ['png.left', 'png.right', 'png.flipH', 'png.flipV', '-', 'png.align', '-', 'png.applyAll', 'png.reset'] },
  { at: '[data-page="png"] header [title^="Copy"]', name: 'Copy', icon: 'copy', list: ['png.copy', '-', keys('png.copy')] },
  { at: '[data-page="png"] header [data-download]', name: 'Download', icon: 'export', list: ['png.download', 'png.zip', '-', keys('png.download')] },
  { at: '[data-page="png"] header', name: 'PNG fixer', icon: 'tImage', list: APPEARANCE },
  { at: '[data-page="png"] [data-empty]', name: 'No image yet', icon: 'tImage', list: ['png.add'] },
];

const SETTINGS: Part[] = [
  { at: '[data-page="settings"] nav [data-section]', name: textOf, icon: 'settings', list: (el) => [press(el, 'Show these settings', 'eye'), '-', 'app.changed', ['go.shortcuts', 'Keyboard shortcuts']] },
  { at: '[data-page="settings"] [data-settings-section="shortcuts"]', name: 'Keyboard shortcuts', icon: 'keyboard', list: ['app.changed', 'palette.commands', '-', 'app.settingsExport'] },
  { at: '[data-page="settings"] [data-settings-section="storage"]', name: 'Storage and reset', icon: 'reset', list: ['app.settingsExport', 'app.settingsImport', '-', 'app.settingsReset'] },
  { at: '[data-page="settings"] header', name: 'Settings', icon: 'settings', list: ['app.changed', '-', ...APPEARANCE] },
];

const COMPAT: Part[] = [
  { at: '[data-page="compat"] button[aria-label^="Only features that fail"]', name: (el) => nameOf(el).replace(/^.* in /, ''), icon: 'inbox', list: (el) => [press(el, isOn(el) ? 'Show every feature again' : 'Only what fails there', 'eye'), '-', 'emu.shown', 'emu.order'] },
  { at: '[data-page="compat"] [data-detail]', name: (el) => textOf(el.querySelector('h1, h2') || el).slice(0, 40), icon: 'guide', list: (el) => [{ label: 'Copy its name', icon: 'copy', run: () => copyText(textOf(el.querySelector('h1, h2') || el)) }, 'compat.feature', '-', 'compat.level', 'compat.rules'] },
  { at: '[data-page="compat"] header', name: 'Compatibility', icon: 'guide', list: APPEARANCE },
];

const PROJECTS: Part[] = [
  { at: '.mjws-home header [aria-label*="Search"]', name: 'Search', icon: 'search', list: ['palette.files', 'palette.text'] },
  { at: '.mjws-home [title="Workspace folder"]', name: textOf, icon: 'folder', list: [['workspace.folder', 'Switch folder…'], ['workspace.vscode', 'Open it in VS Code']] },
  { at: '.mjws-home [title^="Components and stylesheets every project"]', name: 'Shared library', icon: 'component', list: [['go.library', 'Open it'], 'file.newShared'] },
  { at: '.mjws-home header', name: 'Projects', icon: 'folder', list: ['project.new', '-', ...APPEARANCE] },
];

const PARTS: Part[] = [...HEADER, ...EDITOR, ...SHARED, ...STUDIO, ...SEND, ...PNG, ...SETTINGS, ...COMPAT, ...PROJECTS];

/* ---------- the pages: where nothing smaller is ---------- */

const PLACES: Record<string, { name: string; icon: UiIconName; list: Entry[] }> = {
  email: { name: 'Email', icon: 'mail', list: ['edit.undo', 'edit.redo', '-', 'edit.insert', '-', NEW, EXPORT, VERSIONS, '-', ...PANELS] },
  projects: { name: 'Projects', icon: 'folder', list: ['project.new', 'project.open', ['workspace.folder', 'Switch folder…'], ['workspace.vscode', 'Open the folder in VS Code'], '-', 'go.library'] },
  studio: {
    name: 'Studio',
    icon: 'studio',
    list: [
      'studio.copy', 'studio.download', 'studio.send', { sub: 'Test data', icon: 'data', list: STUDIO_CASE },
      '-', 'studio.client', 'studio.dark', 'studio.all', 'studio.zoom', 'studio.rerender', '-',
      { sub: 'Files', icon: 'folder', list: [...STUDIO_FILES, 'studio.remove'] },
      { sub: 'Show', icon: 'panelLeft', list: ['studio.left', 'studio.right', 'studio.drawer', '-', 'studio.input', 'studio.output', 'studio.split', '-', 'studio.inspector', 'studio.ruler', 'studio.sync.scroll'] },
    ],
  },
  png: { name: 'Image', icon: 'tImage', list: ['png.copy', 'png.download', '-', ['png.fit', 'Fit inside'], ['png.fill', 'Fill'], 'png.align', '-', { sub: 'Turn and flip', icon: 'redo', list: ['png.left', 'png.right', 'png.flipH', 'png.flipV'] }, 'png.applyAll', 'png.reset', '-', 'png.grid', 'png.zoom', '-', 'png.add', 'png.remove'] },
  send: { name: 'Send', icon: 'send', list: ['send.go', 'send.to', '-', 'send.view', '-', 'send.add', 'send.folder', 'send.refresh'] },
  'settings-page': { name: 'Settings', icon: 'settings', list: ['app.changed', 'go.shortcuts', '-', 'app.theme', '-', 'app.settingsExport', 'app.settingsImport', 'app.update', '-', 'app.settingsReset'] },
  'compat-page': { name: 'Compatibility', icon: 'guide', list: ['compat.feature', '-', 'compat.email', 'compat.all', '-', 'compat.level', 'compat.rules'] },
};

export function placeItems(at: MenuAt): MenuItem[] {
  const now = availableCommands();
  for (const el of at.path) {
    for (const part of PARTS) {
      if (!el.matches(part.at)) continue;
      const items = commandItems(typeof part.list === 'function' ? part.list(el as HTMLElement, now) : part.list, now);
      if (items.length) return [titled((typeof part.name === 'function' ? part.name(el as HTMLElement) : part.name) || 'Here', part.icon), ...items];
    }
  }
  // On Projects a project may still be open behind it.
  const place = PLACES[activePlaces().find((p) => PLACES[p.id])?.id || 'projects'];
  return [titled(place.name, place.icon), ...commandItems([...place.list, ...tail()], now)];
}
