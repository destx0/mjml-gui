/** General, Appearance, Search and commands, Email editor. */
import { inspectPrefs } from '../../inspect/prefs';
import { DESKS, DESK_COLORS, DeskColorId, DeskId, applyDesk, applyDeskColor, currentDesk, currentDeskColor } from '../../ui/canvasDesk';
import { isSpacingGuidesOn, setSpacingGuides } from '../../ui/canvasInspector';
import { createDefaultEditorDockState, getActiveDockHost, getDockHost } from '../../ui/dock/host';
import { type DockSide, type RailSide, setRailSide } from '../../ui/dock/model';
import { DOCK_PANELS } from '../../ui/dock/presets';
import { layoutWorkspace, loadLayout, saveLayout } from '../../ui/dock/store';
import { ALL_ARTS } from '../../ui/footArt/arts';
import { HEADER_SIZES } from '../../ui/headerHeight';
import { SPACINGS } from '../../ui/spacing';
import { applyTheme, currentThemeId, followsSystem, listThemes } from '../../ui/theme';
import { DiffStyleMode, readDiffStyle, storeDiffStyle } from '../../versions/diffStyle';
import { Setting, fromPref as p, section } from './types';

const RAIL_OPTIONS = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
];

/** The docks as they're kept, while no editor is there to ask. A workspace without its own starts from the shared ones. */
const keptDock = () => {
  const at = { surface: 'editor', validIds: DOCK_PANELS.editor, viewportWidth: 1600 } as const;
  return loadLayout({ ...at, workspace: layoutWorkspace() }, loadLayout(at, createDefaultEditorDockState()));
};

const readDockRail = (side: DockSide): RailSide => {
  const host = getActiveDockHost();
  if (host) return host.getRailSide(side);
  return keptDock()[side].railSide;
};

const writeDockRail = (side: DockSide, edge: RailSide, editor?: Parameters<Setting['set']>[1]) => {
  const host = getDockHost(editor) ?? getActiveDockHost();
  if (host) return host.setRailSide(side, edge);
  saveLayout('editor', layoutWorkspace(), setRailSide(keptDock(), side, edge));
};

const themes = (mode: 'dark' | 'light') =>
  listThemes()
    .filter((t) => t.mode === mode)
    .map((t) => ({ value: t.id, label: t.name }));

export const general: Setting[] = section('general', {
  Startup: [
    p('startupPage', {
      label: 'Opening mahMail',
      hint: 'What the bare address (/) shows.',
      keywords: 'home startup landing default route root page',
      options: { studio: 'Studio', projects: 'Projects', last: 'Last email', png: 'PNG fixer', compatibility: 'Compatibility' },
      list: true,
    }),
  ],
  Versions: [
    p('versionMessage', { label: 'Suggested description', hint: '{file} and {project} are filled in.', keywords: 'git commit message template save version', placeholder: 'Update {file}' }),
    p('versionAsk', { label: 'Ask for a description', hint: 'Off: Save version saves at once, with the suggested one.', keywords: 'git commit message prompt save version dialog' }),
    {
      id: 'diffStyle',
      label: 'Compare versions',
      hint: 'How changes are laid out.',
      keywords: 'diff split unified history changes git',
      control: { kind: 'choice', options: [{ value: 'split', label: 'Side by side' }, { value: 'unified', label: 'One column' }] },
      def: 'split',
      get: readDiffStyle,
      set: (v) => storeDiffStyle(v as DiffStyleMode),
    },
  ],
  Dates: [
    p('timeStyle', { label: 'Times', keywords: 'date relative absolute ago history edited', options: { relative: '3 h ago', exact: 'Exact time' } }),
    p('clock', { label: 'Clock', hint: 'For exact times.', keywords: '12 24 hour am pm time format', options: { auto: 'Like this computer', 12: '12-hour', 24: '24-hour' } }),
  ],
  Messages: [
    p('toastTime', { label: 'Messages stay for', hint: '“Saved”, “Copied” and the like.', keywords: 'toast notification duration time', options: { short: 'Short', normal: 'Normal', long: 'Long' } }),
    p('toastPlace', { label: 'Messages show', keywords: 'toast notification position corner', options: { right: 'Bottom right', left: 'Bottom left', top: 'Top' } }),
  ],
});

