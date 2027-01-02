/**
 * For reviews (tools/review-api.js): one inbox's whole drawing as a plain
 * picture with a map of what is where in it, what looks wrong in it, and how
 * things moved since the version before. Places are px of the picture.
 */
import { EL_PATH_ATTR } from '../htmlTools/devtools/sourceTag';
import { parseDataXml } from '../testData/dataSet';
import { AskError, type Drawn, type Email, LEFT_OVER, clientIds, draw } from './engine';
import { bodyOf, edgeRuns } from './edges';
import { height, width } from './facts';
import { gapBetween, neighbours, ragged, sharedX } from './gaps';
import type { Picture } from './picture';
import { type Props, pick, propsOf } from './refs';
import { gapText, itemText, ref, warnings } from './sheet';
import { type Answer, type Args, type Rule, changes, check, match, oddOnes } from './tools';
import type { Box, Item } from './types';

export interface SceneItem {
  n: number;
  kind: string;
  name: string;
  line: number | null;
  /** Its own `id`, or that of the nearest tag around it. */
  html_id?: string;
  /** Left, top, width, height. */
  box: [number, number, number, number];
  /** Its data sheet. */
  facts: string;
  /** The same to draw labels from, in email px. */
  sheet: Pick<Item, 'box' | 'runs' | 'fill' | 'corners' | 'hiddenCorners' | 'border' | 'borderColor'>;
  /** For `.review.json`: its way down from the body, as src/review has it. */
  path: string;
  tag: string;
  props: Props;
}

export interface SceneGap {
  from: number;
  to: number;
  px: number;
  axis: 'x' | 'y';
  box: [number, number, number, number];
  /** What it is made of. */
  why: string;
}

/** From a thing to the email's two sides. */
export interface SceneEdge {
  n: number;
  /** `quiet`: only when it is pointed at. */
  sides: { px: number; side: 'left' | 'right'; quiet: boolean; box: [number, number, number, number] }[];
}

export interface Scene {
  client: string;
  label: string;
  width: number;
  height: number;
  /** In pieces this tall, when it is longer. */
  part?: number;
  /** Picture px per email px. */
  scale: number;
  items: SceneItem[];
  gaps: SceneGap[];
  edges: SceneEdge[];
  notes: string[];
  /** Gmail only. `rest`: where what it cuts off begins, in the picture of the email as written at this width. */
  clip?: { size: number; cut: number | null; rest?: number };
}

/** Chromium draws nothing over 16384 px in one picture: a longer email comes in pieces. */
const PART = 8000;
const TALLEST = 80000;
const r1 = (v: number) => Math.round(v * 10) / 10;

function wayTo(el: Element): string {
  const way: number[] = [];
  for (let e: Element | null = el; e && e.tagName !== 'BODY'; e = e.parentElement) way.unshift(Array.from(e.parentElement?.children ?? []).indexOf(e));
  return way.join('/');
}

function gapsOf(view: Drawn): SceneGap[] {
  const k = view.scale;
  const out: SceneGap[] = [];
  for (const [it, near] of neighbours(view.items)) {
    for (const o of [near.below, near.right]) {
      const g = o && gapBetween(view.reader, it, o, view.items);
      if (!g || g.px < 1 || ragged(g)) continue;
      const [a, b]: [Box, Box] = [it.box, o.box];
      const down = g.axis === 'y';
      const [from, end] = down ? sharedX(a, b) : [Math.max(a.t, b.t), Math.min(a.b, b.b)];
      const to = Math.max(from + 1, end);
      const box = (down ? [from, g.from, to - from, g.to - g.from] : [g.from, from, g.to - g.from, to - from]).map((v) => r1(v * k)) as SceneGap['box'];
      out.push({ from: it.n, to: o.n, px: g.px, axis: g.axis, box, why: gapText(g) });
    }
  }
  return out;
}

function edgesIn(view: Drawn): SceneEdge[] {
  const k = view.scale;
  const body = bodyOf(view.reader, view.items);
  return edgeRuns(view.reader, view.items, view.items).map(({ it, edges: e, show }) => ({
    n: it.n,
    sides: ([['left', body.l, e.l], ['right', e.r, body.r]] as const)
      .filter(([side]) => e[side] >= 1)
      .map(([side, from, to]) => ({ px: e[side], side, quiet: !show[side], box: [r1(from * k), r1(it.box.t * k), r1((to - from) * k), r1(height(it.box) * k)] })),
  }));
}

