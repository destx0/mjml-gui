/**
 * What every place of the app offers: the header's parts, the status bar, the
 * panels, and the pages themselves. The innermost place under the pointer
 * answers, and says on top what it is; one with nothing to offer now leaves it
 * to what is around it, in the end to the page. Things with a list of their
 * own (files, versions, emails to send) say theirs with `setContext`. No row
 * says what a click on the part does anyway; shortcuts are changed in Settings.
 */
import { type MenuAt, type MenuItem, SEP, titled } from '../core/contextMenu';
import { type PaletteItem, activePlaces, availableCommands } from '../core/palette';
import type { UiIconName } from '../icons';
import { type CommandId } from '../palette/catalog';
import { getActiveDockHost } from '../ui/dock/host';
import { RAIL_ICONS, RAIL_LABELS, SIDE_ICONS, SIDE_LABELS } from '../ui/dock/dockMenus';
import { DOCK_SIDES, type DockSide, RAIL_SIDES } from '../ui/dock/model';
import { footArtItem } from '../ui/footArt';
import { headerHeightItem } from '../ui/headerHeight';
import { railLabelsItem } from '../ui/railLabels';
import { spacingItem } from '../ui/spacing';
import { type TabBarId, hideTab, tabsButton } from '../ui/tabs';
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

/** A press on something in the part (never on the part itself: a click does that). */
const press = (el: HTMLElement, label: string, icon?: UiIconName, disabled?: boolean): Entry => ({ label, icon, disabled, run: () => el.click() });
const textOf = (el: Element) => (el.textContent || '').replace(/\s+/g, ' ').trim();
const nameOf = (el: Element) => el.getAttribute('aria-label') || textOf(el);
const isOn = (el: Element) => ['aria-checked', 'aria-pressed', 'aria-selected'].some((a) => el.getAttribute(a) === 'true') || el.getAttribute('data-state') === 'on' || el.getAttribute('data-state') === 'checked';
/** A command's choices, here and now. */
const choices = (id: CommandId, now: PaletteItem[]): MenuItem[] => {
  const got = choicesOf(id, '', now)?.items;
  return Array.isArray(got) ? got : [];
};

const PAGES: Entry[] = ['go.editor', 'go.projects', 'go.studio', 'go.send', 'go.png', 'go.forensics', 'go.final', 'go.review', 'go.compat', 'go.settings', 'go.releases', 'go.shortcuts', 'go.library'];
const GO: Entry = { sub: 'Go to', icon: 'arrowLeft', list: PAGES };
const tail = (): Entry[] => ['-', ALL_COMMANDS(), GO];

const NEW: Entry = { sub: 'New', icon: 'plus', list: ['file.newEmail', 'file.newComponent', 'file.newStylesheet', 'file.newShared', '-', 'file.import', 'file.paste'] };
const EXPORTS: Entry[] = ['export.copy', '-', 'export.html', 'export.vm', 'export.eml', 'export.emlAll', 'export.source', 'review.share', '-', 'export.urls', ['export.menu', 'Everything about it…']];
const EXPORT: Entry = { sub: 'Export', icon: 'export', list: EXPORTS };
const BRANCH: Entry[] = ['branch.switch', 'branch.new', 'branch.merge', '-', 'version.changes', 'version.graph', '-', 'branch.delete'];
const VERSIONS: Entry = { sub: 'Versions', icon: 'history', list: ['version.save', 'version.changes', 'version.history', 'version.graph', '-', 'branch.switch', 'branch.new', 'branch.merge'] };
const WIDTHS: Entry[] = ['view.desktop', 'view.tablet', 'view.mobile', '-', ['view.width', 'Another width…']];
const PANELS: Entry[] = [['view.code', 'Code sidebar'], ['view.design', 'Design panel']];
const STUDIO_FILES: Entry[] = ['studio.new', 'studio.add', '-', 'studio.folder', 'studio.sync', '-', 'studio.dataAdd', 'studio.cidMap', '-', 'studio.zip', '-', 'studio.closeFolder'];
const STUDIO_CASE: Entry[] = ['studio.case', 'studio.caseNext', 'studio.casePrev', '-', 'studio.data', 'studio.dataPanel', 'studio.dataOpen', 'studio.derived', '-', 'studio.dataAdd', '-', 'studio.eml', 'studio.emlAll', 'studio.casesSave', '-', 'studio.dataRemove'];
const STUDIO_ZOOM: Entry[] = ['studio.zoomIn', 'studio.zoomOut', 'studio.zoomFit'];
const REVIEW_ABOUT: Entry = { sub: 'This review', icon: 'review', list: ['rv.rename', 'rv.move', 'rv.copy', '-', 'rv.snoozeAll', 'rv.archive', '-', 'rv.delete'] };
const INSPECT: Entry[] = [['inspect.styles', 'Styles'], ['inspect.why', 'Why it looks like this'], ['inspect.only', 'Changes for this element only'], ['inspect.devtools', 'Chrome’s DevTools']];
const XRAY_LIST: Entry[] = ['studio.xray', '-', 'studio.xray.all', 'studio.xray.distances', 'studio.xray.properties'];
const STUDIO_XRAY: Entry = { sub: 'X-ray', icon: 'sides', list: XRAY_LIST };