export const appearance: Setting[] = section('appearance', {
  Artwork: [
    p('studioArt', {
      label: 'Artwork in Studio',
      hint: 'Under the preview and the file list.',
      tip: 'It only takes empty space: a long list or a tall email covers it. Also under a right-click on the preview’s desk.',
      keywords: 'studio picture illustration scenery landscape background decoration theme mountains village camp lake kite harbour lighthouse town painting watercolour download pack linocut paper tiles bear umbrella hills garden pixel art',
      options: Object.fromEntries([['off', 'Off'], ...ALL_ARTS.map((a) => [a.id, a.label])]),
      list: true,
    }),
  ],
  'Follow this computer': [
    {
      id: 'themeFollowsSystem',
      label: 'Switch between light and dark',
      hint: 'With this computer’s own setting.',
      keywords: 'theme system auto automatic os night day dark light',
      control: { kind: 'toggle' },
      def: false,
      get: followsSystem,
      set: (on) => void applyTheme(on ? 'system' : currentThemeId(), true),
    },
    p('themeDark', { label: 'Dark theme', keywords: 'theme system night', options: themes('dark'), list: true, live: followsSystem }),
    p('themeLight', { label: 'Light theme', keywords: 'theme system day', options: themes('light'), list: true, live: followsSystem }),
  ],
  Interface: [
    p('spacing', {
      label: 'Spacing',
      hint: 'Panel headers, rows and the room around everything, on every page.',
      keywords: 'density compact dense tight slim slimmer slimmest roomy spacious comfortable padding gap panel header height scale layout',
      options: Object.fromEntries(SPACINGS.map((s) => [s.id, s.label])),
    }),
    p('headerHeight', {
      label: 'Header height',
      hint: 'The top bar, on every page.',
      keywords: 'top bar topbar toolbar slim thin compact tall fat size',
      unit: 'px',
      step: 2,
      zero: 'Normal',
      presets: HEADER_SIZES.map((s) => ({ value: String(s.px), label: s.label, title: s.px ? `${s.px} px` : 'Follows Spacing and the Look' })),
    }),
    p('railLabels', {
      label: 'Labels on icons',
      hint: 'Beside the panels and in the bottom bar, on every page. Off: icons alone.',
      keywords: 'rail icon icons names words text captions sidebar tabs beginner narrow side panel bottom status bar under',
    }),
    p('uiFont', { label: 'Interface font', keywords: 'font typeface ui text inter system', options: { theme: 'Default', system: 'System', humanist: 'Humanist', mono: 'Monospace' } }),
    p('uiContrast', { label: 'Stronger contrast', hint: 'Brighter secondary text and lines.', keywords: 'contrast accessibility readable text a11y' }),
    p('uiMotion', { label: 'Animations', keywords: 'motion reduce transitions accessibility a11y' }),
    p('uiFocusRings', { label: 'Always outline the focus', hint: 'On clicks too, not only with the keyboard.', keywords: 'focus ring outline accessibility keyboard a11y' }),
    p('uiScrollbars', { label: 'Scrollbars', keywords: 'scrollbar width', options: { thin: 'Thin', normal: 'Normal', hidden: 'Hidden' } }),
  ],
  'Panels and docks': [
    {
      id: 'dockRailLeft',
      label: 'Left dock rail',
      hint: 'Which edge the left dock’s Blender icon rail sits on.',
      keywords: 'dock rail left panel icons edge side top bottom footer header',
      control: { kind: 'choice', options: RAIL_OPTIONS },
      def: 'left',
      get: () => readDockRail('left'),
      set: (v, editor) => writeDockRail('left', v as RailSide, editor),
    },
    {
      id: 'dockRailRight',
      label: 'Right dock rail',
      hint: 'Which edge the right dock’s Blender icon rail sits on.',
      keywords: 'dock rail right panel icons edge side top bottom footer header',
      control: { kind: 'choice', options: RAIL_OPTIONS },
      def: 'right',
      get: () => readDockRail('right'),
      set: (v, editor) => writeDockRail('right', v as RailSide, editor),
    },
    {
      id: 'dockRailBottom',
      label: 'Bottom dock rail',
      hint: 'Which edge the bottom dock’s Blender icon rail sits on.',
      keywords: 'dock rail bottom panel icons edge side top bottom footer header',
      control: { kind: 'choice', options: RAIL_OPTIONS },
      def: 'top',
      get: () => readDockRail('bottom'),
      set: (v, editor) => writeDockRail('bottom', v as RailSide, editor),
    },
  ],
  Canvas: [
    {
      id: 'desk',
      label: 'Desk pattern',
      hint: 'The backdrop around the email.',
      keywords: 'desk pattern dots grid canvas background',
      control: { kind: 'choice', options: DESKS.map((d) => ({ value: d.id, label: d.label })) },
      def: 'dots',
      get: currentDesk,
      set: (v) => applyDesk(v as DeskId, true),
    },
    {
      id: 'deskColor',
      label: 'Desk tint',
      hint: 'Its colour.',
      keywords: 'desk color colour tint grey charcoal sage canvas',
      control: { kind: 'choice', options: DESK_COLORS.map((c) => ({ value: c.id, label: c.label, color: c.dark })) },
      def: 'grey',
      get: currentDeskColor,
      set: (v) => applyDeskColor(v as DeskColorId, true),
    },
  ],
});

