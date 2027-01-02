/**
 * Review in the command palette (Ctrl+P): all that the page's buttons, bar and
 * settings do, its problems and the other reviews. Names and keys are in
 * src/palette/catalog.ts; the keys themselves the page listens for.
 */
import { isCompatGuideOpen } from '../src/compat/guideState';
import { type PaletteItem, type PaletteStep, providePlace } from '../src/core/palette';
import { bind, flip } from '../src/palette/catalog';
import { confirm, prompt, toast } from '../src/workspace/ui/kit';
import { desk } from './desk.svelte';
import { change, home, isOver, pendingOf, putBack, saysOf, wakeText } from './home.svelte';
import { B, C, T, folderOf } from './logic';
import { groupOf } from './map';
import { GROUPS, PRESETS, type Prefs, XRAY, isPreset } from './prefs';
import { type Until, snoozeTimes } from './snooze';
import type { At, Place, Problem, Review } from './types';
import { statusOf } from './words';

type View = 'problem' | 'screens' | 'screen';
type Open = (id: string, problem?: string) => void;

/** What the page lends: how it stands, read anew each time, and what it can do. */
export interface PageSide {
  readonly rv: Review | undefined;
  readonly prefs: Prefs;
  readonly problem: Problem | null;
  readonly list: Problem[];
  readonly view: View;
  readonly screen: At;
  readonly cases: number[];
  readonly places: Place[];
  readonly every: boolean;
  readonly old: boolean;
  readonly toSend: number;
  readonly approved: boolean;
  readonly news: number;
  readonly settings: boolean;
  set: (patch: Partial<Prefs>) => void;
  act: (action: string, body: object) => Promise<boolean>;
  open: (id: string) => void;
  go: (by: number) => void;
  send: () => unknown;
  stepCase: (by: number) => void;
  stepInbox: (by: number) => void;
  stepSpace: (by: number) => void;
  chat: () => void;
  review: Open;
  all: () => void;
  close: () => void;
  setEvery: (on: boolean) => void;
  setOld: (on: boolean) => void;
  setView: (view: View) => void;
  setScreen: (at: At) => void;
  setSettings: (on: boolean) => void;
  approve: (undo: boolean) => unknown;
  archive: () => unknown;
  note: () => void;
}

const FOLDER = { you: 'Pending', queued: 'To send', agent: 'With the agent', snoozed: 'Snoozed', settled: 'Settled' } as const;
const tried = (job: Promise<unknown>) => job.catch((err: Error) => toast(err.message, { kind: 'error' }));

/** Every review, the open ones first. */
const reviews = (prefs: Prefs, open: Open, now = ''): PaletteItem[] =>
  [...(home.list ?? [])]
    .sort((a, b) => Number(isOver(a)) - Number(isOver(b)))
    .map((b) => ({ id: `rv:${b.id}`, title: b.title, detail: b.project, icon: 'review', group: isOver(b) ? 'Archived reviews' : 'Reviews', value: saysOf(b, prefs, home.now).text, checked: b.id === now, keywords: b.templates.join(' '), run: () => open(b.id) }));
const reviewStep = (prefs: Prefs, open: Open, now = ''): PaletteStep => ({ title: 'Open another review', placeholder: 'Name, project or template…', items: () => reviews(prefs, open, now), none: 'No reviews yet' });

const snoozeStep = (title: string, pick: (until: Until | null) => unknown, snoozed = false): PaletteStep => ({
  title,
  placeholder: 'Until when?',
  items: () => [
    ...(snoozed ? [{ id: 'rv.snooze:now', title: 'Bring back now', icon: 'undo' as const, run: () => pick(null) }] : []),
    ...snoozeTimes(Date.now()).map((t): PaletteItem => ({ id: `rv.snooze:${t.label}`, title: t.label, value: t.aside, icon: 'clock', run: () => pick(t.until) })),
  ],
});

/** Every choice of the settings panel; those of `only` by themselves. */
const options = (prefs: () => Prefs, set: PageSide['set'], only?: string[]): PaletteItem[] =>
  GROUPS.flatMap((g) => g.options.filter((o) => !only || only.includes(o.key)).flatMap((o): PaletteItem[] => {
    const now = prefs()[o.key];
    const row = { icon: 'settings' as const, group: g.title, detail: o.help };
    return o.choices
      ? o.choices.map(([v, label]) => ({ ...row, id: `rv.set:${o.key}:${v}`, title: `${o.label}: ${label}`, checked: now === v, run: () => set({ [o.key]: v }) }))
      : [{ ...row, id: `rv.set:${o.key}`, title: o.label, ...flip(!!now, () => set({ [o.key]: !prefs()[o.key] })) }];
  }));
const optionStep = (title: string, p: PageSide, only?: string[]): PaletteStep => ({ title, placeholder: 'Find a setting…', items: () => options(() => p.prefs, p.set, only) });

