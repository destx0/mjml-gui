/** Studio and PNG fixer: what they start with, how they save, their tools. */
import { keyHint } from '../../core/dom';
import { DEFAULT_VARIANT } from '../../clientPreview/clients';
import { arrange, shownId } from '../../clientPreview/emulators';
import { DEFAULT_WORKER_URL, OutlookEngine, outlookEngine, ownWorkerUrl, setOutlookEngine, setWorkerUrl } from '../../clientPreview/realOutlook';
import { WORKER_DEFAULTS, WorkerOptions, lastWorkerHost, setWorkerOptions, workerOptions } from '../../clientPreview/workerHost';
import { STATUS_ITEMS, hiddenStatusItems, setStatusItem } from '../../htmlTools/statusBar';
import { PageSettings, loadSettings, saveSettings } from '../../htmlTools/store';
import { GRID_SCALE, GRID_STEPS, Prefs, VARIANTS, ZOOM_STEPS, loadPrefs, savePrefs } from '../../htmlTools/studio/types';
import { CHAR_GROUPS, DEFAULT_CHARS, DEFAULT_TOOLS, TOOLS, ToolGroup } from '../../htmlTools/toolsInfo';
import { DEFAULT_SETTINGS, FixSettings, MAX_SIZE } from '../../pngFixer/geometry';
import { loadPngSettings, savePngSettings } from '../../pngFixer/settings';
import { Setting, SettingControl, SettingOption, SettingValue, fromPref as p, section } from './types';

type Part = Omit<Setting, 'section' | 'group'>;
const percent = (n: number) => `${Math.round(n * 100)}%`;

/** How Studio was left (its layout), changed from here for the next time it opens. */
const left = (key: keyof Prefs, label: string, def: SettingValue, extra: Partial<Part> & { control?: SettingControl; read?: (v: any) => SettingValue; write?: (v: any) => unknown } = {}): Part => {
  const { read = (v) => v, write = (v) => v, control = { kind: 'toggle' }, ...rest } = extra;
  return {
    id: `studio.${key}`,
    label,
    control,
    def,
    studioOwns: true,
    get: () => read(loadPrefs()[key]),
    set: (v) => savePrefs({ ...loadPrefs(), [key]: write(v) } as Prefs),
    ...rest,
  };
};

const page = (patch: (s: PageSettings) => void) => {
  const s = loadSettings(DEFAULT_VARIANT);
  patch(s);
  saveSettings(s);
};
const K = 'studio ';

/** Studio's tools under one heading. */
const tools = (group: ToolGroup): Part[] =>
  TOOLS.filter((t) => t.group === group).map((t) => ({
    id: `studio.tool.${t.id}`,
    studioOwns: true,
    label: t.label,
    tip: t.title,
    keywords: `studio tools ${group} pipeline minify comb crush detergent entities class names shorten default`,
    control: { kind: 'toggle' },
    def: DEFAULT_TOOLS[t.id],
    get: () => !!loadSettings(DEFAULT_VARIANT).tools[t.id],
    set: (on) => page((s) => (s.tools[t.id] = !!on)),
  }));

