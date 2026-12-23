/** What each page offers where nothing smaller is under the pointer: its main commands, then the way elsewhere. */
import type { MenuAt, MenuItem } from '../core/contextMenu';
import { activePlaces, availableCommands } from '../core/palette';
import { ALL_COMMANDS, type Entry, commandItems } from './commands';

const GO: Entry = { sub: 'Go to', icon: 'arrowLeft', list: ['go.editor', 'go.projects', 'go.studio', 'go.send', 'go.png', 'go.compat', 'go.settings', 'go.shortcuts', 'go.library'] };
const tail = (): Entry[] => ['-', ['palette.files', 'Search…'], ALL_COMMANDS(), GO, ['app.close', 'Close this page']];

const NEW: Entry = { sub: 'New', icon: 'plus', list: ['file.newEmail', 'file.newComponent', 'file.newStylesheet', 'file.newShared', '-', 'file.import', 'file.paste'] };
const EXPORT: Entry = { sub: 'Export', icon: 'export', list: ['export.copy', '-', 'export.html', 'export.vm', 'export.eml', 'export.emlAll', 'export.source', '-', 'export.urls', ['export.menu', 'Everything about it…']] };
const VERSIONS: Entry = { sub: 'Versions', icon: 'history', list: ['version.save', 'version.changes', 'version.history', 'version.graph', '-', 'branch.switch', 'branch.new', 'branch.merge'] };
const BRANCH: Entry[] = ['branch.switch', 'branch.new', 'branch.merge', '-', 'version.changes', 'version.graph', '-', 'branch.delete'];
const FILE: Entry[] = [['file.rename', 'Rename…'], ['file.duplicate', 'Duplicate'], ['file.toLibrary', 'Share in the library'], ['file.vscode', 'Open in VS Code'], '-', NEW, EXPORT, VERSIONS, '-', ['file.delete', 'Delete…']];

/** Parts of the page with commands of their own. */
const PARTS: [string, Entry[]][] = [
  ['.mjws-branch', BRANCH],
  ['.mjws-save', ['version.save', 'version.changes', 'version.history']],
  ['.mjws-crumb, .mjws-trail', ['go.back', 'go.previous', '-', ...FILE]],
  ['.mjf-status', ['view.code', 'view.design', '-', { sub: 'Width', icon: 'ruler', list: ['view.desktop', 'view.tablet', 'view.mobile', '-', 'view.width'] }, 'view.scale', 'view.client', 'view.dark', '-', 'code.problems', 'compat.level', '-', ['view.preview', 'Preview alone'], 'view.fullscreen']],
  ['.mhw-tree', ['studio.new', 'studio.add', '-', 'studio.folder', 'studio.sync', '-', 'studio.dataAdd', 'studio.cidMap', '-', 'studio.zip', '-', 'studio.closeFolder']],
  ['.mjws-pages', [NEW, '-', 'project.vscode', '-', 'project.open']],
  ['.mjcp-page', ['view.dark', '-', 'emu.shown', 'emu.order', '-', 'compat.email', 'go.send']],
  ['[data-branch]', BRANCH],
  ['[data-changes]', ['version.save', '-', ...BRANCH]],
  ['[data-graph]', ['version.save', '-', ...BRANCH]],
  ['[data-elements]', ['view.find.elements', 'edit.insert', '-', 'file.newComponent', '-', 'view.tab.design', 'view.tab.data']],
  ['.mjf-tab, .mjf-right', ['view.find.design', '-', 'edit.class', 'edit.if', 'edit.each', '-', 'view.tab.design', 'view.tab.elements', 'view.tab.data', 'version.history', '-', ['view.design', 'Panel open']]],
  ['.mjf-left', ['code.format', 'code.search', 'code.problems', 'code.colors', '-', { sub: 'Show', icon: 'eye', list: ['code.source', 'code.html', '-', 'code.files', 'code.layers', 'version.changes', 'version.graph'] }, 'code.full', '-', 'code.closeStyle', ['view.code', 'Code sidebar']]],
];

const PLACES: Record<string, Entry[]> = {
  email: ['edit.undo', 'edit.redo', '-', 'edit.insert', '-', NEW, EXPORT, VERSIONS, '-', 'view.code', 'view.design'],
  projects: ['project.new', 'project.open', ['workspace.folder', 'Switch folder…'], ['workspace.vscode', 'Open the folder in VS Code'], '-', 'go.library'],
  studio: [
    'studio.copy', 'studio.download', 'studio.send', { sub: 'Test data', icon: 'data', list: ['studio.data', 'studio.case', 'studio.caseNext', 'studio.casePrev', '-', 'studio.dataPanel', 'studio.dataOpen', 'studio.dataAdd', '-', 'studio.eml', 'studio.emlAll', 'studio.casesSave', '-', 'studio.dataRemove'] },
    '-', 'studio.client', 'studio.dark', 'studio.all', 'studio.zoom', 'studio.rerender', '-',
    { sub: 'Files', icon: 'folder', list: ['studio.new', 'studio.add', 'studio.folder', 'studio.sync', '-', 'studio.zip', '-', 'studio.closeFolder', 'studio.remove'] },
    { sub: 'Show', icon: 'panelLeft', list: ['studio.left', 'studio.right', 'studio.drawer', '-', 'studio.input', 'studio.output', 'studio.split', '-', 'studio.inspector', 'studio.ruler', 'studio.sync.scroll'] },
  ],
  png: ['png.copy', 'png.download', 'png.zip', '-', ['png.fit', 'Fit inside'], ['png.fill', 'Fill'], 'png.align', 'png.size', '-', 'png.left', 'png.right', 'png.flipH', 'png.flipV', '-', 'png.applyAll', 'png.reset', '-', 'png.grid', 'png.zoom', '-', 'png.add', 'png.remove'],
  send: ['send.go', 'send.to', '-', 'send.view', 'send.all', 'send.none', '-', 'send.add', 'send.folder', 'send.refresh', 'send.closeFolder'],
  'settings-page': ['app.changed', 'go.shortcuts', '-', 'app.theme', '-', 'app.settingsExport', 'app.settingsImport', 'app.update', '-', 'app.settingsReset'],
  'compat-page': ['compat.feature', '-', 'compat.email', 'compat.all', '-', 'compat.level', 'compat.rules'],
};

const partOf = (at: MenuAt) => PARTS.find(([sel]) => at.path.some((e) => e.matches(sel)))?.[1];

export function placeItems(at: MenuAt): MenuItem[] {
  const now = availableCommands();
  const part = partOf(at);
  if (part) {
    const items = commandItems(part, now);
    if (items.length) return items;
  }
  // On Projects a project may still be open behind it.
  const top = activePlaces().find((p) => PLACES[p.id])?.id || 'projects';
  return commandItems([...PLACES[top], ...tail()], now);
}