/** While one review is open. */
export function providePage(p: PageSide): () => void {
  const problems = (group: (q: Problem) => string): PaletteItem[] =>
    p.list.map((q) => ({ id: `problem:${p.rv!.id}:${q.id}`, title: q.title, detail: statusOf(q).text, icon: 'alert', group: group(q), checked: q.id === p.problem?.id, keywords: q.detail ?? '', run: () => p.open(q.id) }));
  const inOrder = () => (Object.keys(FOLDER) as (keyof typeof FOLDER)[]).flatMap((f) => problems((q) => FOLDER[folderOf(q)]).filter((i) => i.group === FOLDER[f]));

  const commands = (): PaletteItem[] => {
    const { rv, problem, prefs, screen } = p;
    if (!rv) return bind({ 'rv.all': p.all, 'app.close': p.close });
    const brief = home.of(rv.id);
    const answer = problem ? desk.answer : null;
    const mail = p.view !== 'screens' && desk.view;
    const over = brief ? isOver(brief) : !!rv.closed;
    const waits = !!brief && pendingOf(brief, prefs).length > 0;
    const here = (test: (a: Place) => boolean) => (p.places.length && !p.places.some(test) ? 'The problem isn’t here' : undefined);
    const name = async (title: string, value: string, as: (to: string) => object) => {
      const to = (await prompt(title, { value, ok: 'Save' }))?.trim();
      if (to && to !== value) await tried(change(rv.id, 'about', as(to)));
    };
    return bind({
      'rv.fix': answer?.fix,
      'rv.note': !!answer?.fix && p.note,
      'rv.fine': answer?.fine,
      'rv.settle': answer?.settle,
      'rv.takeBack': answer?.takeBack,
      'rv.snooze': !!answer?.snooze && { step: () => snoozeStep('Snooze this problem', answer.snooze!, !!problem?.snoozed) },
      'rv.unread': !!problem && !problem.unread && (() => p.act('seen', { id: problem.id, unread: true })),
      'rv.next': !!p.list.length && (() => p.go(1)),
      'rv.prev': !!p.list.length && (() => p.go(-1)),
      'rv.problem': !!p.list.length && { step: (): PaletteStep => ({ title: 'Go to a problem', placeholder: 'What is it about?', items: inOrder }) },
      'rv.send': p.toSend > 0 && !rv.drawing && { value: String(p.toSend), run: p.send },
      'rv.timeline': { ...flip(desk.open, p.chat), keep: false, detail: p.news ? `${p.news} new` : undefined },
      'rv.approve': !rv.drawing && !rv.closed && { ...(p.approved ? { title: 'Take the approval back' } : {}), run: () => p.approve(p.approved) },
      'rv.switch': { step: () => reviewStep(prefs, p.review, rv.id) },
      'rv.spaceNext': !!home.beside(rv.id, 1) && (() => p.stepSpace(1)),
      'rv.spacePrev': !!home.beside(rv.id, -1) && (() => p.stepSpace(-1)),
      'rv.spaces': flip(home.all, () => home.showAll(!home.all)),
      'rv.beside': !!mail && !mail.inspecting && mail.compare,
      'rv.group': !!problem && (async () => {
        const to = await prompt('Group', { value: problem.group ?? '', ok: 'Save' });
        if (to !== null && to !== undefined) await p.act('group', { ids: [problem.id], name: to.trim() });
      }),
      'rv.all': p.all,
      'rv.snoozeAll': waits && { step: () => snoozeStep('Snooze the whole review', (until) => p.act('snooze', { all: true, until })) },
      'rv.archive': over ? { title: 'Put this review back', icon: 'undo', run: () => brief && tried(putBack(brief)) } : p.archive,
      'rv.rename': () => name('Rename this review', rv.title, (title) => ({ title })),
      'rv.move': !!brief && (() => name('Move to another project', brief.project, (project) => ({ project }))),
      'rv.copy': () => tried(navigator.clipboard.writeText(wakeText(rv)).then(() => toast('Copied: paste it to your agent', { kind: 'done' }))),
      'rv.delete': { danger: true, run: async () => (await confirm(`Delete “${rv.title}”?`, 'The emails stay; the decisions and pictures go.', 'Delete', true)) && tried(change(rv.id, 'remove')) },
      'rv.problems': p.view !== 'problem' && (() => p.setView('problem')),
      'rv.screens': p.view !== 'screens' && (() => p.setView('screens')),
      'rv.template': rv.templates.length > 1 && {
        value: rv.templates[screen.t].name,
        step: () => ({ title: 'Template', items: () => rv.templates.map((t, i) => ({ id: `rv.template:${i}`, title: t.name, icon: 'mail', detail: here((a) => a[T] === i), checked: i === screen.t, run: () => p.setScreen({ ...screen, t: i, c: Math.min(screen.c, t.cases.length - 1) }) })) }),
      },
      'rv.case': rv.templates[screen.t].cases.length > 1 && {
        value: rv.templates[screen.t].cases[screen.c],
        step: () => ({ title: 'Test case', items: () => rv.templates[screen.t].cases.map((c, i) => ({ id: `rv.case:${i}`, title: c, icon: 'data', detail: here((a) => a[T] === screen.t && a[C] === i), checked: i === screen.c, run: () => p.setScreen({ ...screen, c: i }) })) }),
      },
      'rv.caseNext': p.cases.length > 1 && (() => p.stepCase(1)),
      'rv.casePrev': p.cases.length > 1 && (() => p.stepCase(-1)),
      'rv.inbox': rv.inboxes.length > 1 && {
        value: rv.inboxes.find((b) => b.id === screen.client)?.name,
        step: () => ({ title: 'Inbox', items: () => rv.inboxes.map((b) => ({ id: `rv.inbox:${b.id}`, title: b.name, icon: 'inbox', group: groupOf(b), detail: here((a) => a[T] === screen.t && a[B] === b.id), checked: !p.every && b.id === screen.client, run: () => (p.setScreen({ ...screen, client: b.id }), p.setEvery(false)) })) }),
      },
      'rv.inboxNext': rv.inboxes.length > 1 && (() => p.stepInbox(1)),
      'rv.inboxPrev': rv.inboxes.length > 1 && (() => p.stepInbox(-1)),
      'rv.every': rv.inboxes.length > 1 && flip(p.every, () => p.setEvery(!p.every)),
      'rv.before': rv.round > 1 && !!mail && flip(p.old, () => p.setOld(!p.old)),
      'rv.compare': rv.round > 1 && { step: () => optionStep('Before and after', p, ['compare']) },
      'rv.spotNext': !!mail && !!mail.spots && (() => mail.spot(1)),
      'rv.spotPrev': !!mail && !!mail.spots && (() => mail.spot(-1)),
      'rv.xray': { ...flip(prefs.xray, () => p.set({ xray: !p.prefs.xray })), actions: () => options(() => p.prefs, p.set, [...XRAY.map(([k]) => k), 'xrayFacts']) },
      'rv.inspector': !!mail && (mail.canInspect || mail.inspecting) && { ...flip(mail.inspecting, mail.inspect), keep: false },
      'rv.dark': flip(prefs.dark, () => p.set({ dark: !p.prefs.dark })),
      'rv.zoom': { step: () => optionStep('Size of the email', p, ['zoom']) },
      'rv.list': flip(prefs.inbox !== 'hidden', () => p.set({ inbox: p.prefs.inbox === 'hidden' ? 'left' : 'hidden' })),
      'rv.side': flip(prefs.side, () => p.set({ side: !p.prefs.side })),
      'rv.map': flip(prefs.map, () => p.set({ map: !p.prefs.map })),
      'rv.layout': { step: () => ({ title: 'Layout of the page', items: () => PRESETS.map((l) => ({ id: `rv.layout:${l.name}`, title: l.name, detail: l.about, icon: 'grid', checked: isPreset(p.prefs, l.set), run: () => p.set(l.set) })) }) },
      'rv.options': { deep: true, step: () => optionStep('Review settings', p), actions: () => [{ id: 'rv.panel', title: 'Open them beside the page', icon: 'settings', run: () => p.setSettings(true) }] },
      'app.close': p.close,
    });
  };

  /** This review's problems, what waits in the others, and the reviews themselves. */
  const files = (): PaletteItem[] => {
    const { rv, prefs } = p;
    if (!rv) return reviews(prefs, p.review);
    const elsewhere = (home.list ?? [])
      .filter((b) => b.id !== rv.id && !isOver(b) && !b.drawing)
      .flatMap((b) => pendingOf(b, prefs).map((q): PaletteItem => ({ id: `problem:${b.id}:${q.id}`, title: q.title, detail: b.title, icon: 'alert', group: 'In other reviews', run: () => p.review(b.id, q.id) })));
    return [...inOrder(), ...reviews(prefs, p.review, rv.id), ...elsewhere];
  };
  return providePlace({ id: 'review', priority: 70, active: () => !isCompatGuideOpen(), commands, files, symbols: () => (p.rv ? inOrder() : []), symbolsHint: 'Go to a problem' });
}

/** While all of them are listed. */
export function provideList(l: { prefs: () => Prefs; open: Open; example: () => unknown; close: () => void }): () => void {
  return providePlace({
    id: 'review',
    priority: 70,
    active: () => !isCompatGuideOpen(),
    commands: () => bind({ 'rv.switch': !!home.list?.length && { title: 'Open a review', step: () => ({ ...reviewStep(l.prefs(), l.open), title: 'Open a review' }) }, 'rv.example': l.example, 'app.close': l.close }),
    files: () => reviews(l.prefs(), l.open),
  });
}