export const studio: Setting[] = section('studio', {
  'What it opens with': [
    left('mode', 'Code shows', 'input', { keywords: `${K}input output split minify diff view`, control: { kind: 'choice', options: [{ value: 'input', label: 'Input' }, { value: 'output', label: 'Output' }, { value: 'split', label: 'Split' }] } }),
    left('wrap', 'Wrap lines', true, { keywords: `${K}word wrap line code` }),
    left('left', 'Code pane', true, { keywords: `${K}pane layout hide code` }),
    left('right', 'Clients card', true, { keywords: `${K}pane layout hide clients preview` }),
    left('drawer', 'Files drawer', true, { keywords: `${K}drawer layout hide files sidebar` }),
    left('drawerView', 'Drawer shows', 'files', { keywords: `${K}drawer files sections search`, control: { kind: 'choice', options: [{ value: 'files', label: 'Files' }, { value: 'outline', label: 'Sections' }, { value: 'search', label: 'Search' }] } }),
    left('toolsOpen', 'Tools list', true, { keywords: `${K}tools panel open` }),
    left('xrayOpen', 'X-ray list', false, { keywords: `${K}xray x-ray panel open` }),
    left('dataOpen', 'Test data list', true, { keywords: `${K}test data panel open xml` }),
    p('studioReopenLast', { label: 'Reopen the last file', keywords: `${K}restore resume last email` }),
  ],
  Preview: [
    left('zoom', 'Zoom', 'fit', {
      keywords: `${K}zoom scale fit preview`,
      control: { kind: 'choice', list: true, options: [{ value: 'fit', label: 'Fit when opened' } as SettingOption].concat(ZOOM_STEPS.map((z) => ({ value: String(z), label: percent(z) }))) },
      read: (v) => (v === null ? 'fit' : String(v)),
      write: (v) => (v === 'fit' ? null : Number(v)),
    }),
    left('gridZoom', 'Zoom in All', String(GRID_SCALE), { keywords: `${K}zoom grid thumbnails all`, control: { kind: 'choice', list: true, options: GRID_STEPS.map((z) => ({ value: String(z), label: percent(z) })) }, read: String, write: Number }),
    left('scrollSync', 'Scroll code and preview together', true, { hint: 'Paused while the Inspector is open.', keywords: `${K}scroll sync link` }),
    left('widthRuler', 'Width grips', true, { hint: 'Drag the preview’s sides to try it narrower.', keywords: `${K}width ruler scrubber responsive grips breakpoints` }),
    left('xray', 'X-ray', false, { hint: 'Distances, sizes, fonts, colours and corners on the preview.', keywords: `${K}xray x-ray distances spacing padding margin measure fonts colours corners` }),
    left('inspectorOpen', 'Inspector', false, { keywords: `${K}devtools elements inspector drawer` }),
  ],
  Speed: [
    p('studioPrefetchNeighbours', { label: 'Render ahead', hint: 'Prepare the next files and data cases while idle.', keywords: 'studio prefetch prerender background performance cpu neighbours' }),
    p('studioClipWarningKb', { label: 'Gmail clipping warning', aria: 'Gmail clip threshold (KB)', hint: 'Gmail clips emails over 102 KB.', keywords: 'studio gmail clip size warning kb limit threshold', unit: 'KB' }),
  ],
  Folder: [
    p('studioAutoSyncOnFocus', { label: 'Sync on focus', hint: 'Pick up edits made in VS Code or git when you come back to the tab.', keywords: 'studio folder sync focus vscode external edits' }),
    p('studioAutoSaveMs', {
      label: 'Auto-save',
      hint: 'How soon after typing changes are written.',
      keywords: 'studio autosave save delay debounce disk',
      options: [{ value: '300', label: 'Fast (300 ms)' }, { value: '800', label: 'Balanced (800 ms)' }, { value: '2000', label: 'Relaxed (2 s)' }, { value: '0', label: `Only with ${keyHint('S')}` }],
      list: true,
    }),
    p('studioFormatOnSave', { label: 'Format when I save', hint: `With ${keyHint('S')}, never on auto-save.`, keywords: 'studio format on save beautify indent' }),
    p('studioMaxFiles', { label: 'Files listed at most', keywords: 'studio folder scan limit', step: 50 }),
    p('studioMaxDepth', { label: 'Folders deep', keywords: 'studio folder scan depth nested', unit: 'levels' }),
    p('studioSkipFolders', { label: 'Folders to leave out', hint: 'Names, comma separated. node_modules, dist and hidden ones always are.', keywords: 'studio folder ignore exclude skip', placeholder: 'archive, old', mono: true }),
  ],
  'Autofix on new files': tools('Autofix'),
  'Fix characters does': CHAR_GROUPS.reduce<Part[]>(
    (all, g) =>
      all.concat(
        g.items.map((o): Part => ({
          id: `studio.char.${o.id}`,
          studioOwns: true,
          label: g.label === 'Line breaks' && o.id === 'removeLineBreaks' ? 'Remove line breaks' : g.label === 'Line breaks' && o.id === 'replaceLineBreaks' ? 'Line breaks become <br>' : o.label,
          tip: o.title,
          keywords: `studio tools fix characters detergent ${g.label}`,
          control: { kind: 'toggle' },
          def: DEFAULT_CHARS[o.id],
          get: () => !!loadSettings(DEFAULT_VARIANT).chars[o.id],
          set: (on) => page((s) => (s.chars[o.id] = !!on)),
          live: () => {
            const c = loadSettings(DEFAULT_VARIANT).chars;
            return (!o.under || c[o.under]) && (!o.overridden || !c[o.overridden]);
          },
        })),
      ),
    [],
  ),
  'Tools on new files': tools('Clean up'),
  'In the status bar': STATUS_ITEMS.map((it): Part => ({
    id: `studio.status.${it.id}`,
    studioOwns: true,
    label: it.label,
    keywords: 'studio status bar show hide bottom item',
    control: { kind: 'toggle' },
    def: true,
    get: () => !hiddenStatusItems().includes(it.id),
    set: (on) => setStatusItem(it.id, !!on),
  })),
});