/** The whole email in Studio's preview, not one element of it. */
export const STUDIO_PREVIEW: Entry[] = ['studio.client', 'studio.dark', 'studio.images', 'studio.zoom', STUDIO_XRAY, 'studio.all', 'studio.rerender', '-', 'studio.findings', 'studio.send'];

const VIEWS: Record<string, [string, Entry[]]> = {
  files: ['Files', ['file.newEmail', 'file.newComponent', 'file.newStylesheet', 'file.newShared', '-', 'file.import', 'file.paste', '-', 'project.vscode']],
  layers: ['Layers', [['palette.symbols', 'Go to an element…'], '-', 'code.section', 'code.sectionNext', 'code.sectionPrev', '-', 'code.pin', 'code.pinNext', 'code.pinPrev']],
  search: ['Search', [['palette.text', 'Search from the palette…'], 'palette.classes', 'palette.last']],
  changes: ['Changes', ['version.save', 'version.history']],
  graph: ['Graph', ['version.save', 'version.file', '-', ...BRANCH.slice(0, 3)]],
};
const STUDIO_VIEWS: Record<string, [string, Entry[]]> = {
  files: ['Files', [...STUDIO_FILES]],
  outline: ['Layers', ['studio.section', 'studio.sectionNext', 'studio.sectionPrev', '-', 'studio.pin', 'studio.pinNext', 'studio.pinPrev']],
  search: ['Search', [['palette.text', 'Search from the palette…'], 'palette.last', '-', 'studio.zip']],
  changes: VIEWS.changes,
  graph: VIEWS.graph,
};
const viewIcon: Record<string, UiIconName> = { files: 'folder', layers: 'layers', outline: 'layers', search: 'search', changes: 'compare', graph: 'branch' };
/** Which edge of Studio's side panel its icons are on. */
const STUDIO_RAIL: Entry = { sub: 'Rail position', icon: 'panelLeft', list: [['studio.rail.left', 'Left'], ['studio.rail.right', 'Right'], ['studio.rail.top', 'Top'], ['studio.rail.bottom', 'Bottom']] };
const viewPart = (at: string, bar: TabBarId, views: Record<string, [string, Entry[]]>): Part[] => Object.entries(views).map(([id, [name, list]]) => ({ at: `${at}[data-view="${id}"]`, name, icon: viewIcon[id], list: (el) => [...list, ...tabsRows(bar, el)] }));

/** Its 3-dot menu, and out of sight without opening that. */
const tabsRows = (bar: TabBarId, el: HTMLElement): Entry[] => [
  '-',
  { label: 'Hide this tab', icon: 'close', run: () => hideTab(bar, el.dataset.st!) },
  { label: 'Show, hide and reorder tabs…', icon: 'more', run: () => tabsButton(bar)?.click() },
  bar === 'studio' && STUDIO_RAIL,
  bar === 'studio' && railLabelsItem(),
];

/** An editor panel's place: which dock, that dock's rail, off the rail. */
const dockRows = (panel: string): Entry[] => {
  const host = getActiveDockHost();
  const side = host?.getPanelSide(panel);
  if (!host || !side) return [];
  const edge = host.getRailSide(side);
  return [
    '-',
    ...DOCK_SIDES.map((s): Entry => ({ label: `Move to ${SIDE_LABELS[s]}`, icon: SIDE_ICONS[s], checked: s === side || undefined, run: () => host.movePanel(panel, s) })),
    { sub: 'Rail position', icon: RAIL_ICONS[edge], list: RAIL_SIDES.map((e): Entry => ({ label: RAIL_LABELS[e], icon: RAIL_ICONS[e], checked: e === edge || undefined, run: () => host.setRailSide(side, e) })) },
    railLabelsItem(),
    '-',
    !host.isPanelHidden(panel) && { label: 'Hide panel', icon: 'close', run: () => host.hidePanel(panel) },
    { label: 'Show, hide and reorder…', icon: 'more', run: () => host.openTabs(side) },
    ['dock.reset', 'Reset layout'],
  ];
};
/** Between a dock's icons, and on the rail's end: the panel that is open there. */
const dockAt = (el: Element) => (el.closest<HTMLElement>('[data-dock-side]')?.dataset.dockSide ?? 'right') as DockSide;

