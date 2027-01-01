/** What the page works out from a review: folders, counts, and how each screen stands. */
import type { Prefs } from './prefs';
import type { Area, At, Place, Problem, Review, Scene, SceneItem, Show, ShownItem, ShownMark } from './types';

export const T = 0, C = 1, B = 2, N = 3, LINE = 4, D = 5, WAS = 6;

export type Folder = 'you' | 'queued' | 'agent' | 'settled';
export const FOLDERS: { id: Folder; label: string; title: string }[] = [
  { id: 'you', label: 'Pending', title: 'These wait for you: new ones, and fixes to check' },
  { id: 'queued', label: 'To send', title: 'You chose what to do; your agent doesn’t know yet' },
  { id: 'agent', label: 'Working', title: 'Your agent has these' },
  { id: 'settled', label: 'Settled', title: 'Done, or fine as it is' },
];
export const folderOf = (p: Problem): Folder => (p.state === 'queued' ? 'queued' : p.state === 'sent' || p.state === 'working' ? 'agent' : p.state === 'settled' ? 'settled' : 'you');

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : word.endsWith('x') ? 'es' : 's'}`;
export const keyOf = (a: Place | At) => (Array.isArray(a) ? `${a[T]}|${a[C]}|${a[B]}` : `${a.t}|${a.c}|${a.client}`);

/** The places it is about now: after a fix those left; of a fixed one, where it was. */
export const placesOf = (p: Problem): Place[] => (p.verdict && p.state !== 'new' ? (p.left?.length ? p.left : (p.before ?? p.at)) : p.at);
export const screensOf = (p: Problem) => p.screens ?? new Set(placesOf(p).map(keyOf)).size;

/** A change so small it is only worth a look if you like. */
export const isSmall = (p: Problem, prefs: Pick<Prefs, 'smallPx'>) => !!p.change && p.small !== null && p.small !== undefined && p.small <= Number(prefs.smallPx);

/** Of those nobody decided about, the ones the settings leave out. */
export const shown = (p: Problem, prefs: Prefs) => p.who === 'you' || p.decision !== null || p.verdict !== undefined || ((prefs.mine || p.who !== 'mahmail') && (prefs.low || p.severity !== 'low' || !!p.change));

const WORST = { high: 0, medium: 1, low: 2 };
/** What a fix broke, and fixes that didn't work, before everything else. */
const urgency = (p: Problem) => (p.verdict && p.verdict.kind !== 'fixed' && p.verdict.kind !== 'changed' ? 0 : p.change ? 2 : p.broke ? 0 : p.verdict ? 1 : 3);

export function sorted(list: Problem[], by: Prefs['sort']): Problem[] {
  const first = (p: Problem) => Math.min(...placesOf(p).map((a) => a[T]), 99);
  const order: Record<Prefs['sort'], (a: Problem, b: Problem) => number> = {
    severity: (a, b) => urgency(a) - urgency(b) || WORST[a.severity] - WORST[b.severity] || screensOf(b) - screensOf(a),
    screens: (a, b) => screensOf(b) - screensOf(a),
    newest: (a, b) => b.updated - a.updated,
    template: (a, b) => first(a) - first(b) || WORST[a.severity] - WORST[b.severity],
  };
  return [...list].sort(order[by]);
}

/** Also those fixed there. */
export const touches = (p: Problem, t: number | null) => t === null || placesOf(p).some((a) => a[T] === t) || !!p.before?.some((a) => a[T] === t);

/** Where it is, in a few words. */
export function whereText(rv: Review, p: Problem): string {
  const places = placesOf(p);
  const ts = new Set(places.map((a) => a[T]));
  const cases = new Set(places.map((a) => `${a[T]},${a[C]}`));
  const bs = new Set(places.map((a) => a[B]));
  const inboxes = bs.size === rv.inboxes.length ? 'all inboxes' : [...bs].map((b) => inboxName(rv, b)).join(', ');
  if (cases.size === 1) {
    const [t, c] = [places[0][T], places[0][C]];
    return [rv.templates[t].name, rv.templates[t].cases[c], inboxes].filter(Boolean).join(' · ');
  }
  // The same case in several templates is one.
  const names = new Set(places.map((a) => rv.templates[a[T]].cases[a[C]]));
  return [ts.size > 1 ? plural(ts.size, 'template') : rv.templates[[...ts][0]]?.name, plural(names.size, 'case'), inboxes].filter(Boolean).join(' · ');
}
export const inboxName = (rv: Review, id: string) => rv.inboxes.find((b) => b.id === id)?.name ?? id;

/* ---------- how a problem stands on a screen ---------- */

export type Stand = 'is' | 'queued' | 'agent' | 'fixed' | 'not' | 'changed' | 'other' | 'same';
export const STAND: Record<Stand, { text: string; tone: 'bad' | 'good' | 'warn' | 'plan' | 'none'; sign: string }> = {
  is: { text: 'It is here', tone: 'bad', sign: '' },
  queued: { text: 'Will be fixed', tone: 'plan', sign: '' },
  agent: { text: 'Your agent has it', tone: 'plan', sign: '' },
  fixed: { text: 'Fixed', tone: 'good', sign: '✓' },
  not: { text: 'Still there', tone: 'bad', sign: '✗' },
  changed: { text: 'Changed', tone: 'warn', sign: '' },
  other: { text: 'Something else changed', tone: 'warn', sign: '!' },
  same: { text: 'Same as before', tone: 'none', sign: '' },
};

const at = (list: Place[] | undefined, key: string) => !!list?.some((a) => keyOf(a) === key);

/** How this one stands on that screen. `others`: everything else, to tell what changed besides. */
export function standOf(p: Problem, screen: At, others: Problem[] = []): Stand {
  const key = keyOf(screen);
  if (p.change) return at(p.at, key) ? 'changed' : 'same';
  if (p.verdict && (p.state === 'check' || p.state === 'settled')) {
    if (at(p.left, key)) return 'not';
    if (p.verdict.kind === 'changed' || p.verdict.kind === 'unchanged') {
      if (p.changed?.some((c) => at(c.at, key))) return 'changed';
    } else if (at(p.before, key)) return 'fixed';
    return others.some((q) => q.change && q.state !== 'settled' && at(q.at, key)) ? 'other' : 'same';
  }
  if (!at(placesOf(p), key)) return 'same';
  return p.state === 'queued' ? 'queued' : p.state === 'sent' || p.state === 'working' ? 'agent' : p.state === 'settled' ? 'same' : 'is';
}

/** Something else changed on it too, besides what was asked. */
export const alsoChanged = (p: Problem, screen: At, others: Problem[]) => others.find((q) => q !== p && q.change && q.state !== 'settled' && at(q.at, keyOf(screen)));

/* ---------- the overview ---------- */

export type Tone = 'special' | 'every' | 'plan' | 'good' | 'not' | 'other' | 'none';
export interface Square {
  tone: Tone;
  n: number;
  /** What is there, for its tooltip. */
  says: string[];
}

/** Per `t|c|client`, what stands there. Problems every case of a template has are quieter than those of a few. */
export function squares(rv: Review, problems: Problem[], keyFor: (a: Place) => string): Map<string, Square> {
  const out = new Map<string, { bad: Set<Problem>; every: boolean; plan: Set<Problem>; good: Set<Problem>; not: Set<Problem>; other: Set<Problem> }>();
  const get = (k: string) => out.get(k) ?? out.set(k, { bad: new Set(), every: true, plan: new Set(), good: new Set(), not: new Set(), other: new Set() }).get(k)!;
  for (const p of problems) {
    const f = folderOf(p);
    if (p.verdict && (p.state === 'check' || (p.state === 'settled' && p.how !== 'fine'))) {
      const left = new Set((p.left ?? []).map(keyFor));
      for (const k of new Set((p.before ?? p.at).map(keyFor))) if (!left.has(k)) get(k).good.add(p);
      if (p.state === 'check') left.forEach((k) => get(k).not.add(p));
      continue;
    }
    if (p.state === 'settled') continue;
    const keys = new Set(p.at.map(keyFor));
    if (p.change) keys.forEach((k) => get(k).other.add(p));
    else if (f === 'queued' || f === 'agent') keys.forEach((k) => get(k).plan.add(p));
    else {
      const cases = new Map<number, Set<number>>();
      p.at.forEach((a) => (cases.get(a[T]) ?? cases.set(a[T], new Set()).get(a[T])!).add(a[C]));
      for (const a of p.at) {
        const sq = get(keyFor(a));
        sq.bad.add(p);
        if (cases.get(a[T])!.size < rv.templates[a[T]].cases.length || rv.templates[a[T]].cases.length === 1) sq.every = false;
      }
    }
  }
  return new Map(
    [...out].map(([k, s]) => {
      const [tone, set]: [Tone, Set<Problem>] = s.not.size ? ['not', s.not] : s.other.size ? ['other', s.other] : s.bad.size ? [s.every ? 'every' : 'special', s.bad] : s.plan.size ? ['plan', s.plan] : s.good.size ? ['good', s.good] : ['none', s.good];
      return [k, { tone, n: set.size, says: [...new Set([...set, ...s.not, ...s.other, ...s.bad])].map((p) => p.title) }];
    }),
  );
}

/** Cases whose screens look alike in this inbox, put together: the first stands for all. */
export function alikeCases(rv: Review, t: number, client: string): number[][] {
  const groups = new Map<string, number[]>();
  rv.templates[t].cases.forEach((_, c) => {
    const look = rv.cells[`${t},${c}`]?.s?.[client]?.[0] ?? `#${c}`;
    (groups.get(look) ?? groups.set(look, []).get(look)!).push(c);
  });
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

