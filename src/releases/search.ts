/** Finding things in the release log, and the pieces the page is made of. */
import { says, wordsOf } from '../core/fuzzy';
import type { Chapter, Era, Kind, Release, Story } from './types';

export type Filter = 'all' | Kind;

/** In the order a release tells them. `tone`: the theme colour of its tag. */
export const KINDS: { id: Kind; tag: string; plural: string; tone: string }[] = [
  { id: 'features', tag: 'Feature', plural: 'Features', tone: '--mj-accent' },
  { id: 'improvements', tag: 'Improvement', plural: 'Improvements', tone: '--mj-override' },
  { id: 'fixes', tag: 'Fix', plural: 'Fixes', tone: '--mj-success' },
];

/** A release whose lines are those of its chapters. */
export const majorRelease = (r: Omit<Release, Kind | 'story'>, story: Story): Release => {
  const all = (kind: Kind) => story.chapters.flatMap((c) => c[kind] || []);
  return { ...r, features: all('features'), improvements: all('improvements'), fixes: all('fixes'), story };
};

/** The chapters of a release with the lines it still has: a search may have left some out. */
export const chaptersOf = (r: Release): Chapter[] =>
  (r.story?.chapters || []).flatMap((c) => {
    const left = KINDS.map(({ id }) => [id, (c[id] || []).filter((line) => r[id]?.includes(line))] as const);
    return left.some(([, lines]) => lines.length) ? [{ ...c, ...Object.fromEntries(left) }] : [];
  });

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** What `/releases#…` says: `v1.60.0`, or for builds that shared a number the day and title. */
export const releaseId = (r: Release): string => (r.early ? `${r.date}-${slug(r.title)}` : `v${r.version}`);

const day = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en', { timeZone: 'UTC', ...opts });
const LONG = day({ day: 'numeric', month: 'long', year: 'numeric' });
const SHORT = day({ day: 'numeric', month: 'short' });
export const longDate = (iso: string) => LONG.format(new Date(iso));
export const shortDate = (iso: string) => SHORT.format(new Date(iso));

/** The days an era took: "18–20 Dec 2026", "6 Oct – 11 Dec 2026". */
export function eraDates(era: Era): string {
  const dates = era.releases.map((r) => r.date);
  const [to, from] = [dates[0], dates[dates.length - 1]];
  return from === to ? longDate(to) : `${shortDate(from)} – ${shortDate(to)}, ${to.slice(0, 4)}`;
}

export function compareVersions(a: string, b: string): number {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

export const countOf = (releases: Release[], kind: Kind): number => releases.reduce((n, r) => n + (r[kind]?.length || 0), 0);

/** Every word is there. A number counts from its first digit: "6" is in "October 6" and "1.60", not in "2026". */
const has = (words: string[], text: string, loose: boolean) => says(words, text, loose) && words.every((w) => !/^\d/.test(w) || new RegExp(`(?<!\\d)${w.replace(/[^\w]/g, '\\$&')}`, 'i').test(text));

const about = (r: Release) => `v${r.version} ${longDate(r.date)} ${r.early ? 'early build' : ''} ${r.title} ${r.summary}`;

/**
 * The release with only what was asked for; null when nothing is. Words found
 * in its version, date or headline keep all of it, otherwise only the lines
 * that have them (some words may be in the headline, the rest in the line).
 */
function narrow(r: Release, words: string[], filter: Filter, loose: boolean): Release | null {
  const head = about(r);
  // Letters left out ("cmpnent varnts") are for the headline: every long line has them.
  const whole = has(words, head, loose) || (loose && has(words, r.title, true));
  /** A line is also found by the name of the chapter it is in. */
  const chapter = (id: Kind, line: string) => r.story?.chapters.find((c) => c[id]?.includes(line))?.title || '';
  const out: Release = { ...r };
  let left = 0;
  for (const { id, tag } of KINDS) {
    const lines = filter === 'all' || filter === id ? (r[id] || []).filter((line) => whole || has(words, `${head} ${chapter(id, line)} ${tag} ${line}`, loose)) : [];
    out[id] = lines;
    left += lines.length;
  }
  return left ? out : null;
}

/** The eras with the releases that match, in their order; a slip of the finger is forgiven when nothing is written so. */
export function filterEras(eras: Era[], query: string, filter: Filter = 'all'): Era[] {
  const words = wordsOf(query);
  if (!words.length && filter === 'all') return eras;
  const pass = (loose: boolean) =>
    eras
      .map((era) => ({ ...era, releases: era.releases.map((r) => narrow(r, words, filter, loose)).filter((r): r is Release => !!r) }))
      .filter((era) => era.releases.length);
  const found = pass(false);
  return found.length || !words.length ? found : pass(true);
}

export interface Piece {
  text: string;
  code: boolean;
  /** Has a searched word. */
  hit: boolean;
}

/** A line cut at its `code` and at the words searched for. */
export function piecesOf(text: string, query = ''): Piece[] {
  const words = wordsOf(query).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const mark = words.length ? new RegExp(`(${words.sort((a, b) => b.length - a.length).join('|')})`, 'i') : null;
  return text.split('`').flatMap((part, i) => (mark ? part.split(mark) : [part]).map((t, j) => ({ text: t, code: i % 2 === 1, hit: j % 2 === 1 }))).filter((p) => p.text);
}

const listText = (lines: string[]) => lines.map((line) => `- ${line}`).join('\n');
const linesText = (r: Partial<Record<Kind, string[]>>) => KINDS.filter((k) => r[k.id]?.length).map((k) => `${k.plural}\n${listText(r[k.id]!)}`);

/** The release as text to paste somewhere. */
export function releaseText(r: Release): string {
  const parts = r.story
    ? [
        ...r.story.diagrams.map((d) => `${d.title.toUpperCase()}\n${d.text}`),
        `WHAT YOU GAIN\n${listText(r.story.changes.map((c) => `${c.what}: ${c.before} Now: ${c.now}`))}`,
        ...chaptersOf(r).flatMap((c) => [`${c.title.toUpperCase()}\n${c.text}`, ...linesText(c)]),
        `COMING FROM 1.X\n${listText(r.story.moving)}`,
      ]
    : linesText(r);
  return [`mahMail v${r.version} · ${longDate(r.date)}\n${r.title}`, r.summary, ...parts].join('\n\n').replace(/`/g, '');
}
