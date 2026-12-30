/**
 * What the Cute pack is drawn with: chunky shapes with round ends on a 64 grid,
 * parts that move, and motion written as a line of moments. The way of drawing
 * and of writing motion is cute-icon's (github.com/nilbuild/cute-icon, MIT,
 * © 2026 Kamran Ahmed), without its ids, so an icon can be copied around a page.
 *
 *   `A('lid', 32, 16, …)` is a part that turns and grows around 32 16, `H` one
 *   that shows only while the icon plays, `'lid@.1'` the same motion a tenth of
 *   a second later. `'0|20 r-30 ~o|60 r4|100'` are moments from 0 to 100:
 *   x y move, r turn, s size, w h width and height, o see-through, d how much
 *   of a line (`DL`) is still to be drawn; `~` how it goes on from there.
 */
import { ICON_HUES, type IconHue, toneOf } from '../colors';

export const n = (v: number) => Math.round(v * 100) / 100;

type Named = `${IconHue}D` | IconHue | 'paper' | 'ink' | 'mist';
/** The colours: `k.blue`, its darker partner `k.blueD`, what is drawn on them, and the pale one behind. */
export const k = Object.fromEntries([
  ...ICON_HUES.flatMap((h) => [
    [h, toneOf('cute', h)],
    [`${h}D`, toneOf('cute', `${h}-deep`)],
  ]),
  ...['paper', 'ink', 'mist'].map((t) => [t, toneOf('cute', t)]),
]) as Record<Named, string>;

export const C = (x: number, y: number, r: number, f: string) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${f}"/>`;
export const E = (x: number, y: number, rx: number, ry: number, f: string) => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${f}"/>`;
export const R = (x: number, y: number, w: number, h: number, r: number, f: string) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" fill="${f}"/>`;
export const P = (d: string, f: string) => `<path d="${d}" fill="${f}"/>`;
export const L = (d: string, s: string, w = 7, more = '') => `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
/** A line that can draw itself. */
export const DL = (d: string, s: string, w = 7) => L(d, s, w, ' pathLength="100" stroke-dasharray="100 200"');
/** An outline in dashes; `d32` moves them on by two. */
export const dashes = (d: string, s: string, w = 6) => L(d, s, w, ' stroke-dasharray="8 8" pathLength="160"');
export const bar = (x: number, y: number, w: number, s: string, thick = 7) => L(`M${n(x)} ${n(y)}h${n(w)}`, s, thick);
export const ring = (x: number, y: number, r: number, s: string, w = 7) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${s}" stroke-width="${w}"/>`;
export const T = (t: string, ...s: string[]) => `<g transform="${t}">${s.join('')}</g>`;
export const O = (o: number, ...s: string[]) => `<g opacity="${o}">${s.join('')}</g>`;

/** A polygon with round corners: `x,y`, or `x,y,corner` for one of its own. */
export function poly(points: string, r = 4): string {
  const p = points.split(' ').map((s) => s.split(',').map(Number));
  return `${p
    .map(([x, y, own], i) => {
      const [ax, ay] = p[(i - 1 + p.length) % p.length];
      const [bx, by] = p[(i + 1) % p.length];
      const [la, lb] = [Math.hypot(ax - x, ay - y), Math.hypot(bx - x, by - y)];
      const q = Math.min(own ?? r, la / 2, lb / 2);
      return `${i ? 'L' : 'M'}${n(x + ((ax - x) / la) * q)} ${n(y + ((ay - y) / la) * q)}Q${x} ${y} ${n(x + ((bx - x) / lb) * q)} ${n(y + ((by - y) / lb) * q)}`;
    })
    .join('')}Z`;
}
const spoke = (x: number, y: number, r: number, deg: number) => `${n(x + Math.cos((deg * Math.PI) / 180) * r)},${n(y + Math.sin((deg * Math.PI) / 180) * r)}`;
export const star = (x: number, y: number, outer: number, inner: number, points = 5, r = 5) =>
  poly(Array.from({ length: points * 2 }, (_, i) => spoke(x, y, i % 2 ? inner : outer, -90 + (i * 180) / points)).join(' '), r);
export const gear = (x: number, y: number, outer: number, inner: number, teeth = 8, r = 4) =>
  poly(Array.from({ length: teeth }, (_, i) => [-0.36, -0.2, 0.2, 0.36].map((off, j) => spoke(x, y, j % 3 ? outer : inner, -90 + ((i + off) * 360) / teeth)).join(' ')).join(' '), r);
/** Things around a middle. */
export const around = (count: number, draw: (turn: number, i: number) => string) => Array.from({ length: count }, (_, i) => draw((i * 360) / count, i)).join('');
export const spark = (x: number, y: number, s: number, f: string) => T(`translate(${x} ${y}) scale(${s})`, P('M0-7C.8-2 2-.8 7 0 2 .8.8 2 0 7-.8 2-2 .8-7 0-2-.8-.8-2 0-7z', f));

/** A part that moves. Its name is swapped for its motion in `icon` below. */
const part = (kind: string, x: number, y: number, more: string, inner: string[]) => {
  const [name, wait = '0'] = kind.split('@');
  return `<g class="ck" style="transform-origin:${n(x)}px ${n(y)}px;--ck:${name}@${wait}"${more}>${inner.join('')}</g>`;
};
export const A = (kind: string, x: number, y: number, ...inner: string[]) => part(kind, x, y, '', inner);
export const H = (kind: string, x: number, y: number, ...inner: string[]) => part(kind, x, y, ' opacity="0"', inner);

