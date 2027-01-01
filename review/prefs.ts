/**
 * How a person likes to go through emails: kept in this browser. Every choice
 * is in GROUPS, which the settings panel draws; PRESETS set several at once.
 */
import { createPrefStore } from '../src/core/storage';

export interface Prefs {
  inbox: 'left' | 'right' | 'hidden';
  inboxWidth: number;
  /** Sections: what waits fills it, the rest is folded below. */
  list: 'sections' | 'tabs' | 'list' | 'column';
  /** The rest of the session in the list: all of it, this project, by name, or not. */
  group: 'all' | 'project' | 'names' | 'off';
  /** The sidebar while the Inspector is in it. */
  inspectWidth: number;
  rows: 'full' | 'two' | 'one';
  /** The sidebar on the other side: deciding, which email, how it is shown. */
  side: boolean;
  sort: 'severity' | 'screens' | 'newest' | 'template';
  decide: 'below' | 'beside';
  templates: 'row' | 'hidden';
  start: 'overview' | 'problem' | 'screens';
  grid: 'auto' | 'templates-cases' | 'templates-inboxes' | 'cases-inboxes';
  square: 'fit' | 's' | 'm' | 'l';
  numbers: boolean;
  check: 'all' | 'one';
  compare: 'side' | 'slider' | 'flick' | 'after';
  mark: 'outline' | 'fill' | 'spotlight' | 'none';
  badges: boolean;
  xray: boolean;
  xrayBoxes: boolean;
  xrayGaps: boolean;
  xrayFonts: boolean;
  xrayColours: boolean;
  xraySizes: boolean;
  xrayCorners: boolean;
  xrayFacts: boolean;
  zoom: 'fit' | '50' | '75' | '100';
  dark: boolean;
  rest: boolean;
  thumbs: 's' | 'm' | 'l';
  alike: boolean;
  thread: 'last' | 'all';
  /** Of every review in the session, or of the one that is open. */
  timeline: 'all' | 'this';
  /** Beside the overview. */
  chat: boolean;
  mine: boolean;
  low: boolean;
  smallPx: '0' | '1' | '2' | '4' | '8';
  small: 'closed' | 'open' | 'hidden';
  nextAuto: boolean;
  scope: 'all' | 'template' | 'case';
  sync: boolean;
}

export const DEFAULTS: Prefs = {
  inbox: 'left',
  inboxWidth: 280,
  list: 'sections',
  group: 'all',
  inspectWidth: 380,
  rows: 'two',
  side: true,
  sort: 'severity',
  decide: 'beside',
  templates: 'hidden',
  start: 'overview',
  grid: 'auto',
  square: 'fit',
  numbers: true,
  check: 'all',
  compare: 'side',
  mark: 'outline',
  badges: true,
  xray: false,
  xrayBoxes: true,
  xrayGaps: true,
  xrayFonts: true,
  xrayColours: true,
  xraySizes: false,
  xrayCorners: true,
  xrayFacts: true,
  zoom: 'fit',
  dark: false,
  rest: true,
  thumbs: 'm',
  alike: true,
  thread: 'last',
  timeline: 'all',
  chat: true,
  mine: true,
  low: true,
  smallPx: '2',
  small: 'closed',
  nextAuto: true,
  scope: 'all',
  sync: false,
};

/** Of what can be chosen from, only what there is; the rest as it comes. */
export function clean(raw: Partial<Prefs>, base: Prefs = DEFAULTS): Prefs {
  const out = { ...base } as Record<string, unknown>;
  for (const g of GROUPS) {
    for (const o of g.options) {
      const v = raw[o.key];
      if (o.choices ? o.choices.some(([c]) => c === v) : typeof v === 'boolean') out[o.key] = v;
    }
  }
  const w = Number(raw.inboxWidth);
  if (w >= WIDTHS[0] && w <= WIDTHS[1]) out.inboxWidth = w;
  const i = Number(raw.inspectWidth);
  if (i >= INSPECT_WIDTHS[0] && i <= INSPECT_WIDTHS[1]) out.inspectWidth = i;
  return out as unknown as Prefs;
}
export const WIDTHS: [number, number] = [230, 560];
export const INSPECT_WIDTHS: [number, number] = [300, 900];

type Option = { [K in keyof Prefs]: { key: K; label: string; help?: string; /** Left out: on or off. */ choices?: Prefs[K] extends string ? [Prefs[K], string][] : never } }[keyof Prefs];

/** What the X-ray shows: here, and in the sidebar while it is on. */
export const XRAY = [
  ['xrayFonts', 'Fonts', 'Font size, line height, the font and its weight'],
  ['xrayColours', 'Colours', 'Text, background and border colours'],
  ['xrayGaps', 'Distances', 'The space between things'],
  ['xraySizes', 'Sizes', 'Width × height'],
  ['xrayCorners', 'Corners', 'How round the corners are'],
  ['xrayBoxes', 'Outlines', 'A line around every thing'],
] as const;

