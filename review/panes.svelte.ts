/**
 * What is compared with the email that is open: the same one in another inbox,
 * another test case, another template, also of another review. Each pane says
 * only what is different about it; in the rest it follows the email beside it.
 */
import type { MenuItem } from '../src/core/contextMenu';
import { get } from './api';
import { home, isOver } from './home.svelte';
import { inboxGroups } from './map';
import type { At, Review } from './types';

export interface Pane {
  key: number;
  /** Another review, by its id. */
  of?: string;
  t?: number;
  c?: number;
  client?: string;
}
export const MOST = 3;

class Panes {
  list = $state.raw<Pane[]>([]);
  /** Other reviews, as far as they were asked for. */
  reviews = $state.raw<Record<string, Review>>({});
  #n = 0;
  add(what: Omit<Pane, 'key'>) {
    if (this.list.length < MOST) this.list = [...this.list, { ...what, key: ++this.#n }];
  }
  /** `undefined` in it: that follows again. */
  change(key: number, what: Omit<Pane, 'key'>) {
    this.list = this.list.map((p) => (p.key === key ? { ...p, ...what } : p));
  }
  remove(key: number) {
    this.list = this.list.filter((p) => p.key !== key);
  }
  /** Of another review nothing but the inbox means the same. */
  arrive() {
    this.list = this.list.filter((p) => p.client && !p.of && p.t === undefined && p.c === undefined);
  }
  /** Newer than the one that is here, or not here yet. */
  async load(id: string) {
    const rv = await get<Review>(`/${id}`);
    this.reviews = { ...this.reviews, [id]: rv };
  }
}
export const panes = new Panes();

/** What a pane shows now; null while its review is loading. */
export function paneAt(p: Pane, rv: Review, main: At): { rv: Review; at: At } | null {
  const of = p.of && p.of !== rv.id ? panes.reviews[p.of] : rv;
  if (!of) return null;
  const t = Math.min(p.t ?? (of === rv ? main.t : 0), of.templates.length - 1);
  const cases = of.templates[t].cases;
  // The same case by its name: another template may have them in another order.
  const same = cases.indexOf(rv.templates[main.t].cases[main.c]);
  const c = p.c !== undefined && p.c < cases.length ? p.c : same >= 0 ? same : Math.min(main.c, cases.length - 1);
  const client = p.client ?? main.client;
  return { rv: of, at: { t, c, client: of.inboxes.some((b) => b.id === client) ? client : of.inboxes[0].id } };
}

/** What a pane can show: for a new one (`p` left out), and to change one. */
export function paneMenu(rv: Review, main: At, p: Pane | null, pick: (what: Omit<Pane, 'key'>) => void): MenuItem[] {
  const now = p && paneAt(p, rv, main);
  const of = now?.rv ?? rv;
  const at = now?.at ?? main;
  const others = (home.list ?? []).filter((b) => b.id !== rv.id && !isOver(b) && !b.drawing && !b.example === !rv.example);
  const own = rv.templates.map((t, i): MenuItem => ({ label: t.name, checked: of === rv && at.t === i, disabled: !p && i === main.t, run: () => pick({ of: undefined, t: i, ...(p ? { c: undefined } : {}) }) }));
  const templates: MenuItem[] = [
    ...(own.length > 1 || (p && of !== rv) ? own : []),
    ...others.flatMap((b): MenuItem[] => [{ label: b.title, heading: true }, ...b.templates.map((name, i): MenuItem => ({ label: name, checked: of.id === b.id && at.t === i, run: () => pick({ of: b.id, t: i, ...(p ? { c: undefined } : {}) }) }))]),
  ];
  const cases = of.templates[at.t].cases.map((label, i): MenuItem => ({ label, checked: !!p && at.c === i, disabled: !p && i === main.c, run: () => pick({ c: i }) }));
  const inboxes = inboxGroups(of).flatMap((g) => g.list).map((b): MenuItem => ({ label: b.name, checked: !!p && b.id === at.client, disabled: !p && b.id === main.client, run: () => pick({ client: b.id }) }));
  return [
    ...(cases.length > 1 ? [{ label: 'Test case', icon: 'data' as const, items: cases }] : []),
    ...(inboxes.length > 1 ? [{ label: 'Inbox', icon: 'inbox' as const, items: inboxes }] : []),
    ...(templates.length ? [{ label: 'Template', icon: 'mail' as const, items: templates }] : []),
  ];
}