const onFace = (markup: string) => markup.replace('<path', '<path class="ck-face"');
/** Two eyes that blink, a smile and pink cheeks. */
export function face(x: number, y: number, { gap = 8, s = 1, ink = k.ink, cheeks = true } = {}): string {
  const eye = (ex: number) => E(ex, y, 3.1 * s, 3.9 * s, ink);
  const cheek = (cx: number) => `M${n(cx)} ${n(y + 5.4 * s)}h.1`;
  return (
    (cheeks ? onFace(L(cheek(x - gap - 5 * s) + cheek(x + gap + 5 * s), k.pinkD, 4.6 * s, ' stroke-opacity=".6"')) : '') +
    A('blink', x, y, eye(x - gap), eye(x + gap)).replace('class="ck"', 'class="ck ck-face"') +
    onFace(L(`M${n(x - 3.2 * s)} ${n(y + 4.6 * s)}q${n(3.2 * s)} ${n(3.6 * s)} ${n(6.4 * s)} 0`, ink, 2.6 * s))
  );
}
/** The same drawing without its face: where something else is drawn on it. */
export const faceless = (markup: string) => markup.replace(/<g class="ck ck-face".*?<\/g>|<path class="ck-face"[^>]*>/g, '');

const REST = { x: 0, y: 0, r: 0, s: 1, w: 1, h: 1, o: 1, d: 0 };
type Key = keyof typeof REST;
const EASE: Record<string, string> = { o: 'cubic-bezier(.2,.7,.3,1)', i: 'cubic-bezier(.6,0,.9,.4)', l: 'linear', s: 'step-end' };

/** A line of moments as `@keyframes`. */
export function keyframes(id: string, moments: string, hidden: boolean): string {
  const used = new Set<Key>(hidden ? ['o'] : []);
  const frames = moments.split('|').map((m) => {
    const [at, ...props] = m.trim().split(/\s+/);
    const now = { ...REST, o: hidden ? 0 : 1 };
    let ease = '';
    for (const p of props) {
      if (p[0] === '~') {
        ease = EASE[p.slice(1)];
        continue;
      }
      const v = Number(p.slice(1));
      if (!(p[0] in REST) || Number.isNaN(v)) throw new Error(`${id}: ${p}`);
      now[p[0] as Key] = v;
      used.add(p[0] as Key);
    }
    return { at: Number(at), now, ease };
  });
  if (frames[0].at !== 0 || frames.at(-1)!.at !== 100 || frames.some((f, i) => i > 0 && !(f.at > frames[i - 1].at))) throw new Error(`${id}: moments from 0 to 100, in order`);
  const has = (...keys: Key[]) => keys.some((key) => used.has(key));
  const css = frames.map(({ at, now, ease }) => {
    const turn = [has('x', 'y') && `translate(${now.x}px,${now.y}px)`, has('r') && `rotate(${now.r}deg)`, has('s', 'w', 'h') && `scale(${n(now.s * now.w)},${n(now.s * now.h)})`].filter(Boolean);
    return `${at}%{${[turn.length && `transform:${turn.join(' ')}`, has('o') && `opacity:${now.o}`, has('d') && `stroke-dashoffset:${now.d}`, ease && `animation-timing-function:${ease}`].filter(Boolean).join(';')}}`;
  });
  return `@keyframes ${id}{${css.join('')}}`;
}

/** Seconds, what each part does, and the drawing (later parts lie on top). */
export type Scene = readonly [seconds: number, motion: Record<string, string>, ...drawing: string[]];
export interface CuteIcon {
  readonly body: string;
  readonly css: readonly string[];
}
const BLINK = '0|38|46 h.1|54|72|80 h.1|88|100';

/** A scene as markup on the app's 24 grid, and the keyframes it plays. */
export function icon(name: string, [seconds, motion, ...drawing]: Scene, mover = false): CuteIcon {
  const css = new Map<string, string>();
  const all: Record<string, string> = { blink: BLINK, ...motion };
  let first = mover;
  const body = drawing.join('').replace(/class="(ck[^"]*)" style="([^"]*);--ck:([\w-]+)@([\d.]+)"( opacity="0")?/g, (_, cls: string, style: string, part: string, wait: string, hidden = '') => {
    if (!all[part]) throw new Error(`${name}: ${part} has no motion`);
    const id = `ck-${name}-${part}`;
    if (!css.has(id)) css.set(id, keyframes(id, all[part], !!hidden));
    const m = first ? 'mj-m ' : '';
    first = false;
    // The first moments wait: a pointer that only passes over plays nothing.
    return `class="${m}${cls}" style="${style};--ck:${id} ${seconds}s ease-in-out ${n(Number(wait) + 0.05)}s"${hidden}`;
  });
  for (const part of Object.keys(motion)) if (!css.has(`ck-${name}-${part}`)) throw new Error(`${name}: nothing is called ${part}`);
  return { body: `<g transform="scale(.375)">${body}</g>`, css: [...css.values()] };
}
