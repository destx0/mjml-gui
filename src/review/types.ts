/** What a review page holds and what comes back from it. The viewer (viewer/viewer.js) reads and writes these too. */

/** A way to look at the email: as it was designed, or as one inbox draws it. */
export interface DeckView {
  /** `design`, or a client preview's id. */
  id: string;
  name: string;
  group: string;
  device: 'any' | 'desktop' | 'phone';
  /** px; `any`: as wide as the page shows it. */
  width: number;
  /** There is a dark one as well. */
  dark: boolean;
}

export interface Deck {
  v: 1;
  /** Which page it is: comments say it when they come back. */
  id: string;
  title: string;
  subject: string;
  /** What the sender asks for. */
  note: string;
  at: number;
  cases: string[];
  views: DeckView[];
  /** `<case>|<view>|<l or d>` → its place in `pages`. */
  shots: Record<string, number>;
  /** Each different page once; pictures as `mah-file:<n>`. */
  pages: string[];
  files: string[];
}

export type ReviewVerdict = 'approve' | 'changes' | '';

export interface ReviewComment {
  id: string;
  text: string;
  at: number;
  /** What it is about, as it was seen. */
  view: { case: string; name: string; id: string; width: 'desktop' | 'mobile'; dark: boolean };
  /** The element: its way down from the body, its tag, its words (or its picture's). */
  path: string;
  tag: string;
  quote: string;
  /** Where in it, 0 to 1. */
  x: number;
  y: number;
}

export interface Review {
  mahmail: 'review';
  v: 1;
  deck: string;
  title: string;
  by: string;
  at: number;
  verdict: ReviewVerdict;
  comments: ReviewComment[];
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const part = (v: unknown) => Math.max(0, Math.min(1, num(v)));

/** A review file's text as a review; null when it isn't one. Comes from outside: everything is checked and cut to size. */
export function parseReview(text: string): Review | null {
  let o: any;
  try {
    o = JSON.parse(text);
  } catch {
    return null;
  }
  if (!o || typeof o !== 'object' || o.mahmail !== 'review' || !str(o.deck, 80)) return null;
  const comments = (Array.isArray(o.comments) ? o.comments : []).slice(0, 500).filter((c: any) => c && typeof c === 'object' && str(c.text, 4000).trim());
  return {
    mahmail: 'review',
    v: 1,
    deck: str(o.deck, 80),
    title: str(o.title, 200) || 'Email',
    by: str(o.by, 80).trim() || 'Someone',
    at: num(o.at, Date.now()),
    verdict: o.verdict === 'approve' || o.verdict === 'changes' ? o.verdict : '',
    comments: comments.map((c: any, i: number): ReviewComment => ({
      id: str(c.id, 40) || String(i),
      text: str(c.text, 4000).trim(),
      at: num(c.at),
      view: { case: str(c.view?.case, 120), name: str(c.view?.name, 80), id: str(c.view?.id, 40), width: c.view?.width === 'mobile' ? 'mobile' : 'desktop', dark: !!c.view?.dark },
      path: /^\d{1,4}(?:\/\d{1,4}){0,60}$/.test(c.path) ? c.path : '',
      tag: str(c.tag, 20),
      quote: str(c.quote, 400),
      x: part(c.x),
      y: part(c.y),
    })),
  };
}

/** `sale-Ana.review.json`, also as a browser renames a second one. */
export const isReviewFile = (f: { name: string }) => /\.review(?:\s?\(\d+\))?\.json$/i.test(f.name);