const RIGHT_TABS: [string, string, UiIconName, Entries][] = [
  ['design', 'Design', 'settings', [['view.find.design', 'Search it'], '-', 'edit.class', 'edit.replace']],
  ['elements', 'Elements', 'blocks', [['view.find.elements', 'Search it'], '-', 'edit.insert', 'file.newComponent', 'go.library']],
  ['history', 'History', 'history', ['version.save', 'version.changes', 'version.graph', '-', 'branch.switch']],
  ['data', 'Data', 'data', ['view.data', '-', 'view.scenario', 'view.scenarioNext', 'view.scenarioPrev', '-', 'view.dataImport', 'export.emlAll']],
  ['classes', 'Classes', 'style', ['palette.classes', 'file.newStylesheet']],
  ['inspector', 'Inspector', 'inspect', ['view.inspect', '-', ...INSPECT]],
];

/* ---------- every page's header ---------- */

const HEADER: Part[] = [
  { at: '.mjws-brand, button[aria-label^="mahMail"], a[aria-label^="mahMail"]', name: 'mahMail', icon: 'mail', list: ['go.projects', 'project.new', 'project.open', '-', 'app.update', 'go.install', 'app.reload', { label: 'Open in another tab', icon: 'fullscreen', run: () => void window.open(location.href, '_blank', 'noopener') }] },
  { at: '.mjws-appmenu, [aria-label="Pages and shortcuts"]', name: 'Pages', icon: 'layers', list: [...PAGES, '-', 'app.theme'] },
  { at: '.mah-search', name: 'Search', icon: 'search', list: ['palette.commands', 'palette.symbols', 'palette.classes', 'palette.text', '-', 'palette.last', 'palette.help'] },
  { at: 'header [aria-label^="Close"]', name: 'Close', icon: 'close', list: ['go.editor', 'go.projects'] },
];

/** Between the parts of a header: the page as a whole. */
const PAGE: Entry[] = [['palette.files', 'Search…'], GO, '-', ['go.settings', 'Settings'], ['app.close', 'Close this page']];

/* ---------- the email editor ---------- */