export async function scene(email: Email, args: Args & { rest?: boolean }): Promise<Answer> {
  const [client] = clientIds(args.clients);
  const view = await draw(email, client, !!args.dark);
  const k = view.scale;
  const near = neighbours(view.items);
  const tall = Math.min(TALLEST, Math.ceil(view.height * k));
  const items = view.items.map((i): SceneItem => ({
    n: i.n,
    kind: i.kind,
    name: i.name,
    line: i.line,
    html_id: i.el.closest('[id]')?.id || undefined,
    box: [r1(i.box.l * k), r1(i.box.t * k), r1(width(i.box) * k), r1(height(i.box) * k)],
    facts: itemText(view, i, ['spacing', 'edges', 'sizes', 'fonts', 'colours', 'corners'], near).split('\n').slice(1).map((s) => s.trim()).join('\n'),
    sheet: { box: i.box, runs: i.runs.map((r) => ({ ...r, text: '' })), fill: i.fill, corners: i.corners, hiddenCorners: i.hiddenCorners, border: i.border, borderColor: i.borderColor },
    path: wayTo(i.el),
    tag: i.el.tagName,
    props: propsOf(view.reader, view, i),
  }));
  const data: Scene = { client, label: view.label, width: view.width, height: tall, ...(tall > PART ? { part: PART } : {}), scale: k, items, gaps: gapsOf(view), edges: edgesIn(view), notes: [...(view.light ? [/^gmail(\.|$)/.test(client) ? 'It leaves emails light in its dark theme.' : 'Its dark mode is not known: drawn light.'] : []), ...view.notes] };
  if (view.height * k > TALLEST) data.notes.push(`Very long: the picture stops after ${TALLEST} px.`);
  if (view.clip) data.clip = { ...view.clip, rest: view.clip.cut === null ? undefined : await restFrom(email, view) };
  const whole: Box = { l: 0, t: 0, r: view.width / k, b: tall / k };
  const picture: Picture = { svg: '', width: view.width, height: tall, part: data.part, real: [{ view, x: 0, y: 0, k, crop: whole }] };
  return { text: '', data, picture };
}

/** Where, in the email as written at this width, the first thing stands that the clip left out. */
async function restFrom(email: Email, view: Drawn): Promise<number | undefined> {
  const plain = await draw(email, `width:${view.width}`);
  const ids = (d: Document) => Array.from(d.querySelectorAll(`[${EL_PATH_ATTR}]`));
  const kept = new Set(ids(view.doc).map((e) => e.getAttribute(EL_PATH_ATTR)));
  const last = Math.max(-1, ...ids(plain.doc).map((e, i) => (kept.has(e.getAttribute(EL_PATH_ATTR)) ? i : -1)));
  const next = ids(plain.doc).slice(last + 1).find((e) => e.getBoundingClientRect().height > 0);
  return next && r1(next.getBoundingClientRect().top);
}

/* ---------- what looks wrong, and what an edit changed ---------- */

export interface Found {
  /** What kind of thing it is. */
  rule: string;
  /** The same for every screen that has it. */
  title: string;
  detail: string;
  severity: 'high' | 'medium' | 'low';
  n?: number;
  line?: number | null;
  kind?: string;
  name?: string;
}

