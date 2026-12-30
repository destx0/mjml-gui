/** Cute: arrows, what steers, and how text and boxes are set. No faces here. */
import type { UiIconName } from '../duotone';
import { draw, flash, growX, growY, hop, march, nudge, pop, through, turn, wobble } from './moves';
import { A, C, DL, H, L, P, R, type Scene, T, bar, dashes, k, n, poly, ring, spark } from './pen';

const SQUARE = 'M17 7H47Q57 7 57 17V47Q57 57 47 57H17Q7 57 7 47V17Q7 7 17 7Z';
const ARROW_DOWN = 'M32 6V38M18 25 32 39 46 25';
const ARROW_UP = 'M32 40V8M18 21 32 7 46 21';
const quiet = (d: string, x: number, y: number): Scene => [0.9, { go: nudge(x, y) }, A('go', 32, 32, L(d, k.slate, 8))];
const arrow = (d: string, x: number, y: number): Scene => [1.1, { go: nudge(x, y) }, A('go', 32, 32, L(d, k.blue, 8))];
/** Lines of text, each growing from the side it stands at. */
const text = (rows: readonly (readonly [x: number, w: number])[], from: number, f = k.slate, second = k.blue): Scene => [
  1.3,
  { l: growX },
  ...rows.map(([x, w], i) => A(`l@${n(i * 0.06)}`, from, 11 + i * 14, bar(x, 11 + i * 14, w, i % 2 ? second : f, 7))),
];
/** Bars pushed against a line, and the line that takes it. */
const against = (axis: string, dx: number, dy: number, one: string, two: string): Scene => [
  1.3,
  { a: `0|20 x${-dx} y${-dy} ~i|44 x${n(dx / 4)} y${n(dy / 4)}|62 x${n(-dx / 6)} y${n(-dy / 6)}|78|100`, line: `0|42|52 x${n(dx / 3)} y${n(dy / 3)}|70|100` },
  A('line', 32, 32, L(axis, k.slate, 6.4)),
  A('a', 32, 32, one),
  A('a@.08', 32, 32, two),
];
const pad = (line: string, dx: number, dy: number, x: number, y: number): Scene => [
  1.2,
  { line: nudge(dx, dy), box: `0|24|50 x${-dx / 2} y${-dy / 2} s.95 ~o|74|100` },
  A('line', 32, 32, L(line, k.blue, 7)),
  A('box', x + 16, y + 16, R(x, y, 32, 32, 9, k.pink)),
];
const squeeze = (one: string, two: string, x: number, y: number): Scene => [
  1.2,
  { a: nudge(x, y), b: nudge(-x, -y), box: `0|24|50 ${x ? 'w.76' : 'h.76'} ~o|74|100` },
  A('a', 32, 32, L(one, k.blue, 7)),
  A('b', 32, 32, L(two, k.blue, 7)),
  A('box', 32, 32, R(19, 19, 26, 26, 8, k.pink)),
];
/** A corner that is drawn, with the grip it is pulled by. */
const corner = (d: string, x: number, y: number): Scene => [1.3, { line: draw, grip: pop }, A('line', 32, 32, DL(d, k.purple, 7.5)), A('grip@.12', x, y, C(x, y, 6.6, k.amber))];
/** A picture block and its lines of text. */
const beside = (x: number, y: number, rows: readonly (readonly [x: number, y: number, w: number])[], from: number): Scene => [
  1.4,
  { tile: hop(6), l: growX },
  A('tile', x + 11.5, y + 23, R(x, y, 23, 23, 7.5, k.pink), C(x + 11.5, y + 11.5, 4.4, k.paper)),
  ...rows.map(([lx, ly, w], i) => A(`l@${n(0.08 + i * 0.07)}`, from, ly, bar(lx, ly, w, k.slate, 6.6))),
];
/** Two boxes that stand side by side, or one over the other. */
const pair = (one: readonly [number, number, number, number, string], two: readonly [number, number, number, number, string], x: number, y: number): Scene => [
  1.3,
  { a: nudge(-x, -y), b: nudge(x, y) },
  ...([['a', one], ['b', two]] as const).map(([part, [bx, by, w, h, f]]) => A(part, bx + w / 2, by + h / 2, R(bx, by, w, h, 8.5, f))),
];
const four = (ds: readonly string[], step: number, f: string): Scene => [
  1.2,
  { a: nudge(-step, -step), b: nudge(step, -step), c: nudge(step, step), d: nudge(-step, step) },
  ...ds.map((d, i) => A('abcd'[i], 32, 32, L(d, f, 7.4))),
];
const letterA = (x: number, top: number, w: number, h: number, f: string, thick = 7) => L(`M${n(x - w / 2)} ${top + h} ${x} ${top} ${n(x + w / 2)} ${top + h}M${n(x - w * 0.33)} ${n(top + h * 0.68)}H${n(x + w * 0.33)}`, f, thick);
const rowsWith = (marks: readonly string[]): Scene => [
  1.4,
  { m: pop, l: growX },
  ...marks.flatMap((m, i) => [A(`m@${n(i * 0.09)}`, 11, 14 + i * 18, m), A(`l@${n(0.05 + i * 0.09)}`, 24, 14 + i * 18, bar(26, 14 + i * 18, 31, k.slate, 6.8))]),
];
const small2 = (y: number) => L(`M43 ${y + 4}Q43.5 ${y - 2} 49.5 ${y - 2}T56 ${y + 4}Q56 ${y + 8} 43.5 ${y + 17}H57`, k.pink, 5.6);
const turned = (d: string, by: number): Scene => [1.4, { all: turn(by), dot: pop }, A('all', 32, 34, L(d, k.blue, 7.5)), A('dot', 32, 34, C(32, 34, 5, k.amber))];

