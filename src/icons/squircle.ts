/**
 * Squircle: tools, places, files and blocks are app icons, a white glyph on a
 * coloured tile, as in an iPhone's settings. What only steers (chevrons,
 * arrows, a cross, alignment, spacing, letters) has no tile: a plain grey
 * line, with one colour where it says something.
 */
import { type IconHue, toneOf } from './colors';
import type { UiIconName } from './names';
import { box, cross, disc, moving } from './draw';
import { type Ink, type Pen, drawScenes } from './scenes';
import { SOLID } from './solid';

const n = (v: number) => Math.round(v * 100) / 100;
const PAPER = toneOf('squircle', 'paper');

/** The icons with a tile, and its colour. */
export const TILES: Partial<Record<UiIconName, IconHue>> = {
  // Say something
  alert: 'orange',
  info: 'blue',
  // Screens
  mobile: 'teal',
  tablet: 'teal',
  desktop: 'teal',
  base: 'blue',
  eye: 'teal',
  ruler: 'amber',
  // Do something
  code: 'indigo',
  import: 'green',
  export: 'blue',
  upload: 'blue',
  history: 'indigo',
  clock: 'indigo',
  search: 'slate',
  trash: 'red',
  copy: 'blue',
  duplicate: 'green',
  cut: 'red',
  paste: 'orange',
  external: 'blue',
  send: 'green',
  pin: 'orange',
  star: 'amber',
  lock: 'amber',
  link: 'blue',
  unlink: 'red',
  inspect: 'blue',
  target: 'red',
  // Panels and places
  style: 'pink',
  settings: 'slate',
  layers: 'indigo',
  blocks: 'blue',
  grid: 'teal',
  layout: 'indigo',
  devtools: 'slate',
  viewPictures: 'pink',
  viewShelf: 'orange',
  card: 'blue',
  sun: 'amber',
  moon: 'indigo',
  palette: 'purple',
  look: 'indigo',
  review: 'orange',
  shapes: 'pink',
  studio: 'indigo',
  guide: 'green',
  release: 'pink',
  keyboard: 'slate',
  // Files and versions
  folder: 'amber',
  mail: 'blue',
  inbox: 'teal',
  zip: 'amber',
  vscode: 'blue',
  branch: 'orange',
  merge: 'purple',
  commit: 'orange',
  compare: 'green',
  component: 'purple',
  instance: 'purple',
  logic: 'orange',
  loop: 'teal',
  data: 'indigo',
  preset: 'purple',
  // What an email is made of
  tSection: 'blue',
  tColumn: 'indigo',
  tGroup: 'teal',
  tWrapper: 'purple',
  tBody: 'blue',
  tHero: 'orange',
  tText: 'blue',
  tImage: 'pink',
  tButton: 'green',
  tDivider: 'slate',
  tSpacer: 'orange',
  tSocial: 'pink',
  tTable: 'green',
  tRaw: 'indigo',
  tQuote: 'orange',
  tPlay: 'red',
  tNav: 'teal',
  tAccordion: 'purple',
  tCarousel: 'pink',
  tHead: 'blue',
  highlight: 'pink',
};

const f = (...d: string[]) => `<path d="${d.join('')}"/>`;
const l = (d: string, w = 3.2) => `<path fill="none" stroke="currentColor" stroke-width="${w}" d="${d}"/>`;
const bars = (...at: [x: number, y: number, w: number][]) => f(...at.map(([x, y, w]) => box(x, y - 1.5, w, 3, 1.5)));

/** The sheet behind another, as far as it shows. */
const BEHIND = 'M4.5 1.5h9a3 3 0 0 1 3 3v1H9.5a4 4 0 0 0-4 4v7h-1a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3z';