const RULES: [RegExp, string, string, Found['severity']][] = [
  [/corners set to/, 'corners-hidden', 'Round corners don’t show', 'medium'],
  [/no alt text/, 'alt-missing', 'Image has no alt text', 'medium'],
  [/too wide/, 'too-wide', 'Wider than the screen', 'high'],
  [/hard to read/, 'text-small', 'Text is very small', 'medium'],
  [/Gmail clips/, 'gmail-clip', 'Gmail cuts the email off', 'high'],
  [/^Image didn't load/, 'image-missing', 'Image doesn’t load', 'medium'],
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function foundIn(email: Email, view: Drawn): Found[] {
  const out: Found[] = [];
  const about = (it?: Item) => (it ? { n: it.n, line: it.line, kind: it.kind, name: it.name.slice(0, 80) } : {});
  const itemOf = (line: string) => view.items.find((i) => i.n === Number(/^#(\d+) /.exec(line)?.[1]));
  /** What is said of it, without its number and name. */
  const rest = (line: string, it: Item, n: number) => cap(line.slice(ref(it, n).length).replace(/^[:,\s]+/, ''));
  for (const line of [...view.notes, ...warnings(view, view.items, email)]) {
    const known = RULES.find(([re]) => re.test(line));
    if (!known) continue;
    const it = itemOf(line);
    out.push({ rule: known[1], title: known[2], severity: known[3], detail: it ? rest(line, it, 40) : line, ...about(it) });
  }
  for (const it of view.items) {
    const left = LEFT_OVER.exec(it.runs.map((r) => r.text).join(' '));
    if (left) out.push({ rule: 'velocity-left', title: 'Velocity code shows in the text', severity: 'high', detail: `It shows ${left[0]}`, ...about(it) });
  }
  // Boxes and texts differ for good reasons far too often: buttons, and what is nearly in line, are worth a person's time.
  for (const line of oddOnes(view, view.items).filter((l) => /^#\d+ button/.test(l) || /: left edge /.test(l))) {
    // `#4 …, #9 …: corners 0, the other buttons have 8`
    const all = [...line.slice(0, line.lastIndexOf(': ')).matchAll(/#(\d+) /g)].map((m) => view.items.find((i) => i.n === +m[1])).filter(Boolean) as Item[];
    const what = cap(line.slice(line.lastIndexOf(': ') + 2));
    all.forEach((it) => out.push({ rule: `odd ${what}`, title: what, severity: 'low', detail: what, ...about(it) }));
  }
  return out;
}

export interface Change {
  /** The thing's number now, and before. */
  n: number;
  was: number;
  line: number | null;
  wasLine: number | null;
  kind: string;
  name: string;
  /** `font-size` → `14 → 16`. */
  what: Record<string, string>;
  /** For a gap below: what is under it (its line before). */
  toLine?: number | null;
}

export interface ScreenScan {
  client: string;
  /** Screens with the same one are laid out alike: only their words differ. */
  look: string;
  width: number;
  height: number;
  clip?: Scene['clip'];
  found: Found[];
  /** What the agent asked about: where it is, and whether its rule holds. */
  asked: { i: number; at: Pick<Found, 'n' | 'line' | 'kind' | 'name'>[]; fails?: string; problem?: string }[];
  changes?: Change[];
  gone?: string[];
  fresh?: string[];
}

export interface Asked {
  i: number;
  element?: string | number;
  check?: Rule;
  clients?: string[];
}

const hash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

/** One email in every inbox of a review: what looks wrong, and what differs from the version before. */
export async function screens(email: Email, args: Args & { asked?: Asked[] }, before?: Email): Promise<Answer> {
  const out: ScreenScan[] = [];
  for (const client of clientIds(args.clients)) {
    const view = await draw(email, client);
    const asked: ScreenScan['asked'] = [];
    for (const a of args.asked ?? []) {
      if (a.clients?.length && !clientIds(a.clients).includes(client)) continue;
      try {
        const name = a.element ?? a.check?.item ?? a.check?.gap?.[1];
        const at = name === undefined ? [] : pick(email, view, name).map((i) => ({ n: i.n, line: i.line, kind: i.kind as string, name: i.name.slice(0, 80) }));
        if (name !== undefined && !at.length) continue;
        let fails: string | undefined;
        if (a.check) {
          const r = (await check(email, { clients: [client], rules: [a.check] })).data as { results: { fails: { why: string }[] }[] };
          fails = r.results[0].fails.map((f) => f.why).join('; ');
        }
        asked.push({ i: a.i, at, fails });
      } catch (err) {
        if (!(err instanceof AskError)) throw err;
        asked.push({ i: a.i, at: [], problem: err.message });
      }
    }
    const scan: ScreenScan = {
      client,
      look: hash(view.items.map((i) => `${i.kind}${i.line}:${Math.round((i.lines.length && new Set(i.lines.map((l) => Math.round(l.t / 4))).size) || 0)}`).join()),
      width: view.width,
      height: Math.round(view.height * view.scale),
      clip: view.clip,
      found: foundIn(email, view),
      asked,
    };
    if (before) {
      const old = await draw(before, client);
      const { pairs, gone, fresh } = match(old.items, view.items);
      const near = neighbours(old.items);
      const was = new Map(pairs.map(([x, y]) => [y.n, x]));
      scan.changes = changes(old, view, pairs, true, true).flatMap((d) => {
        const [x, y] = [was.get(d.n)!, view.items.find((i) => i.n === d.n)!];
        const what = { ...(d.what as Record<string, string>) };
        // A box is as tall as what is in it: that is said of what is in it.
        if (y.kind === 'box') delete what.height;
        // Two different boxes, put together by their place only.
        if (y.kind === 'box' && x.name !== y.name && 'background' in what && 'corners' in what) return [];
        // Below a box that stands beside others is whatever comes next, far down.
        if (y.kind === 'box' && parseFloat(what['gap-below'] ?? '') > 120) delete what['gap-below'];
        // Something came or went under it: that is said of the thing itself.
        for (const k of ['gap-below', 'gap-right']) if (/^none →|→ none$/.test(what[k] ?? '')) delete what[k];
        if (!Object.keys(what).length) return [];
        return [{ n: y.n, was: x.n, line: y.line, wasLine: x.line, kind: y.kind, name: y.name.slice(0, 80), what, ...('gap-below' in what ? { toLine: near.get(x)?.below?.line ?? null } : {}) }];
      });
      // Only its name is new (an image got its alt text).
      for (const x of [...gone]) {
        const y = fresh.find((f) => f.kind === x.kind && Math.abs(width(f.box) - width(x.box)) < 1 && Math.abs(f.box.t - x.box.t) < 40);
        if (y) [gone, fresh].forEach((l, i) => l.splice(l.indexOf(i ? y : x), 1));
      }
      scan.gone = gone.filter((i) => i.kind !== 'box').map((i) => ref(i).replace(/^#\d+ /, ''));
      scan.fresh = fresh.filter((i) => i.kind !== 'box').map((i) => ref(i).replace(/^#\d+ /, ''));
    }
    out.push(scan);
  }
  return { text: '', data: { screens: out, notes: email.notes, lines_of: email.linesOf } };
}

/** The records of a data file, by name. */
export function casesIn(data: NonNullable<Email['input']['data']>): string[] {
  return /\.xml$/i.test(data.name) ? parseDataXml(data.text, data.name).cases.map((c) => c.label) : [];
}

/** The email as a mail program gets it, its pictures beside it: for real Classic Outlook. */
export async function parcel(email: Email): Promise<Answer> {
  const { packImages } = await import('../clientPreview/packImages');
  return { text: '', data: await packImages(email.html) };
}