const EDITOR: Part[] = [
  { at: '.mjws-trail-step', name: textOf, icon: 'mail', list: ['go.previous'] },
  { at: '.mjws-crumb, .mjws-trail', name: (el) => textOf(el.querySelector('.mjws-crumb-name') || el), icon: 'mail', list: ['go.previous', '-', ['file.rename', 'Rename…'], ['file.duplicate', 'Duplicate'], ['file.toLibrary', 'Share in the library'], ['file.vscode', 'Open in VS Code'], '-', EXPORT, VERSIONS, '-', ['file.delete', 'Delete…']] },
  { at: '.mjws-branch', name: textOf, icon: 'branch', list: BRANCH },
  { at: '.mjws-save', name: 'Versions', icon: 'history', list: ['version.changes', 'version.history', 'version.graph', '-', 'branch.switch', 'branch.new'] },
  { at: '.mjws-mode', name: 'Canvas, code or preview', icon: 'eye', list: (el) => [...Array.from(el.querySelectorAll<HTMLElement>('button')).map((b): Entry => ({ label: textOf(b), checked: isOn(b), run: () => b.click() })), '-', ['view.code', 'Code beside the canvas']] },
  { at: '[role="button"][aria-label^="Undo"], [role="button"][aria-label^="Redo"]', name: 'Undo and redo', icon: 'undo', list: ['edit.undo', 'edit.redo', '-', 'version.changes', 'version.history'] },
  { at: '.mjml-export-btn', name: 'Export', icon: 'export', list: [...EXPORTS, '-', 'go.send'] },
  { at: '.mjml-more-btn', name: 'View', icon: 'more', list: ['view.preview', 'view.fullscreen', 'view.outlines', '-', ['file.vscode', 'Open in VS Code'], 'project.vscode'] },
  { at: '.gjs-pn-commands, .gjs-pn-options', name: 'mahMail', icon: 'mail', list: [...PANELS, 'view.preview', '-', ...PAGE] },

  // The right & bottom docks.
  ...RIGHT_TABS.map(([id, name, icon, list]): Part => ({ at: `.mj-dock-rail-btn[data-panel="${id}"]`, name, icon, list: () => [...(list as Entry[]), ...dockRows(id)] })),
  ...Object.entries(VIEWS).map(([id, [name, list]]): Part => ({ at: `:is(.mj-dock-rail-btn[data-panel="${id}"], .mjml-dock-act[data-view="${id}"])`, name, icon: viewIcon[id], list: () => [...list, ...dockRows(id)] })),
  { at: '.mj-dock-rail-btn', name: nameOf, icon: 'panelRight', list: (el) => dockRows(el.dataset.panel || '') },
  { at: '.mj-dock-rail', name: (el) => `${SIDE_LABELS[dockAt(el)]} dock`, icon: 'panelBottom', list: (el) => dockRows(getActiveDockHost()?.getActivePanel(dockAt(el)) || '') },
  { at: '.mjf-tabs-act', name: 'Pick an element to inspect', icon: 'inspect', list: ['view.tab.inspector'] },
  { at: '[data-test-data]', name: 'Test data', icon: 'data', list: ['view.data', 'view.scenario', 'view.scenarioNext', 'view.scenarioPrev', '-', 'view.dataImport', '-', 'export.eml', 'export.emlAll'] },
  { at: '.mjf-bottom', name: 'Bottom dock', icon: 'panelBottom', list: [['view.bottom', 'Panel open'], 'dock.reset'] },
  { at: '.mjf-right, .mjf-panel', name: 'Side panel', icon: 'panelRight', list: ['view.tab.design', 'view.tab.elements', 'version.history', 'view.tab.data', 'view.tab.inspector', 'view.tab.classes', '-', ['view.design', 'Panel open'], 'dock.reset'] },

  // The status bar.
  { at: '.mjf-status-pane-l .mjf-status-toggle', name: 'Code sidebar', icon: 'panelLeft', list: ['code.full', '-', 'code.source', 'code.html', '-', 'code.files', 'code.layers'] },
  { at: '.mjf-status-toggle', name: 'Design panel', icon: 'panelRight', list: ['view.tab.design', 'view.tab.elements', 'view.tab.data', 'view.tab.inspector'] },
  { at: '[data-viewport="tier"]', name: (el) => el.getAttribute('aria-label') || '', icon: 'mobile', list: [['view.width', 'Another width…'], 'view.scale', '-', ['view.client', 'See it in an inbox']] },
  { at: '[data-viewport="scale"]', name: 'Zoom', icon: 'search', list: (_, now) => choices('view.scale', now) },
  { at: '[data-viewport="width"]', name: 'Canvas width', icon: 'ruler', list: WIDTHS },
  { at: '[data-viewport="client"]', name: 'Inboxes', icon: 'inbox', list: ['emu.shown', 'emu.order', 'emu.reset', '-', 'emu.worker', '-', 'compat.email'] },
  { at: '[data-viewport="dark"]', name: 'Dark mode', icon: 'moon', list: [['view.client', 'See it in an inbox']] },
  { at: '.mjml-dock-compat', name: 'Compatibility', icon: 'guide', list: ['compat.feature', '-', 'compat.level', 'compat.rules', '-', 'go.compat'] },
  { at: '.mjml-dock-problems', name: 'Problems', icon: 'alert', list: ['compat.level', 'compat.rules', '-', 'code.format', 'studio.format', 'studio.fixVelocity'] },
  { at: '.mjml-vfix-btn', name: 'Velocity fixes', icon: 'check', list: ['studio.fixVelocity', 'studio.problems', '-', 'studio.format'] },
  { at: '.mjf-status', name: 'Status bar', icon: 'panelLeft', list: () => [...PANELS, '-', railLabelsItem(), '-', ['view.preview', 'Preview alone'], 'view.fullscreen'] },

  // The code sidebar.
  { at: '.mjml-dock-style-tab', name: (el) => textOf(el).replace(/×$/, ''), icon: 'style', list: ['code.format', '-', ['palette.classes', 'Find a CSS class…'], 'file.newStylesheet', '-', ['code.closeStyle', 'Close it']] },
  { at: '.mjml-dock-tab', name: textOf, icon: 'code', list: (el) => (/^html$/i.test(textOf(el)) ? ['code.html', 'export.copy', 'export.html', '-', 'export.urls', '-', 'code.full'] : ['code.source', 'code.format', 'code.problems', '-', ['export.source', 'Download it'], ['file.vscode', 'Open in VS Code'], '-', 'code.full']) },
  { at: '.mjml-dock-copy', name: 'Copy', icon: 'copy', list: ['export.html', 'export.vm'] },
  { at: '.mjml-dock-bar', name: 'Code', icon: 'code', list: ['code.source', 'code.html', '-', 'code.format', 'code.problems', 'code.colors', '-', 'code.full', ['view.code', 'Code sidebar']] },
  { at: '.mjws-uses', name: 'Used by this file', icon: 'link', list: [['palette.classes', 'Find a CSS class…'], 'file.newComponent'] },
  { at: '.mah-insp', name: 'Inspector', icon: 'inspect', list: ['view.inspect', '-', ...INSPECT] },
  { at: '.mjf-left .mjws-tree-wrap', name: 'Files', icon: 'folder', list: VIEWS.files[1] },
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
  { at: '[data-top] [data-file]', name: textOf, icon: 'mail', list: [['palette.files', 'Go to another file…'], 'studio.recent', '-', 'studio.save', 'studio.copy', 'studio.download', 'studio.send', '-', 'version.file', '-', 'studio.remove'] },
  { at: '[data-top] [data-version-save]', name: 'Version', icon: 'branch', list: ['version.changes', 'version.file', 'version.graph', '-', ...BRANCH.slice(0, 3)] },
  { at: '[data-top] [data-clients]', name: 'Inboxes and tools', icon: 'panelRight', list: ['studio.clientsPlace', '-', 'studio.left', 'studio.drawer'] },
  { at: '[data-top] [aria-label^="Copy the output"]', name: 'Copy', icon: 'copy', list: ['studio.output', 'studio.tools'] },
  { at: '[data-top] [aria-label^="Download the output"]', name: 'Download', icon: 'export', list: ['studio.zip', 'review.share', '-', 'studio.eml', 'studio.emlAll'] },
  { at: '[data-top]', name: 'Studio', icon: 'studio', list: ['studio.left', 'studio.right', 'studio.drawer', '-', ...PAGE] },
  ...viewPart('[data-drawer] ', 'studio', STUDIO_VIEWS),
  { at: '[data-drawer] [data-add]', name: 'New', icon: 'plus', list: ['studio.new', 'studio.add', '-', 'studio.dataAdd'] },
  { at: '.mhw-tree', name: 'Files', icon: 'folder', list: () => [...STUDIO_FILES, '-', footArtItem()] },
  { at: '[data-drawer] [data-rail]', name: 'Side panel', icon: 'panelLeft', list: () => [STUDIO_RAIL, railLabelsItem(), 'studio.tabs', '-', 'studio.files', 'studio.outline', 'studio.search', 'version.changes', 'version.graph', '-', ['studio.drawer', 'Panel open']] },
  { at: '[data-drawer]', name: 'Side panel', icon: 'panelLeft', list: ['studio.files', 'studio.outline', 'studio.search', 'version.changes', 'version.graph', '-', STUDIO_RAIL, 'studio.drawer'] },
  { at: '[data-code-head]', name: 'Code', icon: 'code', list: ['studio.input', 'studio.output', 'studio.split', '-', 'studio.format', 'studio.wrap', 'studio.problems', 'studio.fixVelocity', '-', 'studio.sync.scroll', 'studio.left'] },
  { at: '.mhw-out-sub', name: 'Output', icon: 'code', list: ['studio.copy', 'studio.download', '-', 'studio.tools', 'studio.split'] },
  { at: '[data-case-view]', name: 'Test data', icon: 'data', list: STUDIO_CASE },
  { at: '.mhw-insp', name: 'Inspector', icon: 'inspect', list: ['studio.pick', '-', ...INSPECT, '-', ['studio.inspector', 'Inspector open']] },
  { at: '.mhw-wg-grip', name: 'Preview width', icon: 'ruler', list: ['studio.ruler', '-', ...STUDIO_ZOOM] },
  { at: '.mhw [data-empty]', name: 'No email open', icon: 'mail', list: () => ['studio.folder', 'studio.add', 'studio.new', '-', footArtItem()] },
  { at: '.mhw-stage', name: 'Preview', icon: 'eye', list: () => ['studio.client', 'studio.all', 'studio.dark', 'studio.images', '-', { sub: 'Zoom', icon: 'search', list: STUDIO_ZOOM }, STUDIO_XRAY, 'studio.ruler', '-', 'studio.findings', 'studio.rerender', 'studio.pick', '-', footArtItem()] },
  { at: '[data-worker]', name: 'Outlook worker', icon: 'desktop', list: ['studio.worker', 'studio.engine', '-', 'emu.workerStart', 'emu.workerStop', 'emu.workerRestart', 'emu.worker'] },
  {
    at: '[data-tool]',
    name: (el) => textOf(el.querySelector('button')!),
    icon: 'settings',
    list: (el, now) => {
      const id = `studio.tool.${el.dataset.tool}` as CommandId;
      const more = el.querySelector<HTMLElement>('[aria-label$=" settings"]');
      return [now.some((c) => c.id === id) && ([id, isOn(el.querySelector('[role="switch"]')!) ? 'Turn it off' : 'Turn it on'] as [CommandId, string]), more && press(more, 'Its settings…', 'settings'), '-', 'studio.tools'];
    },
  },
  { at: '[data-xray]', name: 'X-ray', icon: 'sides', list: XRAY_LIST },
  { at: '[data-tools]', name: 'Tools', icon: 'settings', list: ['studio.tools', '-', 'studio.output', 'studio.copy', 'studio.download'] },
  { at: '[data-clients-card] [role="tab"]', name: nameOf, icon: 'inbox', list: ['emu.shown', 'emu.order', 'emu.reset'] },
  { at: '[data-clients-card]', name: 'Inboxes', icon: 'inbox', list: ['studio.all', 'studio.clients', 'studio.dark', 'studio.images', 'studio.rerender', '-', 'emu.shown', 'emu.order', 'emu.reset', '-', 'studio.clientsPlace', ['studio.right', 'Panel open']] },
];