export const palette: Setting[] = section('palette', {
  'What it finds': [
    p('paletteOtherProjects', { label: 'Files of other projects', keywords: 'command palette search quick open projects' }),
    p('paletteLibrary', { label: 'The shared library', keywords: 'command palette search quick open library components' }),
    p('paletteStudioFolder', { label: 'Studio’s folder', keywords: 'command palette search quick open studio html' }),
    p('paletteMonaco', { label: 'The code editor’s own commands', hint: 'Fold, move line, change all occurrences and the rest.', keywords: 'command palette monaco editor actions' }),
    p('paletteTextFiles', { label: 'Files searched for text', hint: 'With %. More is slower.', keywords: 'command palette grep find in files limit', step: 50 }),
  ],
  'How it opens': [
    p('palettePlace', { label: 'Place', keywords: 'command palette position', options: { top: 'Top', upper: 'Upper', middle: 'Middle' } }),
    p('paletteWidth', { label: 'Width', keywords: 'command palette size', options: { narrow: 'Narrow', normal: 'Normal', wide: 'Wide' } }),
    p('paletteRows', { label: 'Rows shown', keywords: 'command palette height results' }),
    p('paletteDense', { label: 'Tighter rows', keywords: 'command palette compact density' }),
    p('paletteHints', { label: 'Keys along the bottom', keywords: 'command palette footer hints help' }),
    p('paletteSearchButton', { label: 'Search button in every header', keywords: 'command palette header ctrl p search field' }),
  ],
  Behaviour: [
    p('paletteRecent', { label: 'Recently used first', hint: 'How many are kept on top.', keywords: 'command palette recent history', zero: 'Off' }),
    p('shortcutTips', { label: 'Show the shortcut of what I click', hint: 'Three times for each, until you use it.', keywords: 'learn teach keyboard keys tips hints' }),
    p('paletteThemePreview', { label: 'Try themes while moving through them', keywords: 'command palette theme live preview' }),
  ],
});

