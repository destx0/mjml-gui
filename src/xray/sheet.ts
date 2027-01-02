/** The data sheet: what the picture shows, as text an agent reads exactly. */
import type { Drawn, Email } from './engine';
import { cornersText, height, letters, round, tagName, width } from './facts';
import { bodyOf, edgeGaps, edgesOf, edgesText } from './edges';
import { gapBetween, insetOf, neighbours, ragged } from './gaps';
import { sidesText } from './refs';
import type { Gap, Item, Run } from './types';

export const LAYERS = ['spacing', 'edges', 'sizes', 'fonts', 'colours', 'corners', 'structure', 'real'] as const;
export type Layer = (typeof LAYERS)[number];
export const DEFAULT_LAYERS: Layer[] = ['spacing', 'edges', 'sizes', 'fonts', 'colours', 'corners'];

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
export const ref = (it: Item, n = 40) => `#${it.n} ${it.kind}${it.name ? ` ${it.kind === 'box' || it.kind === 'line' ? it.name : `"${cut(it.name, n)}"`}` : ''}`;

export const fontText = (r: Run) => `${r.size}/${r.line ?? 'normal'} ${r.family}${r.weight >= 600 ? ` bold${r.weight === 700 ? '' : ` ${r.weight}`}` : r.weight !== 400 ? ` ${r.weight}` : ''}${r.italic ? ' italic' : ''}`;

export const partsText = (g: Gap) => (g.parts.length ? g.parts.map((p) => `${p.px} ${p.what}`).join(' + ') : '');

export function gapText(g: Gap): string {
  if (g.px <= 0) return g.px < -0.5 ? `${g.px} (overlapping)` : '0 (touching)';
  return `${g.px}${g.parts.length ? ` = ${partsText(g)}` : ''}`;
}

/** What of a text's line height adds to a gap the eye sees between the letters. */
const toLetters = (g: Gap, a: Item, b: Item) => {
  const more = g.axis === 'y' ? Math.max(0, a.leading.b) + Math.max(0, b.leading.t) : 0;
  return more >= 1.5 ? ` (letters ${round(g.px + more)} apart)` : '';
};

const corners = (it: Item) => {
  if (it.hiddenCorners) return `corners ${cornersText(it.corners)}, SET TO ${cornersText(it.hiddenCorners.set)} BUT NOT SHOWN: ${it.hiddenCorners.why}`;
  return `corners ${cornersText(it.corners)}`;
};

const from = (view: Drawn, it: Item, el?: Element) => (el && el !== it.el && el.tagName !== 'BODY' ? ` (from ${tagName(view.reader, el)})` : el?.tagName === 'BODY' ? ' (from <body>)' : '');

/** One thing, in two to four lines. */
export function itemText(view: Drawn, it: Item, layers: readonly Layer[], near = neighbours(view.items)): string {
  const on = (l: Layer) => layers.includes(l);
  const head = [ref(it, 60)];
  if (on('sizes')) head.push(`${round(width(it.box))}×${round(height(it.box))} at ${round(it.box.l)},${round(it.box.t)}`);
  if (it.line) head.push(`line ${it.line}`);
  const out = [head.join(' · ')];
  const facts: string[] = [];
  const say = (s: string) => facts.push(s);
  if (it.kind === 'button') {
    if (on('colours')) say(`button ${it.fill.color}${it.fill.image ? ' + picture' : ''}${from(view, it, it.fill.from)}`);
  } else if (it.kind === 'box' || it.kind === 'line') {
    if (on('colours') && (it.kind === 'box' || it.fill.color !== 'none')) say(`background ${it.fill.color}${it.fill.image ? ' + picture' : ''}${from(view, it, it.fill.from)}`);
  }
  if (it.runs.length && (on('fonts') || on('colours'))) {
    const one = (r: Run) => [on('fonts') && fontText(r), on('colours') && r.color].filter(Boolean).join(' ');
    const styles = it.runs.filter((r, i, all) => all.findIndex((q) => one(q) === one(r)) === i);
    say(`text ${one(styles[0])}`);
    if (styles.length > 1) say(`also ${styles.slice(1, 4).map((r) => `"${cut(r.text, 24)}" ${one(r)}`).join('; ')}${styles.length > 4 ? ` and ${styles.length - 4} more styles` : ''}`);
    if (on('fonts') && it.align !== 'left') say(it.align);
  }
  if (it.kind === 'text' && on('colours')) say(`on ${it.fill.color}${it.fill.image ? ' + picture' : ''}${from(view, it, it.fill.from)}`);
  if (it.kind !== 'text' && it.kind !== 'line' && on('corners')) say(corners(it));
  if ((it.kind === 'button' || it.kind === 'box') && on('spacing') && it.kind === 'button') say(`padding ${sidesText(it.padding)}`);
  if (it.kind !== 'text' && it.border) say(`border ${it.border}`);
  if (it.shadow && it.kind !== 'text') say('shadow');
  if (it.kind === 'image' && !it.alt) say(it.alt === null ? 'NO ALT TEXT' : 'alt ""');
  if (facts.length) out.push(`   ${facts.join(' · ')}`);
  if (on('spacing')) {
    if (it.kind === 'box') {
      const kids = view.items.filter((i) => i.parent === it);
      if (kids.length) {
        const edge = (side: 'top' | 'right' | 'bottom' | 'left') => {
          const at = { top: (i: Item) => i.box.t, left: (i: Item) => i.box.l, right: (i: Item) => -i.box.r, bottom: (i: Item) => -i.box.b }[side];
          return insetOf(view.reader, it, kids.reduce((a, b) => (at(b) < at(a) - 0.1 ? b : a)), side, view.items);
        };
        const [t, r, b, l] = (['top', 'right', 'bottom', 'left'] as const).map(edge);
        out.push(`   inside: top ${gapText(t)} | bottom ${gapText(b)} | left ${l.px} | right ${r.px}`);
      }
    }
    const { below, right } = near.get(it) ?? {};
    for (const [arrow, o] of [['↓', below], ['→', right]] as const) {
      const g = o && gapBetween(view.reader, it, o, view.items);
      if (g && !ragged(g)) out.push(`   ${arrow} ${gapText(g)}${toLetters(g, it, o)} to ${ref(o, 24)}`);
    }
  }
  if (on('edges')) {
    if (on('structure')) {
      const { left, right } = edgeGaps(view.reader, it, view.items);
      out.push(`   to the email's edges: left ${gapText(left)} | right ${gapText(right)}`);
    } else out[0] += ` · edges ${edgesText(edgesOf(view.reader, it, view.items))}`;
  }
  if (on('structure')) {
    const chain: string[] = [];
    for (let e: Element | null = it.el; e && e.tagName !== 'BODY' && chain.length < 12; e = e.parentElement) if (!/^(tbody|thead)$/i.test(e.tagName)) chain.push(tagName(view.reader, e).replace(' line ', ':'));
    out.push(`   in ${chain.join(' ')}`);
  }
  return out.join('\n');
}

