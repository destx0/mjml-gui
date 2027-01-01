/**
 * All that happened, in order: what was found and when, what was decided,
 * answered and written. Of the review that is open, and of the others in the
 * session as far as the list of reviews has it.
 */
import { isSmall, shown } from './logic';
import type { Prefs } from './prefs';
import type { Brief, Message, Problem, Review } from './types';

export type Kind = 'found' | 'comment' | 'also' | 'sent' | 'said' | 'answer' | 'settled' | 'back' | 'talk' | 'round';
export interface Line {
  p: Problem;
  /** What was said with it. */
  text?: string;
}
export interface Entry {
  key: string;
  at: number;
  kind: Kind;
  who: 'you' | 'agent' | 'mahmail';
  /** The agent, and what it is working on. */
  by: string;
  of: { id: string; title: string };
  lines: Line[];
  m?: Message;
  round?: number;
  summary?: string;
}
/** In words, after who did it. */
export const DID: Record<Kind, string> = { found: 'found', comment: 'commented', also: 'saw change', sent: 'sent', said: 'said', answer: 'answered', settled: 'settled', back: 'took back', talk: '', round: 'drew again' };
/** So long after each other, things of one kind are one entry. */
const ONE: Partial<Record<Kind, number>> = { found: 90_000, also: 90_000, settled: 60_000 };

type Part = Pick<Review, 'id' | 'title' | 'agent' | 'problems' | 'talk'> & { rounds?: (Review['rounds'][number] & { n?: number })[]; created?: number };

export function entriesOf(r: Part, prefs: Prefs): Entry[] {
  const of = { id: r.id, title: r.title };
  const out: Entry[] = [];
  const agent = r.agent ?? 'Agent';
  const add = (e: Omit<Entry, 'of' | 'key' | 'lines' | 'by'> & { by?: string; line?: Line }) => {
    const by = e.who === 'agent' ? (e.by ?? agent) : '';
    const last = e.line && out.findLast((x) => x.kind === e.kind && x.who === e.who && x.by === by && Math.abs(x.at - e.at) < (ONE[e.kind] ?? 4000));
    if (last) return void last.lines.push(e.line!);
    const { line, ...rest } = e;
    out.push({ ...rest, by, of, key: `${r.id} ${e.kind} ${e.m?.id ?? line?.p.id ?? e.round} ${e.at}`, lines: line ? [line] : [] });
  };
  const roundAt = (n: number) => r.rounds?.find((x, i) => (x.n ?? i + 1) === n)?.at;
  for (const p of [...r.problems].sort((a, b) => (a.created ?? 0) - (b.created ?? 0))) {
    if (p.how === 'old' || !shown(p, prefs) || isSmall(p, prefs)) continue;
    const at = p.created ?? roundAt(p.round) ?? r.created ?? p.updated;
    add({ at, kind: p.change ? 'also' : p.who === 'you' ? 'comment' : 'found', who: p.who, by: p.by, line: { p } });
    // Why an agent took it back is said there.
    const why = p.how === 'back' && p.state === 'settled' ? p.thread.findLast((m) => m.who === 'agent') : undefined;
    for (const m of p.thread) {
      if (m === why) continue;
      // What mahMail measured is beside the answer; a comment has said its words already.
      if (m.who === 'mahmail' || (m.who === 'you' && m.text === p.title)) continue;
      add({ at: m.at, kind: m.who === 'you' ? 'sent' : m.answer ? 'answer' : 'said', who: m.who, line: { p, text: m.text === 'Please fix this.' || m.text === 'Done.' ? undefined : m.text } });
    }
    if (p.state === 'settled' && p.settled) add({ at: p.settled, kind: p.how === 'back' ? 'back' : 'settled', who: p.how === 'back' ? 'agent' : p.how === 'gone' ? 'mahmail' : 'you', by: p.by, line: { p, text: why?.text } });
  }
  for (const m of r.talk ?? []) add({ at: m.at, kind: 'talk', who: m.who, m });
  (r.rounds ?? []).forEach((x, i) => {
    const n = x.n ?? i + 1;
    if (n < 2) return;
    // A round that answers something is said by its answers.
    const answers = out.find((e) => e.kind === 'answer' && e.at >= x.at && e.lines.some((l) => l.p.thread.some((m) => m.answer && m.round === n)));
    if (answers) Object.assign(answers, { round: n, summary: x.summary });
    else add({ at: x.at, kind: 'round', who: 'agent', round: n, summary: x.summary });
  });
  return out;
}

const MOST = 250;
/** `others`: the rest of the session. */
export const timeline = (rv: Review, others: Brief[], prefs: Prefs): Entry[] => [rv, ...others].flatMap((r) => entriesOf(r, prefs)).sort((a, b) => a.at - b.at).slice(-MOST);

export const clock = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
export const dayOf = (ms: number, now: number) => {
  const d = new Date(ms).toDateString();
  if (d === new Date(now).toDateString()) return 'Today';
  if (d === new Date(now - 86_400_000).toDateString()) return 'Yesterday';
  return new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
};