const png = <T extends keyof FixSettings>(key: T, label: string, control: SettingControl, extra: Partial<Part> = {}): Part => ({
  id: `png.${key}`,
  label,
  control,
  def: DEFAULT_SETTINGS[key] as SettingValue,
  get: () => loadPngSettings()[key] as SettingValue,
  set: (v) => savePngSettings({ ...loadPngSettings(), [key]: v } as FixSettings),
  keywords: 'png fixer image canvas',
  ...extra,
});
const px: SettingControl = { kind: 'number', min: 1, max: MAX_SIZE, unit: 'px' };

/** How the Windows worker runs: used at its next start. */
const worker = (key: keyof WorkerOptions, label: string, extra: Partial<Part> = {}): Part => ({
  id: `worker.${key}`,
  label,
  keywords: 'outlook worker windows word classic real render',
  control: { kind: 'toggle' },
  def: WORKER_DEFAULTS[key],
  get: () => workerOptions()[key],
  set: (v) => {
    const c = extra.control;
    if (c?.kind === 'number' && !(Number(v) >= c.min && Number(v) <= c.max)) return;
    void setWorkerOptions({ [key]: v }).catch(() => undefined);
  },
  ...extra,
});

export const emulators: Setting[] = section('emulators', {
  'Classic Outlook': [
    {
      id: 'outlookEngine',
      label: 'Drawn by',
      hint: 'In the editor’s preview. Studio lists all three as clients.',
      tip: 'Emulated: instant, in the browser. Word: Classic Outlook’s own HTML engine. Outlook: the app itself, slower. The last two need the Windows worker.',
      keywords: 'outlook word real render windows worker classic engine',
      control: { kind: 'choice', options: [{ value: 'model', label: 'Emulated' }, { value: 'word', label: 'Word' }, { value: 'outlook', label: 'Outlook' }] },
      def: 'model',
      get: outlookEngine,
      set: (v) => setOutlookEngine(v as OutlookEngine),
    },
  ],
  'Windows worker': [
    worker('auto', 'Start it with mahMail', { live: () => !!lastWorkerHost(), hint: 'Off: it starts when you first pick Word or Outlook.', tip: 'On: the first render comes sooner, but PowerShell and Word run all the time. When mahMail runs on this PC (node serve.js).' }),
    worker('port', 'Port', { hint: 'The next free one is used when it’s taken.', control: { kind: 'number', min: 1024, max: 65535 } }),
    worker('outlook', 'Outlook engine', { hint: 'Off: only Word, which never touches your mailbox.' }),
    worker('wordWorkers', 'Word copies at once', { hint: 'More open only while emails wait.', control: { kind: 'number', min: 0, max: 8, zero: 'Automatic' }, tip: 'Automatic: 1 on a laptop, 2 on a PC with cores and memory to spare.' }),
    worker('idleMinutes', 'Close spare Word copies after', { control: { kind: 'number', min: 1, max: 240, unit: 'min' } }),
    worker('cacheMB', 'Renders kept on disk', { control: { kind: 'number', min: 0, max: 4096, unit: 'MB', zero: 'None' }, tip: 'An email drawn before shows at once, also after a restart and without the worker. In data/render-cache, where mahMail is.' }),
    worker('maxHeightPx', 'Tallest Outlook capture', { control: { kind: 'number', min: 1000, max: 60000, step: 1000, unit: 'px' } }),
    {
      id: 'workerUrl',
      label: 'Worker address',
      hint: 'Where it is looked for.',
      tip: 'Found by itself when mahMail runs on this PC. Change it for a tunnel to another PC.',
      keywords: 'outlook worker url port address windows',
      control: { kind: 'text', placeholder: DEFAULT_WORKER_URL, mono: true, type: 'url' },
      def: DEFAULT_WORKER_URL,
      get: () => ownWorkerUrl() || DEFAULT_WORKER_URL,
      set: (v) => setWorkerUrl(String(v)),
    },
  ],
  'Studio opens with': [
    {
      id: 'studio.client',
      studioOwns: true,
      label: 'Client',
      hint: 'Previewed first when Studio opens.',
      keywords: `${K}client inbox gmail outlook apple mail preview default`,
      control: {
        kind: 'choice',
        list: true,
        get options() {
          return arrange(VARIANTS).map((v) => ({ value: v.id, label: v.name }));
        },
      },
      def: DEFAULT_VARIANT,
      get: () => shownId(VARIANTS, loadSettings(DEFAULT_VARIANT).current),
      set: (v) => page((s) => (s.current = String(v))),
    },
    {
      id: 'studio.view',
      studioOwns: true,
      label: 'Show',
      aria: 'Preview shows',
      keywords: `${K}all clients grid one preview`,
      control: { kind: 'choice', options: [{ value: 'one', label: 'One client' }, { value: 'all', label: 'All of them' }] },
      def: 'one',
      get: () => loadSettings(DEFAULT_VARIANT).view,
      set: (v) => page((s) => (s.view = v === 'all' ? 'all' : 'one')),
    },
    { id: 'studio.dark', studioOwns: true, label: 'Dark mode', keywords: `${K}dark night preview client`, control: { kind: 'toggle' }, def: false, get: () => loadSettings(DEFAULT_VARIANT).dark, set: (v) => page((s) => (s.dark = !!v)) },
  ],
});