/** What the edges are measured from. */
export function bodyText(v: Drawn): string {
  const b = bodyOf(v.reader, v.items);
  return b.page ? `The email's edges are the screen's: 0 to ${b.r}` : `The email's edges: ${round(b.l)} to ${round(b.r)} (${round(b.r - b.l)} wide, in a screen of ${round(v.width / v.scale)})`;
}

/** `16 ×6, 22 (#14→#15)`: the rhythm of the gaps down; one that breaks it with where it is. */
export function rhythm(view: Drawn, items: Item[]): string {
  const near = neighbours(view.items);
  const by = new Map<number, string[]>();
  for (const it of items) {
    const o = near.get(it)?.below;
    const g = o && gapBetween(view.reader, it, o, view.items);
    if (g) by.set(g.px, [...(by.get(g.px) ?? []), `#${it.n}→#${o.n}`]);
  }
  return [...by.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
    .slice(0, 8)
    .map(([px, at], _i, all) => `${px}${at.length > 1 ? ` ×${at.length}` : all[0][1].length > 2 ? ` (${at[0]})` : ''}`)
    .join(', ');
}

/** What is wrong with a view whatever it was meant to look like. */
export function warnings(view: Drawn, items: Item[], email: Email): string[] {
  const out: string[] = [];
  for (const it of items) {
    if (it.hiddenCorners) out.push(`${ref(it)}: corners set to ${cornersText(it.hiddenCorners.set)} don't show (${it.hiddenCorners.why})`);
    if (it.kind === 'image' && it.alt === null) out.push(`${ref(it)}: no alt text`);
    if (it.box.r * view.scale > view.width + 1.5) out.push(`${ref(it)}: ${round(it.box.r - view.width / view.scale)} too wide for the screen`);
    // The smallest one has to read: not a ® or a footnote's number.
    const small = it.runs.filter((r, i) => r.size >= 2 && (!i || letters(r.text).length > 2)).reduce<Run | null>((a, r) => (a && a.size <= r.size ? a : r), null);
    const seen = small && small.size * view.scale;
    if (seen && seen < 11) out.push(`${ref(it)}: ${small.size < it.runs[0].size ? `"${cut(small.text, 24)}"` : 'text'} shows at ${round(seen)}px, hard to read`);
  }
  const lost = [...email.numbers.values()].filter((n) => !view.items.some((i) => i.n === n) && items.length === view.items.length);
  if (lost.length) out.push(`Not shown here: ${ranges(lost)}`);
  return out;
}

/** A long list by what is wrong, the rare first: forty pictures without alt text don't hide the one thing that is broken. */
export function briefly(warn: string[], most = 12): string[] {
  if (warn.length <= most) return warn;
  const by = new Map<string, string[]>();
  for (const w of warn) {
    const what = /^#\d+ .*?: (.*)$/.exec(w)?.[1];
    const key = what === undefined ? w : what.replace(/^".*" shows/, 'text shows').replace(/<[\w-]+>(?: line \d+)?/g, '').replace(/[\d.]+/g, '');
    by.set(key, [...(by.get(key) ?? []), w]);
  }
  const lines = [...by.values()].sort((a, b) => a.length - b.length).map((l) => {
    const rest = ranges(l.slice(1).map((w) => Number(/^#(\d+)/.exec(w)?.[1]))).split(', ');
    return l.length < 3 ? l : [`${l[0]}. The same with ${l.length - 1} more: ${rest.slice(0, 30).join(', ')}${rest.length > 30 ? '…' : ''}`];
  });
  return lines.flat();
}

/** `#3-#7, #12` */
export function ranges(list: number[]): string {
  const s = [...list].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const a = s[i];
    while (s[i + 1] === s[i] + 1) i++;
    out.push(a === s[i] ? `#${a}` : `#${a}-#${s[i]}`);
  }
  return out.join(', ');
}

export const viewHead = (v: Drawn) => `${v.label} [${v.client}] · ${v.width} wide${v.light ? ` · LIGHT: ${/^gmail(\.|$)/.test(v.client) ? 'it leaves emails light in its dark theme' : 'how it does dark mode is not known'}` : ''}${v.scale < 0.995 || v.scale > 1.005 ? ` · shown at ${Math.round(v.scale * 100)}%: on screen every length is ×${v.scale}` : ''}`;