/* ---------- marks on a picture ---------- */

export interface Mark {
  box: [number, number, number, number];
  tone: 'bad' | 'good' | 'warn' | 'plan' | 'none';
  badge?: string;
  /** A distance: filled, not framed. */
  gap?: boolean;
  /** Its problem, to open it. */
  id?: string;
  /** Said by the agent: its number, and the words in the badge. */
  n?: number;
  lit?: boolean;
}

/** `font-size 10 → 12, colour a → b` in as few words as fit. */
export const badgeOf = (what: string) => {
  const one = what.split(', ').find((s) => / → /.test(s)) ?? what;
  const m = /^(.*?) (-?[\d.]+) → (-?[\d.]+)$/.exec(one);
  return (m ? `${m[2]} → ${m[3]} px` : one.length > 48 ? `${one.slice(0, 46)}…` : one) + (what.includes(', ') ? ' +' : '');
};

/** The thing in this picture a problem is about. `old`: the picture is the one from before. */
export function itemFor(p: Problem, screen: At, scene: Scene, old: boolean): { item: SceneItem; place?: Place } | null {
  const key = keyOf(screen);
  const here = (list?: Place[]) => list?.find((a) => keyOf(a) === key && a[N] !== null);
  const byN = (n: number | null | undefined) => scene.items.find((i) => i.n === n);
  const changed = p.changed?.flatMap((c) => c.at).find((a) => keyOf(a) === key);
  const now = p.change ? here(p.at) : (here(p.left) ?? (p.verdict ? undefined : here(p.at)));
  const then = p.before && here(p.before);
  const place = old ? (p.change ? here(p.at) : (then ?? now)) : (now ?? changed);
  const n = place && (old && p.change ? place[WAS] : place[N]);
  const named = (i: SceneItem) => (!p.kind || i.kind === p.kind) && p.names.includes(i.name);
  // A number is right only in the version it was counted in: the name decides where they differ.
  const item = byN(n);
  if (item && (!p.names.length || named(item) || (place === now && !old) || place === changed)) return { item, place };
  const line = (place ?? then ?? p.at.find((a) => keyOf(a) === key))?.[LINE];
  const all = scene.items.filter(named);
  const found = all.find((i) => i.line === line) ?? all[0] ?? scene.items.find((i) => line !== null && line !== undefined && i.line === line && i.kind === p.kind);
  return found ? { item: found, place } : null;
}