/** Glyphs with less in them than the Solid pack's: on a tile they have ten pixels. */
const GLYPHS: Partial<Record<UiIconName, string>> = {
  alert: f(box(10, 2.5, 4, 12.5, 2), disc(12, 19.5, 2.4)),
  info: f(box(10, 9, 4, 12.5, 2), disc(12, 4.5, 2.4)),
  ruler: l('M4 2.5v11M9.3 2.5v7M14.7 2.5v11M20 2.5v7', 2.8) + l('M3 20h18', 3),
  code: l('M7.5 5.5 1.5 12l6 6.5M16.5 5.5l6 6.5-6 6.5', 3),
  clock: l(disc(12, 12, 9), 2.8) + l('M12 7v5.5l3.5 2', 2.8),
  style: l('M2.5 6.5h19M2.5 17.5h19', 2.8) + f(disc(15.5, 6.5, 4), disc(8.5, 17.5, 4)),
  studio: l('M8 6 2 12l6 6M16 6l6 6-6 6', 3) + l('M13.5 4.5l-3 15', 2.6),
  devtools: l('m3 5 6.5 6.5L3 18M12.5 19h9', 3.2),
  guide: l('m3.5 12.5 5.5 5.5L20.5 6', 3.8),
  keyboard: f(...[5, 11].flatMap((y) => [2, 8.5, 15].map((x) => box(x, y - 1.5, 4.5, 3.6, 1))), box(5, 17, 14, 3.4, 1.7)),
  look: f(box(1.5, 3, 21, 5, 1.8), box(1.5, 10.5, 9, 11, 1.8), box(13, 10.5, 9.5, 11, 1.8)),
  review: `<path fill-rule="evenodd" d="M5.500 2.500h13a4 4 0 0 1 4 4v7.500a4 4 0 0 1-4 4h-.5v4l-5-4H5.500a4 4 0 0 1-4-4V6.500a4 4 0 0 1 4-4z${disc(8.6, 10.2, 1.9)}${disc(15.4, 10.2, 1.9)}"/>`,
  layout: f(box(1.5, 2.5, 7.5, 19, 2), box(11.5, 2.5, 11, 8, 2), box(11.5, 13.5, 11, 8, 2)),
  zip: l('M12 2.5v12.5M5.5 9.5l6.5 6.5 6.5-6.5', 3.2) + l('M4 21h16', 3.2),
  compare: f(box(2, 3, 8.5, 18, 2.2)) + l('M15 4.4h4.6a1.5 1.5 0 0 1 1.5 1.5v12.2a1.5 1.5 0 0 1-1.5 1.5H15', 2.6),
  history: l('M3.5 13a8.7 8.7 0 1 0 2.7-7.2L3.4 8.5', 2.8) + l('M3 3v5.7h5.7M12 7.5V12.5l3.5 2', 2.8),
  import: moving(l('M12 2.5v12M6.5 9.5l5.5 5.5 5.5-5.5', 3.2)) + l('M3.5 21h17', 3.2),
  export: moving(l('M12 15.5v-12M6.5 8.5 12 3l5.5 5.5', 3.2)) + l('M3.5 21h17', 3.2),
  copy: f(BEHIND) + moving(f(box(8, 8, 14.5, 14.5, 3))),
  duplicate: f(BEHIND) + moving(`<path fill-rule="evenodd" d="${box(8, 8, 14.5, 14.5, 3)}${cross(15.25, 15.25, 4.7, 2.6)}"/>`),
  external: l('M10 5H6.5A3 3 0 0 0 3.5 8v9.5a3 3 0 0 0 3 3H16a3 3 0 0 0 3-3V14M14.5 3H21v6.5M20.5 3.5 11.5 12.5', 2.9),
  target: l(disc(12, 12, 9), 2.8) + f(disc(12, 12, 4)),
  card: f(disc(6.5, 12, 5)) + bars([14, 8.5, 9], [14, 15.5, 6]),
  data: `<ellipse cx="12" cy="4.8" rx="9.5" ry="3.5"/>` + f('M2.5 8.5c1.8 1.7 5.3 2.7 9.5 2.7s7.7-1 9.5-2.7V12.2c0 1.9-4.2 3.5-9.5 3.5s-9.5-1.6-9.5-3.5z', 'M2.5 15.8c1.8 1.7 5.3 2.7 9.5 2.7s7.7-1 9.5-2.7V19c0 1.9-4.2 3.5-9.5 3.5S2.5 20.9 2.5 19z'),
  tSection: f(box(7, 7, 10, 10, 1.8)) + l('M3 1.5v21M21 1.5v21M1.5 3h21M1.5 21h21', 2),
  tColumn: f(box(2.5, 2.5, 8.2, 19, 2.2), box(13.3, 2.5, 8.2, 19, 2.2)),
  tGroup: f(box(1.5, 5.5, 9.5, 13, 2.2), box(13, 5.5, 9.5, 13, 2.2)),
  tWrapper: l(box(2.5, 3.5, 19, 17, 3), 2.6) + f(box(7.5, 8.5, 9, 7, 1.4)),
  tBody: bars([3, 4.5, 18], [3, 12, 18], [3, 19.5, 11]),
  tHero: bars([2, 8, 20], [6, 16, 12]),
  tImage: f(disc(7, 6.5, 3.2), 'M1.5 19.5 8 11.8a1.5 1.5 0 0 1 2.3 0l3.2 3.7 2-2.2a1.5 1.5 0 0 1 2.2 0l4.8 5.5a1.5 1.5 0 0 1-1.2 2.5H2.5a1.2 1.2 0 0 1-1-1.8z'),
  tButton: `<path fill-rule="evenodd" d="${box(0.5, 5, 23, 14, 7)}${box(6, 10.6, 12, 2.8, 1.4)}"/>`,
  tDivider: bars([1.5, 12, 21]) + bars([6, 5, 12], [6, 19, 12]),
  tTable: f(box(1.5, 3, 21, 5, 1.6), box(1.5, 10, 6.5, 4.8, 1), box(10, 10, 12.5, 4.8, 1), box(1.5, 16.8, 6.5, 4.8, 1), box(10, 16.8, 12.5, 4.8, 1)),
  tPlay: f('M5.5 4a2 2 0 0 1 3-1.7l12.5 8a2 2 0 0 1 0 3.4l-12.5 8a2 2 0 0 1-3-1.7z'),
  tNav: bars([2, 5, 20], [2, 12, 20], [2, 19, 20]),
  tAccordion: f(box(1.5, 3, 21, 7.5, 2.4)) + l('M3 16h18M3 21h11', 2.6),
  tRaw: l('M7.5 5.5 1.5 12l6 6.5M16.5 5.5l6 6.5-6 6.5', 3.4),
};