const SEND: Part[] = [
  { at: '[data-send] [data-emails]', name: 'Emails', icon: 'mail', list: ['send.all', 'send.none', '-', 'send.add', 'send.folder', 'send.refresh', '-', 'send.closeFolder'] },
  { at: '[data-send] [data-to]', name: 'Send to', icon: 'mail', list: ['send.to', '-', 'send.go'] },
  { at: '[data-send] [data-go]', name: 'Send', icon: 'send', list: ['send.to', '-', ['go.settings', 'Sending settings']] },
  { at: '[data-send] [data-note]', name: 'Sending', icon: 'send', list: [['go.settings', 'Settings…']] },
  { at: '[data-send] iframe, [data-send] [aria-label="View"]', name: 'Message', icon: 'eye', list: (_, now) => [...choices('send.view', now), '-', 'send.go'] },
  { at: '[data-send] header', name: 'Send', icon: 'send', list: PAGE },
];

const PNG: Part[] = [
  { at: '[data-page="png"] [aria-label="Sources"] [role="option"]', name: (el) => textOf(el.querySelector('.truncate-1') || el).slice(0, 40), icon: 'tImage', list: ['png.copy', 'png.download', '-', ['png.fit', 'Fit inside'], ['png.fill', 'Fill'], 'png.applyAll', 'png.reset', '-', 'png.remove'] },
  { at: '[data-page="png"] [aria-label="Sources"]', name: 'Images', icon: 'tImage', list: ['png.add', 'png.zip', '-', 'png.applyAll', 'png.next'] },
  { at: '[data-page="png"] [data-section="Canvas"]', name: 'Canvas', icon: 'ruler', list: ['png.size', '-', 'png.fit', 'png.fill', 'png.align', '-', 'png.grid'] },
  { at: '[data-page="png"] [data-section="Export"]', name: 'Export', icon: 'export', list: ['png.download', 'png.copy', 'png.zip'] },
  { at: '[data-page="png"] [data-section]:not([data-section="Export"])', name: (el) => textOf(el.querySelector('h3') || el), icon: 'settings', list: ['png.left', 'png.right', 'png.flipH', 'png.flipV', '-', 'png.align', '-', 'png.applyAll', 'png.reset'] },
  { at: '[data-page="png"] header [data-download]', name: 'Download', icon: 'export', list: ['png.zip', 'png.copy'] },
  { at: '[data-page="png"] header', name: 'PNG fixer', icon: 'tImage', list: PAGE },
  { at: '[data-page="png"] [data-empty]', name: 'No image yet', icon: 'tImage', list: ['png.add'] },
];

