/**
 * Every command of the app: its name, icon, words to find it by and its
 * default shortcut. The pages say which ones work now and what they do
 * (sources/, `providePlace`); Settings → Keyboard shortcuts lists them all.
 *
 * `native`: the page listens for that shortcut itself (a text field, the code
 * editor or the canvas has a say in it); the palette only steps in once it is
 * changed. `fixed`: it can't be changed. `canvas`: not while typing.
 */
import type { PaletteItem } from '../core/palette';
import type { UiIconName } from '../icons';

export interface CommandInfo {
  title: string;
  icon: UiIconName;
  keywords?: string;
  keys?: string[];
  native?: boolean;
  fixed?: boolean;
  canvas?: boolean;
}

const c = (title: string, icon: UiIconName, keywords = '', more: Omit<CommandInfo, 'title' | 'icon' | 'keywords'> = {}): CommandInfo => ({ title, icon, keywords, ...more });
const native = (...keys: string[]) => ({ keys, native: true });
const keys = (...list: string[]) => ({ keys: list });

const GROUPS = {
  Search: {
    'palette.files': c('Go to anything', 'search', 'quick open file find', keys('Mod+P')),
    'palette.commands': c('Show all commands', 'more', 'command palette actions', keys('Mod+Shift+P', 'F1')),
    'palette.symbols': c('Go to section or element', 'target', 'symbol outline heading layer', keys('Mod+Shift+O')),
    'palette.line': c('Go to line', 'code', 'number', keys('Ctrl+G')),
    'palette.classes': c('Find CSS class', 'style', 'selector rule stylesheet', keys('Mod+Alt+C')),
    'palette.text': c('Search text in files', 'search', 'grep find all content', keys('Mod+Shift+F')),
    'palette.help': c('What can I type here?', 'info', 'palette help prefix'),
    'palette.last': c('Search again for the last thing', 'history', 'palette previous repeat'),
  },
  'Go to': {
    'go.projects': c('Projects', 'folder', 'home page all'),
    'go.editor': c('Back to the email', 'mail', 'editor page close'),
    'go.studio': c('Studio', 'studio', 'page html preview code'),
    'go.send': c('Send test', 'send', 'page email eml'),
    'go.png': c('PNG fixer', 'tImage', 'page image resize'),
    'go.compat': c('Compatibility guide', 'guide', 'page caniemail inbox support'),
    'go.settings': c('Settings', 'settings', 'page preferences options', keys('Mod+,')),
    'go.releases': c('Release log', 'release', 'page changelog what\'s new version history releases updates news'),
    'go.shortcuts': c('Keyboard shortcuts', 'keyboard', 'settings keys bindings', keys('Mod+Alt+,')),
    'go.library': c('Shared library', 'component', 'components presets project'),
    'go.install': c('Install on a PC', 'desktop', 'windows guide download offline'),
    'go.back': c('Back to the file I came from', 'arrowLeft', 'trail component previous'),
    'go.previous': c('Previous file', 'history', 'last switch toggle'),
  },
  File: {
    'file.newEmail': c('New email', 'plus', 'create file add'),
    'file.newComponent': c('New component', 'component', 'create file add'),
    'file.newStylesheet': c('New stylesheet', 'style', 'create css scss file add'),
    'file.newShared': c('New shared stylesheet', 'style', 'create css scss library file add'),
    'file.demo': c('Add the demo email', 'mail', 'sample example create'),
    'file.import': c('Import files', 'import', 'open html mah vm upload'),
    'file.paste': c('Import from pasted code', 'upload', 'html source email'),
    'file.rename': c('Rename this file', 'tText', 'email component name'),
    'file.duplicate': c('Duplicate this file', 'duplicate', 'email component clone'),
    'file.toLibrary': c('Share this component in the library', 'component', 'copy global'),
    'file.delete': c('Delete this file', 'trash', 'email component remove'),
    'file.vscode': c('Open this file in VS Code', 'vscode', 'editor external'),
    'project.vscode': c('Open the project in VS Code', 'vscode', 'editor external folder'),
    'workspace.vscode': c('Open the workspace folder in VS Code', 'vscode', 'editor external'),
    'project.new': c('New project', 'plus', 'create'),
    'project.open': c('Open project', 'folder', 'switch'),
    'workspace.folder': c('Switch workspace folder', 'folder', 'choose open disk'),
  },
  Versions: {
    'version.save': c('Save version', 'history', 'commit git', native('Mod+S')),
    'version.history': c('Show history', 'history', 'versions git log'),
    'version.changes': c('Show changes', 'compare', 'diff git unsaved working'),
    'version.file': c('Versions of this file', 'history', 'git log one email file history blame'),
    'version.graph': c('Show the version graph', 'branch', 'git tree log'),
    'branch.switch': c('Switch branch', 'branch', 'git checkout'),
    'branch.new': c('New branch', 'plus', 'git create'),
    'branch.merge': c('Merge a branch into this one', 'merge', 'git'),
    'branch.delete': c('Delete a branch', 'trash', 'git remove'),
  },
  Export: {
    'export.menu': c('Export', 'export', 'check download menu'),
    'export.urls': c('Check links and images', 'link', 'dead broken urls 404 open test'),
    'export.copy': c('Copy HTML', 'copy', 'clipboard export compiled'),
    'export.html': c('Download HTML', 'export', 'save file compiled'),
    'export.vm': c('Download Velocity template (.vm)', 'export', 'java save file'),
    'export.eml': c('Download .eml', 'mail', 'outlook message save file'),
    'export.emlAll': c('Download every test case as .eml', 'mail', 'data scenario outlook zip'),
    'export.source': c('Download .mah source', 'code', 'save file'),
  },
  Edit: {
    'edit.undo': c('Undo', 'undo', 'back revert', native('Mod+Z')),
    'edit.redo': c('Redo', 'redo', 'again', native('Mod+Shift+Z', 'Mod+Y')),
    'edit.duplicate': c('Duplicate element', 'duplicate', 'clone block', { ...native('Mod+D'), canvas: true }),
    'edit.copy': c('Copy element', 'copy', 'block clipboard', { ...native('Mod+C'), fixed: true, canvas: true }),
    'edit.cut': c('Cut element', 'cut', 'block clipboard move', { ...native('Mod+X'), fixed: true, canvas: true }),
    'edit.paste': c('Paste element', 'paste', 'block clipboard', { ...native('Mod+V'), fixed: true, canvas: true }),
    'edit.delete': c('Delete element', 'trash', 'remove block', { ...native('Delete', 'Backspace'), canvas: true }),
    'edit.up': c('Move element up', 'arrowUp', 'block before order', { ...native('Alt+Up'), canvas: true }),
    'edit.down': c('Move element down', 'move', 'block after order', { ...native('Alt+Down'), canvas: true }),
    'edit.left': c('Move element to the left', 'arrowLeft', 'block column side by side', { ...native('Alt+Left'), canvas: true }),
    'edit.right': c('Move element to the right', 'rowCols', 'block column side by side', { ...native('Alt+Right'), canvas: true }),
    'edit.replace': c('Replace with another element', 'swap', 'change turn into convert switch block', keys('Mod+Alt+R')),
    'edit.group': c('Group in a box', 'group', 'wrap container around selection card', { ...keys('Mod+G'), canvas: true }),
    'edit.ungroup': c('Ungroup', 'ungroup', 'unwrap take apart remove box keep content', { ...keys('Mod+Shift+G'), canvas: true }),
    'edit.join': c('Join with the block above or below', 'merge', 'combine merge card icon drop onto', { ...native('Alt+Shift+Up', 'Alt+Shift+Down'), canvas: true }),
    'edit.parent': c('Select parent', 'target', 'outer element', { ...native('Esc'), canvas: true }),
    'edit.next': c('Select next element', 'arrowLeft', 'sibling', { ...native('D'), canvas: true, fixed: true }),
    'edit.texts': c('Write in all selected texts at once', 'tText', 'edit several multiple same words type multi cursor', { ...native('Enter'), canvas: true, fixed: true }),
    'edit.adjust': c('Adjust what I just did', 'settings', 'last action operation copies padding columns change redo', { ...keys('F9'), canvas: true }),
    'edit.find': c('Find text on the canvas', 'search', 'search words email replace', keys('Mod+F')),
    'edit.findReplace': c('Find and replace on the canvas', 'swap', 'search change words text everywhere', keys('Mod+H')),
    'edit.findNext': c('Find next', 'search', 'again match', keys('F3')),
    'edit.findPrev': c('Find previous', 'search', 'again match', keys('Shift+F3')),
    'edit.insert': c('Insert element', 'plus', 'add block column button image text', keys('Mod+Alt+N')),
    'edit.token': c('Add variable', 'data', 'insert velocity vm new token reference $'),
    'edit.class': c('Apply CSS class', 'style', 'text style toggle remove', keys('Mod+Alt+S')),
    'edit.component': c('Make it a component', 'component', 'extract reusable create', native('Mod+Alt+K')),
    'edit.if': c('Wrap in #if…', 'logic', 'show only when velocity condition wrap #if'),
    'edit.each': c('Wrap in #foreach…', 'loop', 'repeat for each velocity foreach wrap list'),
    'edit.conditions': c('Edit show/hide conditions', 'logic', 'named velocity if saved audience personalise'),
    'edit.elseif': c('Add “else if”', 'logic', 'velocity branch condition'),
    'edit.else': c('Add “else”', 'logic', 'velocity branch condition'),
    'edit.unwrap': c('Remove the condition or loop', 'unlink', 'velocity unwrap keep content'),
  },
  View: {
    'view.code': c('Code sidebar', 'panelLeft', 'dock source toggle', native('Mod+`')),
    'view.design': c('Design panel', 'panelRight', 'inspector right toggle', keys('Mod+Alt+P')),
    'view.bottom': c('Bottom panel', 'panelBottom', 'bottom panel dock problems inspector toggle'),
    'dock.move.left': c('Move panel to Left', 'panelLeft', 'move panel dock panel position left sidebar rail'),
    'dock.move.right': c('Move panel to Right', 'panelRight', 'move panel dock panel position right sidebar rail'),
    'dock.move.bottom': c('Move panel to Bottom', 'panelBottom', 'move panel dock panel position bottom panel rail'),
    'dock.rail.left.left': c('Left rail position: Left', 'panelLeft', 'left rail position dock icons tabs edge side'),
    'dock.rail.left.right': c('Left rail position: Right', 'panelRight', 'left rail position dock icons tabs edge side'),
    'dock.rail.left.top': c('Left rail position: Top', 'panelTop', 'left rail position dock icons tabs edge header'),
    'dock.rail.left.bottom': c('Left rail position: Bottom', 'panelBottom', 'left rail position dock icons tabs edge footer'),
    'dock.rail.right.left': c('Right rail position: Left', 'panelLeft', 'right rail position dock icons tabs edge side'),
    'dock.rail.right.right': c('Right rail position: Right', 'panelRight', 'right rail position dock icons tabs edge side'),
    'dock.rail.right.top': c('Right rail position: Top', 'panelTop', 'right rail position dock icons tabs edge header'),
    'dock.rail.right.bottom': c('Right rail position: Bottom', 'panelBottom', 'right rail position dock icons tabs edge footer'),
    'dock.rail.bottom.left': c('Bottom rail position: Left', 'panelLeft', 'bottom rail position dock icons tabs edge side'),
    'dock.rail.bottom.right': c('Bottom rail position: Right', 'panelRight', 'bottom rail position dock icons tabs edge side'),
    'dock.rail.bottom.top': c('Bottom rail position: Top', 'panelTop', 'bottom rail position dock icons tabs edge header'),
    'dock.rail.bottom.bottom': c('Bottom rail position: Bottom', 'panelBottom', 'bottom rail position dock icons tabs edge footer'),
    'dock.preset': c('Dock preset', 'grid', 'dock preset layout workspace default code design review blender focus zen panels'),
    'dock.preset.default': c('Dock preset: Default', 'panelLeft', 'dock preset layout default panels workspace'),
    'dock.preset.code': c('Dock preset: Code focus', 'code', 'dock preset layout code focus files problems'),
    'dock.preset.design': c('Dock preset: Design focus', 'style', 'dock preset layout design focus properties elements'),
    'dock.preset.review': c('Dock preset: Review', 'compare', 'dock preset layout review changes history problems'),
    'dock.preset.blender': c('Dock preset: Blender', 'grid', 'dock preset layout blender outliner properties bottom console tiled resizable'),
    'dock.preset.zen': c('Dock preset: Focus', 'fullscreen', 'dock preset layout focus zen minimal canvas alone'),
    'dock.reset': c('Reset panel layout', 'reset', 'move panel dock panel position rail reset layout restore layout bottom panel default'),
    'view.tabs': c('Show, hide and reorder the panel’s tabs', 'panelRight', 'arrange order design elements history data inspector customise'),
    'view.tabsLeft': c('Show, hide and reorder the side views', 'panelLeft', 'arrange order files layers search changes graph customise'),
    'view.tab.design': c('Show Design', 'settings', 'panel tab inspector'),
    'view.find.design': c('Search the Design panel', 'search', 'find property setting style css field inspector', keys('Mod+Alt+F')),
    'design.rail.left': c('Design rail: Left', 'panelLeft', 'panel icons tabs categories position edge side'),
    'design.rail.right': c('Design rail: Right', 'panelRight', 'panel icons tabs categories position edge side'),
    'design.rail.top': c('Design rail: Top', 'panelTop', 'panel icons tabs categories position edge header'),
    'design.rail.bottom': c('Design rail: Bottom', 'panelBottom', 'panel icons tabs categories position edge footer'),
    'design.scope.base': c('Edit styles: Base (every device)', 'base', 'scope default all devices override responsive'),
    'design.scope.desktop': c('Edit styles: Desktop only', 'desktop', 'scope override responsive media'),
    'design.scope.tablet': c('Edit styles: Tablet only', 'tablet', 'scope override responsive media'),
    'design.scope.mobile': c('Edit styles: Mobile only', 'mobile', 'scope override responsive media phone'),
    'component.newVariant': c('New variant of this component', 'plus', 'version copy outline solid button'),
    'component.variants': c('Variants side by side', 'viewPictures', 'component page all versions compare edit'),
    'view.find.elements': c('Search elements', 'search', 'find block component add panel'),
    'view.tab.elements': c('Show Elements', 'blocks', 'panel tab add'),
    'view.tab.inspector': c('Inspector', 'code', 'show devtools elements styles html dom inspect panel tab', keys('Alt+I')),
    'view.inspect': c('Pick an element to inspect', 'inspect', 'devtools arrow select inspector', keys('Mod+Shift+C')),
    'view.tab.classes': c('Show Classes', 'style', 'panel tab css class manager unused rename delete styles used where'),
    'view.tab.data': c('Show Data', 'data', 'panel tab sample json'),
    'view.preview': c('Preview', 'eye', 'clean full view email alone toggle'),
    'view.fullscreen': c('Full screen', 'fullscreen', 'window browser'),
    'view.outlines': c('Element outlines', 'outline', 'borders toggle'),
    'view.dark': c('Dark mode preview', 'moon', 'night toggle'),
    'view.data': c('Preview with data', 'data', 'velocity sample render toggle'),
    'view.scenario': c('Preview a data set', 'data', 'scenario case sample json'),
    'view.scenarioNext': c('Next test case', 'data', 'data set scenario'),
    'view.scenarioPrev': c('Previous test case', 'data', 'data set scenario'),
    'view.dataImport': c('Import test data (XML)', 'import', 'cases letters job file mock'),
    'view.width': c('Canvas width', 'ruler', 'device responsive size preset'),
    'view.scale': c('Canvas zoom', 'search', 'scale percent fit bigger smaller'),
    'view.mobile': c('Mobile width', 'mobile', 'device responsive phone'),
    'view.tablet': c('Tablet width', 'tablet', 'device responsive'),
    'view.desktop': c('Desktop width', 'desktop', 'device responsive'),
    'view.client': c('Preview as an inbox', 'mail', 'client gmail outlook apple emulate'),
  },
  Code: {
    'code.apply': c('Apply the code', 'check', 'save source canvas', native('Mod+S')),
    'code.format': c('Format the code', 'code', 'indent beautify tidy', native('Shift+Alt+F')),
    'code.source': c('Show .mah source', 'code', 'code tab'),
    'code.html': c('Show compiled HTML', 'code', 'code tab output'),
    'code.files': c('Show files', 'folder', 'tree explorer project panel dock'),
    'code.layers': c('Show layers', 'layers', 'sections outline structure blocks panel dock'),
    'code.search': c('Search and replace in the project', 'search', 'find grep every file code', native('Mod+Shift+F')),
    'code.pin': c('Pin this line of code', 'pin', 'bookmark toggle', native('Mod+Alt+B')),
    'code.pinNext': c('Next pin in the code', 'pin', 'bookmark', native('Mod+Alt+L')),
    'code.pinPrev': c('Previous pin in the code', 'pin', 'bookmark', native('Mod+Alt+J')),
    'code.section': c('Mark the lines of code as a section', 'outline', 'region marker comment sec start end', native('Mod+Alt+R')),
    'code.sectionNext': c('Next section of the code', 'outline', 'region', native('Mod+Alt+PageDown')),
    'code.sectionPrev': c('Previous section of the code', 'outline', 'region', native('Mod+Alt+PageUp')),
    'code.full': c('Switch between canvas and code', 'code', 'full screen page maximize mode hide canvas studio preview side by side', keys('Space+Tab')),
    'code.colors': c('Colour tags by element', 'palette', 'tag colorizer toggle'),
    'code.problems': c('Show problems', 'alert', 'errors warnings list'),
    'code.closeStyle': c('Close the stylesheet', 'close', 'css tab'),
  },
  Studio: {
    'studio.save': c('Save this file', 'check', 'disk write', native('Mod+S')),
    'studio.new': c('New email', 'plus', 'studio create file'),
    'studio.add': c('Add HTML files', 'import', 'studio upload open'),
    'studio.folder': c('Open a folder', 'folder', 'studio disk connect'),
    'studio.sync': c('Sync the folder', 'reset', 'studio refresh reload disk'),
    'studio.closeFolder': c('Close the folder', 'close', 'studio disconnect'),
    'studio.input': c('Show the input', 'code', 'studio code source'),
    'studio.output': c('Show the output', 'code', 'studio minified final'),
    'studio.split': c('Input and output side by side', 'compare', 'studio diff split'),
    'studio.format': c('Format', 'code', 'studio beautify indent tidy', native('Shift+Alt+F')),
    'studio.problems': c('Show problems in the code', 'alert', 'studio errors warnings list'),
    'studio.fixVelocity': c('Fix Velocity mistakes', 'check', 'studio vm repair broken syntax if else end condition'),
    'studio.wrap': c('Wrap lines', 'code', 'studio word wrap'),
    'studio.copy': c('Copy the output', 'copy', 'studio clipboard html'),
    'studio.download': c('Download the output', 'export', 'studio save html'),
    'studio.left': c('Code pane', 'panelLeft', 'studio toggle hide'),
    'studio.right': c('Inboxes card', 'mail', 'clients studio toggle hide emulators preview'),
    'studio.clientsPlace': c('Dock or float the inboxes', 'panelRight', 'studio emulator emulators clients inboxes dock undock float popup pop-up card panel right side', keys('Mod+Alt+O')),
    'studio.drawer': c('Files drawer', 'layers', 'studio toggle sidebar hide'),
    'studio.rail.left': c('Side panel rail: Left', 'panelLeft', 'studio drawer icons tabs position edge side'),
    'studio.rail.right': c('Side panel rail: Right', 'panelRight', 'studio drawer icons tabs position edge side'),
    'studio.rail.top': c('Side panel rail: Top', 'panelTop', 'studio drawer icons tabs position edge header'),
    'studio.rail.bottom': c('Side panel rail: Bottom', 'panelBottom', 'studio drawer icons tabs position edge footer'),
    'studio.files': c('Show files', 'folder', 'studio drawer tree'),
    'studio.tabs': c('Show, hide and reorder the drawer’s tabs', 'panelLeft', 'studio arrange order files layers search changes graph customise'),
    'studio.outline': c('Show sections', 'outline', 'studio drawer outline'),
    'studio.search': c('Search in every email', 'search', 'studio replace find drawer', native('Mod+Shift+F')),
    'studio.client': c('Preview as an inbox', 'mail', 'studio client gmail outlook apple'),
    'studio.clients': c('Inboxes shown in All', 'grid', 'studio clients choose tick'),
    'studio.all': c('Every inbox at once', 'grid', 'studio clients view all grid one'),
    'studio.dark': c('Dark mode', 'moon', 'studio preview night'),
    'studio.findings': c('What the inbox changed', 'info', 'studio client findings problems'),
    'studio.zoom': c('Zoom', 'search', 'studio preview scale percent'),
    'studio.zoomIn': c('Zoom in', 'plus', 'studio preview bigger'),
    'studio.zoomOut': c('Zoom out', 'minus', 'studio preview smaller'),
    'studio.zoomFit': c('Zoom to fit', 'shrink', 'studio preview reset'),
    'studio.rerender': c('Draw every preview again', 'reset', 'studio refresh outlook render'),
    'studio.engine': c('Classic Outlook drawn by', 'desktop', 'studio engine word worker real'),
    'studio.worker': c('Check the Windows worker', 'desktop', 'studio outlook status'),
    'studio.sync.scroll': c('Scroll code and preview together', 'link', 'studio sync'),
    'studio.ruler': c('Width grips', 'ruler', 'studio responsive scrubber'),
    'studio.tools': c('All tools', 'settings', 'studio every toggle pipeline'),
    'studio.tool.mso': c('Tool: Fix Outlook (MSO) tags', 'settings', 'studio repair autofix auto conditional comments endif if mso'),
    'studio.tool.brackets': c('Tool: Fix extra >', 'settings', 'studio repair autofix auto stray double bracket greater than button'),
    'studio.tool.velocity': c('Tool: Fix Velocity (VM)', 'settings', 'studio repair autofix auto vm template mistakes'),
    'studio.tool.chars': c('Tool: Fix characters', 'settings', 'studio autofix entities detergent'),
    'studio.tool.widows': c('Tool: No lone last word', 'settings', 'studio widows headings'),
    'studio.tool.inline': c('Tool: Inline CSS', 'settings', 'studio style'),
    'studio.tool.unused': c('Tool: Remove unused CSS', 'settings', 'studio comb'),
    'studio.tool.names': c('Tool: Compress class names', 'settings', 'studio shorten uglify rename css classes'),
    'studio.tool.markers': c('Tool: Remove section markers', 'settings', 'studio strip sec start end comments region minify'),
    'studio.tool.minify': c('Tool: Minify', 'settings', 'studio crush'),
    'studio.data': c('Test data on', 'data', 'studio case xml toggle'),
    'studio.case': c('Test data case', 'data', 'studio letter switch'),
    'studio.caseNext': c('Next test case', 'data', 'studio data'),
    'studio.casePrev': c('Previous test case', 'data', 'studio data'),
    'studio.dataOpen': c('Edit the test data', 'code', 'studio xml open'),
    'studio.derived': c('Show derived.vm', 'code', 'studio data prelude'),
    'studio.dataPanel': c('Show the test data', 'data', 'studio case values mock add by hand'),
    'studio.dataAdd': c('Paste test data (XML)', 'plus', 'studio attach'),
    'studio.dataRemove': c('Remove the test data', 'trash', 'studio xml'),
    'studio.cidMap': c('Edit the image map', 'tImage', 'studio cid images library'),
    'studio.pin': c('Pin this line', 'pin', 'studio bookmark toggle', native('Mod+Alt+B')),
    'studio.pinNext': c('Next pin', 'pin', 'studio bookmark', native('Mod+Alt+L')),
    'studio.pinPrev': c('Previous pin', 'pin', 'studio bookmark', native('Mod+Alt+J')),
    'studio.section': c('Mark the lines as a section', 'outline', 'studio region marker comment sec start end', native('Mod+Alt+R')),
    'studio.sectionNext': c('Next section', 'outline', 'studio region', native('Mod+Alt+PageDown')),
    'studio.sectionPrev': c('Previous section', 'outline', 'studio region', native('Mod+Alt+PageUp')),
    'studio.inspector': c('Inspector', 'code', 'studio devtools elements', native('Alt+I')),
    'studio.pick': c('Pick an element to inspect', 'inspect', 'studio devtools', native('Mod+Shift+C')),
    'studio.send': c('Send a test', 'send', 'studio email'),
    'studio.eml': c('Export this case as .eml', 'mail', 'studio data download'),
    'studio.emlAll': c('Export every case as .eml', 'mail', 'studio data download zip'),
    'studio.casesSave': c('Save the cases to the folder', 'folder', 'studio data html'),
    'studio.zip': c('Export every email as a zip', 'export', 'studio batch download'),
    'studio.remove': c('Remove this file', 'trash', 'studio delete email'),
    'studio.recent': c('Previous file', 'history', 'studio last switch'),
  },
  'PNG fixer': {
    'png.add': c('Add images', 'plus', 'open upload choose'),
    'png.download': c('Download this PNG', 'export', 'save'),
    'png.zip': c('Download all as a zip', 'export', 'save every'),
    'png.copy': c('Copy this PNG', 'copy', 'clipboard'),
    'png.size': c('Canvas size', 'ruler', 'width height output'),
    'png.fit': c('Fit inside the canvas', 'shrink', 'scale contain'),
    'png.fill': c('Fill the canvas', 'fullscreen', 'scale cover crop'),
    'png.align': c('Line up', 'alignCenter', 'align position centre corner'),
    'png.left': c('Turn left', 'undo', 'rotate'),
    'png.right': c('Turn right', 'redo', 'rotate', { ...native('R'), fixed: true, canvas: true }),
    'png.flipH': c('Flip sideways', 'iconRight', 'horizontal mirror'),
    'png.flipV': c('Flip upside down', 'iconBottom', 'vertical mirror'),
    'png.reset': c('Reset this image', 'reset', 'original undo'),
    'png.applyAll': c('Apply to every image', 'layers', 'same rotation size'),
    'png.remove': c('Remove this image', 'trash', 'delete source'),
    'png.grid': c('Pixel grid', 'grid', 'toggle'),
    'png.next': c('Next image', 'arrowLeft', 'source'),
    'png.zoom': c('Zoom to fit', 'search', 'view'),
  },
  Sending: {
    'send.go': c('Send now', 'send', 'test email', { ...native('Mod+Enter'), fixed: true }),
    'send.add': c('Add .eml files', 'plus', 'open upload'),
    'send.folder': c('Open a folder of .eml files', 'folder', 'disk'),
    'send.refresh': c('Read the folder again', 'reset', 'sync scan'),
    'send.closeFolder': c('Close the .eml folder', 'close', 'disconnect'),
    'send.to': c('Send to', 'mail', 'recipient address add person'),
    'send.all': c('Tick every email', 'check', 'select batch'),
    'send.none': c('Untick all', 'close', 'select clear'),
    'send.view': c('Show the message as', 'eye', 'rendered html source text'),
    'send.close': c('Close Send test', 'close', 'back'),
  },
  Compatibility: {
    'compat.feature': c('Look up a feature', 'search', 'caniemail html css support property'),
    'compat.email': c('What this email uses', 'guide', 'this email tab'),
    'compat.all': c('All features', 'guide', 'tab reference'),
    'compat.level': c('Warnings in code', 'alert', 'compatibility level errors off'),
    'compat.rules': c('Edit the checks of this project', 'alert', 'lint rules'),
  },
  Inboxes: {
    'emu.shown': c('Show or hide inboxes', 'eye', 'emulators clients preview gmail outlook tick'),
    'emu.order': c('Change the order of inboxes', 'move', 'emulators clients sort reorder drag'),
    'emu.reset': c('Every inbox back in its place', 'reset', 'emulators clients default order show all'),
    'emu.worker': c('Classic Outlook worker', 'desktop', 'windows word real render start stop restart port log'),
    'emu.workerStart': c('Start the Outlook worker', 'desktop', 'windows word real run'),
    'emu.workerStop': c('Stop the Outlook worker', 'desktop', 'windows word real quit'),
    'emu.workerRestart': c('Restart the Outlook worker', 'reset', 'windows word real again'),
    'emu.workerWindow': c('Start the Outlook worker in its own window', 'desktop', 'windows word real log separate'),
  },
  App: {
    'app.theme': c('Theme', 'palette', 'colour color dark light everforest nord'),
    'app.themeWindow': c('Theme window', 'palette', 'picker swatches look icons'),
    'app.look': c('Look', 'look', 'theme style appearance look glass brutalist swiss terminal tactile classic blender linear paper editorial minimal'),
    'app.look.classic': c('Look: Classic', 'look', 'theme style appearance look classic default everforest'),
    'app.look.glass': c('Look: Studio Glass', 'look', 'theme style appearance look glass frosted blur translucent'),
    'app.look.tactile': c('Look: Tactile', 'look', 'theme style appearance look tactile sculpted raised 3d'),
    'app.look.swiss': c('Look: Swiss Editorial', 'look', 'theme style appearance look swiss brutalist editorial sharp flat'),
    'app.look.terminal': c('Look: Terminal', 'look', 'theme style appearance look terminal mono monospace dense'),
    'app.look.blender': c('Look: Blender', 'look', 'theme style appearance look blender 3d compact dense bevel dcc tool'),
    'app.look.linear': c('Look: Linear', 'look', 'theme style appearance look linear minimal minimalist quiet clean hairline saas'),
    'app.look.paper': c('Look: Paper', 'look', 'theme style appearance look paper editorial book serif warm soft stationery'),
    'app.iconPack': c('Icon pack', 'shapes', 'icons glyphs icon style duotone line solid sharp colorful ios pastel warm squircle jewel cute'),
    'app.iconPack.duotone': c('Icon pack: Duotone', 'shapes', 'icons glyphs icon style duotone two-tone default'),
    'app.iconPack.line': c('Icon pack: Line', 'shapes', 'icons glyphs icon style line outline minimal thin'),
    'app.iconPack.solid': c('Icon pack: Solid', 'shapes', 'icons glyphs icon style solid filled bold'),
    'app.iconPack.sharp': c('Icon pack: Sharp', 'shapes', 'icons glyphs icon style sharp angular square swiss'),
    'app.iconPack.colorful': c('Icon pack: Colorful', 'shapes', 'icons glyphs icon style colorful colourful ios apple multicolor vivid color icons icon pack'),
    'app.iconPack.pastel': c('Icon pack: Pastel Soft', 'shapes', 'icons glyphs icon style pastel soft calm gentle airy light tint washed low glare lavender mint peach rose colorful colourful'),
    'app.iconPack.warm': c('Icon pack: Warm Pigment', 'shapes', 'icons glyphs icon style warm pigment earth earthy terracotta ochre sage clay sand natural organic print riso ink retro colorful colourful'),
    'app.iconPack.squircle': c('Icon pack: App Squircle', 'shapes', 'icons glyphs icon style app squircle tile tiles badge rounded square launcher home screen ios iphone apple colorful colourful'),
    'app.iconPack.jewel': c('Icon pack: Studio Jewel', 'shapes', 'icons glyphs icon style studio jewel gem gemstone stone facet deep rich two-color cobalt emerald ruby amethyst colorful colourful'),
    'app.iconPack.cute': c('Icon pack: Cute', 'shapes', 'icons glyphs icon style cute kawaii candy sweet fun playful friendly face faces smile animated animation moving multicolor color icons'),
    'app.update': c('Check for updates', 'import', 'version portable'),
    'app.reload': c('Reload mahMail', 'reset', 'refresh page'),
    'app.settingsExport': c('Export settings to a file', 'export', 'backup preferences json'),
    'app.settingsImport': c('Import settings from a file', 'import', 'restore preferences json'),
    'app.settingsReset': c('Reset every preference', 'reset', 'factory default clear'),
    'app.changed': c('Show the settings I changed', 'settings', 'modified preferences'),
    'app.close': c('Close this page', 'close', 'back leave'),
  },
};