export const SIGNS: Partial<Record<UiIconName, Scene>> = {
  chevron: quiet('M16 25 32 41 48 25', 0, 7),
  chevronUp: quiet('M16 39 32 23 48 39', 0, -7),
  chevronRight: quiet('M25 16 41 32 25 48', 7, 0),
  close: [1, { all: '0|20 s.8 r-10|56 r96 s1.1 ~o|78 r88|99 r90 ~s|100' }, A('all', 32, 32, L('M16 16 48 48M48 16 16 48', k.slate, 8.5))],
  plus: [1.1, { all: '0|20 s.8 r-10|56 r98 s1.14 ~o|78 r88|99 r90 ~s|100' }, A('all', 32, 32, L('M32 11V53M11 32H53', k.green, 9))],
  minus: [1, { all: '0|22 w.6 ~o|56 w1.12|78 w.97|100' }, A('all', 32, 32, L('M11 32H53', k.orange, 9))],
  dots: [1.1, { d: hop(9) }, ...[12, 32, 52].map((x, i) => A(`d@${i * 0.08}`, x, 37, C(x, 32, 5.8, k.slate)))],
  more: [1.1, { d: hop(9) }, ...[12, 32, 52].map((x, i) => A(`d@${i * 0.08}`, x, 38, C(x, 32, 6.4, k.slate)))],
  moreVertical: [1.1, { d: nudge(7, 0) }, ...[12, 32, 52].map((y, i) => A(`d@${i * 0.08}`, 32, y, C(32, y, 6.4, k.slate)))],
  grip: [1.1, { d: '0|24 s.6|54 s1.25 ~o|78|100' }, ...[14, 32, 50].map((y, i) => A(`d@${i * 0.07}`, 32, y, C(23, y, 5, k.slate), C(41, y, 5, k.slate)))],
  arrowUp: arrow('M32 55V10M14 27 32 9 50 27', 0, -9),
  arrowLeft: arrow('M55 32H10M27 14 9 32 27 50', -9, 0),
  arrowRight: arrow('M9 32H54M37 14 55 32 37 50', 9, 0),
  import: [1.4, { go: '0|14 y-6 ~i|42 y5|58 y-3|74|100', tray: '0|36|46 y3 w.94|62|100' }, A('go', 32, 22, L(ARROW_DOWN, k.green, 8)), A('tray', 32, 55, L('M10 55H54', k.slate, 8))],
  export: [1.4, { go: '0|16 y5 ~i|42 y-9 ~o|66 y1|100', tray: '0|14 w.86|42 w1.08 ~o|66|100' }, A('go', 32, 24, L(ARROW_UP, k.blue, 8)), A('tray', 32, 55, L('M10 55H54', k.slate, 8))],
  upload: [1.5, { go: through(0, -22), tray: '0|12 y2|38 y-2 ~o|62|100' }, A('go', 32, 24, L(ARROW_UP, k.purple, 8)), A('tray', 32, 54, L('M9 41V46Q9 56 19 56H45Q55 56 55 46V41', k.slate, 7.5))],
  undo: [1.3, { all: '0|16 r14|48 r-26 x-3 ~o|72 r5|100' }, A('all', 34, 38, L('M22 38 8 24 22 10M10 24H38Q55 24 55 39.5T38 55H28', k.orange, 7.8))],
  redo: [1.3, { all: '0|16 r-14|48 r26 x3 ~o|72 r-5|100' }, A('all', 30, 38, L('M42 38 56 24 42 10M54 24H26Q9 24 9 39.5T26 55H36', k.orange, 7.8))],
  reset: [1.4, { all: turn(-360) }, A('all', 32, 33, L('M12 20A24 24 0 1 1 8 34', k.orange, 7.8), L('M9.5 7V21H23.5', k.orange, 7.8))],
  refresh: [1.4, { all: turn(360) }, A('all', 32, 32, L('M9 27A23.5 23.5 0 0 1 51 18M53.5 6V20H40', k.green, 7.4), L('M55 37A23.5 23.5 0 0 1 13 46M10.5 58V44H24', k.teal, 7.4))],
  rotateLeft: turned('M13 23A22.5 22.5 0 1 1 11 41M11 9V24H26', -360),
  rotateRight: turned('M51 23A22.5 22.5 0 1 0 53 41M53 9V24H38', 360),
  swap: [1.3, { a: nudge(8, 0), b: nudge(-8, 0) }, A('a', 32, 21, L('M9 21H50M40 10 51 21 40 32', k.blue, 7.2)), A('b', 32, 44, L('M55 44H14M24 33 13 44 24 55', k.pink, 7.2))],
  width: [1.3, { a: nudge(-5, 0), b: nudge(5, 0), dot: pop }, A('a', 32, 32, L('M25 32H7M17 21 6 32 17 43', k.blue, 7.4)), A('b', 32, 32, L('M39 32H57M47 21 58 32 47 43', k.blue, 7.4)), A('dot', 32, 32, C(32, 32, 4.2, k.pink))],
  move: [1.3, { a: nudge(0, -5), b: nudge(5, 0), c: nudge(0, 5), d: nudge(-5, 0), dot: pop }, ...[0, 90, 180, 270].map((r, i) => A('abcd'[i], 32, 32, T(`rotate(${r} 32 32)`, L('M32 20V6M23.5 13.5 32 5 40.5 13.5', k.blue, 6.6)))), A('dot', 32, 32, C(32, 32, 6, k.pink))],
  external: [1.4, { go: through(20, -20), box: '0|34|46 s.95|64 s1.02|100' }, A('box', 28, 38, L('M26 13H18Q8 13 8 23V46Q8 56 18 56H41Q51 56 51 46V38', k.slate, 7.4)), A('go', 44, 20, L('M39 8H56V25M54 10 30 34', k.blue, 7.8))],
  fullscreen: four(['M8 24V8H24', 'M40 8H56V24', 'M56 40V56H40', 'M24 56H8V40'], 5, k.blue),
  fullscreenExit: four(['M24 8V24H8', 'M40 8V24H56', 'M56 40H40V56', 'M24 56V40H8'], -5, k.blue),
  shrink: [1.3, { a: nudge(-5, 5), b: nudge(5, -5) }, A('a', 40, 24, L('M57 7 39 25M38 9V26H55', k.pink, 7.4)), A('b', 24, 40, L('M7 57 25 39M26 55V38H9', k.blue, 7.4))],
  scale: [1.3, { a: nudge(5, -5), b: nudge(-5, 5) }, A('a', 40, 24, L('M36 28 56 8M39 7H57V25', k.pink, 7.4)), A('b', 24, 40, L('M28 36 8 56M25 57H7V39', k.blue, 7.4))],
  inspect: [1.4, { point: '0|16 x5 y5|40 x-5 y-5 s.92 ~o|64 x1 y1|100', box: '0|36|48 s.96|66 s1.03|100' }, A('box', 30, 30, L('M53 22V17Q53 8 44 8H17Q8 8 8 17V44Q8 53 17 53H22', k.slate, 7)), A('point', 32, 32, P(poly('27,27,5 61,39,6 46,46,3 39,61,6', 5), k.pink))],
  outline: [1.6, { go: march }, A('go', 32, 32, dashes(SQUARE, k.purple, 6.6))],
  sides: [1.6, { go: march, dot: pop }, A('go', 32, 32, dashes(SQUARE, k.pink, 6.6)), A('dot', 32, 32, R(24, 24, 16, 16, 5.5, k.mist))],
  link: [1.4, { a: '0|22 x2.5 y-2.5 ~i|44 x-5 y5|64 x1 y-1|100', b: '0|22 x-2.5 y2.5 ~i|44 x5 y-5|64 x-1 y1|100' }, A('a', 32, 32, T('rotate(-45 32 32)', L('M34 32H13Q3 32 3 32M27 22H14A10 10 0 0 0 14 42H27', k.blue, 7).replace('M34 32H13Q3 32 3 32', ''))), A('b', 32, 32, T('rotate(-45 32 32)', L('M37 22H50A10 10 0 0 1 50 42H37', k.blueD, 7))), T('rotate(-45 32 32)', bar(24, 32, 16, k.pink, 6.4))],
  unlink: [1.4, { a: '0|18 x3 y-3 ~i|40 x-6 y6 ~o|68 x1 y-1|100', b: '0|18 x-3 y3 ~i|40 x6 y-6 ~o|68 x-1 y1|100', s: flash }, A('a', 32, 32, T('rotate(-45 32 32)', L('M22 22H12A10 10 0 0 0 12 42H22', k.blue, 7))), A('b', 32, 32, T('rotate(-45 32 32)', L('M42 22H52A10 10 0 0 1 52 42H42', k.blueD, 7))), L('M17 9 20 17M9 18 17 21', k.red, 5.4), L('M47 55 44 47M55 46 47 43', k.red, 5.4), H('s', 32, 32, spark(32, 32, 1.4, k.amber))],
  noneMark: [1.3, { all: wobble, slash: draw }, A('all', 32, 32, ring(32, 32, 24, k.slate, 7), A('slash', 32, 32, DL('M16 48 48 16', k.red, 7)))],

  alignLeft: against('M9 7V57', -7, 0, bar(23, 22, 32, k.blue, 10), bar(23, 43, 19, k.pink, 10)),
  alignCenter: [1.3, { a: '0|24 w.6 ~o|56 w1.1|78 w.98|100' }, L('M32 6V58', k.slate, 6), A('a', 32, 22, bar(12, 22, 40, k.blue, 10)), A('a@.08', 32, 43, bar(20, 43, 24, k.pink, 10))],
  alignRight: against('M55 7V57', 7, 0, bar(9, 22, 32, k.blue, 10), bar(22, 43, 19, k.pink, 10)),
  alignJustify: text([[8, 48], [8, 48], [8, 48], [8, 28]], 8, k.blue, k.slate),
  textLeft: text([[8, 48], [8, 26], [8, 48], [8, 26]], 8),
  textCenter: text([[8, 48], [19, 26], [8, 48], [19, 26]], 32),
  textRight: text([[8, 48], [30, 26], [8, 48], [30, 26]], 56),
  vTop: against('M7 9H57', 0, -7, L('M21 24V54', k.blue, 10), L('M43 24V42', k.pink, 10)),
  vMiddle: [1.3, { a: '0|24 h.6 ~o|56 h1.1|78 h.98|100' }, L('M6 32H58', k.slate, 6), A('a', 21, 32, L('M21 13V51', k.blue, 10)), A('a@.08', 43, 32, L('M43 21V43', k.pink, 10))],
  vBottom: against('M7 55H57', 0, 7, L('M21 10V40', k.blue, 10), L('M43 22V40', k.pink, 10)),
  iconLeft: beside(4, 20, [[37, 22, 20], [37, 34, 20], [37, 46, 11]], 36),
  iconRight: beside(37, 20, [[7, 22, 20], [7, 34, 20], [7, 46, 11]], 7),
  iconTop: beside(20.5, 5, [[10, 41, 44], [19, 55, 26]], 32),
  iconBottom: beside(20.5, 36, [[10, 9, 44], [19, 23, 26]], 32),
  rowCols: pair([4, 10, 25, 44, k.blue], [35, 10, 25, 44, k.pink], 4, 0),
  rowStack: pair([7, 5, 50, 24, k.blue], [7, 35, 50, 24, k.pink], 0, 4),
  compare: [1.4, { a: nudge(-3, 0), b: nudge(3, 0), l: growX }, A('a', 16, 32, R(3, 7, 27, 50, 9, k.green), A('l', 11, 22, bar(12, 22, 9, k.paper, 5))), A('b', 48, 32, R(34, 7, 27, 50, 9, k.orange), A('l@.1', 42, 22, bar(43, 22, 9, k.paper, 5), bar(43, 34, 5, k.paper, 5)))],
  tGroup: [1.4, { a: '0|18 x-3|46 x3 ~o|70|100', b: '0|18 x3|46 x-3 ~o|70|100' }, A('a', 18, 32, R(5, 9, 25, 46, 8.5, k.purple)), A('b', 46, 32, R(34, 9, 25, 46, 8.5, k.purpleD))],
  padH: squeeze('M8 9V55', 'M56 9V55', 5, 0),
  padV: squeeze('M9 8H55', 'M9 56H55', 0, 5),
  padT: pad('M12 9H52', 0, 5, 16, 24),
  padR: pad('M55 12V52', -5, 0, 8, 16),
  padB: pad('M12 55H52', 0, -5, 16, 8),
  padL: pad('M9 12V52', 5, 0, 24, 16),
  gap: [1.3, { a: nudge(-3, 0), b: nudge(3, 0), mid: '0|24 s.6|52 s1.4 ~o|76|100' }, A('a', 14, 32, R(3, 11, 20, 42, 7.5, k.blue)), A('b', 50, 32, R(41, 11, 20, 42, 7.5, k.blue)), A('mid', 32, 32, C(32, 32, 4.2, k.pink))],
  radius: [1.4, { line: draw, dot: pop }, A('line', 32, 32, DL('M10 55V34Q10 10 34 10H55', k.purple, 8)), A('dot@.2', 32, 32, C(38, 38, 6.6, k.amber))],
  corners: four(['M8 25V20Q8 8 20 8H25', 'M39 8H44Q56 8 56 20V25', 'M56 39V44Q56 56 44 56H39', 'M25 56H20Q8 56 8 44V39'], 4, k.purple),
  radiusTL: corner('M11 54V31Q11 11 31 11H54', 17, 17),
  radiusTR: corner('M10 11H33Q53 11 53 31V54', 47, 17),
  radiusBR: corner('M53 10V33Q53 53 33 53H10', 47, 47),
  radiusBL: corner('M54 53H31Q11 53 11 33V10', 17, 47),
  lineHeight: [1.3, { a: nudge(0, -4), b: nudge(0, 4), t: '0|24|52 h1.14 ~o|76|100' }, A('a', 32, 8, L('M10 7H54', k.blue, 6.4)), A('b', 32, 56, L('M10 57H54', k.blue, 6.4)), A('t', 32, 32, letterA(32, 20, 22, 24, k.pink, 6.4))],
  letterSpacing: [1.3, { a: nudge(-4, 0), b: nudge(4, 0), t: '0|24|52 w1.16 ~o|76|100' }, A('a', 8, 32, L('M7 10V54', k.blue, 6.4)), A('b', 56, 32, L('M57 10V54', k.blue, 6.4)), A('t', 32, 32, letterA(32, 19, 25, 27, k.pink, 6.6))],
  fontSize: [1.4, { big: '0|20 s.8|50 s1.08 ~o|74|100', low: '0|24 s1.1|54 s.76 ~o|76|100' }, A('big', 22, 54, L('M7 12H37M22 12V53', k.blue, 8)), A('low', 48, 54, L('M39 33H57M48 33V53', k.pink, 6.8))],
  italic: [1.3, { all: '0|22 r14|50 r-9 ~o|74 r2|100' }, A('all', 32, 32, L('M26 10H46M18 54H38M37 10 27 54', k.purple, 7.8))],
  underline: [1.3, { u: hop(4), line: draw }, A('u', 32, 42, L('M17 9V26Q17 42 32 42T47 26V9', k.blue, 7.8)), A('line', 32, 56, DL('M12 57H52', k.pink, 7))],
  strike: [1.3, { line: draw, s: '0|40|54 s.94|72|100' }, A('s', 32, 32, L('M46 17Q42 9 32 9 19 9 19 19 19 25 25 28M18 46Q22 55 33 55 46 55 46 45 46 40 42 37', k.blue, 7.4)), A('line', 32, 32, DL('M8 32H56', k.pink, 6.8))],
  caseUpper: [1.4, { a: hop(7) }, A('a', 17, 50, letterA(17, 15, 22, 34, k.blue, 7)), A('a@.12', 47, 50, L('M38 15V49M38 15H46Q55 15 55 23T46 31H38M46 31Q57 31 57 40T47 49H38', k.pink, 7))],
  superscript: [1.4, { x: '0|24 s.94|52 s1.03|100', two: '0|18 y3|46 y-6 ~o|70 y1|100' }, A('x', 20, 40, L('M8 23 32 54M32 23 8 54', k.blue, 7.6)), A('two', 50, 18, small2(10))],
  subscript: [1.4, { x: '0|24 s.94|52 s1.03|100', two: '0|18 y-3|46 y5 ~o|70 y-1|100' }, A('x', 20, 26, L('M8 9 32 40M32 9 8 40', k.blue, 7.6)), A('two', 50, 46, small2(38))],
  tText: [1.4, { top: growX, stem: growY }, A('stem', 32, 10, L('M32 11V54', k.blue, 9)), A('top', 32, 11, L('M11 18V11H53V18', k.blue, 8.5)), A('top@.16', 32, 54, L('M23 54H41', k.blueD, 7.5))],
  'text-color': [1.4, { a: hop(5), ink: draw }, A('a', 32, 42, letterA(32, 8, 29, 33, k.blue, 7.4)), A('ink@.08', 32, 56, DL('M10 56H54', k.red, 9.5))],
  tDivider: [1.3, { line: draw, a: nudge(0, -4), b: nudge(0, 4) }, A('a', 32, 16, bar(18, 16, 28, k.slate, 6.4)), A('line', 32, 32, DL('M6 32H58', k.pink, 8)), A('b', 32, 48, bar(18, 48, 28, k.slate, 6.4))],
  tSpacer: [1.3, { a: nudge(0, -5), b: nudge(0, 5) }, L('M8 32H56', k.slate, 6.4), A('a', 32, 14, L('M32 22V7M23 15 32 6 41 15', k.blue, 7)), A('b', 32, 50, L('M32 42V57M23 49 32 58 41 49', k.blue, 7))],
  tSection: [1.4, { a: nudge(3, 0), b: nudge(0, 3) }, A('b', 32, 32, L('M7 21H57M7 43H57', k.blue, 6.8)), A('a', 32, 32, L('M21 7V57M43 7V57', k.purple, 6.8))],
  tNav: [1.3, { l: '0|20 x-5|48 x4 ~o|72 x-1|100' }, ...[14, 32, 50].map((y, i) => A(`l@${i * 0.07}`, 32, y, bar(10, y, 44, [k.blue, k.pink, k.amber][i], 8)))],
  'list-bullet': rowsWith([k.pink, k.amber, k.blue].map((f, i) => C(11, 14 + i * 18, 5.4, f))),
  'list-number': [1.4, { m: hop(5), l: growX }, A('m', 11, 26, L('M7 12 12 9V25', k.pink, 5.6)), A('m@.12', 11, 54, L('M6 41Q7 36.5 11 36.5T16 41Q16 45 6.5 54H17', k.blue, 5.4)), ...[14, 32, 50].map((y, i) => A(`l@${n(0.05 + i * 0.08)}`, 26, y, bar(28, y, 29, k.slate, 6.8)))],
  'list-gap': [1.4, { a: nudge(0, -4), b: nudge(0, 4) }, A('a', 32, 14, bar(28, 10, 28, k.slate, 6.8)), bar(28, 32, 28, k.slate, 6.8), A('b', 32, 50, bar(28, 54, 28, k.slate, 6.8)), A('a', 12, 14, L('M12 25V9M5 15.5 12 8.5 19 15.5', k.pink, 5.8)), A('b', 12, 50, L('M12 39V55M5 48.5 12 55.5 19 48.5', k.pink, 5.8))],
  wrap: [1.4, { line: draw, tip: '0|46 x5|66 x-4 ~o|84|100' }, bar(9, 13, 46, k.slate, 6.8), bar(9, 49, 10, k.slate, 6.8), A('line', 36, 40, DL('M9 31H45Q55 31 55 40T45 49H34', k.blue, 6.8)), A('tip', 36, 49, L('M40 41 32 49 40 57', k.blue, 6.4))],
  indent: [1.3, { go: through(12, 0), l: '0|22 x-4|52 x4 ~o|76|100' }, bar(9, 11, 46, k.slate, 6.8), A('l', 40, 32, bar(30, 25.5, 25, k.blue, 6.8), bar(30, 39, 25, k.blue, 6.8)), bar(9, 53, 46, k.slate, 6.8), A('go', 12, 32, L('M9 25 16 32 9 39', k.pink, 6.4))],
  format: [1.4, { l: '0|20 x-12|52 x3 ~o|76 x-1|100' }, bar(9, 11, 46, k.purple, 7), A('l', 40, 25, bar(23, 25, 32, k.pink, 7)), A('l@.08', 40, 39, bar(23, 39, 22, k.amber, 7)), bar(9, 53, 46, k.purple, 7)],
  'clear-format': [1.4, { t: '0|24 r-6|50 r4 ~o|74|100', x: '0|26 s.4 r-60|58 s1.2 ~o|78|100' }, A('t', 28, 32, L('M11 11H45M29 11 21 53', k.blue, 7.8)), A('x', 46, 46, L('M37.5 37.5 55 55M55 37.5 37.5 55', k.red, 7.4))],
  flipH: [1.4, { a: nudge(-4, 0), b: nudge(4, 0) }, L('M32 7V57', k.slate, 5.6), A('a', 14, 34, P(poly('23,15 23,49 4,49', 5), k.blueD)), A('b', 50, 34, P(poly('41,15 41,49 60,49', 5), k.blue))],
  flipV: [1.4, { a: nudge(0, -4), b: nudge(0, 4) }, L('M7 32H57', k.slate, 5.6), A('a', 34, 14, P(poly('15,23 49,23 49,4', 5), k.blueD)), A('b', 34, 50, P(poly('15,41 49,41 49,60', 5), k.blue))],
  fitIn: [1.3, { in: '0|22 s1.3|52 s.86 ~o|76|100' }, L(SQUARE, k.slate, 6.8), A('in', 32, 32, R(20, 20, 24, 24, 7, k.pink))],
  fillFrame: [1.3, { in: '0|20 w.5|52 w1.06 ~o|76|100' }, A('in', 32, 32, R(18, 9, 28, 46, 3, k.pink)), L(SQUARE, k.slate, 6.8)],
  group: [1.4, { frame: '0|22 s1.08|52 s.94 ~o|76|100', a: nudge(0, 2), b: nudge(0, -2) }, A('frame', 32, 32, L('M7 21V16Q7 7 16 7H21M43 7H48Q57 7 57 16V21M57 43V48Q57 57 48 57H43M21 57H16Q7 57 7 48V43', k.slate, 6)), A('a', 32, 24, R(17, 18, 30, 12.5, 5, k.blue)), A('b', 32, 40, R(17, 34, 30, 12.5, 5, k.pink))],
  ungroup: [1.4, { a: nudge(-4, -4), b: nudge(4, 4), s: flash }, A('a', 22, 19, R(5, 7, 36, 22, 8, k.blue)), A('b', 42, 45, R(23, 35, 36, 22, 8, k.pink)), H('s', 52, 18, spark(52, 18, 1.1, k.amber)), H('s@.08', 11, 47, spark(11, 47, 1, k.amber))],
};