const FORENSICS: Part[] = [
  { at: '[data-page="forensics"] header', name: 'Email forensics', icon: 'inspect', list: PAGE },
  { at: '[data-page="forensics"] [data-empty]', name: 'No email yet', icon: 'mail', list: ['mail.open', 'mail.paste'] },
  { at: '[data-page="forensics"] [data-report-tab="headers"]', name: 'Headers', icon: 'code', list: ['mail.headers'] },
];

const FINAL: Part[] = [
  { at: '[data-page="final"] header', name: 'Final Touch', icon: 'star', list: PAGE },
  { at: '[data-page="final"] [data-final-tools]', name: 'Tools', icon: 'settings', list: ['final.tools', '-', 'final.copy', 'final.download'] },
  { at: '[data-page="final"] [data-side="input"]', name: 'Input', icon: 'code', list: ['final.input', '-', 'final.open', 'final.paste'] },
  { at: '[data-page="final"] [data-side="output"]', name: 'Output', icon: 'code', list: ['final.output', '-', 'final.copy', 'final.download', 'final.send'] },
  { at: '[data-page="final"] [data-empty]', name: 'No email yet', icon: 'mail', list: ['final.open', 'final.paste'] },
];

const REVIEW: Part[] = [{ at: '[data-page="review"] header', name: 'Review', icon: 'review', list: ['rv.switch', 'rv.all', '-', 'rv.send', 'rv.approve', 'rv.timeline', '-', REVIEW_ABOUT, 'rv.options', '-', ...PAGE] }];