type Groups = typeof GROUPS;
type IdsOf<G> = G extends Record<string, unknown> ? Extract<keyof G, string> : never;
export type CommandId = { [K in keyof Groups]: IdsOf<Groups[K]> }[keyof Groups];

export interface CatalogEntry extends CommandInfo {
  id: string;
  category: string;
}

export const CATALOG: CatalogEntry[] = [];
const byId: Record<string, CatalogEntry> = {};
(Object.keys(GROUPS) as (keyof Groups)[]).forEach((category) => {
  const group = GROUPS[category] as Record<string, CommandInfo>;
  Object.keys(group).forEach((id) => {
    const entry = { id, category, ...group[id] };
    CATALOG.push(entry);
    byId[id] = entry;
  });
});

export const commandInfo = (id: string): CatalogEntry | undefined => byId[id];

type Bind = (() => unknown) | Partial<PaletteItem>;

/** The commands a place offers now: `null`, `false` or `undefined` leaves one out. */
export function bind(map: Partial<Record<CommandId, Bind | null | false | undefined>>): PaletteItem[] {
  const out: PaletteItem[] = [];
  (Object.keys(map) as CommandId[]).forEach((id) => {
    const b = map[id];
    if (!b) return;
    const { fixed: _fixed, ...info } = byId[id];
    out.push({ ...info, ...(typeof b === 'function' ? { run: b } : b) });
  });
  return out;
}

/** An on / off command: it flips in place and the palette stays open. */
export const flip = (on: boolean, run: () => unknown, more: Partial<PaletteItem> = {}): Partial<PaletteItem> => ({ checked: on, value: on ? 'On' : 'Off', keep: true, run, ...more });