/** The Solid pack's own, its lines a little heavier. */
const glyphOf = (name: UiIconName) => GLYPHS[name] ?? SOLID[name].replace(/stroke-width="2\.5"/g, 'stroke-width="3"');

/** 21 wide with corners of 4.8, and a glyph at three fifths on it. White is lost on amber: there it is ink. */
const tile = (hue: IconHue, name: UiIconName) =>
  `<rect class="mj-tile" fill="${toneOf('squircle', hue)}" x="1.5" y="1.5" width="21" height="21" rx="4.8"/>` +
  `<g transform="translate(4.92 4.92) scale(.59)" color="${hue === 'amber' ? toneOf('squircle', 'ink') : PAPER}" fill="currentColor">${glyphOf(name)}</g>`;

/** Without a tile: grey, but for what each hue stands for. */
const QUIET: Record<IconHue, string> = { slate: 'quiet', blue: 'tint', indigo: 'tint', teal: 'tint', green: 'go', red: 'hot', orange: 'warm', amber: 'warm', purple: 'bloom', pink: 'bloom' };
const tone = (c: Ink) => (c === 'text' ? 'currentColor' : toneOf('squircle', QUIET[c]));
const stroke = (c: Ink, d: string, w = 1) => `<path fill="none" stroke="${tone(c)}" stroke-width="${n(2.2 * w)}" d="${d}"/>`;
const fill = (c: IconHue, d: string) => `<path fill="${tone(c)}"${c === 'teal' ? ' fill-opacity=".55"' : ''} d="${d}"/>`;

const pen: Pen = {
  box: (c, x, y, w, h, r = 0) => fill(c, box(x - 0.6, y - 0.6, w + 1.2, h + 1.2, Math.min(r + 0.4, w / 2, h / 2))),
  disc: (c, x, y, r) => fill(c, disc(x, y, r + 0.6)),
  shape: fill,
  frame: (c, x, y, w, h, r) => stroke(c, box(x, y, w, h, r), 0.9),
  line: stroke,
  rail: stroke,
  quiet: stroke,
  mark: (_c, d, w = 1) => `<path fill="none" stroke="${PAPER}" stroke-width="${n(1.8 * w)}" d="${d}"/>`,
  dab: (_c, ...d) => `<path fill="${PAPER}" d="${d.join('')}"/>`,
  flat: (c, ...d) => `<path fill="${tone(c)}" d="${d.join('')}"/>`,
};

export const SQUIRCLE: Record<UiIconName, string> = {
  ...drawScenes(pen),
  // Steer, and nothing else: grey.
  ...Object.fromEntries(
    Object.entries(
      drawScenes({ ...pen, line: (_c, d, w) => stroke('slate', d, w), rail: (_c, d, w) => stroke('slate', d, w) }),
    ).filter(([name]) => /^(arrow|undo|redo|move|swap|width|scale|shrink|fullscreen|rotate)/.test(name)),
  ),
  ...Object.fromEntries((Object.entries(TILES) as [UiIconName, IconHue][]).map(([name, hue]) => [name, tile(hue, name)])),
} as Record<UiIconName, string>;
