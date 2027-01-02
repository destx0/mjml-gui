/**
 * Every review on this computer, in short and always up to date: for the list
 * at /review, the switch in the header, and the reviews of one project beside
 * each other. Kept while the page is open, across the reviews looked at.
 */
import { get, pause, post, waiting } from './api';
import { type Folder, folderOf, isSmall, shown } from './logic';
import type { Prefs } from './prefs';
import { type Space, iconsKept, keepIcons, spaceOf, spacesOf } from './spaces';
import type { UiIconName } from '../src/icons';
import type { Brief, Problem } from './types';

/** So long after its last question an agent counts as gone. */
const GONE = 90_000;

/** What is folded in the list, kept in this browser. */
const FOLDS = 'mahmail.review.folds';
type Folds = { folded: string[]; sections: Folder[]; /** Every session in one list. */ all: boolean };
function foldsKept(): Partial<Folds> {
  try {
    const kept = JSON.parse(localStorage.getItem(FOLDS) ?? '{}');
    return { folded: Array.isArray(kept?.folded) ? kept.folded : [], sections: Array.isArray(kept?.sections) ? kept.sections : [], all: kept?.all === true };
  } catch {
    return {};
  }
}
const kept = foldsKept();

class Home {
  list = $state.raw<Brief[]>();
  error = $state('');
  /** Goes on every half minute: what is said about time is worked out again. */
  now = $state(Date.now());
  /** The folder looked at, the same in the next review. */
  folder = $state<Folder>('you');
  /** Reviews folded in the group, by their id. */
  folded = $state.raw<Set<string>>(new Set(kept.folded));
  /** Open below the pending ones. */
  sections = $state.raw<Set<Folder>>(new Set(kept.sections?.slice(0, 1)));
  /** Every session in one list, rather than the one that is open. */
  all = $state(!!kept.all);
  icons = $state.raw(iconsKept());
  /** A group leads into reviews of other sessions: the list stays the one it was opened from. */
  #walk = $state.raw<{ from: string; to: string } | null>(null);
  /** The review whose session the list shows. Gone elsewhere than along the group: that one's own. */
  base = (id: string) => (this.#walk?.to === id && this.of(this.#walk.from) ? this.#walk.from : id);
  /** On to one of a group: `null` ends it. */
  walk(id: string, to: string | null) {
    const from = this.base(id);
    this.#walk = to === null || to === from ? null : { from, to };
  }
  /** Listens until what it returns is called: the page was left. */
  start(): () => void {
    let on = true;
    const asked = new AbortController();
    const clock = setInterval(() => (this.now = Date.now()), 30_000);
    void (async () => {
      let rev: number | null = null;
      while (on) {
        try {
          const r: { rev: number; same?: boolean; reviews: Brief[] } = await get(waiting(rev), asked.signal);
          if (!on) return;
          if (!r.same) this.list = r.reviews;
          this.now = Date.now();
          this.error = '';
          rev = r.rev;
          await pause(300);
        } catch (err) {
          if (!on) return;
          this.error = (err as Error).message;
          if (/only work on/.test(this.error)) return;
          await pause(3000);
        }
        if (document.hidden) await pause(5000);
      }
    })();
    return () => {
      on = false;
      asked.abort();
      clearInterval(clock);
    };
  }
  of = (id: string) => this.list?.find((b) => b.id === id);
  /** Everything that is open, and the review itself: always in the same order, a project together. */
  everything(id: string): Brief[] {
    const me = this.of(id);
    return me ? (this.list ?? []).filter((b) => b === me || (!isOver(b) && !(b.example && !me.example))).sort((a, b) => a.project.localeCompare(b.project) || a.created - b.created) : [];
  }
  /** What the list shows: the session that is open, or all of them. */
  group(id: string): Brief[] {
    const me = this.of(this.base(id));
    return this.all || !me ? this.everything(id) : this.everything(id).filter((b) => b === me || spaceOf(b) === spaceOf(me));
  }
  /** The open ones, and those that are over, the last one first. */
  spaces(id: string): { open: Space[]; over: Brief[] } {
    const me = this.of(id);
    const list = (this.list ?? []).filter((b) => b === me || !b.example || !!me?.example);
    return { open: spacesOf(list.filter((b) => !isOver(b)), this.icons), over: list.filter((b) => isOver(b) && !b.closed?.by).sort((a, b) => (b.closed?.at ?? b.updated) - (a.closed?.at ?? a.updated)) };
  }
  setIcon(key: string, icon: UiIconName) {
    this.icons = { ...this.icons, [key]: icon };
    keepIcons(this.icons);
  }
  showAll(on: boolean) {
    this.all = on;
    this.#keep();
  }
  /** The review a session opens with: the one that waits for the person. */
  entryOf = (s: Space) => (s.list.find((b) => stageOf(b) === 'you' && b.problems.some((p) => folderOf(p) === 'you')) ?? s.list[0]).id;
  /** The session beside the one that is open; after the last one the first. */
  beside(id: string, by: number): string | undefined {
    const { open } = this.spaces(id);
    const me = this.of(this.base(id));
    const i = open.findIndex((s) => me && s.key === spaceOf(me));
    const to = open[i < 0 ? (by > 0 ? 0 : open.length - 1) : (i + by + open.length) % open.length];
    return to && i !== open.indexOf(to) ? this.entryOf(to) : undefined;
  }
  /** Where the person is needed next: in this project first, the one that waits longest. */
  next(id: string, prefs: Prefs): Brief | undefined {
    const mine = this.of(id)?.project;
    return (this.list ?? []).filter((b) => b.id !== id && stageOf(b) === 'you' && pendingOf(b, prefs).length).sort((a, b) => Number(b.project === mine) - Number(a.project === mine) || a.updated - b.updated)[0];
  }
  toggle(f: Folder) {
    // One at a time: several would leave each other no room.
    this.sections = new Set(this.sections.has(f) ? [] : [f]);
    this.#keep();
  }
  /** One or several reviews of the list, folded or not. */
  fold(ids: string[], on: boolean) {
    if (ids.every((id) => this.folded.has(id) === on)) return;
    const next = new Set(this.folded);
    for (const id of ids) on ? next.add(id) : next.delete(id);
    this.folded = next;
    this.#keep();
  }
  #keep() {
    // Of reviews that are gone nothing is kept.
    const folded = [...this.folded].filter((id) => !this.list || id.includes('|') || this.of(id)).slice(-200);
    try {
      localStorage.setItem(FOLDS, JSON.stringify({ folded, sections: [...this.sections], all: this.all } satisfies Folds));
    } catch {
      // Then it is as it was at first, next time.
    }
  }
}
export const home = new Home();

