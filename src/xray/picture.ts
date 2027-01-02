/**
 * The X-ray picture of a part of an email: every thing with its real place,
 * colours and corners, the space between them in the colour of its cause, and
 * the numbers beside it. The same `#12` as in the data sheet.
 */
import type { Drawn } from './engine';
import { cornersText, height, parseColor, round, unionAll, width } from './facts';
import { bodyOf, edgeRuns } from './edges';
import { gapBetween, neighbours, ragged } from './gaps';
import { type Layer, fontText } from './sheet';
import type { Box, Corners, Gap, Item, PartKind } from './types';

const CAUSE: Record<PartKind, string> = { margin: '#D9730D', padding: '#2E8B57', border: '#8A6D00', spacer: '#7C4DDB', space: '#0B7A9B', item: '#667085', unknown: '#D92D20' };
const INK = '#101828';
/** From a thing to the email's side. */
const EDGE = '#B42371';
const GUTTER = 236;
const TOP = 64;
const PAD = 18;

export interface Picture {
  /** Taken in pieces this tall: no browser draws, or shows, a picture of any height. */
  part?: number;
  svg: string;
  width: number;
  height: number;
  /** Where each view's own drawing goes under the lines (the `real` layer). */
  real: { view: Drawn; x: number; y: number; k: number; crop: Box }[];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f = (v: number) => Math.round(v * 10) / 10;

function rounded(x: number, y: number, w: number, h: number, c: Corners): string {
  const [a, b, d, e] = c;
  return `M${f(x + a)} ${f(y)}H${f(x + w - b)}${b ? `a${b} ${b} 0 0 1 ${b} ${b}` : ''}V${f(y + h - d)}${d ? `a${d} ${d} 0 0 1 ${-d} ${d}` : ''}H${f(x + e)}${e ? `a${e} ${e} 0 0 1 ${-e} ${-e}` : ''}V${f(y + a)}${a ? `a${a} ${a} 0 0 1 ${a} ${-a}` : ''}Z`;
}

/** Around these things, with the room to the next ones when only one or two were asked for. */
/** With its edges: as wide as the email. */
export function cropOf(view: Drawn, items: Item[], edges = false): Box {
  let b = unionAll(items.map((i) => i.box));
  if (edges) {
    const body = bodyOf(view.reader, view.items);
    b = { ...b, l: Math.min(b.l, body.l), r: Math.max(b.r, body.r) };
  }
  const edge = view.width / view.scale;
  const l = Math.max(0, b.l - 24);
  return { l, t: Math.max(0, b.t - 12), r: Math.max(l + 120, Math.min(Math.max(edge, b.r), b.r + 24)), b: b.b + 12 };
}

/** One gap, with only as much of its two sides as says what they are. */
function closeUp({ gap, a, b }: { gap: Gap; a: Item; b: Item }): Box {
  const room = Math.max(36, (gap.to - gap.from) * 0.6);
  if (gap.axis === 'y') {
    const l = Math.max(a.box.l, b.box.l);
    const r = Math.min(a.box.r, b.box.r);
    const [s, e] = r > l ? [l, Math.max(l + 200, Math.min(r, l + 300))] : [Math.min(a.box.l, b.box.l), Math.max(a.box.r, b.box.r)];
    return { l: s - 16, r: e + 16, t: Math.max(a.box.t - 8, gap.from - room), b: Math.min(b.box.b + 8, gap.to + room) };
  }
  return { l: Math.max(a.box.l - 16, gap.from - 120), r: Math.min(b.box.r + 16, gap.to + 120), t: Math.min(a.box.t, b.box.t) - 12, b: Math.max(a.box.b, b.box.b) + 12 };
}

export function drawPicture(parts: { view: Drawn; items: Item[]; between?: { gap: Gap; a: Item; b: Item } }[], layers: readonly Layer[]): Picture {
  const crops = parts.map((p) => (p.between ? closeUp(p.between) : cropOf(p.view, p.items, layers.includes('edges'))));
  const real: Picture['real'] = [];
  const most = { w: 1560, h: 1480 };
  // Words beside the drawing, unless there is no room for them.
  const gutter = GUTTER;
  let x = PAD;
  let tall = 0;
  const body: string[] = [];
  parts.forEach(({ view, items, between }, i) => {
    const crop = crops[i];
    const share = (most.w - PAD) / parts.length - gutter - PAD;
    const labels = items.length * 30;
    const k = Math.min(share / width(crop), most.h / height(crop), between ? 5 : items.length <= 3 ? 3 : 2);
    const w = width(crop) * k;
    const h = height(crop) * k;
    body.push(panel(view, items, between, crop, x, k, layers, h, Math.max(h, labels)));
    if (layers.includes('real')) real.push({ view, x, y: TOP, k, crop });
    tall = Math.max(tall, h, labels);
    x += w + gutter + PAD;
  });
  const [W, H] = [Math.ceil(x), Math.ceil(TOP + tall + 44)];
  const used = [...new Set(body.join('').match(/data-c="\w+"/g) ?? [])].map((s) => s.slice(8, -1) as PartKind);
  const words: Record<PartKind, string> = { margin: 'margin', padding: 'padding', border: 'border', spacer: 'empty row or block', space: 'free height or width', item: 'something between', unknown: 'no property found' };
  let at = PAD;
  const legend = used
    .map((c) => {
      const s = `<rect x="${at}" y="${H - 26}" width="12" height="12" fill="${CAUSE[c]}" fill-opacity=".45" stroke="${CAUSE[c]}"/><text x="${at + 18}" y="${H - 16}" font-size="12" fill="${INK}">${words[c]}</text>`;
      at += 40 + words[c].length * 6.6;
      return s;
    });
  if (body.some((b) => b.includes('data-edge'))) legend.push(`<path d="M${at} ${H - 20}h14M${at} ${H - 24}v8M${at + 14} ${H - 24}v8" stroke="${EDGE}" stroke-width="1.4"/><text x="${at + 20}" y="${H - 16}" font-size="12" fill="${INK}">to the email's edge</text>`);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif">${body.join('')}${legend.join('')}</svg>`, width: W, height: H, real };
}

function panel(view: Drawn, items: Item[], between: { gap: Gap; a: Item; b: Item } | undefined, crop: Box, x0: number, k: number, layers: readonly Layer[], h: number, tall: number): string {
  const on = (l: Layer) => layers.includes(l);
  const X = (v: number) => x0 + (v - crop.l) * k;
  const Y = (v: number) => TOP + (v - crop.t) * k;
  const w = width(crop) * k;
  const out: string[] = [];
  const clip = `c${Math.round(x0)}`;
  const see = on('real');
  out.push(`<text x="${x0}" y="26" font-size="17" font-weight="700" fill="${INK}">${esc(view.label)}</text>`);
  out.push(`<text x="${x0}" y="45" font-size="12" fill="#667085">${view.width} wide${Math.abs(view.scale - 1) > 0.005 ? ` · shown at ${Math.round(view.scale * 100)}%` : ''} · drawn ×${f(k)}</text>`);
  out.push(`<clipPath id="${clip}"><rect x="${x0}" y="${TOP}" width="${w}" height="${h}"/></clipPath><g clip-path="url(#${clip})">`);
  if (!see) out.push(`<rect x="${x0}" y="${TOP}" width="${w}" height="${h}" fill="${paint(view.page.color, '#FFFFFF')}"/>`);

  // Boxes around the part that were not asked for still colour what is behind it.
  const behind = view.items.filter((i) => i.kind === 'box' && !items.includes(i) && items.some((q) => i.el.contains(q.el)));
  const shape = (it: Item, quiet = false) => {
    const [bx, by, bw, bh] = [X(it.box.l), Y(it.box.t), width(it.box) * k, height(it.box) * k];
    const d = rounded(bx, by, bw, bh, it.corners.map((c) => c * k) as Corners);
    if (it.kind === 'text') {
      if (!see) {
        // Its lines as bars, in its own colour: a skeleton, not words to read.
        const rows = new Map<number, Box>();
        it.lines.forEach((l) => {
          const key = [...rows.keys()].find((y) => Math.abs(y - l.t) < Math.max(4, height(l) * 0.6)) ?? l.t;
          const r = rows.get(key);
          rows.set(key, r ? { l: Math.min(r.l, l.l), t: Math.min(r.t, l.t), r: Math.max(r.r, l.r), b: Math.max(r.b, l.b) } : l);
        });
        rows.forEach((l) => out.push(`<rect x="${f(X(l.l))}" y="${f(Y(l.t + height(l) * 0.24))}" width="${f(width(l) * k)}" height="${f(height(l) * 0.52 * k)}" rx="2" fill="${paint(it.runs[0].color, INK)}" fill-opacity=".55"/>`));
      }
      out.push(`<rect x="${f(bx)}" y="${f(by)}" width="${f(bw)}" height="${f(bh)}" fill="none" stroke="#1D4ED8" stroke-width="1"/>`);
      return;
    }
    if (!see) {
      if (it.kind === 'image') out.push(`<path d="${d}" fill="#D0D5DD" fill-opacity=".8"/><path d="M${f(bx)} ${f(by)}L${f(bx + bw)} ${f(by + bh)}M${f(bx + bw)} ${f(by)}L${f(bx)} ${f(by + bh)}" stroke="#98A2B3" stroke-width="1"/>`);
      else if (it.fill.color !== 'none') out.push(`<path d="${d}" fill="${paint(it.fill.color, 'none')}"/>`);
      if (it.border) {
        const bwid = Math.max(...it.borderWidths) * k;
        const even = it.borderWidths.every((v) => v === it.borderWidths[0]);
        const c = paint(it.borderColor, INK);
        if (even) out.push(`<path d="${rounded(bx + bwid / 2, by + bwid / 2, bw - bwid, bh - bwid, it.corners.map((v) => Math.max(0, v * k - bwid / 2)) as Corners)}" fill="none" stroke="${c}" stroke-width="${f(bwid)}"/>`);
        else {
          const [t, r, b, l] = it.borderWidths.map((v) => v * k);
          if (t) out.push(`<rect x="${f(bx)}" y="${f(by)}" width="${f(bw)}" height="${f(t)}" fill="${c}"/>`);
          if (b) out.push(`<rect x="${f(bx)}" y="${f(by + bh - b)}" width="${f(bw)}" height="${f(b)}" fill="${c}"/>`);
          if (l) out.push(`<rect x="${f(bx)}" y="${f(by)}" width="${f(l)}" height="${f(bh)}" fill="${c}"/>`);
          if (r) out.push(`<rect x="${f(bx + bw - r)}" y="${f(by)}" width="${f(r)}" height="${f(bh)}" fill="${c}"/>`);
        }
      }
    }
    if (it.kind === 'button' && !see) it.lines.forEach((l) => out.push(`<rect x="${f(X(l.l))}" y="${f(Y(l.t + height(l) * 0.24))}" width="${f(width(l) * k)}" height="${f(height(l) * 0.52 * k)}" rx="2" fill="${paint(it.runs[0].color, INK)}" fill-opacity=".75"/>`));
    if (!quiet) out.push(`<path d="${d}" fill="none" stroke="#1D4ED8" stroke-width="1" ${it.kind === 'box' ? 'stroke-dasharray="5 3"' : ''}/>`);
  };
  behind.forEach((i) => shape(i, true));
  items.forEach((i) => shape(i));

  if (on('structure')) {
    view.doc.body.querySelectorAll('table,td,th,div').forEach((e) => {
      const b = view.reader.rect(e);
      if (b.b < crop.t || b.t > crop.b || width(b) < 2 || height(b) < 2) return;
      out.push(`<rect x="${f(X(b.l))}" y="${f(Y(b.t))}" width="${f(width(b) * k)}" height="${f(height(b) * k)}" fill="none" stroke="#C026D3" stroke-opacity=".45" stroke-dasharray="${e.tagName === 'TABLE' ? '8 4' : '2 3'}"/>`);
    });
  }
  out.push('</g>');

  /* The space between, coloured by its cause. */
  const right = x0 + w;
  const chips: string[] = [];
  const near = neighbours(view.items);
  const inside = new Set(items);
  const gaps: { gap: Gap; a: Item; b: Item }[] = between ? [between] : [];
  if (!between && on('spacing')) {
    for (const it of items) {
      const { below, right } = near.get(it) ?? {};
      for (const o of [below, right]) {
        const g = o && inside.has(o) && gapBetween(view.reader, it, o, view.items);
        if (g && g.px >= 0.5 && !ragged(g)) gaps.push({ gap: g, a: it, b: o });
      }
    }
  }
  /** Where a thing's number goes: beside it, or in the corner of a box. */
  const badge = (it: Item) => {
    const w = `${it.n}`.length * 7 + 8;
    return { x: it.kind === 'box' ? X(it.box.l) : Math.max(x0, X(it.box.l) - w), y: Math.max(TOP, Y(it.box.t)), w, h: 15 };
  };
  const taken: { x: number; y: number; w: number; h: number }[] = items.map(badge);
  for (const { gap, a, b } of gaps) {
    const down = gap.axis === 'y';
    const [lo, hi] = down ? [Math.max(a.box.l, b.box.l), Math.min(a.box.r, b.box.r)] : [Math.max(a.box.t, b.box.t), Math.min(a.box.b, b.box.b)];
    const [s, e] = hi > lo ? [lo, hi] : down ? [Math.min(a.box.l, b.box.l), Math.max(a.box.r, b.box.r)] : [Math.min(a.box.t, b.box.t), Math.max(a.box.b, b.box.b)];
    for (const p of gap.parts) {
      const [px, py, pw, ph] = down ? [X(s), Y(p.from), (e - s) * k, (p.to - p.from) * k] : [X(p.from), Y(s), (p.to - p.from) * k, (e - s) * k];
      out.push(`<rect data-c="${p.kind}" x="${f(px)}" y="${f(py)}" width="${f(pw)}" height="${f(ph)}" fill="${CAUSE[p.kind]}" fill-opacity=".22" stroke="${CAUSE[p.kind]}" stroke-width=".6"/>`);
      // Alone in the picture: each piece says what it is.
      if (between && down && ph >= 11) out.push(`<text x="${f(px + 6)}" y="${f(py + ph / 2 + 4)}" font-size="${Math.min(13, ph - 1)}" font-weight="700" fill="${CAUSE[p.kind]}">${esc(`${p.px} ${p.what}`)}</text>`);
    }
    const label = String(gap.px);
    const cw = label.length * 7.4 + 8;
    const mid = (s + e) / 2;
    const at = down ? { x: between ? Math.min(X(e), right) - cw - 8 : X(mid) - cw / 2, y: Y((gap.from + gap.to) / 2) - 8 } : { x: X((gap.from + gap.to) / 2) - cw / 2, y: Y(mid) - 8 };
    for (let tries = 0; tries < 6 && taken.some((t) => at.x < t.x + t.w && at.x + cw > t.x && at.y < t.y + t.h && at.y + 16 > t.y); tries++) down ? (at.x += cw + 3) : (at.y += 17);
    taken.push({ ...at, w: cw, h: 16 });
    const line = down ? `M${f(at.x + cw / 2)} ${f(Y(gap.from))}V${f(Y(gap.to))}` : `M${f(X(gap.from))} ${f(at.y + 8)}H${f(X(gap.to))}`;
    chips.push(`<path d="${line}" stroke="${INK}" stroke-width="1.4"/><rect x="${f(at.x)}" y="${f(at.y)}" width="${f(cw)}" height="16" rx="3" fill="${INK}"/><text x="${f(at.x + cw / 2)}" y="${f(at.y + 12)}" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">${label}</text>`);
  }
  out.push(...chips);

  /* How far each is from the email's two sides; only what `edgeRuns` has drawn. */
  if (!between && on('edges')) {
    const body = bodyOf(view.reader, view.items);
    for (const side of [body.l, body.r]) out.push(`<path d="M${f(X(side))} ${TOP}v${f(h)}" stroke="${EDGE}" stroke-width="1.2" stroke-dasharray="6 3"/>`);
    for (const { it, edges: e, show } of edgeRuns(view.reader, items, view.items)) {
      for (const [px, from, to, drawn, left] of [[e.left, body.l, e.l, show.left, true], [e.right, e.r, body.r, show.right, false]] as const) {
        if (!drawn) continue;
        const cw = String(px).length * 7.4 + 8;
        // No room for it: outwards, off the thing.
        const narrow = (to - from) * k < cw;
        const at = { x: narrow ? (left ? X(to) - cw : X(from)) : X((from + to) / 2) - cw / 2, y: Math.min(Y(it.box.t) + 18, Math.max(Y(it.box.t), Y((it.box.t + it.box.b) / 2) - 8)) };
        for (let tries = 0; tries < 6 && taken.some((t) => at.x < t.x + t.w && at.x + cw > t.x && at.y < t.y + t.h && at.y + 16 > t.y); tries++) at.y += 17;
        taken.push({ ...at, w: cw, h: 16 });
        const y = f(at.y + 8);
        out.push(`<path d="M${f(X(from))} ${y}H${f(X(to))}M${f(X(from))} ${f(at.y + 4)}v8M${f(X(to))} ${f(at.y + 4)}v8" stroke="${EDGE}" stroke-width="1.4"/><rect data-edge="1" x="${f(at.x)}" y="${f(at.y)}" width="${f(cw)}" height="16" rx="3" fill="${EDGE}"/><text x="${f(at.x + cw / 2)}" y="${f(at.y + 12)}" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">${px}</text>`);
      }
    }
  }

  /* Numbers on the things, and their facts beside the drawing. */
  let free = TOP;
  const step = Math.min(30, Math.max(26, tall / Math.max(1, items.length)));
  [...items]
    .sort((a, b) => a.box.t - b.box.t || a.n - b.n)
    .forEach((it, i, all) => {
      const y = Math.min(Math.max(Y(it.box.t) + 4, free), TOP + tall - (all.length - i) * step);
      free = y + step;
      const n = `${it.n}`;
      const { x: bx, y: by, w: bw } = badge(it);
      out.push(`<rect x="${f(bx)}" y="${f(by)}" width="${bw}" height="15" fill="#1D4ED8"/><text x="${f(bx + bw / 2)}" y="${f(by + 11.5)}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">${n}</text>`);
      const tx = right + 22;
      out.push(`<path d="M${f(Math.min(right, X(it.box.r)))} ${f(Math.min(TOP + h, by + 8))}L${f(right + 6)} ${f(Math.min(TOP + h, by + 8))}L${f(tx - 4)} ${f(y + 6)}" stroke="#98A2B3" stroke-width=".7" fill="none"/>`);
      const top = [`${n} ${it.kind}`, on('sizes') && `${round(width(it.box))}×${round(height(it.box))}`, it.kind !== 'text' && it.kind !== 'line' && on('corners') && `r ${cornersText(it.corners)}${it.hiddenCorners ? ' (set, hidden)' : ''}`].filter(Boolean).join('  ');
      out.push(`<text x="${f(tx)}" y="${f(y + 10)}" font-size="12" font-weight="700" fill="${INK}">${esc(top)}</text>`);
      let cx = tx;
      const sw = (c: string) => {
        out.push(`<rect x="${f(cx)}" y="${f(y + 13.5)}" width="9" height="9" fill="${paint(c, '#fff')}" stroke="#98A2B3" stroke-width=".7"/>`);
        out.push(`<text x="${f(cx + 12)}" y="${f(y + 22)}" font-size="11" fill="${INK}">${esc(c)}</text>`);
        cx += 18 + c.length * 6.6;
      };
      if (on('colours')) {
        if (it.kind !== 'text' && it.kind !== 'image') sw(it.kind === 'line' && it.fill.color === 'none' ? it.borderColor : it.fill.color);
        if (it.runs[0]) sw(it.runs[0].color);
      }
      if (on('fonts') && it.runs[0]) out.push(`<text x="${f(cx)}" y="${f(y + 22)}" font-size="11" fill="#475467">${esc(cx > tx + 90 ? `${it.runs[0].size}/${it.runs[0].line ?? 'auto'}` : fontText(it.runs[0]).slice(0, 26))}</text>`);
    });
  return out.join('');
}

function paint(c: string, none: string): string {
  if (c === 'none') return none;
  const [h, a] = c.split(' ');
  if (!a) return h;
  const { r, g, b } = parseColor(`rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')})`);
  return `rgba(${r},${g},${b},${parseInt(a, 10) / 100})`;
}