const SETTINGS: Part[] = [
  { at: '[data-page="settings"] nav [data-section]', name: textOf, icon: 'settings', list: ['app.changed', ['go.shortcuts', 'Keyboard shortcuts']] },
  { at: '[data-page="settings"] [data-settings-section="shortcuts"]', name: 'Keyboard shortcuts', icon: 'keyboard', list: ['app.changed', 'palette.commands', '-', 'app.settingsExport'] },
  { at: '[data-page="settings"] [data-settings-section="storage"]', name: 'Storage and reset', icon: 'reset', list: ['app.settingsExport', 'app.settingsImport', '-', 'app.settingsReset'] },
  { at: '[data-page="settings"] header', name: 'Settings', icon: 'settings', list: ['app.changed', '-', ...PAGE] },
];

const COMPAT: Part[] = [
  { at: '[data-page="compat"] button[aria-label^="Only features that fail"]', name: (el) => nameOf(el).replace(/^.* in /, ''), icon: 'inbox', list: ['emu.shown', 'emu.order'] },
  { at: '[data-page="compat"] [data-detail]', name: (el) => textOf(el.querySelector('h1, h2') || el).slice(0, 40), icon: 'guide', list: (el) => [{ label: 'Copy its name', icon: 'copy', run: () => copyText(textOf(el.querySelector('h1, h2') || el)) }, 'compat.feature', '-', 'compat.level', 'compat.rules'] },
  { at: '[data-page="compat"] header', name: 'Compatibility', icon: 'guide', list: PAGE },
];

const RELEASES: Part[] = [{ at: '[data-page="releases"] header', name: 'Release log', icon: 'release', list: PAGE }];

const PROJECTS: Part[] = [
  { at: '.mjws-home header [aria-label*="Search"]', name: 'Search', icon: 'search', list: ['palette.text'] },
  { at: '.mjws-home [title="Workspace folder"]', name: textOf, icon: 'folder', list: [['workspace.folder', 'Switch folder…'], ['workspace.vscode', 'Open it in VS Code']] },
  { at: '.mjws-home [title^="Components and stylesheets every project"]', name: 'Shared library', icon: 'component', list: ['file.newShared'] },
  { at: '.mjws-home header', name: 'Projects', icon: 'folder', list: ['project.new', '-', ...PAGE] },
];

const PARTS: Part[] = [...HEADER, ...EDITOR, ...SHARED, ...STUDIO, ...SEND, ...PNG, ...FORENSICS, ...FINAL, ...REVIEW, ...SETTINGS, ...COMPAT, ...RELEASES, ...PROJECTS];

/* ---------- the pages: where nothing smaller is ---------- */