/* ---------- how one stands ---------- */

export type Stage = 'you' | 'agent' | 'done';
export const STAGES: { id: Stage; label: string; title: string }[] = [
  { id: 'you', label: 'Needs you', title: 'You decide next' },
  { id: 'agent', label: 'With agents', title: 'Sent, or being drawn' },
  { id: 'done', label: 'Done', title: 'Approved or archived' },
];
export const isOver = (b: Brief) => !!b.closed || b.status === 'approved';
export const stageOf = (b: Brief): Stage => (isOver(b) ? 'done' : b.drawing || b.status === 'sent' ? 'agent' : 'you');

export const inFolder = (b: Brief, folder: Folder, prefs: Prefs): Problem[] => b.problems.filter((p) => folderOf(p) === folder && shown(p, prefs) && !(folder === 'you' && isSmall(p, prefs)));
export const pendingOf = (b: Brief, prefs: Prefs) => inFolder(b, 'you', prefs);

/** Its agent is waiting for the person, or has just asked. */
export const isThere = (b: Brief, now: number) => b.waits || now - b.seen < GONE;
/** Sent, and nobody came for it; or at work and not heard of for long. */
export const isLost = (b: Brief, now: number) => b.status === 'sent' && !b.drawing && !b.closed && !b.example && !isThere(b, now) && (b.problems.some((p) => p.state === 'sent') || now - b.seen > 15 * 60_000);

export function saysOf(b: Brief, prefs: Prefs, now: number): { text: string; tone: string } {
  if (b.closed) return { text: b.closed.by ? 'Replaced' : b.left?.queued ? `${b.left.queued} to send` : b.left?.agent ? 'Working' : 'Archived', tone: b.left?.queued || b.left?.agent ? 'text-override' : 'text-fg-3' };
  if (b.drawing) return { text: b.progress ? `Drawing ${b.progress.done} of ${b.progress.total}` : 'Drawing', tone: 'text-fg-3' };
  if (b.status === 'approved') return { text: 'Approved', tone: 'text-success' };
  if (b.status === 'sent') return isLost(b, now) ? { text: 'Not picked up', tone: 'text-warn' } : { text: b.problems.some((p) => p.state === 'working') ? 'Working' : 'Sent', tone: 'text-override' };
  const n = pendingOf(b, prefs).length;
  if (n) return { text: `${n} pending`, tone: 'text-fg' };
  const q = inFolder(b, 'queued', prefs).length;
  if (q) return { text: `${q} to send`, tone: 'text-override' };
  const later = inFolder(b, 'snoozed', prefs).length;
  return { text: later ? `${later} snoozed` : 'Nothing open', tone: 'text-fg-3' };
}
/** Which agent, on what: enough to tell two sessions apart. */
export const whoText = (b: Brief) => [b.agent, b.session ?? (b.branch && !/^(main|master)$/.test(b.branch) ? b.branch : '')].filter(Boolean).join(' · ');

/** For an agent that lost the thread, or another one. */
export const wakeText = (b: Pick<Brief, 'id' | 'title'>) => `Go on with the mahMail review ${b.id} (“${b.title}”): call email_review_read with "review": "${b.id}", fix what I decided, and answer with email_review_update.`;

/** Back from the archive. */
export const putBack = (b: Brief) => (b.closed ? change(b.id, 'reopen') : change(b.id, 'approve', { undo: true }));

export const change = (id: string, action: string, body: object = {}) => post(`/${id}/${action}`, body);

/* ---------- where one was in it ---------- */

/** What /review opens: where one was last, or where one is needed. Undefined: nothing is open. */
export function entrance(list: Brief[]): string | undefined {
  const live = list.filter((b) => !isOver(b));
  let last = '';
  try {
    last = localStorage.getItem('mahmail.review.last') ?? '';
  } catch {
    // Then where one is needed.
  }
  return (live.find((b) => b.id === last) ?? live.find((b) => stageOf(b) === 'you' && !b.example) ?? live[0])?.id;
}

const KEY = (id: string) => `mahmail.review.${id}`;
export const keepPlace = (id: string, hash: string) => {
  try {
    sessionStorage.setItem(KEY(id), hash);
    localStorage.setItem('mahmail.review.last', id);
  } catch {
    // Then it opens at its beginning.
  }
};
export const placeIn = (id: string) => {
  try {
    return sessionStorage.getItem(KEY(id)) ?? '';
  } catch {
    return '';
  }
};