export const canvas: Setting[] = section('canvas', {
  'When something was done': [
    p('adjustBar', { label: 'Offer its numbers', hint: 'Copies, padding, columns: right after duplicating, grouping or inserting. F9 asks for them too.', keywords: 'adjust last action operation redo duplicate copies bar' }),
  ],
  'When an email opens': [
    p('canvasDevice', { label: 'Width', keywords: 'canvas device desktop mobile tablet responsive start', options: { last: 'Last used', desktop: 'Desktop', tablet: 'Tablet', mobile: 'Mobile' } }),
    p('canvasCode', { label: 'Code sidebar', keywords: 'code view dock panel left start', options: { last: 'As I left it', open: 'Open', closed: 'Closed' } }),
    p('canvasDesign', { label: 'Design panel', keywords: 'inspector panel right start', options: { last: 'As I left it', open: 'Open', closed: 'Closed' } }),
    p('elementsView', { label: 'Elements panel', hint: 'Every element at once, pictures of your components, or groups that open over the canvas.', keywords: 'elements blocks components panel view compact gallery pictures shelf insert add', options: { compact: 'Compact', pictures: 'Pictures', shelf: 'Shelf' } }),
    p('designRail', { label: 'Design panel rail', hint: 'Which edge its icons are on.', keywords: 'design inspector panel rail icons tabs categories position edge side left right top bottom footer header', options: { left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom' } }),
    p('canvasOutlines', { label: 'Element outlines', hint: 'Dashed lines around every block.', keywords: 'outline borders visibility canvas' }),
  ],
  'While editing': [
    p('placeholderStyle', {
      label: 'Placeholder style',
      hint: 'How images without a file look.',
      tip: 'On the canvas, in every preview, and in test sends and .eml files while the image has no file.',
      keywords: 'placeholder image picture stand-in generator missing cid landscape hills clouds sky blob face style dummy',
      options: { landscape: 'Landscape', clouds: 'Clouds', faces: 'Blob faces', blob: 'Blob' },
    }),
    {
      id: 'spacingGuides',
      label: 'Spacing guides',
      hint: 'Padding and margins on hover.',
      keywords: 'spacing guides padding margin inspector overlay',
      control: { kind: 'toggle' },
      def: true,
      get: isSpacingGuidesOn,
      set: (on, editor) => editor && setSpacingGuides(editor, !!on),
    },
    p('pasteStyle', { label: 'Pasted text', hint: 'Into a text block.', keywords: 'paste clipboard word docs format plain', options: { clean: 'Keep bold, italic, links', plain: 'Plain text' } }),
    {
      id: 'inspectOnly',
      label: 'Class changes in the Inspector',
      hint: 'In the editor and Studio.',
      keywords: 'inspector class shared rule every element only this one style',
      control: { kind: 'choice', options: [{ value: 'all', label: 'Every element' }, { value: 'one', label: 'Only the picked one' }] },
      def: 'all',
      get: () => (inspectPrefs.get().only ? 'one' : 'all'),
      set: (v) => inspectPrefs.set({ only: v === 'one' }),
    },
    {
      id: 'inspectDevtools',
      label: 'Inspector is Chrome’s DevTools',
      hint: 'In the editor and Studio.',
      keywords: 'inspector devtools chrome elements computed layout chii',
      control: { kind: 'toggle' },
      def: false,
      get: () => inspectPrefs.get().devtools,
      set: (on) => inspectPrefs.set({ devtools: !!on }),
    },
    p('undoSteps', { label: 'Undo goes back', hint: 'Fewer steps use less memory.', keywords: 'undo redo history limit', unit: 'steps', zero: 'All the way', step: 50 }),
  ],
  Saving: [
    p('projectAutoSaveMs', {
      label: 'Auto-save',
      hint: 'How soon after an edit the file is written.',
      keywords: 'autosave save delay disk',
      options: [{ value: '300', label: 'Fast (300 ms)' }, { value: '600', label: 'Balanced (600 ms)' }, { value: '2000', label: 'Relaxed (2 s)' }, { value: '5000', label: 'Slow (5 s)' }],
      list: true,
    }),
    p('projectWatch', { label: 'Pick up outside edits', hint: 'From VS Code, Git or another tab: at once in folders the app’s server opened, else when you come back to the tab.', keywords: 'sync reload external changes focus vscode disk' }),
  ],
  'New emails': [
    p('newEmailWidth', { label: 'Width', aria: 'New email width', keywords: 'new email template default body width 600', unit: 'px', step: 10 }),
    p('newEmailStackAt', { label: 'Columns stack at', keywords: 'new email template default breakpoint mobile stack-at', unit: 'px', step: 10 }),
    p('newEmailLang', { label: 'Language', hint: 'Read by screen readers and translators.', keywords: 'new email template lang language en accessibility', placeholder: 'en' }),
    p('newEmailPreheader', { label: 'Preview text', keywords: 'new email template preheader inbox preview', placeholder: 'Shown after the subject in the inbox' }),
  ],
});
