/**
 * Which email clients the app offers, and in what order (Settings →
 * Emulators). Every list of clients goes through `arrange`: the canvas
 * preview, the full-screen page and Studio.
 */
export interface EmulatorPrefs {
  /** Client families, first to last. */
  groups: string[];
  /** Client ids, first to last (compared within a family). */
  order: string[];
  hidden: string[];
}

interface Listed {
  id: string;
  group: string;
}

const KEY = 'mahmail.emulators';
const NONE: EmulatorPrefs = { groups: [], order: [], hidden: [] };

const listeners: (() => void)[] = [];
let raw: string | null | undefined;
let cached: EmulatorPrefs = NONE;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

export function emulatorPrefs(): EmulatorPrefs {
  let now: string | null = null;
  try {
    now = globalThis.localStorage?.getItem(KEY) ?? null;
  } catch {
    // storage unavailable
  }
  if (now === raw) return cached;
  raw = now;
  cached = NONE;
  try {
    const p = now ? JSON.parse(now) : null;
    if (p) cached = { groups: strings(p.groups), order: strings(p.order), hidden: strings(p.hidden) };
  } catch {
    // not ours: the defaults
  }
  return cached;
}

function save(next: EmulatorPrefs) {
  const same = !next.groups.length && !next.order.length && !next.hidden.length;
  try {
    same ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage unavailable
  }
  listeners.slice().forEach((fn) => fn());
}

/** Storage was written by something else (it is read each time): the lists are drawn again. */
export const reloadEmulators = () => listeners.slice().forEach((fn) => fn());

export function onEmulators(fn: () => void): () => void {
  listeners.push(fn);
  return () => {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}

/** `ids` in the saved order; one it doesn't know (a client added later) stays after its neighbour. */
function sorted(ids: string[], saved: string[]): string[] {
  const out = saved.filter((id) => ids.indexOf(id) >= 0);
  ids.forEach((id, i) => {
    if (out.indexOf(id) >= 0) return;
    out.splice(i ? out.indexOf(ids[i - 1]) + 1 : 0, 0, id);
  });
  return out;
}

const groupsIn = (list: readonly Listed[]) => list.map((v) => v.group).filter((g, i, all) => all.indexOf(g) === i);

/** The families of `list` in order, each with its clients in order (hidden ones too). */
export function emulatorGroups<T extends Listed>(list: readonly T[]): { group: string; items: T[] }[] {
  const p = emulatorPrefs();
  return sorted(groupsIn(list), p.groups).map((group) => {
    const items = list.filter((v) => v.group === group);
    return { group, items: sorted(items.map((v) => v.id), p.order).map((id) => items.filter((v) => v.id === id)[0]) };
  });
}

export const isEmulatorHidden = (id: string) => emulatorPrefs().hidden.indexOf(id) >= 0;

/** `list` as people want it: in their order, without the hidden ones (all of it if that leaves none). */
export function arrange<T extends Listed>(list: readonly T[]): T[] {
  const all = emulatorGroups(list).reduce<T[]>((out, g) => out.concat(g.items), []);
  const shown = all.filter((v) => !isEmulatorHidden(v.id));
  return shown.length ? shown : all;
}

/** The families `list` still shows, in order. */
export const shownGroups = (list: readonly Listed[]) => groupsIn(arrange(list));

/** Studio's clients drawn by the Windows worker: never picked on their own. */
const NEEDS_WORKER = /^outlook\.(word|real)$/;

/** `id` when it is shown, else the first that is. */
export function shownId(list: readonly Listed[], id: string): string {
  const shown = arrange(list);
  if (shown.some((v) => v.id === id)) return id;
  return (shown.filter((v) => !NEEDS_WORKER.test(v.id))[0] || shown[0]).id;
}

/** Shows or hides clients. False (and nothing changes) when none of `list` would be left. */
export function setEmulatorsHidden(list: readonly Listed[], ids: string[], hide: boolean): boolean {
  const p = emulatorPrefs();
  const hidden = p.hidden.filter((id) => ids.indexOf(id) < 0).concat(hide ? ids : []);
  if (hide && list.every((v) => hidden.indexOf(v.id) >= 0)) return false;
  save({ ...p, hidden });
  return true;
}

export const orderGroups = (groups: string[]) => save({ ...emulatorPrefs(), groups });

/** Puts one family's clients in this order. */
export function orderEmulators(ids: string[]) {
  const p = emulatorPrefs();
  save({ ...p, order: p.order.filter((id) => ids.indexOf(id) < 0).concat(ids) });
}

/** One step up or down: for the keyboard. */
export function moved(list: string[], id: string, step: number): string[] {
  const from = list.indexOf(id);
  const to = Math.max(0, Math.min(list.length - 1, from + step));
  const out = list.filter((x) => x !== id);
  out.splice(to, 0, id);
  return out;
}

export const emulatorsChanged = () => emulatorPrefs() !== NONE;
export const resetEmulators = () => save(NONE);
