/**
 * Colorful: filled shapes in several colours, as iOS draws its symbols. A kind
 * of thing keeps its colour in every icon: blue for documents and actions,
 * amber for folders, green for go, red for remove, teal for screens and
 * looking, indigo for code, purple for style, pink for pictures, slate for
 * what only carries the rest (axes, trays, chevrons). The colours: colors.ts.
 */
import { type IconColour, iconColour } from './colors';
import type { UiIconName } from './names';
import { box, cross, disc, moving, ribbon } from './draw';
import { BACK_SHEET, CORNERS, DOWN, GEAR, SHEET, TRAY, UP } from './solid';

/** Shapes filled with a colour. */
const f = (c: IconColour, ...d: string[]) => `<path fill="${iconColour(c)}" d="${d.join('')}"/>`;
/** The same, see-through: what lies behind, or comes second. */
const t = (c: IconColour, a: number, ...d: string[]) => `<path fill="${iconColour(c)}" fill-opacity="${a}" d="${d.join('')}"/>`;
/** Lines. */
const s = (c: IconColour | 'text', d: string, w = 2.2) => `<path fill="none" stroke="${c === 'text' ? 'currentColor' : iconColour(c)}" stroke-width="${w}" d="${d}"/>`;
/** One shape less the others. */
const cut = (c: IconColour, shape: string, ...holes: string[]) => `<path fill="${iconColour(c)}" fill-rule="evenodd" d="${shape}${holes.join('')}"/>`;
/** A pane: its outline over a tint of the same colour. */
const pane = (c: IconColour, x: number, y: number, w: number, h: number, r: number, line = 1.9) => t(c, 0.2, box(x, y, w, h, r)) + s(c, box(x, y, w, h, r), line);

const WINDOW = pane('slate', 2.9, 3.9, 18.2, 16.2, 3.4);
const FRAME = pane('slate', 3.3, 3.3, 17.4, 17.4, 3.2);
/** Bars of text, 2.4 high. */
const bars = (c: IconColour, ...at: [x: number, y: number, w: number][]) => f(c, ...at.map(([x, y, w]) => box(x, y - 1.2, w, 2.4, 1.2)));
/** An axis things stand against. */
const upright = (x: number) => f('slate', box(x - 1.2, 3, 2.4, 18, 1.2));
const level = (y: number) => f('slate', box(3, y - 1.2, 18, 2.4, 1.2));
const side = (d: string) => f('orange', d);
const FLAP = 'M2.5 6.7A2.7 2.7 0 0 1 5.1 4.5h13.8a2.7 2.7 0 0 1 2.6 2.2L12 12.6z';
const LETTER = 'M2.2 9l9.3 5.7a1 1 0 0 0 1 0L21.8 9v7.8a2.7 2.7 0 0 1-2.7 2.7H4.9a2.7 2.7 0 0 1-2.7-2.7z';
const TICK = '<path pathLength="1" fill="none" stroke="';

