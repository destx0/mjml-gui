/**
 * What Studio's status bar shows and where: split along the panes above it
 * (as the editor's is), so what belongs to the code sits under the code, what
 * belongs to the preview under the preview, centred on it. Items are hidden
 * and moved in the bar's menu; the layout is remembered on this computer.
 */
export type StatusZone = 'codeL' | 'codeR' | 'viewL' | 'viewC' | 'viewR';

export const ZONES: ReadonlyArray<{ id: StatusZone; label: string }> = [
  { id: 'codeL', label: 'Under the code · left' },
  { id: 'codeR', label: 'Under the code · right' },
  { id: 'viewL', label: 'Under the preview · left' },
  { id: 'viewC', label: 'Under the preview · centre' },
  { id: 'viewR', label: 'Under the preview · right' },
];

/** Every item, in order, where it goes until it is moved. */
export const STATUS_ITEMS = [
  { id: 'code', label: 'Code toggle', zone: 'codeL' },
  { id: 'files', label: 'Files toggle', zone: 'codeL' },
  { id: 'folder', label: 'Folder', zone: 'codeL' },
  { id: 'branch', label: 'Branch', zone: 'codeL' },
  { id: 'messages', label: 'Messages', zone: 'codeL' },
  { id: 'size', label: 'Size: input → output', zone: 'codeR' },
  { id: 'errors', label: 'Problems in the code', zone: 'codeR' },
  { id: 'compat', label: 'Compatibility', zone: 'codeR' },
  { id: 'case', label: 'Test data case', zone: 'viewL' },
  { id: 'client', label: 'Inbox and width', zone: 'viewC' },
  { id: 'changes', label: 'What the inbox changed', zone: 'viewC' },
  { id: 'problems', label: 'Problems in the inbox', zone: 'viewC' },
  { id: 'width', label: 'Width scrubber', zone: 'viewR' },
  { id: 'xray', label: 'X-ray', zone: 'viewR' },
  { id: 'sync', label: 'Scroll sync', zone: 'viewR' },
  { id: 'inspect', label: 'Inspect and Inspector', zone: 'viewR' },
  { id: 'zoom', label: 'Zoom', zone: 'viewR' },
] as const satisfies ReadonlyArray<{ id: string; label: string; zone: StatusZone }>;
export type StatusItemId = (typeof STATUS_ITEMS)[number]['id'];

const KEY = 'mahmail.studio.status';

export interface SavedLayout {
  zones: Partial<Record<StatusZone, string[]>>;
  hidden: string[];
}
export type Layout = Record<StatusZone, StatusItemId[]>;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

export function loadLayout(): SavedLayout {
  try {
    const s = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}') || {};
    const zones: SavedLayout['zones'] = {};
    ZONES.forEach(({ id }) => Array.isArray(s.zones?.[id]) && (zones[id] = strings(s.zones[id])));
    return { zones, hidden: strings(s.hidden) };
  } catch {
    return { zones: {}, hidden: [] };
  }
}

export function saveLayout(saved: SavedLayout): SavedLayout {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(saved));
  } catch {
    // private mode
  }
  return saved;
}

/** Each zone's items, hidden ones too. Items it hasn't seen yet (new ones) go where they belong. */
export function layoutOf(saved: SavedLayout): Layout {
  const out: Layout = { codeL: [], codeR: [], viewL: [], viewC: [], viewR: [] };
  const left = new Set<string>(STATUS_ITEMS.map((it) => it.id));
  ZONES.forEach(({ id: z }) => saved.zones[z]?.forEach((id) => left.delete(id) && out[z].push(id as StatusItemId)));
  STATUS_ITEMS.forEach((it) => left.has(it.id) && out[it.zone].push(it.id));
  return out;
}

export const showItem = (saved: SavedLayout, id: string, on: boolean): SavedLayout => ({ ...saved, hidden: [...saved.hidden.filter((x) => x !== id), ...(on ? [] : [id])] });

/** `id` in `zone`, at `index` among that zone's other items. */
export function moveItem(saved: SavedLayout, id: StatusItemId, zone: StatusZone, index: number): SavedLayout {
  const zones = layoutOf(saved);
  ZONES.forEach(({ id: z }) => (zones[z] = zones[z].filter((x) => x !== id)));
  zones[zone].splice(Math.max(0, index), 0, id);
  return { ...saved, zones };
}

/** One place on (Alt+↑/↓), into the next zone at its end. */
export function stepItem(saved: SavedLayout, id: StatusItemId, dir: -1 | 1): SavedLayout {
  const zones = layoutOf(saved);
  const at = ZONES.findIndex(({ id: z }) => zones[z].includes(id));
  const zone = ZONES[at].id;
  const to = zones[zone].indexOf(id) + dir;
  if (to >= 0 && to < zones[zone].length) return moveItem(saved, id, zone, to);
  const next = ZONES[at + dir];
  return next ? moveItem(saved, id, next.id, dir > 0 ? 0 : zones[next.id].length) : saved;
}

export const hiddenStatusItems = () => loadLayout().hidden;
/** Shows or hides one item, for the next time Studio opens. */
export const setStatusItem = (id: string, on: boolean) => void saveLayout(showItem(loadLayout(), id, on));