/** All of them on this screen, from the top: a long email can have the same problem many times. */
function hitsFor(p: Problem, screen: At, scene: Scene, old: boolean): { item: SceneItem; place?: Place }[] {
  const key = keyOf(screen);
  const on = (list?: Place[]) => (list ?? []).filter((a) => keyOf(a) === key && a[N] !== null);
  const now = p.change ? on(p.at) : p.left?.length ? on(p.left) : p.verdict ? on(p.changed?.flatMap((c) => c.at)) : on(p.at);
  const places = old && !p.change && on(p.before).length ? on(p.before) : now;
  if (places.length > 1) {
    const byN = new Map(scene.items.map((i) => [i.n, i]));
    const hits = new Map<SceneItem, Place>();
    for (const a of places) {
      const item = byN.get((old && p.change ? a[WAS] : a[N]) ?? -1);
      if (item && (!p.kind || item.kind === p.kind) && !hits.has(item)) hits.set(item, a);
    }
    if (hits.size) return [...hits].map(([item, place]) => ({ item, place })).sort((a, b) => a.item.box[1] - b.item.box[1]);
  }
  const one = itemFor(p, screen, scene, old);
  return one ? [one] : [];
}

export function marksFor(p: Problem, screen: At, scene: Scene, old: boolean, stand: Stand): Mark[] {
  if (stand === 'same' || stand === 'other') return [];
  return hitsFor(p, screen, scene, old).map((hit) => markOf(p, hit, screen, scene, old, stand));
}
function markOf(p: Problem, hit: { item: SceneItem; place?: Place }, screen: At, scene: Scene, old: boolean, stand: Stand): Mark {
  const tone = old ? 'none' : STAND[stand].tone;
  const key = keyOf(screen);
  const what = p.change ? p.details[hit.place?.[D] ?? 0] || p.title.replace(/^\w+: /, '') : (p.changed?.find((c) => c.at.some((a) => keyOf(a) === key && a[N] === hit.item.n)) ?? p.changed?.find((c) => at(c.at, key)))?.what;
  const badge = !old && what ? badgeOf(what) : undefined;
  const isGap = /^gap/.test(p.prop ?? '') || (what !== undefined && /^space (below|beside)/.test(what));
  if (isGap) {
    const near = scene.gaps.filter((g) => g.from === hit.item.n || g.to === hit.item.n).filter((g) => (/beside|right/.test(`${p.prop} ${what}`) ? g.axis === 'x' : g.axis === 'y'));
    // Above or below it: the one with the px that were found.
    const px = parseFloat(/-?[\d.]+(?= →)/.exec(old ? (what ?? '') : '')?.[0] ?? /→ (-?[\d.]+)/.exec(what ?? '')?.[1] ?? /-?\d[\d.]*/.exec(`${hit.place ? p.details[hit.place[D]] : ''} ${p.title}`.replace(/#\d+/g, ''))?.[0] ?? '');
    const gap = near.sort((a, b) => (Number.isNaN(px) ? 0 : Math.abs(a.px - px) - Math.abs(b.px - px)))[0];
    if (gap) return { box: gap.box, tone, gap: true, badge: badge ?? `${gap.px} px`, id: p.id };
  }
  return { box: hit.item.box, tone, badge, id: p.id };
}

/* ---------- what the agent points at ---------- */

/** What it showed about that version: not any more once it has answered with something else. */
export function showFor(p: Problem, round: number): Show | null {
  let now = p.show && p.show.round <= round ? p.show : null;
  for (const m of p.thread) if (m.who === 'agent' && m.round <= round && (m.show || m.answer)) now = m.show ?? null;
  return now;
}

export type NumberedMark = ShownMark & { i: number; /** Nowhere in the email. */ lost: boolean };
export const numbered = (show: Show): NumberedMark[] => show.marks.map((m, i) => ({ ...m, i, lost: !m.area && (!m.hits?.length || m.hits.some((h) => !h.length)) }));

/** The same thing on this screen: by its number where it was looked up, by its name elsewhere. */
function itemsOf(hits: ShownItem[], at: At, screen: At, scene: Scene, sameVersion: boolean): SceneItem[] {
  const own = sameVersion && at.t === screen.t && at.c === screen.c;
  const out = new Set<SceneItem>();
  for (const h of hits) {
    const n = own ? h.n[screen.client] : undefined;
    const alike = scene.items.filter((i) => i.kind === h.kind);
    // Words with a value in them are others in every case: the line says it is the same place.
    const it = (n !== undefined && scene.items.find((i) => i.n === n)) || alike.find((i) => i.name === h.name && i.line === h.line) || alike.find((i) => i.name === h.name) || (sameVersion && at.t === screen.t && h.line !== null && alike.find((i) => i.line === h.line));
    if (it) out.add(it);
  }
  return [...out];
}

/** From one to the other, whichever way they stand. */
export function between(a: Area, b: Area): Area | null {
  const [over, under] = a[1] <= b[1] ? [a, b] : [b, a];
  if (under[1] >= over[1] + over[3]) {
    const left = Math.max(a[0], b[0]);
    const right = Math.min(a[0] + a[2], b[0] + b[2]);
    const [l, r] = right > left ? [left, right] : [Math.min(a[0], b[0]), Math.max(a[0] + a[2], b[0] + b[2])];
    return [l, over[1] + over[3], r - l, under[1] - over[1] - over[3]];
  }
  const [l, r] = a[0] <= b[0] ? [a, b] : [b, a];
  const gap = r[0] - l[0] - l[2];
  return gap >= 0 ? [l[0] + l[2], Math.max(l[1], r[1]), gap, Math.max(2, Math.min(l[1] + l[3], r[1] + r[3]) - Math.max(l[1], r[1]))] : null;
}

/** Its marks on this picture, of version `round`; the one chosen is `lit`. */
export function shownOn(p: Problem, screen: At, scene: Scene, round: number, lit: number | null = null): Mark[] {
  const show = showFor(p, round);
  return show ? marksOfShow(show, screen, scene, round, lit) : [];
}
/** What an agent shows, on one screen. */
export function marksOfShow(show: Show, screen: At, scene: Scene, round: number, lit: number | null = null): Mark[] {
  const same = show.round === round;
  const out: Mark[] = [];
  numbered(show).forEach((m) => {
    const add = (box: Area, gap = false) => out.push({ box, tone: 'plan', n: m.i + 1, badge: m.label, gap, lit: lit === m.i });
    if (m.area) {
      if (same && keyOf(m.at) === keyOf(screen)) add(m.area);
    } else if (!m.lost) {
      const [a, b] = m.hits!.map((h) => itemsOf(h, m.at, screen, scene, same));
      if (!m.gap) a.forEach((i) => add(i.box));
      else if (a[0] && b[0]) {
        const box = scene.gaps.find((g) => (g.from === a[0].n && g.to === b[0].n) || (g.from === b[0].n && g.to === a[0].n))?.box ?? between(a[0].box, b[0].box);
        if (box) add(box, true);
      }
    }
  });
  return out;
}

/** One frame where both mark the same thing: the agent's, as it has the words; after a fix with how it turned out. */
export function together(said: Mark[], found: Mark[], answered = false): Mark[] {
  const same = (a: Mark, b: Mark) => a.box.every((v, i) => Math.abs(v - b.box[i]) < 3);
  return [
    ...said.map((s) => {
      const f = answered ? found.find((q) => same(s, q)) : undefined;
      return f ? { ...s, tone: f.tone, badge: [s.badge, f.badge].filter(Boolean).join(': ') } : s;
    }),
    ...found.filter((f) => !said.some((s) => same(s, f))),
  ];
}