export const COLORFUL: Record<UiIconName, string> = {
  // State and small marks
  alert: f('orange', 'M10.2 3.6a2.1 2.1 0 0 1 3.6 0l8 13.7a2.1 2.1 0 0 1-1.8 3.2H4a2.1 2.1 0 0 1-1.8-3.2z') + f('ink', box(10.9, 8.6, 2.2, 5.6, 1.1), disc(12, 16.9, 1.3)),
  info: f('blue', disc(12, 12, 9.5)) + f('paper', box(10.8, 10.4, 2.4, 6.8, 1.2), disc(12, 7.5, 1.45)),
  check: `${TICK}${iconColour('green')}" stroke-width="3.2" d="M4.8 12.7l4.8 4.8L19.4 6.8"/>`,
  dot: f('blue', disc(12, 12, 6)),
  dots: f('slate', disc(5, 12, 2), disc(12, 12, 2), disc(19, 12, 2)),
  more: f('slate', disc(5, 12, 2), disc(12, 12, 2), disc(19, 12, 2)),
  moreVertical: f('slate', disc(12, 5, 2), disc(12, 12, 2), disc(12, 19, 2)),
  grip: f('slate', ...[6, 12, 18].flatMap((y) => [disc(8.8, y, 1.7), disc(15.2, y, 1.7)])),
  spinner: t('slate', 0.3, disc(12, 12, 10), 'M4.8 12a7.2 7.2 0 1 0 14.4 0a7.2 7.2 0 1 0-14.4 0z') + s('blue', 'M20.6 12A8.6 8.6 0 0 0 12 3.4', 2.8),
  noneMark: s('slate', disc(12, 12, 8.2), 2.3) + s('red', 'M6.8 17.2 17.2 6.8', 2.6),
  chevron: s('slate', 'm6.5 9.5 5.5 5.5 5.5-5.5', 2.5),
  chevronRight: s('slate', 'm9.5 6.5 5.5 5.5-5.5 5.5', 2.5),
  chevronUp: s('slate', 'm6.5 14.5 5.5-5.5 5.5 5.5', 2.5),

  // Screens
  mobile: s('slate', box(6.6, 2.4, 10.8, 19.2, 3.2), 2) + f('teal', box(9, 5, 6, 11, 1)) + f('slate', box(10.2, 17.5, 3.6, 1.6, 0.8)),
  tablet: s('slate', box(3.9, 2.9, 16.2, 18.2, 3.2), 2) + f('teal', box(6.5, 5.5, 11, 10.7, 1.1)) + f('slate', box(10, 17.5, 4, 1.6, 0.8)),
  desktop: s('slate', box(2.5, 3.5, 19, 13.4, 3), 2) + f('teal', box(5.2, 6.2, 13.6, 8, 1.1)) + f('slate', box(7.2, 18.9, 9.6, 2.5, 1.25)),
  base: f('blue', box(2, 14.4, 20, 6.8, 2.2)) + f('teal', box(5.5, 9.4, 13, 2.9, 1.4)) + f('green', box(8.5, 4.4, 7, 2.9, 1.4)),
  eye: f('teal', 'M12 4.7c6 0 9.6 4.9 10.5 6.4a1.8 1.8 0 0 1 0 1.8c-.9 1.5-4.5 6.4-10.5 6.4S2.4 14.4 1.5 12.9a1.8 1.8 0 0 1 0-1.8C2.4 9.6 6 4.7 12 4.7z') + f('paper', disc(12, 12, 4.7)) + f('indigo', disc(12, 12, 2.7)),
  fullscreen: f('green', 'M3.5 5.3a1.8 1.8 0 0 1 1.8-1.8H11L3.5 11z', 'M20.5 18.7a1.8 1.8 0 0 1-1.8 1.8H13l7.5-7.5z') + f('teal', 'M20.5 5.3a1.8 1.8 0 0 0-1.8-1.8H13l7.5 7.5z', 'M3.5 18.7a1.8 1.8 0 0 0 1.8 1.8H11L3.5 13z'),
  fullscreenExit: f('green', 'M11 9.2A1.8 1.8 0 0 1 9.2 11H3.5L11 3.5z', 'M13 14.8a1.8 1.8 0 0 1 1.8-1.8h5.7L13 20.5z') + f('teal', 'M13 9.2a1.8 1.8 0 0 0 1.8 1.8h5.7L13 3.5z', 'M11 14.8A1.8 1.8 0 0 0 9.2 13H3.5l7.5 7.5z'),
  width: s('slate', 'M6 12h12') + f('blue', 'M1.8 12 7.6 6.8v10.4z', 'M22.2 12 16.4 6.8v10.4z'),
  ruler: f('amber', box(2, 6.8, 20, 10.4, 2.4)) + f('ink', box(5.6, 6.8, 1.6, 4), box(9.3, 6.8, 1.6, 5.8), box(13, 6.8, 1.6, 4), box(16.7, 6.8, 1.6, 5.8)),

  // Actions
  code: s('indigo', 'M7.5 6.5 2.5 12l5 5.5M16.5 6.5l5 5.5-5 5.5', 2.5) + s('pink', 'M13.6 4.8l-3.2 14.4', 2.3),
  import: f('slate', TRAY) + moving(f('green', DOWN)),
  export: f('slate', TRAY) + moving(f('blue', UP)),
  upload: f('slate', box(3.5, 18.2, 17, 3, 1.5)) + moving(f('blue', 'M12 2.6 18.4 9.6h-4.3v5.2a1.3 1.3 0 0 1-1.3 1.3h-1.6a1.3 1.3 0 0 1-1.3-1.3V9.6H5.6z')),
  undo: f('blue', 'M10.3 3.2v11.6L3 9z') + s('blue', 'M9 9h5.2a5.2 5.2 0 0 1 0 10.4H11', 2.5),
  redo: f('blue', 'M13.7 3.2v11.6L21 9z') + s('blue', 'M15 9H9.8a5.2 5.2 0 0 0 0 10.4H13', 2.5),
  reset: f('orange', 'M3 3v7.2h7.2z') + s('orange', 'M6.3 6.8A7.9 7.9 0 1 1 4.1 13', 2.5),
  refresh: f('teal', 'M21 3.2v7.2h-7.2z') + s('teal', 'M17.8 7.4A7.7 7.7 0 0 0 4.7 9.5', 2.5) + f('blue', 'M3 20.8v-7.2h7.2z') + s('blue', 'M6.2 16.6a7.7 7.7 0 0 0 13.1-2.1', 2.5),
  history: f('indigo', 'M2.3 2.6v7.2h7.2z') + s('indigo', 'M5.8 6.3A8.4 8.4 0 1 1 3.6 13', 2.4) + s('orange', 'M12 7.4V12l3.3 2', 2.4),
  clock: f('indigo', disc(12, 12, 9.5)) + f('paper', ribbon([[12, 6.6], [12, 12.4], [15.6, 14.6]], 2.1)),
  search: t('teal', 0.24, disc(10.4, 10.4, 6.4)) + s('teal', disc(10.4, 10.4, 6.6), 2.6) + s('slate', 'm16.8 16.8 3.9 3.9', 3.4),
  close: s('red', 'M6.5 6.5l11 11M17.5 6.5l-11 11', 2.8),
  plus: f('green', cross(12, 12, 8.5, 3)),
  minus: f('orange', box(3.5, 10.5, 17, 3, 1.5)),
  trash: f('red', 'M5.4 8.6h13.2l-.9 10.9a2.2 2.2 0 0 1-2.2 2H8.5a2.2 2.2 0 0 1-2.2-2z') + f('paper', box(9, 11.3, 1.9, 7, 0.95), box(13.1, 11.3, 1.9, 7, 0.95)) + moving(f('red', 'M9.3 2.5h5.4a1.4 1.4 0 0 1 1.4 1.4v.6h3.7a1.2 1.2 0 0 1 0 2.5H4.2a1.2 1.2 0 0 1 0-2.5h3.7v-.6a1.4 1.4 0 0 1 1.4-1.4z')),
  copy: t('blue', 0.5, BACK_SHEET) + moving(f('blue', SHEET) + f('paper', box(11, 12, 7, 1.8, 0.9), box(11, 15.6, 4.6, 1.8, 0.9))),
  duplicate: t('green', 0.5, BACK_SHEET) + moving(f('green', SHEET) + f('paper', cross(14.5, 14.5, 3.9, 2))),
  cut: s('slate', 'M8.8 14.6 16.8 3.5M15.2 14.6 7.2 3.5', 2.4) + s('red', disc(6.3, 17.5, 2.8) + disc(17.7, 17.5, 2.8), 2.3),
  paste: f('orange', box(3.5, 3.6, 17, 18.6, 3)) + f('paper', box(6.4, 7.4, 11.2, 11.9, 1.3)) + bars('blue', [8.4, 11.6, 7.2], [8.4, 15.4, 4.4]) + moving(f('slate', box(8, 1.6, 8, 4.8, 1.7))),
  swap: f('blue', 'M15.3 3.3 21 8l-5.7 4.7V9.5H4.3a1.5 1.5 0 0 1 0-3h11z') + f('orange', 'M8.7 11.3 3 16l5.7 4.7v-3.2h11a1.5 1.5 0 0 0 0-3h-11z'),
  arrowUp: f('blue', 'M12 2.8 19.6 11h-5.5v8.7a1.5 1.5 0 0 1-1.5 1.5h-1.2a1.5 1.5 0 0 1-1.5-1.5V11H4.4z'),
  arrowLeft: f('blue', 'M2.8 12 11 4.4v5.5h8.7a1.5 1.5 0 0 1 1.5 1.5v1.2a1.5 1.5 0 0 1-1.5 1.5H11v5.5z'),
  arrowRight: f('blue', 'M21.2 12 13 4.4v5.5H4.3a1.5 1.5 0 0 0-1.5 1.5v1.2a1.5 1.5 0 0 0 1.5 1.5H13v5.5z'),
  move: f('slate', cross(12, 12, 7, 2.6)) + f('blue', 'M12 1.5 15.8 6H8.2z', 'M12 22.5 15.8 18H8.2z', 'M1.5 12 6 8.2v7.6z', 'M22.5 12 18 8.2v7.6z'),
  external: s('slate', 'M9.5 5.5h-3A2.5 2.5 0 0 0 4 8v9.5A2.5 2.5 0 0 0 6.5 20H16a2.5 2.5 0 0 0 2.5-2.5v-3', 2.3) + f('blue', 'M13.4 3H20a1 1 0 0 1 1 1v6.6l-2.5-2.5-6 6-2.6-2.6 6-6z'),
  shrink: f('orange', 'M11 14.8A1.8 1.8 0 0 0 9.2 13H3.5l2.6 2.6L2.3 19.4l2.3 2.3 3.8-3.8L11 20.5z') + f('blue', 'M13 9.2a1.8 1.8 0 0 0 1.8 1.8h5.7l-2.6-2.6 3.8-3.8-2.3-2.3-3.8 3.8L13 3.5z'),
  scale: s('slate', 'M7 17 17 7', 2.4) + f('blue', 'M20.5 3.5v8L12.5 3.5z', 'M3.5 20.5v-8l8 8z'),
  send: f('green', 'M20.7 2.2a.9.9 0 0 1 1.1 1.1L15.7 21a.9.9 0 0 1-1.6.1L10.2 13.8 2.9 9.9A.9.9 0 0 1 3 8.3z') + f('paper', ribbon([[10.9, 13.1], [16.6, 7.4]], 1.7)),
  pin: s('slate', 'M12 15v6.2', 2.4) + f('orange', 'M8.2 2.6h7.6a1.1 1.1 0 0 1 .2 2.2l-.4.1.6 4.2 2.5 2.6a1.7 1.7 0 0 1-1.2 2.9H6.5a1.7 1.7 0 0 1-1.2-2.9l2.5-2.6.6-4.2-.4-.1a1.1 1.1 0 0 1 .2-2.2z'),
  star: f('amber', 'M10.9 2.9a1.2 1.2 0 0 1 2.2 0l2.3 4.8 5.3.7a1.2 1.2 0 0 1 .7 2.1l-3.9 3.7 1 5.3a1.2 1.2 0 0 1-1.8 1.3L12 18.2l-4.7 2.6a1.2 1.2 0 0 1-1.8-1.3l1-5.3-3.9-3.7a1.2 1.2 0 0 1 .7-2.1l5.3-.7z'),
  lock: s('slate', 'M7.9 11V7.6a4.1 4.1 0 0 1 8.2 0V11', 2.5) + f('amber', box(4, 10, 16, 11.8, 3)) + f('ink', 'M12 13.3a1.8 1.8 0 0 1 1 3.3v1.5a1 1 0 0 1-2 0v-1.5a1.8 1.8 0 0 1 1-3.3z'),
  link: s('blue', 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1', 2.5) + s('teal', 'M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1', 2.5),
  unlink: s('blue', 'M14.8 15a4.5 4.5 0 0 0 1.6-1l3-3a4.5 4.5 0 0 0-6.4-6.4', 2.4) + s('teal', 'M9.2 9a4.5 4.5 0 0 0-1.6 1l-3 3a4.5 4.5 0 0 0 6.4 6.4', 2.4) + s('red', 'M4.5 4.5l15 15', 2.5),
  inspect: s('slate', 'M20 9.5V6.7A2.7 2.7 0 0 0 17.3 4H6.7A2.7 2.7 0 0 0 4 6.7v10.6A2.7 2.7 0 0 0 6.7 20h2.8', 2.3) + f('blue', 'M12.4 11.2a.9.9 0 0 0-1.2 1.2l3.4 9a.9.9 0 0 0 1.7 0l1.4-3.5a.6.6 0 0 1 .3-.3l3.4-1.4a.9.9 0 0 0 0-1.7z'),
  target: f('slate', box(10.9, 1, 2.2, 4, 1), box(10.9, 19, 2.2, 4, 1), box(1, 10.9, 4, 2.2, 1), box(19, 10.9, 4, 2.2, 1)) + s('red', disc(12, 12, 6.7), 2.4) + f('red', disc(12, 12, 2.9)),

  // Panels and places
  style: bars('slate', [3, 6, 18], [3, 12, 18], [3, 18, 18]) + f('pink', disc(15.5, 6, 3.1)) + f('amber', disc(8.5, 12, 3.1)) + f('teal', disc(15.5, 18, 3.1)),
  settings: cut('slate', GEAR, disc(12, 12, 4.4)) + f('blue', disc(12, 12, 2.7)),
  layers:
    f('teal', 'm4.7 15.9 7.3 4 7.3-4 2.5 1.4-9.3 5a1 1 0 0 1-1 0l-9.3-5z') +
    f('blue', 'm4.7 11.3 7.3 4 7.3-4 2.5 1.4a.6.6 0 0 1 0 1L12.5 18.8a1 1 0 0 1-1 0L2.2 13.7a.6.6 0 0 1 0-1z') +
    moving(f('indigo', 'M11.5 1.7a1 1 0 0 1 1 0l9.3 5.2a.6.6 0 0 1 0 1L12.5 13a1 1 0 0 1-1 0L2.2 7.9a.6.6 0 0 1 0-1z')),
  blocks: f('blue', box(2.8, 2.8, 8.2, 8.2, 2.5)) + f('pink', box(13, 2.8, 8.2, 8.2, 2.5)) + f('green', box(2.8, 13, 8.2, 8.2, 2.5)) + f('orange', box(13, 13, 8.2, 8.2, 2.5)),
  grid: f('blue', box(3.2, 3.2, 7.8, 7.8, 2), box(13, 13, 7.8, 7.8, 2)) + f('teal', box(13, 3.2, 7.8, 7.8, 2), box(3.2, 13, 7.8, 7.8, 2)),
  layout: f('indigo', box(2.5, 3.5, 6.5, 17, 2.2)) + f('teal', box(11, 3.5, 10.5, 7.5, 2.2)) + f('blue', box(11, 13, 10.5, 7.5, 2.2)),
  panelLeft: WINDOW + f('blue', box(5.4, 6.4, 5, 11.2, 1.3)),
  panelRight: WINDOW + f('blue', box(13.6, 6.4, 5, 11.2, 1.3)),
  panelTop: WINDOW + f('blue', box(5.4, 6.4, 13.2, 4.2, 1.3)),
  panelBottom: WINDOW + f('blue', box(5.4, 13.4, 13.2, 4.2, 1.3)),
  devtools: f('indigo', box(2, 3, 20, 18, 3.6)) + f('paper', ribbon([[6.6, 8.2], [10, 11.6], [6.6, 15]], 2.1), box(11.8, 14.2, 6, 2.1, 1)),
  viewCompact: f('blue', disc(4.4, 4.6, 1.7)) + f('pink', disc(4.4, 9.7, 1.7)) + f('green', disc(4.4, 14.8, 1.7)) + f('orange', disc(4.4, 19.9, 1.7)) + bars('slate', [8, 4.6, 13], [8, 9.7, 13], [8, 14.8, 13], [8, 19.9, 13]),
  viewPictures: f('pink', box(2.8, 2.8, 8.4, 11, 2.2)) + f('amber', box(12.8, 2.8, 8.4, 6.8, 2.2)) + f('teal', box(2.8, 15.4, 8.4, 5.8, 2.2)) + f('blue', box(12.8, 11.2, 8.4, 10, 2.2)),
  viewShelf: f('orange', box(2.5, 3.5, 11.5, 17, 2.6)) + f('teal', box(15.8, 3.5, 2.6, 17, 1.3)) + f('blue', box(19.8, 3.5, 2.6, 17, 1.3)),
  card: f('blue', box(2, 4, 20, 16, 3.4)) + f('paper', disc(7.9, 12, 2.9), box(12.8, 8.7, 6, 2.1, 1), box(12.8, 13.2, 4, 2.1, 1)),
  sun: f('amber', disc(12, 12, 5.1)) + s('orange', 'M12 2.3v1.9M12 19.8v1.9M2.3 12h1.9M19.8 12h1.9M5.1 5.1l1.4 1.4M17.5 17.5l1.4 1.4M5.1 18.9l1.4-1.4M17.5 6.5l1.4-1.4', 2.5),
  moon: f('indigo', 'M9.7 2.9a.8.8 0 0 1 .9 1.1 6.8 6.8 0 0 0 9.4 9.4.8.8 0 0 1 1.1.9A9.4 9.4 0 1 1 9.7 2.9z') + f('amber', 'M17.5 2.6l1.1 2.8 2.8 1.1-2.8 1.1-1.1 2.8-1.1-2.8-2.8-1.1 2.8-1.1z'),
  palette: f('purple', 'M12 2.3c5.5 0 9.9 3.7 9.9 8.2a5.6 5.6 0 0 1-5.6 5.6h-1.7a1 1 0 0 0-.8 1.6c.4.5.6 1.1.6 1.7a2.3 2.3 0 0 1-2.4 2.3 9.7 9.7 0 0 1 0-19.4z') + f('on-amber', disc(7, 11.7, 1.8)) + f('paper', disc(10, 7, 1.8)) + f('on-green', disc(15.4, 7.2, 1.8)),
  look: f('indigo', box(2, 3.5, 20, 17, 3.6)) + f('paper', box(4.5, 9, 6.6, 9, 1.2)) + f('on-amber', box(13, 9, 6.5, 3.6, 1)) + f('on-green', box(13, 14.4, 6.5, 3.6, 1)),
  review: f('blue', box(2.2, 2.5, 13.6, 18, 2.8)) + f('paper', box(5, 5.8, 7.6, 1.9, 0.9)) + f('amber', 'M12.6 9H19a2.6 2.6 0 0 1 2.6 2.6v3.6a2.6 2.6 0 0 1-2.6 2.6h-.4v3l-3.4-3h-2.6a2.6 2.6 0 0 1-2.6-2.6v-3.6A2.6 2.6 0 0 1 12.6 9z') + f('indigo', disc(14, 13.4, 1.2), disc(17.6, 13.4, 1.2)),
  shapes: f('green', 'M6.6 3.3a1.1 1.1 0 0 1 1.9 0l3.5 6a1.1 1.1 0 0 1-1 1.6H4.1a1.1 1.1 0 0 1-1-1.6z') + f('pink', disc(17.2, 6.7, 4.2)) + f('blue', box(3.2, 13.3, 8.4, 8.2, 2.3)) + f('orange', 'M16.4 13a1.1 1.1 0 0 1 1.6 0l3.5 3.5a1.1 1.1 0 0 1 0 1.6L18 21.6a1.1 1.1 0 0 1-1.6 0l-3.5-3.5a1.1 1.1 0 0 1 0-1.6z'),
  studio: f('indigo', box(1.8, 3.5, 20.4, 17, 3.6)) + f('paper', ribbon([[9.4, 10.6], [6.8, 13.4], [9.4, 16.2]], 2), ribbon([[14.6, 10.6], [17.2, 13.4], [14.6, 16.2]], 2)) + f('on-blue', box(4.6, 6, 14.8, 1.9, 0.9)),
  guide: f('green', 'M12.9 2.1a1.6 1.6 0 0 0-1.8 0C9.2 3.5 7.2 4.5 4.9 4.7A1.5 1.5 0 0 0 3.5 6.2v6.6c0 4.9 3.3 7.7 7.7 9.3a2 2 0 0 0 1.5 0c4.5-1.6 7.8-4.4 7.8-9.3V6.2a1.5 1.5 0 0 0-1.4-1.5c-2.3-.2-4.3-1.2-6.2-2.6z') + f('paper', ribbon([[8.2, 12], [11, 14.8], [15.9, 9.6]], 2.3)),
  release: f('pink', 'M12.7 2.5h7a1.8 1.8 0 0 1 1.8 1.8v7a2.6 2.6 0 0 1-.8 1.9l-7.5 7.5a2.7 2.7 0 0 1-3.8 0l-6.1-6.1a2.7 2.7 0 0 1 0-3.8l7.5-7.5a2.6 2.6 0 0 1 1.9-.8z') + f('paper', disc(16.4, 7.6, 2)),
  keyboard: f('slate', box(1.8, 5, 20.4, 14, 3.4)) + f('paper', ...[4.8, 8.8, 12.8, 16.8].map((x) => box(x, 8.2, 2.4, 2.4, 0.7)), box(7.2, 13.2, 9.6, 2.4, 1.1)),

  // Files and versions
  folder: f('orange', 'M2.5 6.5A2.7 2.7 0 0 1 5.2 3.8h3.7a2.7 2.7 0 0 1 1.8.7l1.2 1.1a1 1 0 0 0 .7.3h6.2a2.7 2.7 0 0 1 2.7 2.7V12h-19z') + f('amber', 'M2.5 9.3h19v8.2a2.7 2.7 0 0 1-2.7 2.7H5.2a2.7 2.7 0 0 1-2.7-2.7z'),
  mail: f('blue', LETTER) + f('teal', FLAP),
  inbox: t('teal', 0.28, 'M6.9 3.8h10.2a2.3 2.3 0 0 1 2.2 1.6l2.5 7v3H2.2v-3l2.5-7a2.3 2.3 0 0 1 2.2-1.6z') + s('teal', 'M3.3 13 5.7 6.1a1.5 1.5 0 0 1 1.4-1h9.8a1.5 1.5 0 0 1 1.4 1L20.7 13', 2.2) + f('blue', 'M2.2 12h6.9a1 1 0 0 1 .9.6l.8 1.8h2.4l.8-1.8a1 1 0 0 1 .9-.6h6.9v5.7a2.6 2.6 0 0 1-2.6 2.6H4.8a2.6 2.6 0 0 1-2.6-2.6z'),
  zip: f('orange', 'M6.3 3h11.4a1.5 1.5 0 0 1 1.3.8L20.9 7.6H3.1L5 3.8A1.5 1.5 0 0 1 6.3 3z') + f('amber', 'M3 8.7h18v9.6a2.7 2.7 0 0 1-2.7 2.7H5.7A2.7 2.7 0 0 1 3 18.3z') + f('ink', 'M12 18.8 7.9 14.5h2.9v-3.3h2.4v3.3h2.9z'),
  vscode: f('blue', 'M16.8 2.6a1 1 0 0 1 .8 0l3.7 1.7a1 1 0 0 1 .6.9v13.6a1 1 0 0 1-.6.9l-3.7 1.7a1 1 0 0 1-.6 0z') + f('teal', 'M15.6 3.6v4.9L11.3 12l4.3 3.5v4.9L6.3 12z', 'M5.4 10.9v2.2L3.6 15.4a.7.7 0 0 1-1 .1l-.8-.7a.7.7 0 0 1-.2-.5V9.7c0-.2.1-.4.2-.5l.8-.7a.7.7 0 0 1 1 .1z'),
  branch: s('slate', 'M6.3 6v12M17.7 8c0 5.5-6.5 4-10.8 9.5', 2.2) + f('blue', disc(6.3, 5, 3)) + f('green', disc(17.7, 7, 3)) + f('orange', disc(6.3, 19, 3)),
  merge: s('slate', 'M6.3 6v12M6.3 6c0 4.3 4.2 6 10.5 6', 2.2) + f('blue', disc(6.3, 5, 3)) + f('purple', disc(17.7, 12, 3)) + f('orange', disc(6.3, 19, 3)),
  commit: s('slate', 'M2.5 12h4.5M17 12h4.5', 2.4) + f('orange', disc(12, 12, 5)) + f('paper', disc(12, 12, 2)),
  compare: f('red', box(2.2, 3.5, 9, 17, 2.4)) + f('green', box(12.8, 3.5, 9, 17, 2.4)) + f('paper', box(4.3, 11, 4.8, 2, 1), box(14.9, 11, 4.8, 2, 1), box(16.3, 9.6, 2, 4.8, 1)),
  component: f('purple', 'M12 1.8 15.9 5.7 12 9.6 8.1 5.7z', 'M12 14.4l3.9 3.9-3.9 3.9-3.9-3.9z') + f('pink', 'M5.7 8.1 9.6 12l-3.9 3.9L1.8 12z', 'M18.3 8.1 22.2 12l-3.9 3.9-3.9-3.9z'),
  instance: f('purple', 'M10.9 3.2a1.6 1.6 0 0 1 2.2 0l7.7 7.7a1.6 1.6 0 0 1 0 2.2l-7.7 7.7a1.6 1.6 0 0 1-2.2 0l-7.7-7.7a1.6 1.6 0 0 1 0-2.2z'),
  logic: s('orange', 'M8.5 4H7.2A2.2 2.2 0 0 0 5 6.2v3.3L3 12l2 2.5v3.3A2.2 2.2 0 0 0 7.2 20h1.3M15.5 4h1.3A2.2 2.2 0 0 1 19 6.2v3.3l2 2.5-2 2.5v3.3a2.2 2.2 0 0 1-2.2 2.2h-1.3', 2.4) + f('pink', disc(12, 12, 2.4)),
  loop: f('teal', 'M16.4 1.3 21.6 5.5l-5.2 4.2z') + s('teal', 'M4 11.5v-1a5 5 0 0 1 5-5h8', 2.4) + f('indigo', 'M7.6 14.3 2.4 18.5l5.2 4.2z') + s('indigo', 'M20 12.5v1a5 5 0 0 1-5 5H7', 2.4),
  data:
    `<ellipse fill="${iconColour('teal')}" cx="12" cy="5" rx="8.5" ry="3"/>` +
    f('blue', 'M3.5 7.8C5.2 9.2 8.3 10 12 10s6.8-.8 8.5-2.2V12c0 1.7-3.8 3-8.5 3s-8.5-1.3-8.5-3z') +
    f('indigo', 'M3.5 14.8C5.2 16.2 8.3 17 12 17s6.8-.8 8.5-2.2V19c0 1.7-3.8 3-8.5 3s-8.5-1.3-8.5-3z'),
  preset: t('indigo', 0.24, disc(12, 12, 9)) + s('indigo', disc(12, 12, 8.4), 2.2) + f('orange', 'M12 5.8a6.2 6.2 0 0 0 0 12.4z'),

  // Arranging: an axis in slate, what stands against it in colour
  alignLeft: upright(4) + f('blue', box(7.5, 5.7, 13, 4.8, 1.6)) + f('teal', box(7.5, 13.5, 8.5, 4.8, 1.6)),
  alignRight: upright(20) + f('blue', box(3.5, 5.7, 13, 4.8, 1.6)) + f('teal', box(8, 13.5, 8.5, 4.8, 1.6)),
  alignCenter: upright(12) + f('blue', box(4.5, 5.7, 15, 4.8, 1.6)) + f('teal', box(7, 13.5, 10, 4.8, 1.6)),
  alignJustify: bars('blue', [3.5, 5.5, 17], [3.5, 14.2, 17]) + bars('slate', [3.5, 9.8, 17], [3.5, 18.5, 11]),
  textLeft: bars('blue', [3.5, 5.5, 17], [3.5, 14.2, 17]) + bars('slate', [3.5, 9.8, 11], [3.5, 18.5, 11]),
  textCenter: bars('blue', [3.5, 5.5, 17], [3.5, 14.2, 17]) + bars('slate', [6.5, 9.8, 11], [6.5, 18.5, 11]),
  textRight: bars('blue', [3.5, 5.5, 17], [3.5, 14.2, 17]) + bars('slate', [9.5, 9.8, 11], [9.5, 18.5, 11]),
  vTop: level(4) + f('blue', box(6, 7.5, 4.8, 13, 1.6)) + f('teal', box(13.2, 7.5, 4.8, 8.5, 1.6)),
  vMiddle: level(12) + f('blue', box(6, 4, 4.8, 16, 1.6)) + f('teal', box(13.2, 6.8, 4.8, 10.4, 1.6)),
  vBottom: level(20) + f('blue', box(6, 3.5, 4.8, 13, 1.6)) + f('teal', box(13.2, 8, 4.8, 8.5, 1.6)),
  iconLeft: f('pink', box(2.5, 6, 8.5, 12, 2.6)) + bars('slate', [13, 8.3, 8.5], [13, 12.3, 8.5], [13, 16.3, 5.5]),
  iconRight: f('pink', box(13, 6, 8.5, 12, 2.6)) + bars('slate', [2.5, 8.3, 8.5], [2.5, 12.3, 8.5], [2.5, 16.3, 5.5]),
  iconTop: f('pink', box(7, 2.5, 10, 9, 2.6)) + bars('slate', [4.5, 15, 15], [7, 19.6, 10]),
  iconBottom: f('pink', box(7, 12.5, 10, 9, 2.6)) + bars('slate', [4.5, 4.4, 15], [7, 9, 10]),
  rowCols: f('blue', box(2.5, 4, 8.7, 16, 2.5)) + f('teal', box(12.8, 4, 8.7, 16, 2.5)),
  rowStack: f('blue', box(3.5, 2.5, 17, 8.7, 2.5)) + f('teal', box(3.5, 12.8, 17, 8.7, 2.5)),
  group: s('slate', CORNERS, 2.2) + f('blue', box(7.3, 7.2, 9.4, 4.2, 1.5)) + f('teal', box(7.3, 12.7, 9.4, 4.2, 1.5)),
  ungroup: f('blue', box(2.5, 3, 12.5, 7.5, 2.4)) + f('orange', box(9, 13.5, 12.5, 7.5, 2.4)),
  padH: side(box(2.8, 3.5, 2.6, 17, 1.3) + box(18.6, 3.5, 2.6, 17, 1.3)) + pane('blue', 8.4, 7.9, 7.2, 8.2, 1.6),
  padV: side(box(3.5, 2.8, 17, 2.6, 1.3) + box(3.5, 18.6, 17, 2.6, 1.3)) + pane('blue', 7.9, 8.4, 8.2, 7.2, 1.6),
  padT: side(box(3.5, 2.8, 17, 2.6, 1.3)) + pane('blue', 6.9, 8.9, 10.2, 10.7, 2),
  padB: side(box(3.5, 18.6, 17, 2.6, 1.3)) + pane('blue', 6.9, 4.4, 10.2, 10.7, 2),
  padL: side(box(2.8, 3.5, 2.6, 17, 1.3)) + pane('blue', 8.9, 6.9, 10.7, 10.2, 2),
  padR: side(box(18.6, 3.5, 2.6, 17, 1.3)) + pane('blue', 4.4, 6.9, 10.7, 10.2, 2),
  gap: f('blue', box(2.2, 4, 6.6, 16, 2.1), box(15.2, 4, 6.6, 16, 2.1)) + f('orange', box(10.7, 8.5, 2.6, 7, 1.3)),
  outline: t('blue', 0.2, box(4, 4, 16, 16, 2.6)) + s('blue', box(4, 4, 16, 16, 2.6), 2.1).replace('/>', ' stroke-dasharray="3 3.1"/>'),
  sides: s('slate', 'M4 8.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8.5', 2.1).replace('/>', ' stroke-dasharray="3 3"/>') + f('purple', box(2.8, 2.8, 18.4, 2.8, 1.4)),
  radius: t('purple', 0.22, 'M5 20v-9a6 6 0 0 1 6-6h9v15z') + s('purple', 'M5 19.5V11a6 6 0 0 1 6-6h8.5', 2.7),
  radiusTL: t('purple', 0.22, 'M5 20v-9a6 6 0 0 1 6-6h9v15z') + s('purple', 'M5 14v-3a6 6 0 0 1 6-6h3', 2.7) + s('slate', 'M5 18.8v.2M18.8 5h.2', 2.4),
  radiusTR: t('purple', 0.22, 'M4 5h9a6 6 0 0 1 6 6v9H4z') + s('purple', 'M10 5h3a6 6 0 0 1 6 6v3', 2.7) + s('slate', 'M5 5h.2M19 18.8v.2', 2.4),
  radiusBR: t('purple', 0.22, 'M19 4v9a6 6 0 0 1-6 6H4V4z') + s('purple', 'M19 10v3a6 6 0 0 1-6 6h-3', 2.7) + s('slate', 'M19 5v.2M5 19h.2', 2.4),
  radiusBL: t('purple', 0.22, 'M20 19h-9a6 6 0 0 1-6-6V4h15z') + s('purple', 'M14 19h-3a6 6 0 0 1-6-6v-3', 2.7) + s('slate', 'M18.8 19h.2M5 5v.2', 2.4),
  corners: s('purple', 'M4 8.5V7a3 3 0 0 1 3-3h1.5M20 15.5V17a3 3 0 0 1-3 3h-1.5', 2.6) + s('pink', 'M15.5 4H17a3 3 0 0 1 3 3v1.5M8.5 20H7a3 3 0 0 1-3-3v-1.5', 2.6),

  // Text: letters in the text's own colour, what happens to them in another
  lineHeight: f('blue', box(3, 2.8, 18, 2.5, 1.2), box(3, 18.7, 18, 2.5, 1.2)) + s('text', 'M8.5 16 12 7.5l3.5 8.5M9.8 13.3h4.4', 2.1),
  letterSpacing: f('blue', box(1.9, 3.5, 2.5, 17, 1.2), box(19.6, 3.5, 2.5, 17, 1.2)) + s('text', 'M7.7 16.5 12 7l4.3 9.5M9.2 13.5h5.6', 2.1),
  fontSize: s('text', 'M3.5 7.5V5h10.5v2.5M8.7 5v14M6.5 19H11', 2.2) + s('blue', 'M14.7 13v-1.8h6.6V13M18 11.2V19M16.6 19h2.8', 2.2),
  italic: s('text', 'M10 4.5h8M6 19.5h8', 2.3) + s('blue', 'M14 4.5l-4 15', 2.5),
  underline: s('text', 'M7 4v6.5a5 5 0 0 0 10 0V4', 2.3) + f('blue', box(4.5, 18.7, 15, 2.6, 1.3)),
  strike: s('text', 'M16 7.5A3.7 3.7 0 0 0 12.5 5h-1A3.5 3.5 0 0 0 8 8.5M8 16a3.5 3.5 0 0 0 3.5 3h1a3.5 3.5 0 0 0 3.5-3.3', 2.3) + f('red', box(3.5, 10.8, 17, 2.5, 1.2)),
  caseUpper: s('text', 'M2.5 18 7 6l4.5 12M4 14h6', 2.2) + s('blue', 'M14.5 18V6h3.2a3 3 0 0 1 0 6h-3.2 3.7a3 3 0 0 1 0 6z', 2.2),
  superscript: s('text', 'm3.5 8.5 8 10M11.5 8.5l-8 10', 2.3) + s('blue', 'M15.5 6c0-1.3 1.1-2.2 2.4-2.2s2.4.8 2.4 2c0 1.9-4.7 2.7-4.7 4.9h4.9', 2.1),
  subscript: s('text', 'm3.5 5.5 8 10M11.5 5.5l-8 10', 2.3) + s('blue', 'M15.5 15.7c0-1.3 1.1-2.2 2.4-2.2s2.4.8 2.4 2c0 1.9-4.7 2.7-4.7 4.9h4.9', 2.1),
  'text-color': s('text', 'M7 14.8 12 4.2l5 10.6M8.7 11.5h6.6', 2.4) + f('red', 'M4.8 18.4h4v3.4h-4a1.3 1.3 0 0 1-1.3-1.3v-.8a1.3 1.3 0 0 1 1.3-1.3z') + f('amber', box(8.8, 18.4, 6.4, 3.4)) + f('blue', 'M15.2 18.4h4a1.3 1.3 0 0 1 1.3 1.3v.8a1.3 1.3 0 0 1-1.3 1.3h-4z'),
  'clear-format': s('text', 'M5.5 5h12M11.5 5l-3 14', 2.3) + s('red', 'M14.5 14.5l5.5 5.5M20 14.5 14.5 20', 2.5),
  highlight: f('pink', 'M13.6 3.2a1.5 1.5 0 0 1 2.1 0l5.1 5.1a1.5 1.5 0 0 1 0 2.1l-7.7 7.7a1.5 1.5 0 0 1-1.1.4H7.4a1.5 1.5 0 0 1-1-.4l-.9-.9a1.5 1.5 0 0 1-.4-1v-3.5a1.5 1.5 0 0 1 .4-1.1z') + f('paper', ribbon([[10.8, 8], [16, 13.2]], 1.7)) + f('amber', box(3, 20, 18, 2.6, 1.3)),
  wrap: bars('slate', [3, 5.5, 18], [3, 18.5, 5.5]) + s('blue', 'M4 12h12.8a3.4 3.4 0 0 1 0 6.8h-2.5', 2.3) + f('blue', 'M15.2 14.9v7.6L10.5 18.7z'),
  indent: bars('slate', [3.5, 4.8, 17], [10, 9.9, 10.5], [10, 15, 10.5], [3.5, 20.1, 17]) + f('blue', 'M3.5 8.6 8 12.5l-4.5 3.9z'),
  format: bars('slate', [3.5, 4.8, 17], [3.5, 20.1, 17]) + bars('indigo', [8, 9.9, 12.5]) + bars('pink', [8, 15, 12.5]),
  'list-bullet': bars('slate', [9, 6, 12], [9, 12, 12], [9, 18, 12]) + f('red', disc(4.8, 6, 2)) + f('orange', disc(4.8, 12, 2)) + f('blue', disc(4.8, 18, 2)),
  'list-number': bars('slate', [10, 7, 11], [10, 12, 11], [10, 17, 11]) + s('blue', 'M3.8 5.7 5.7 4.5V10.5', 2.1) + s('orange', 'M3.7 14.9a1.7 1.7 0 0 1 3.3.4c0 1.5-3.3 2.2-3.3 4.2h3.5', 2.1),
  'list-gap': bars('slate', [10, 6, 11], [10, 12, 11], [10, 18, 11]) + f('orange', 'M4.8 2.8 7.6 6.6H2z', 'M4.8 21.2l2.8-3.8H2z', box(3.6, 8.7, 2.4, 6.6, 1.2)),

  // What an email is made of
  tSection: s('slate', 'M5.5 3.5v17M18.5 3.5v17M3.5 5.5h17M3.5 18.5h17', 2) + f('blue', box(8.2, 8.2, 7.6, 7.6, 1.6)),
  tColumn: pane('indigo', 3.9, 3.4, 16.2, 17.2, 3) + f('indigo', box(6.4, 5.9, 4.7, 12.2, 1.2)),
  tGroup: f('indigo', box(3, 4.5, 7.8, 15, 2.6)) + f('teal', box(13.2, 4.5, 7.8, 15, 2.6)),
  tWrapper: pane('purple', 2.9, 3.9, 18.2, 16.2, 3.4) + f('purple', box(6.7, 7.7, 10.6, 8.6, 1.7)),
  tBody: f('blue', box(3.5, 1.8, 17, 20.4, 3.4)) + f('paper', box(7, 6.3, 10, 2.1, 1), box(7, 10.9, 10, 2.1, 1), box(7, 15.5, 5.8, 2.1, 1)),
  tHero: f('orange', box(1.8, 3.8, 20.4, 16.4, 3.6)) + f('paper', box(5.8, 8.5, 12.4, 2.8, 1.4), box(8.3, 13.5, 7.4, 2.2, 1.1)),
  tText: f('blue', 'M5.3 3.3h13.4A1.3 1.3 0 0 1 20 4.6v3a1.3 1.3 0 0 1-2.6 0V6.2h-3.9v11.6h1.7a1.4 1.4 0 0 1 0 2.8H8.8a1.4 1.4 0 0 1 0-2.8h1.7V6.2H6.6v1.4a1.3 1.3 0 0 1-2.6 0v-3a1.3 1.3 0 0 1 1.3-1.3z'),
  tImage: f('pink', box(2, 3.5, 20, 17, 3.6)) + f('on-amber', disc(8, 8.9, 2.2)) + f('paper', 'M4.5 17.2 9 12.2a1 1 0 0 1 1.5 0l2.7 2.9 2.3-2.6a1 1 0 0 1 1.5 0l2.5 2.8v1.9a.9.9 0 0 1-.9.9H5.4a.9.9 0 0 1-.9-.9z'),
  tButton: f('green', box(1.5, 6.3, 21, 11.4, 5.7)) + f('paper', box(7, 10.8, 10, 2.4, 1.2)),
  tDivider: f('orange', box(2, 10.6, 20, 2.8, 1.4)) + bars('slate', [6.5, 6, 11], [6.5, 18, 11]),
  tSpacer: f('slate', box(3, 10.6, 18, 2.8, 1.4)) + f('orange', 'M12 1.7 17 7.6H7z', 'M12 22.3 17 16.4H7z'),
  tSocial: s('slate', 'M7 11.5 17 6.2M7 12.5l10 5.3', 2.1) + f('blue', disc(6, 12, 3.6)) + f('pink', disc(17.7, 5.7, 3.6)) + f('teal', disc(17.7, 18.3, 3.6)),
  tTable: f('green', box(2, 3.5, 20, 17, 3.4)) + f('paper', box(4.4, 9.4, 4.8, 3.6, 0.7), box(11.2, 9.4, 8.4, 3.6, 0.7), box(4.4, 14.9, 4.8, 3.3, 0.7), box(11.2, 14.9, 8.4, 3.3, 0.7)),
  tRaw: s('indigo', 'm8.2 6.2-5.2 5.8 5.2 5.8M15.8 6.2l5.2 5.8-5.2 5.8', 2.8),
  tQuote: f('orange', 'M3.2 7.3a1.3 1.3 0 0 1 1.3-1.3h5a1.3 1.3 0 0 1 1.3 1.3v5.2c0 3.3-1.7 5.7-4.7 6.7a1.2 1.2 0 0 1-.8-2.2c1.5-.7 2.3-1.7 2.5-3.2H4.5a1.3 1.3 0 0 1-1.3-1.3z', 'M13.2 7.3a1.3 1.3 0 0 1 1.3-1.3h5a1.3 1.3 0 0 1 1.3 1.3v5.2c0 3.3-1.7 5.7-4.7 6.7a1.2 1.2 0 0 1-.8-2.2c1.5-.7 2.3-1.7 2.5-3.2h-3.3a1.3 1.3 0 0 1-1.3-1.3z'),
  tPlay: f('red', box(1.8, 3.8, 20.4, 16.4, 4)) + f('paper', 'M9.6 8.4a.9.9 0 0 1 1.3-.8l5.7 3.6a.9.9 0 0 1 0 1.6l-5.7 3.6a.9.9 0 0 1-1.3-.8z'),
  tNav: bars('teal', [3, 6.4, 18]) + bars('blue', [3, 12, 18]) + bars('indigo', [3, 17.6, 18]),
  tAccordion: f('purple', box(2.8, 3, 18.4, 7, 2.4)) + f('paper', ribbon([[14, 5.5], [16, 7.5], [18, 5.5]], 1.7)) + pane('purple', 3.7, 12.7, 16.6, 7.6, 2),
  tCarousel: f('slate', box(1.8, 7.2, 2.6, 9.6, 1.3), box(19.6, 7.2, 2.6, 9.6, 1.3)) + f('pink', box(6.2, 4, 11.6, 16, 2.7)),
  tHead: bars('blue', [3.5, 4.4, 17], [3.5, 9.6, 17], [3.5, 14.8, 7.5]) + s('green', 'm13.8 17.2 2.5 2.5 4.7-5', 2.6),

  // The PNG fixer's
  rotateLeft: f('blue', 'M3.2 3.2v7.3h7.3z') + s('blue', 'M6.5 7A7.9 7.9 0 1 1 6 16.7', 2.5),
  rotateRight: f('blue', 'M20.8 3.2v7.3h-7.3z') + s('blue', 'M17.5 7a7.9 7.9 0 1 0 .5 9.7', 2.5),
  flipH: f('slate', box(11, 2.8, 2, 18.4, 1)) + f('teal', 'M9 5.5v13H2.5z') + f('blue', 'M15 5.5v13h6.5z'),
  flipV: f('slate', box(2.8, 11, 18.4, 2, 1)) + f('teal', 'M5.5 9h13V2.5z') + f('blue', 'M5.5 15h13v6.5z'),
  fitIn: FRAME + f('pink', box(7.7, 7.7, 8.6, 8.6, 1.8)),
  fillFrame: FRAME + f('pink', box(5.7, 5.7, 12.6, 12.6, 1.4)),
};