const PLACES: Record<string, { name: string; icon: UiIconName; list: Entry[] }> = {
  email: { name: 'Email', icon: 'mail', list: ['edit.undo', 'edit.redo', '-', 'edit.insert', '-', NEW, EXPORT, VERSIONS, 'review.open'] },
  projects: { name: 'Projects', icon: 'folder', list: ['project.new', 'project.open', ['workspace.folder', 'Switch folder…'], ['workspace.vscode', 'Open the folder in VS Code'], '-', 'go.library'] },
  studio: {
    name: 'Studio',
    icon: 'studio',
    list: [
      'studio.copy', 'studio.download', 'studio.send', 'review.share', 'review.open', { sub: 'Test data', icon: 'data', list: STUDIO_CASE },
      '-',
      { sub: 'Preview', icon: 'eye', list: STUDIO_PREVIEW },
      { sub: 'Files', icon: 'folder', list: [...STUDIO_FILES, 'studio.remove'] },
      { sub: 'Show', icon: 'panelLeft', list: ['studio.left', 'studio.right', 'studio.drawer', '-', 'studio.input', 'studio.output', 'studio.split', '-', 'studio.inspector', 'studio.xray', 'studio.ruler', 'studio.sync.scroll'] },
    ],
  },
  png: { name: 'Image', icon: 'tImage', list: ['png.copy', 'png.download', '-', { sub: 'Place it', icon: 'fullscreen', list: [['png.fit', 'Fit inside'], ['png.fill', 'Fill'], 'png.align'] }, { sub: 'Turn and flip', icon: 'redo', list: ['png.left', 'png.right', 'png.flipH', 'png.flipV'] }, 'png.applyAll', 'png.reset', '-', 'png.grid', '-', 'png.add', 'png.remove'] },
  forensics: { name: 'Email', icon: 'mail', list: ['mail.studio', 'mail.mah', '-', 'mail.images', 'mail.marks', '-', 'mail.headers', 'mail.html', '-', 'mail.open', 'mail.paste', 'mail.next', 'mail.remove'] },
  final: { name: 'Email', icon: 'mail', list: ['final.copy', 'final.download', 'final.send', '-', 'final.tools', '-', 'final.open', 'final.paste', '-', 'final.input', 'final.output', 'final.wrap'] },
  review: {
    name: 'Review',
    icon: 'review',
    list: [
      'rv.fix', 'rv.note', 'rv.fine', 'rv.settle', 'rv.takeBack', 'rv.snooze', 'rv.unread',
      '-',
      'rv.send', 'rv.approve', 'rv.timeline',
      '-',
      { sub: 'Email', icon: 'mail', list: ['rv.template', 'rv.case', 'rv.inbox', '-', 'rv.every', 'rv.before', 'rv.compare', '-', 'rv.zoom', 'rv.dark'] },
      { sub: 'Show', icon: 'panelLeft', list: ['rv.list', 'rv.side', 'rv.map', '-', 'rv.xray', 'rv.inspector', '-', 'rv.problems', 'rv.screens', '-', 'rv.layout', 'rv.options'] },
      REVIEW_ABOUT,
      'rv.switch', 'rv.all', 'rv.example',
    ],
  },
  send: { name: 'Send', icon: 'send', list: ['send.go', 'send.to', '-', 'send.view', '-', 'send.add', 'send.folder', 'send.refresh'] },
  'settings-page': { name: 'Settings', icon: 'settings', list: ['app.changed', 'go.shortcuts', '-', 'app.settingsExport', 'app.settingsImport', 'app.update', '-', 'app.settingsReset'] },
  'releases-page': { name: 'Release log', icon: 'release', list: [['palette.symbols', 'Go to a version…'], '-', 'app.update'] },
  'compat-page': { name: 'Compatibility', icon: 'guide', list: ['compat.feature', '-', 'compat.email', 'compat.all', '-', 'compat.level', 'compat.rules'] },
};

/** Every page's header, the editor's two halves included. */
const HEADERS = '.mah-header, .gjs-pn-commands, .gjs-pn-options';
/** The bars and headers of panels. */
const PANEL_HEADERS = '.mjf-tabs, .mjf-head, .mjf-status, .mj-dock-rail, .mjml-dock-bar, .mhw-rail, .mhw-status, [data-code-head], [data-rail], [data-branch], [data-graph], [data-changes]';

export function placeItems(at: MenuAt): MenuItem[] {
  const now = availableCommands();
  // Whatever part of a header it is about: how tall it is and the spacing are there as well.
  const end = at.path.some((e) => e.matches(HEADERS)) ? [SEP, spacingItem(), headerHeightItem()] : at.path.some((e) => e.matches(PANEL_HEADERS)) ? [SEP, spacingItem()] : [];
  for (const el of at.path) {
    for (const part of PARTS) {
      if (!el.matches(part.at)) continue;
      const items = commandItems(typeof part.list === 'function' ? part.list(el as HTMLElement, now) : part.list, now);
      if (items.length) return [titled((typeof part.name === 'function' ? part.name(el as HTMLElement) : part.name) || 'Here', part.icon), ...items, ...end];
    }
  }
  // On Projects a project may still be open behind it.
  const place = PLACES[activePlaces().find((p) => PLACES[p.id])?.id || 'projects'];
  return [titled(place.name, place.icon), ...commandItems([...place.list, ...tail()], now), ...end];
}
