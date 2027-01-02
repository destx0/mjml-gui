/**
 * The list in the order it is shown: first problems that are alike, grouped by
 * a name across templates and reviews, then each review's own. What goes from
 * one to the next (J and K, after a decision) goes by it too.
 */
import { home, inFolder } from './home.svelte';
import { type Folder, folderOf, isSmall, sorted } from './logic';
import type { Prefs } from './prefs';
import type { Problem } from './types';

/** A problem and the review it is in. */
export interface Line {
  of: string;
  p: Problem;
}
export interface Group {
  key: string;
  name: string;
  /** Those of the folder that is looked at. */
  lines: Line[];
  /** In every state. */
  total: number;
}
export const sameLine = (a: Line, b: Line) => a.of === b.of && a.p.id === b.p.id;

const named = (p: Problem) => p.group?.trim() ?? '';
/** The same name in another project is another group. */
export const groupKey = (of: string, p: Problem) => `${home.of(of)?.project ?? ''}|${named(p).toLowerCase()}`;

/** All there are in the session, `own` standing for the review that is open (it is newer than its line in the list). In the same order, whichever is open. */
function everywhere(id: string, own: Problem[]): Line[] {
  const all = home.everything(id);
  return (all.length ? all.map((b) => b.id) : [id]).flatMap((of): Line[] => (of === id ? own : (home.of(of)?.problems ?? [])).map((p) => ({ of, p })).sort((a, b) => Number(a.p.id.slice(1)) - Number(b.p.id.slice(1))));
}

/** The groups that have something in this folder. A group is whole wherever one of it is. */
export function groupsOf(id: string, own: Problem[], folder: Folder, prefs: Prefs): Group[] {
  const session = home.group(id).map((b) => b.id);
  const shownIn = new Set(session.length ? session : [id]);
  const out = new Map<string, Group & { here: boolean }>();
  for (const line of everywhere(id, own)) {
    if (!named(line.p)) continue;
    const key = groupKey(line.of, line.p);
    const g = out.get(key) ?? { key, name: named(line.p), lines: [], total: 0, here: false };
    out.set(key, g);
    g.total++;
    if (folderOf(line.p) !== folder || (folder === 'you' && isSmall(line.p, prefs))) continue;
    g.lines.push(line);
    g.here ||= shownIn.has(line.of);
  }
  return [...out.values()].filter((g) => g.here);
}

/** The others of its group that still wait for the person. */
export function matesOf(id: string, p: Problem, own: Problem[]): Line[] {
  if (!named(p)) return [];
  const key = groupKey(id, p);
  return everywhere(id, own).filter((l) => named(l.p) && groupKey(l.of, l.p) === key && ['new', 'check'].includes(l.p.state) && !(l.of === id && l.p.id === p.id));
}

/** Everything in a folder, one after the other. */
export function inOrder(id: string, own: Problem[], folder: Folder, prefs: Prefs): Line[] {
  const groups = groupsOf(id, own, folder, prefs);
  const grouped = groups.flatMap((g) => g.lines);
  const alone = (l: Line) => !grouped.some((g) => sameLine(g, l));
  const of = (b: string) => (b === id ? own.filter((p) => folderOf(p) === folder && !(folder === 'you' && isSmall(p, prefs))) : sorted(inFolder(home.of(b)!, folder, prefs), prefs.sort));
  const parts = home.group(id).map((b) => b.id);
  return [...grouped, ...(parts.length ? parts : [id]).flatMap((b) => of(b).map((p): Line => ({ of: b, p }))).filter(alone)];
}