export const pngFixer: Setting[] = section('png', {
  Canvas: [
    png('w', 'Width', px, { aria: 'PNG width', keywords: 'png fixer image canvas output size' }),
    png('h', 'Height', px, { aria: 'PNG height', keywords: 'png fixer image canvas output size' }),
    png('link', 'Keep it square', { kind: 'toggle' }, { keywords: 'png fixer width height together link' }),
    png('fit', 'New images', { kind: 'choice', options: [{ value: 'none', label: 'As they are' }, { value: 'contain', label: 'Fit' }, { value: 'cover', label: 'Fill' }, { value: 'stretch', label: 'Stretch' }] }, { keywords: 'png fixer fit contain cover stretch size' }),
    png('bg', 'Background', { kind: 'text', placeholder: 'Transparent', mono: true }, { hint: 'Empty for transparent, or a colour like #ffffff.', keywords: 'png fixer background colour color transparent' }),
    png('trim', 'Trim empty edges', { kind: 'toggle' }, { keywords: 'png fixer transparent crop bounds' }),
    png('crisp', 'Sharp pixels when enlarging', { kind: 'toggle' }, { keywords: 'png fixer nearest neighbour smooth scaling' }),
    png('ratio', 'Keep proportions', { kind: 'toggle' }, { keywords: 'png fixer aspect ratio resize' }),
  ],
  Files: [
    png('pattern', 'File name', { kind: 'text', placeholder: DEFAULT_SETTINGS.pattern, mono: true }, { hint: '{name}, {w} and {h} are filled in.', keywords: 'png fixer download filename pattern' }),
    png('x2', 'Also save @2x', { kind: 'toggle' }, { hint: 'A double-size copy for sharp screens.', keywords: 'png fixer retina double 2x' }),
    p('pngKeepSources', { label: 'Keep images when I leave', hint: 'Until the tab closes.', keywords: 'png fixer remember sources clear' }),
  ],
  Keys: [
    p('pngNudge', { label: 'Arrow keys move', keywords: 'png fixer nudge step', unit: 'px' }),
    p('pngNudgeBig', { label: 'With Shift', aria: 'Arrow keys with Shift move', keywords: 'png fixer nudge step shift', unit: 'px' }),
    p('pngTurn', { label: 'R turns', keywords: 'png fixer rotate step key', options: { 15: '15°', 45: '45°', 90: '90°' } }),
  ],
});
