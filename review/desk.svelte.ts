/**
 * What is being written to the agent, and what an email is asked for meanwhile:
 * a click in it tags the thing for the field that wants it.
 */
import type { UiIconName } from '../src/icons';
import { SvelteMap } from 'svelte/reactivity';
import type { Until } from './snooze';
import type { At, ElementTag, Review, SceneItem, Show, Tag } from './types';

export interface Draft {
  text: string;
  tags: Tag[];
  pictures: string[];
}
export const blank = (): Draft => ({ text: '', tags: [], pictures: [] });

/** What the bar along the bottom asks of the email shown, and tells it. */
export interface Shown {
  /** Places marked in it, and the one gone to. */
  readonly spots: { at: number | null; of: number } | null;
  spot: (by: number) => void;
  readonly inspecting: boolean;
  readonly canInspect: boolean;
  inspect: () => void;
  /** Which round is "before". */
  before: number;
  /** Something else beside it: asks what. */
  compare: () => void;
  readonly comparing: boolean;
}

/** What can be done with the open problem now, as its buttons have it: with the note that is written. */
export interface Answer {
  fix?: { title: string; run: () => unknown };
  fine?: () => unknown;
  settle?: { title: string; run: () => unknown };
  takeBack?: { title: string; run: () => unknown };
  snooze?: (until: Until | null) => unknown;
}

class Desk {
  answer = $state.raw<Answer | null>(null);
  view = $state.raw<Shown | null>(null);
  /** The conversation about the whole review is beside it. */
  open = $state(false);
  /** Who gets what is clicked in an email. */
  want = $state.raw<((tag: ElementTag) => void) | null>(null);
  /** A tagged thing, marked in its email. */
  lit = $state.raw<ElementTag | null>(null);
  /** Alt is held: the emails are measured. */
  alt = $state(false);
  /** Alt+click picked this one, in the picture with this address: distances are to it. */
  picked = $state.raw<{ src: string; n: number } | null>(null);
  /** What the agent points at in the conversation. */
  shown = $state.raw<{ show: Show; i: number } | null>(null);
  /** Not sent yet, by review. */
  readonly drafts = new SvelteMap<string, Draft>();
}
export const desk = new Desk();

const short = (s: string, n = 40) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s);
export function tagText(rv: Review, g: Tag): string {
  if (g.kind === 'template') return rv.templates[g.t]?.name ?? '';
  if (g.kind === 'case') return g.label;
  if (g.kind === 'inbox') return rv.inboxes.find((b) => b.id === g.client)?.name ?? g.client;
  if (g.kind === 'problem') return short(rv.problems.find((p) => p.id === g.id)?.title ?? g.id);
  // A box is named after what is in it.
  const inside = /^around "(.+)"$/.exec(g.name)?.[1];
  if (inside) return `${g.what} around “${short(inside)}”`;
  return g.name ? `${g.what} “${short(g.name)}”` : g.what === 'place' ? 'this place' : g.what;
}
export const TAG_ICON: Record<Tag['kind'], UiIconName> = { template: 'mail', case: 'data', inbox: 'inbox', problem: 'alert', element: 'target' };
export const tagTitle = (rv: Review, g: Tag) => (g.kind === 'element' ? `${rv.templates[g.t]?.name}, ${rv.templates[g.t]?.cases[g.c]}, ${rv.inboxes.find((b) => b.id === g.client)?.name}${g.line ? `, line ${g.line}` : ''}` : { template: 'Template', case: 'Test case', inbox: 'Inbox', problem: 'Problem' }[g.kind]);
export const sameTag = (a: Tag, b: Tag) => JSON.stringify({ ...a, box: 0 }) === JSON.stringify({ ...b, box: 0 });

export const elementTag = (at: At, round: number, item: SceneItem | null, x: number, y: number): ElementTag => ({
  kind: 'element', t: at.t, c: at.c, client: at.client, round,
  n: item?.n ?? null, line: item?.line ?? null, what: item?.kind ?? 'place', name: item?.name ?? '',
  ...(item?.html_id ? { html_id: item.html_id } : {}),
  box: item?.box ?? [x - 12, y - 12, 24, 24],
});

/** Everything that can be tagged by its name, after an `@`. */
export function offers(rv: Review, typed: string): { title: string; tags: Tag[] }[] {
  const q = typed.trim().toLowerCase();
  const fits = (g: Tag) => !q || tagText(rv, g).toLowerCase().includes(q);
  const cases = [...new Set(rv.templates.flatMap((t) => t.cases))];
  return [
    { title: 'Test cases', tags: cases.map((label): Tag => ({ kind: 'case', label })) },
    { title: 'Templates', tags: rv.templates.map((_, t): Tag => ({ kind: 'template', t })) },
    { title: 'Inboxes', tags: rv.inboxes.map((b): Tag => ({ kind: 'inbox', client: b.id })) },
    { title: 'Problems', tags: rv.problems.filter((p) => p.state !== 'settled' && !p.change).map((p): Tag => ({ kind: 'problem', id: p.id })) },
  ]
    .map((g) => ({ ...g, tags: g.tags.filter(fits).slice(0, 40) }))
    .filter((g) => g.tags.length);
}