export const GROUPS: { title: string; options: Option[] }[] = [
  {
    title: 'Inbox',
    options: [
      { key: 'inbox', label: 'Place', choices: [['left', 'Left'], ['right', 'Right'], ['hidden', 'Hidden']] },
      { key: 'list', label: 'Folders', choices: [['sections', 'Sections'], ['tabs', 'Tabs'], ['list', 'List'], ['column', 'Column']], help: 'Folded below what waits for you, in one line, in a list above, or in a column of their own' },
      { key: 'group', label: 'Other reviews', choices: [['all', 'All'], ['project', 'This project'], ['names', 'Names'], ['off', 'Hidden']] },
      { key: 'rows', label: 'Rows', choices: [['one', '1 line'], ['two', '2 lines'], ['full', 'All']] },
      { key: 'sort', label: 'Order', choices: [['severity', 'Worst first'], ['screens', 'Most screens first'], ['newest', 'Newest first'], ['template', 'By template']] },
      { key: 'small', label: 'Small changes', choices: [['closed', 'Folded'], ['open', 'Shown'], ['hidden', 'Hidden']], help: 'What changed a little and nobody asked for' },
      { key: 'smallPx', label: 'Small is up to', choices: [['0', '0 px'], ['1', '1 px'], ['2', '2 px'], ['4', '4 px'], ['8', '8 px']] },
      { key: 'mine', label: 'Found by mahMail', help: 'Off: only what your agent and you found' },
      { key: 'low', label: 'Minor ones' },
    ],
  },
  {
    title: 'Page',
    options: [
      { key: 'start', label: 'Opens with', choices: [['overview', 'Overview'], ['problem', 'Problem'], ['screens', 'Screens']] },
      { key: 'side', label: 'Sidebar' },
      { key: 'decide', label: 'Fix and Fine', choices: [['beside', 'Sidebar'], ['below', 'Below']], help: 'In the sidebar, or below the email' },
      { key: 'templates', label: 'Templates', choices: [['row', 'Row'], ['hidden', 'Hidden']], help: 'All of them in a row on top; they are in the sidebar anyway' },
      { key: 'chat', label: 'Timeline beside the overview' },
      { key: 'timeline', label: 'Timeline of', choices: [['all', 'Everything'], ['this', 'This review']] },
      { key: 'thread', label: 'Conversation', choices: [['last', 'Last'], ['all', 'All']], help: 'The last message, or all of them' },
    ],
  },
  {
    title: 'Overview',
    options: [
      { key: 'grid', label: 'Rows and columns', choices: [['auto', 'Automatic'], ['templates-cases', 'Templates × cases'], ['templates-inboxes', 'Templates × inboxes'], ['cases-inboxes', 'Cases × inboxes']] },
      { key: 'square', label: 'Squares', choices: [['fit', 'Fit the page'], ['s', 'Small'], ['m', 'Medium'], ['l', 'Large']] },
      { key: 'numbers', label: 'Numbers' },
    ],
  },
  {
    title: 'After a fix',
    options: [
      { key: 'check', label: 'Show', choices: [['all', 'All inboxes'], ['one', 'One inbox']] },
      { key: 'compare', label: 'Compare', choices: [['side', 'Side by side'], ['slider', 'Slider'], ['flick', 'Flick'], ['after', 'Only after']] },
      { key: 'badges', label: 'Change badges' },
    ],
  },
  {
    title: 'Emails',
    options: [
      { key: 'zoom', label: 'Size', choices: [['fit', 'Fit'], ['50', '50%'], ['75', '75%'], ['100', '100%']] },
      { key: 'mark', label: 'The problem is', choices: [['outline', 'Outlined'], ['fill', 'Coloured'], ['spotlight', 'Lit'], ['none', 'Unmarked']] },
      { key: 'dark', label: 'Dark mode' },
      { key: 'rest', label: 'Grey what Gmail cuts off' },
      { key: 'thumbs', label: 'Pictures in Screens', choices: [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']] },
      { key: 'alike', label: 'Group same cases' },
    ],
  },
  {
    title: 'X-ray',
    options: [
      { key: 'xray', label: 'On' },
      ...XRAY.map(([key, label, help]) => ({ key, label, help })),
      { key: 'xrayFacts', label: 'Details under the pointer' },
    ],
  },
  {
    title: 'Deciding',
    options: [
      { key: 'nextAuto', label: 'Go on by itself' },
      { key: 'scope', label: 'A fix is for', choices: [['all', 'Everywhere'], ['template', 'One template'], ['case', 'One case']] },
      { key: 'sync', label: 'Sync other templates', help: 'Your agent also does it in templates that aren’t in this review' },
    ],
  },
];

export const PRESETS: { name: string; about: string; set: Partial<Prefs> }[] = [
  { name: 'Inbox', about: 'Problems on the left, the email, and the sidebar', set: { inbox: 'left', side: true, decide: 'beside', check: 'all', compare: 'side', start: 'overview', list: 'sections', rows: 'two' } },
  { name: 'Mail', about: 'As in a mail program: full rows, and the answer below the email', set: { inbox: 'left', side: false, decide: 'below', check: 'all', compare: 'side', start: 'problem', list: 'list', rows: 'full' } },
  { name: 'One at a time', about: 'One problem fills the page; deciding brings the next', set: { inbox: 'hidden', side: false, decide: 'below', check: 'one', compare: 'side', start: 'problem', nextAuto: true } },
  { name: 'Comments', about: 'The email large, all that was said beside it', set: { inbox: 'hidden', side: true, decide: 'beside', check: 'one', compare: 'flick', start: 'problem', thread: 'all' } },
  { name: 'Board', about: 'Every template and case in one grid first', set: { inbox: 'hidden', side: true, decide: 'beside', start: 'overview', square: 'fit', check: 'all' } },
  { name: 'Compact', about: 'As many problems as fit', set: { inbox: 'left', side: true, list: 'tabs', rows: 'one', decide: 'beside', square: 's', thumbs: 's', check: 'all' } },
];
export const isPreset = (p: Prefs, set: Partial<Prefs>) => Object.entries(set).every(([k, v]) => p[k as keyof Prefs] === v);

export const prefs = createPrefStore<Prefs>('mahmail.reviews', () => ({ ...DEFAULTS }), clean);
