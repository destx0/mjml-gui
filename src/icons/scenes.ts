/**
 * What every icon shows, said once in a few kinds of marks, for the packs that
 * differ in how they draw (pastel.ts, warm.ts, jewel.ts, the plain icons of
 * squircle.ts). A pack brings a `Pen`; where its style wants another drawing it
 * has its own.
 */
import type { IconHue } from './colors';
import type { UiIconName } from './names';
import { disc, moving } from './draw';

/** Where light and shade meet on a shape: from (x1, y1) up to (x2, y2). The upper left is lit. */
export type Ridge = readonly [x1: number, y1: number, x2: number, y2: number];
export type Ink = IconHue | 'text';

export interface Pen {
  /** A thing: filled, or outlined and filled. */
  box(c: IconHue, x: number, y: number, w: number, h: number, r?: number): string;
  disc(c: IconHue, x: number, y: number, r: number): string;
  shape(c: IconHue, d: string, ridge?: Ridge): string;
  /** What only holds something else: its outline. */
  frame(c: IconHue, x: number, y: number, w: number, h: number, r: number): string;
  /** A line that carries the meaning, and one that comes second. `w` against the pack's own weight. */
  line(c: Ink, d: string, w?: number): string;
  rail(c: IconHue, d: string, w?: number): string;
  /** One plain line in the plainest way the pack has: chevrons, a cross. */
  quiet(c: IconHue, d: string, w?: number): string;
  /** Drawn on a thing of colour `c`: lines, and spots. */
  mark(c: IconHue, d: string, w?: number): string;
  dab(c: IconHue, ...d: string[]): string;
  /** Small and filled, on anything. */
  flat(c: IconHue, ...d: string[]): string;
}

/** The middle of the grid, for what is the same on both sides. */
export const MIDDLE: Ridge = [12, 26, 12, -2];

export const TRIANGLE = 'M10.4 4.2a1.85 1.85 0 0 1 3.2 0l7.6 13.3a1.85 1.85 0 0 1-1.6 2.8H4.4a1.85 1.85 0 0 1-1.6-2.8z';
export const GEAR =
  'M9.67 4.14a2.34 2.34 0 0 1 4.66 0 2.34 2.34 0 0 0 3.32 1.91 2.34 2.34 0 0 1 2.33 4.03 2.34 2.34 0 0 0 0 3.84 2.34 2.34 0 0 1-2.33 4.03 2.34 2.34 0 0 0-3.32 1.91 2.34 2.34 0 0 1-4.66 0 2.34 2.34 0 0 0-3.32-1.91 2.34 2.34 0 0 1-2.33-4.03 2.34 2.34 0 0 0 0-3.84 2.34 2.34 0 0 1 2.33-4.03 2.34 2.34 0 0 0 3.32-1.91z';
export const STAR = 'M11.1 3.8a1 1 0 0 1 1.8 0l2.2 4.6 5 .7a1 1 0 0 1 .6 1.7l-3.7 3.5.9 5a1 1 0 0 1-1.5 1.1L12 18l-4.4 2.4a1 1 0 0 1-1.5-1.1l.9-5-3.7-3.5a1 1 0 0 1 .6-1.7l5-.7z';
export const SHIELD = 'M20 12.8c0 4.7-3.3 7.1-7.4 8.5a1.6 1.6 0 0 1-1.2 0C7.3 19.9 4 17.5 4 12.8V6.3A1.3 1.3 0 0 1 5.3 5c1.9 0 4-1 5.7-2.4a1.6 1.6 0 0 1 2 0C14.7 4 16.8 5 18.7 5A1.3 1.3 0 0 1 20 6.3z';
export const TAG = 'M12.4 3.3H19.2a1.5 1.5 0 0 1 1.5 1.5v6.8a2 2 0 0 1-.6 1.4l-6.9 6.9a2 2 0 0 1-2.8 0l-6.1-6.1a2 2 0 0 1 0-2.8L11 3.9a2 2 0 0 1 1.4-.6z';
export const PALETTE = 'M12 3a9 9 0 1 0 0 18c1.3 0 1.9-.9 1.9-1.8 0-1.2-.9-1.6-.9-2.7 0-.9.7-1.6 1.7-1.6H16.5a4.5 4.5 0 0 0 4.5-4.5C21 6 17 3 12 3z';
export const FOLDER = 'M3 7a2.2 2.2 0 0 1 2.2-2.2h3.5a2.2 2.2 0 0 1 1.6.7l1.3 1.3h7.2A2.2 2.2 0 0 1 21 9v8a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17z';
export const PLANE = 'M20.3 3.1a.5.5 0 0 1 .7.7l-6.2 16.6a.6.6 0 0 1-1.1.1L10.2 13.8 3.5 10.3a.6.6 0 0 1 .1-1.1z';
export const BIN = 'M5.8 8h12.4l-.9 10.9a2 2 0 0 1-2 1.9H8.7a2 2 0 0 1-2-1.9z';
export const LID = 'M4.2 7.2h15.6M9 7V5.2a1.6 1.6 0 0 1 1.6-1.6h2.8A1.6 1.6 0 0 1 15 5.2V7';
export const LENS = 'M2.6 12C4.6 8.3 8 5.7 12 5.7s7.4 2.6 9.4 6.3c-2 3.7-5.4 6.3-9.4 6.3S4.6 15.7 2.6 12z';
export const CRESCENT = 'M20.3 14.6A8.6 8.6 0 1 1 9.4 3.7a7 7 0 0 0 10.9 10.9z';
const TRAY = 'M4 15.6v2.6a2.2 2.2 0 0 0 2.2 2.2h11.6a2.2 2.2 0 0 0 2.2-2.2v-2.6';
const BEHIND = 'M15.6 5.9A2.2 2.2 0 0 0 13.4 3.7H5.9a2.2 2.2 0 0 0-2.2 2.2v7.5a2.2 2.2 0 0 0 2.2 2.2';
const diamond = (x: number, y: number, r: number) => `M${x} ${y - r}l${r} ${r}-${r} ${r}-${r}-${r}z`;

export function drawScenes(p: Pen): Record<UiIconName, string> {
  /** Lines of text: `y` is their middle. */
  const rows = (c: IconHue, ...at: [x: number, y: number, w: number][]) => p.quiet(c, at.map(([x, y, w]) => `M${x} ${y}h${w}`).join(''));
  const gem = (c: IconHue, x: number, y: number, r: number) => p.shape(c, diamond(x, y, r), [x, y + r, x, y - r]);
  const spots = p.flat('slate', disc(5, 12, 2), disc(12, 12, 2), disc(19, 12, 2));
  const pane = p.frame('slate', 3, 4, 18, 16, 2.8);
  const tile = p.frame('slate', 3.5, 3.5, 17, 17, 2.8);
  const flatBox = (c: IconHue, x: number, y: number, w: number, h: number) => p.flat(c, `M${x + 1} ${y}h${w - 2}a1 1 0 0 1 1 1v${h - 2}a1 1 0 0 1-1 1h${2 - w}a1 1 0 0 1-1-1v${2 - h}a1 1 0 0 1 1-1z`);
  const dashed = (body: string) => body.replace(/\/>/g, ' stroke-dasharray="3 3"/>');
  const upright = (x: number) => p.rail('slate', `M${x} 3.5v17`);
  const level = (y: number) => p.rail('slate', `M3.5 ${y}h17`);

  return {
    // State and small marks
    alert: p.shape('orange', TRIANGLE, MIDDLE) + p.mark('orange', 'M12 9.4v4') + p.dab('orange', disc(12, 16.7, 1.15)),
    info: p.disc('blue', 12, 12, 8.8) + p.mark('blue', 'M12 11.6v4.6') + p.dab('blue', disc(12, 8, 1.2)),
    check: p.quiet('green', 'M5 12.7l4.5 4.5L19 7', 1.25).replace(/<path/g, '<path pathLength="1"'),
    dot: p.disc('blue', 12, 12, 4.8),
    dots: spots,
    more: spots,
    moreVertical: p.flat('slate', disc(12, 5.2, 1.7), disc(12, 12, 1.7), disc(12, 18.8, 1.7)),
    grip: p.flat('slate', ...[6, 12, 18].flatMap((y) => [disc(9, y, 1.5), disc(15, y, 1.5)])),
    spinner: p.quiet('slate', disc(12, 12, 8.4)).replace('/>', ' opacity=".35"/>') + p.quiet('blue', 'M20.4 12A8.4 8.4 0 0 0 12 3.6', 1.15),
    noneMark: p.quiet('slate', disc(12, 12, 8.2)) + p.quiet('red', 'M6.6 17.4 17.4 6.6', 1.1),
    chevron: p.quiet('slate', 'm6.8 9.6 5.2 5.2 5.2-5.2'),
    chevronRight: p.quiet('slate', 'm9.6 6.8 5.2 5.2-5.2 5.2'),
    chevronUp: p.quiet('slate', 'm6.8 14.4 5.2-5.2 5.2 5.2'),

    // Screens
    mobile: p.box('teal', 6.9, 2.8, 10.2, 18.4, 2.8) + p.mark('teal', 'M10.9 17.8h2.2'),
    tablet: p.box('teal', 4.2, 3.2, 15.6, 17.6, 2.6) + p.mark('teal', 'M10.8 17.4h2.4'),
    desktop: p.rail('slate', 'M12 17v3.2M8.2 20.6h7.6') + p.box('teal', 2.8, 3.8, 18.4, 12.9, 2.6) + p.mark('teal', 'M6.4 13.2h11.2'),
    base: p.box('blue', 3, 15, 18, 5.4, 1.8) + p.line('teal', 'M6.2 10.7h11.6') + p.line('green', 'M9 6.2h6'),
    eye: p.shape('teal', LENS, [0, 12, 24, 12]) + p.disc('indigo', 12, 12, 3),
    fullscreen: p.line('green', 'M4 9.5V6a2 2 0 0 1 2-2h3.5M20 14.5V18a2 2 0 0 1-2 2h-3.5') + p.line('teal', 'M14.5 4H18a2 2 0 0 1 2 2v3.5M9.5 20H6a2 2 0 0 1-2-2v-3.5'),
    fullscreenExit: p.line('green', 'M9.5 4v3.5a2 2 0 0 1-2 2H4M14.5 20v-3.5a2 2 0 0 1 2-2H20') + p.line('teal', 'M14.5 4v3.5a2 2 0 0 0 2 2H20M9.5 20v-3.5a2 2 0 0 0-2-2H4'),
    width: p.rail('slate', 'M4.5 12h15') + p.line('blue', 'M7 8 3 12l4 4M17 8l4 4-4 4'),
    ruler: p.box('amber', 2.8, 7, 18.4, 10, 2.2) + p.mark('amber', 'M7 7.6v3.2M10.4 7.6v4.8M13.7 7.6v3.2M17 7.6v4.8'),

    // Actions
    code: p.line('indigo', 'M7.6 7 2.8 12l4.8 5M16.4 7l4.8 5-4.8 5') + p.rail('pink', 'M13.6 4.8l-3.2 14.4'),
    import: p.rail('slate', TRAY) + moving(p.line('green', 'M12 3.6v11M7.6 10.5l4.4 4.4 4.4-4.4')),
    export: p.rail('slate', TRAY) + moving(p.line('blue', 'M12 15V4M7.6 8.2 12 3.8l4.4 4.4')),
    upload: p.rail('slate', 'M4.5 20.3h15') + moving(p.shape('blue', 'M12 3 18.8 10h-3.7v5.6a1 1 0 0 1-1 1H9.9a1 1 0 0 1-1-1V10H5.2z', MIDDLE)),
    undo: p.rail('blue', 'M4.6 9h9.7a5.3 5.3 0 0 1 0 10.6H11') + p.line('blue', 'M8.7 13.6 4 9l4.7-4.6'),
    redo: p.rail('blue', 'M19.4 9H9.7a5.3 5.3 0 0 0 0 10.6H13') + p.line('blue', 'm15.3 13.6 4.7-4.6-4.7-4.6'),
    reset: p.rail('orange', 'M4 12.5a8 8 0 1 0 2.2-6L4.4 8.3') + p.line('orange', 'M4 3.9v4.7h4.7'),
    refresh: p.rail('teal', 'M19.4 9.8A8 8 0 0 0 5.2 7.7') + p.line('teal', 'M20 4.5v5.4h-5.4') + p.rail('blue', 'M4.6 14.2a8 8 0 0 0 14.2 2.1') + p.line('blue', 'M4 19.5v-5.4h5.4'),
    history: p.rail('indigo', 'M3.6 12.4a8.5 8.5 0 1 0 2.7-6.6L3.9 8.2') + p.line('indigo', 'M3.5 3.8v4.7h4.7') + p.line('orange', 'M12 7.6v4.7l3.1 1.9'),
    clock: p.disc('indigo', 12, 12, 8.8) + p.mark('indigo', 'M12 7v5.3l3.3 1.9'),
    search: p.rail('slate', 'm15.7 15.7 4.7 4.7', 1.25) + p.disc('teal', 10.5, 10.5, 6.7) + p.mark('teal', 'M7.3 10.2a3.2 3.2 0 0 1 2.9-2.9', 0.9),
    close: p.quiet('slate', 'M6.5 6.5l11 11M17.5 6.5l-11 11'),
    plus: p.quiet('green', 'M12 5v14M5 12h14', 1.15),
    minus: p.quiet('orange', 'M5 12h14', 1.15),
    trash: p.shape('red', BIN, MIDDLE) + p.mark('red', 'M10.2 11.7v5.4M13.8 11.7v5.4') + moving(p.line('red', LID)),
    copy: p.rail('blue', BEHIND) + moving(p.box('blue', 8.3, 8.3, 12, 12, 2.4) + p.mark('blue', 'M11.9 12.8h4.8M11.9 16h2.8')),
    duplicate: p.rail('green', BEHIND) + moving(p.box('green', 8.3, 8.3, 12, 12, 2.4) + p.mark('green', 'M14.3 11.7v5.2M11.7 14.3h5.2')),
    cut: p.rail('slate', 'M8.4 15 16.6 4M15.6 15 7.4 4') + p.disc('red', 6.6, 17.5, 2.7) + p.disc('red', 17.4, 17.5, 2.7),
    paste: p.box('orange', 4.6, 4.7, 14.8, 16.1, 2.6) + p.mark('orange', 'M8.6 11.8h6.8M8.6 15.8h4.2') + moving(p.box('slate', 8.5, 2.7, 7, 4.5, 1.5)),
    swap: p.line('blue', 'M4 8.2h14.5M14.7 4.4l3.9 3.8-3.9 3.8') + p.line('orange', 'M20 15.8H5.5M9.3 12l-3.9 3.8 3.9 3.8'),
    arrowUp: p.line('blue', 'M12 19.5V5M6 10.7l6-6 6 6'),
    arrowLeft: p.line('blue', 'M19.5 12H5M10.7 6l-6 6 6 6'),
    arrowRight: p.line('blue', 'M4.5 12H19M13.3 6l6 6-6 6'),
    move: p.rail('slate', 'M12 4.5v15M4.5 12h15') + p.line('blue', 'M9.2 5.7 12 2.9l2.8 2.8M9.2 18.3l2.8 2.8 2.8-2.8M5.7 9.2 2.9 12l2.8 2.8M18.3 9.2l2.8 2.8-2.8 2.8'),
    external: p.rail('slate', 'M10.2 5.5H6.5a2.5 2.5 0 0 0-2.5 2.5v9.5A2.5 2.5 0 0 0 6.5 20H16a2.5 2.5 0 0 0 2.5-2.5v-3.7') + p.line('blue', 'M14.3 3.8h5.9v5.9M19.8 4.2l-8.3 8.3'),
    shrink: p.line('orange', 'M4.3 13.7h6v6M9.9 14.1l-6.4 6.4') + p.line('blue', 'M19.7 10.3h-6v-6M14.1 9.9l6.4-6.4'),
    scale: p.rail('slate', 'M5 19 19 5') + p.line('blue', 'M13.5 4H20v6.5M10.5 20H4v-6.5'),
    send: p.shape('green', PLANE) + p.mark('green', 'M10.6 13.4 15.4 8.6'),
    pin: p.rail('slate', 'M12 15.5v5.2') + p.shape('orange', 'M8.3 3.3h7.4a.7.7 0 0 1 .6.9l-1 5 2.3 2.5a1.5 1.5 0 0 1 .4 1v1.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-1.5a1.5 1.5 0 0 1 .4-1l2.3-2.5-1-5a.7.7 0 0 1 .6-.9z', MIDDLE),
    star: p.shape('amber', STAR, MIDDLE),
    lock: p.rail('slate', 'M7.9 10V7.5a4.1 4.1 0 0 1 8.2 0V10') + p.box('amber', 4.7, 10.2, 14.6, 10.5, 2.6) + p.mark('amber', 'M12 14.4v2.3', 1.3),
    link: p.line('blue', 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1') + p.line('teal', 'M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1'),
    unlink: p.line('blue', 'M15.2 14.9a4.5 4.5 0 0 0 1.2-.9l3-3a4.5 4.5 0 0 0-6.4-6.4l-.8.8') + p.line('teal', 'M8.8 9.1a4.5 4.5 0 0 0-1.2.9l-3 3a4.5 4.5 0 0 0 6.4 6.4l.8-.8') + p.quiet('red', 'M4.6 4.6l14.8 14.8'),
    inspect: p.rail('slate', 'M20 9.7V6.6A2.6 2.6 0 0 0 17.4 4H6.6A2.6 2.6 0 0 0 4 6.6v10.8A2.6 2.6 0 0 0 6.6 20h3') + p.shape('blue', 'M12.3 11.5 20.7 14.6a.7.7 0 0 1 0 1.3l-3.2 1.4a.8.8 0 0 0-.4.4l-1.4 3.2a.7.7 0 0 1-1.3 0L11.3 12.5a.8.8 0 0 1 1-1z', [11, 11, 19, 19]),
    target: p.rail('slate', 'M12 2.5v3.7M12 17.8v3.7M2.5 12h3.7M17.8 12h3.7') + p.line('red', disc(12, 12, 6.4)) + p.flat('red', disc(12, 12, 2.5)),

    // Panels and places
    style: p.rail('slate', 'M3.5 6h8.3M19.2 6h1.3M3.5 12h1.3M12.2 12h8.3M3.5 18h8.3M19.2 18h1.3') + p.disc('pink', 15.5, 6, 2.6) + p.disc('amber', 8.5, 12, 2.6) + p.disc('teal', 15.5, 18, 2.6),
    settings: p.shape('slate', GEAR) + p.disc('blue', 12, 12, 3),
    layers: p.line('teal', 'M3.6 16.2 12 20.7l8.4-4.5') + p.line('blue', 'M3.6 12 12 16.5 20.4 12') + moving(p.shape('indigo', 'M11.4 3.2a1.3 1.3 0 0 1 1.2 0l7.5 4a.7.7 0 0 1 0 1.2l-7.5 4a1.3 1.3 0 0 1-1.2 0l-7.5-4a.7.7 0 0 1 0-1.2z', MIDDLE)),
    blocks: p.box('blue', 3.3, 3.3, 7.4, 7.4, 2.2) + p.box('pink', 13.3, 3.3, 7.4, 7.4, 2.2) + p.box('green', 3.3, 13.3, 7.4, 7.4, 2.2) + p.box('orange', 13.3, 13.3, 7.4, 7.4, 2.2),
    grid: p.box('blue', 3.7, 3.7, 7, 7, 1.2) + p.box('teal', 13.3, 3.7, 7, 7, 1.2) + p.box('teal', 3.7, 13.3, 7, 7, 1.2) + p.box('blue', 13.3, 13.3, 7, 7, 1.2),
    layout: p.box('indigo', 3, 4, 6, 16, 1.9) + p.box('teal', 11.6, 4, 9.4, 6.7, 1.9) + p.box('blue', 11.6, 13.3, 9.4, 6.7, 1.9),
    panelLeft: pane + flatBox('blue', 5.5, 6.5, 4.8, 11),
    panelRight: pane + flatBox('blue', 13.7, 6.5, 4.8, 11),
    panelTop: pane + flatBox('blue', 5.5, 6.5, 13, 4.2),
    panelBottom: pane + flatBox('blue', 5.5, 13.3, 13, 4.2),
    devtools: p.box('indigo', 2.8, 3.8, 18.4, 16.4, 3) + p.mark('indigo', 'm7 8.3 3.3 3.3L7 14.9M12.6 15.3h4.4'),
    viewCompact: p.flat('blue', disc(4.7, 4.8, 1.6)) + p.flat('pink', disc(4.7, 9.6, 1.6)) + p.flat('green', disc(4.7, 14.4, 1.6)) + p.flat('orange', disc(4.7, 19.2, 1.6)) + rows('slate', [9.5, 4.8, 10.5], [9.5, 9.6, 10.5], [9.5, 14.4, 10.5], [9.5, 19.2, 10.5]),
    viewPictures: p.box('pink', 3.3, 3.3, 7.6, 9.8, 1.9) + p.box('amber', 13.3, 3.3, 7.4, 5.8, 1.9) + p.box('teal', 3.3, 15.6, 7.6, 5.1, 1.9) + p.box('blue', 13.3, 11.6, 7.4, 9.1, 1.9),
    viewShelf: p.box('orange', 3, 4, 10.3, 16, 2.2) + p.line('teal', 'M16.8 4.5v15') + p.line('blue', 'M20.7 4.5v15'),
    card: p.box('blue', 2.8, 5, 18.4, 14, 2.8) + p.dab('blue', disc(8, 12, 2.5)) + p.mark('blue', 'M13.2 10.2h4.6M13.2 13.9h2.8'),
    sun: p.line('orange', 'M12 2.6v1.6M12 19.8v1.6M2.6 12h1.6M19.8 12h1.6M5.3 5.3l1.2 1.2M17.5 17.5l1.2 1.2M5.3 18.7l1.2-1.2M17.5 6.5l1.2-1.2') + p.disc('amber', 12, 12, 4.5),
    moon: p.shape('indigo', CRESCENT) + p.flat('amber', 'M17.6 2.8l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z'),
    palette: p.shape('purple', PALETTE) + p.flat('amber', disc(7.5, 11.6, 1.5)) + p.flat('pink', disc(10.4, 7.4, 1.5)) + p.flat('green', disc(15.2, 7.7, 1.5)),
    look: p.box('indigo', 2.8, 3.8, 18.4, 16.4, 3) + p.mark('indigo', 'M3.6 8.9h16.8M11.2 9.4v10') + p.flat('amber', 'M14.5 12h3a1 1 0 0 1 1 1v2.4a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V13a1 1 0 0 1 1-1z'),
    review: p.box('blue', 2.6, 3, 12.8, 17, 2.6) + p.mark('blue', 'M5.800 7h6') + p.shape('amber', 'M12.6 9H19a2.6 2.6 0 0 1 2.6 2.6v3.6a2.6 2.6 0 0 1-2.6 2.6h-.4v3l-3.4-3h-2.6a2.6 2.6 0 0 1-2.6-2.6v-3.6A2.6 2.6 0 0 1 12.6 9z', [9.8, 9, 21.6, 20]) + p.dab('amber', disc(14, 13.4, 1.1), disc(17.6, 13.4, 1.1)),
    shapes: p.shape('green', 'M6.6 3.9a1.1 1.1 0 0 1 1.9 0l2.9 5a1.1 1.1 0 0 1-1 1.6H4.7a1.1 1.1 0 0 1-1-1.6z', [7.5, 12, 7.5, 0]) + p.disc('pink', 17, 7, 3.6) + p.box('blue', 3.7, 13.7, 7.1, 7, 1.8) + gem('orange', 17, 17.2, 4),
    studio: p.box('indigo', 2.5, 3.8, 19, 16.4, 3) + p.mark('indigo', 'M3.3 8.4h17.4M9.5 11.7 7 14.2l2.5 2.5M14.5 11.7l2.5 2.5-2.5 2.5'),
    guide: p.shape('green', SHIELD, MIDDLE) + p.mark('green', 'm8.5 12 2.5 2.5 4.6-4.7'),
    release: p.shape('pink', TAG) + p.dab('pink', disc(16.2, 7.8, 1.6)),
    keyboard: p.box('slate', 2.4, 5.6, 19.2, 12.8, 2.8) + p.dab('slate', ...[6.5, 10.2, 13.8, 17.5].map((x) => disc(x, 9.9, 1.15))) + p.mark('slate', 'M8 14.5h8'),

    // Files and versions
    folder: p.shape('amber', FOLDER, [1, 19.2, 23, 6]) + p.mark('amber', 'M3.8 10.3h16.4'),
    mail: p.box('blue', 2.8, 4.8, 18.4, 14.4, 2.8) + p.mark('blue', 'm4 7.3 6.7 4.8a2.3 2.3 0 0 0 2.6 0L20 7.3'),
    inbox: p.shape('teal', 'M7 4.6h10a2 2 0 0 1 1.9 1.4l2.2 7v4.4a2.2 2.2 0 0 1-2.2 2.2H5.1a2.2 2.2 0 0 1-2.2-2.2V13L5.1 6A2 2 0 0 1 7 4.6z', [0, 12.9, 24, 12.9]) + p.mark('teal', 'M3.6 13h4.6l1.5 2.6h4.6l1.5-2.6h4.6'),
    zip: p.box('amber', 3.4, 8.3, 17.2, 12.2, 2.2) + p.line('orange', 'M4 7.9l1.7-3.2a1.5 1.5 0 0 1 1.3-.8h10a1.5 1.5 0 0 1 1.3.8L20 7.9') + p.mark('amber', 'M12 11.5v5.3M9.4 14.4l2.6 2.6 2.6-2.6'),
    vscode: p.line('teal', 'M16 7.3 3.8 15.8M16 16.7 3.8 8.2') + p.shape('blue', 'M16.2 3.3l3.9 1.8a1.5 1.5 0 0 1 .9 1.4v11a1.5 1.5 0 0 1-.9 1.4l-3.9 1.8a.5.5 0 0 1-.7-.4V3.7a.5.5 0 0 1 .7-.4z', [15, 24, 22, 0]),
    branch: p.rail('slate', 'M6.3 8v8M17.7 10c0 4.6-6.2 3.7-9.7 7') + p.disc('blue', 6.3, 5.4, 2.6) + p.disc('green', 17.7, 7.2, 2.6) + p.disc('orange', 6.3, 18.6, 2.6),
    merge: p.rail('slate', 'M6.3 8v8M6.5 8c.4 2.8 3.4 4 8.4 4') + p.disc('blue', 6.3, 5.4, 2.6) + p.disc('purple', 17.7, 12, 2.6) + p.disc('orange', 6.3, 18.6, 2.6),
    commit: p.rail('slate', 'M2.7 12h5M16.3 12h5') + p.disc('orange', 12, 12, 4.2),
    compare: p.box('red', 3, 4, 7.8, 16, 2.2) + p.box('green', 13.2, 4, 7.8, 16, 2.2) + p.mark('red', 'M5 12h3.8') + p.mark('green', 'M15 12h4.2M17.1 9.9v4.2'),
    component: gem('purple', 12, 6, 3.5) + gem('purple', 12, 18, 3.5) + gem('pink', 6, 12, 3.5) + gem('pink', 18, 12, 3.5),
    instance: p.shape('purple', 'M10.9 4.2a1.6 1.6 0 0 1 2.2 0l6.7 6.7a1.6 1.6 0 0 1 0 2.2l-6.7 6.7a1.6 1.6 0 0 1-2.2 0l-6.7-6.7a1.6 1.6 0 0 1 0-2.2z', MIDDLE),
    logic: p.line('orange', 'M8.5 4H7.2A2.2 2.2 0 0 0 5 6.2v3.3L3 12l2 2.5v3.3A2.2 2.2 0 0 0 7.2 20h1.3M15.5 4h1.3A2.2 2.2 0 0 1 19 6.2v3.3l2 2.5-2 2.5v3.3a2.2 2.2 0 0 1-2.2 2.2h-1.3') + p.flat('pink', disc(12, 12, 2)),
    loop: p.rail('teal', 'M4 11.5v-1a5 5 0 0 1 5-5h10') + p.line('teal', 'M16.5 2.5 19.7 5.5l-3.2 3') + p.rail('indigo', 'M20 12.5v1a5 5 0 0 1-5 5H5') + p.line('indigo', 'M7.5 21.5l-3.2-3 3.2-3'),
    data: p.shape('indigo', 'M4.5 5.7v12.6c0 1.5 3.4 2.7 7.5 2.7s7.5-1.2 7.5-2.7V5.7z', MIDDLE) + p.shape('teal', 'M4.5 5.7a7.5 2.7 0 1 1 15 0a7.5 2.7 0 1 1-15 0z') + p.mark('indigo', 'M5.3 12.9c1 .9 3.6 1.6 6.7 1.6s5.7-.7 6.7-1.6'),
    preset: p.quiet('indigo', disc(12, 12, 8.3)) + p.flat('orange', 'M12 6.5a5.5 5.5 0 0 0 0 11z'),

    // Arranging: an axis, and what stands against it
    alignLeft: upright(4) + p.box('blue', 7.7, 5.8, 12.5, 4.4, 1.4) + p.box('teal', 7.7, 13.8, 8, 4.4, 1.4),
    alignRight: upright(20) + p.box('blue', 3.8, 5.8, 12.5, 4.4, 1.4) + p.box('teal', 8.3, 13.8, 8, 4.4, 1.4),
    alignCenter: upright(12) + p.box('blue', 4.8, 5.8, 14.4, 4.4, 1.4) + p.box('teal', 7.5, 13.8, 9, 4.4, 1.4),
    alignJustify: rows('blue', [4, 5.7, 16], [4, 14.1, 16]) + rows('slate', [4, 9.9, 16], [4, 18.3, 10]),
    textLeft: rows('blue', [4, 5.7, 16], [4, 14.1, 16]) + rows('slate', [4, 9.9, 10], [4, 18.3, 10]),
    textCenter: rows('blue', [4, 5.7, 16], [4, 14.1, 16]) + rows('slate', [7, 9.9, 10], [7, 18.3, 10]),
    textRight: rows('blue', [4, 5.7, 16], [4, 14.1, 16]) + rows('slate', [10, 9.9, 10], [10, 18.3, 10]),
    vTop: level(4) + p.box('blue', 5.8, 7.7, 4.4, 12.5, 1.4) + p.box('teal', 13.8, 7.7, 4.4, 8, 1.4),
    vMiddle: level(12) + p.box('blue', 5.8, 4.8, 4.4, 14.4, 1.4) + p.box('teal', 13.8, 7.5, 4.4, 9, 1.4),
    vBottom: level(20) + p.box('blue', 5.8, 3.8, 4.4, 12.5, 1.4) + p.box('teal', 13.8, 8.3, 4.4, 8, 1.4),
    iconLeft: p.box('pink', 3, 6.7, 7.4, 10.6, 2.2) + rows('slate', [14, 8, 6.5], [14, 12, 6.5], [14, 16, 4]),
    iconRight: p.box('pink', 13.6, 6.7, 7.4, 10.6, 2.2) + rows('slate', [3.5, 8, 6.5], [3.5, 12, 6.5], [3.5, 16, 4]),
    iconTop: p.box('pink', 7.3, 3, 9.4, 7.8, 2.2) + rows('slate', [5, 15, 14], [8, 19.5, 8]),
    iconBottom: p.box('pink', 7.3, 13.2, 9.4, 7.8, 2.2) + rows('slate', [5, 4.5, 14], [8, 9, 8]),
    rowCols: p.box('blue', 3, 4.7, 7.7, 14.6, 2.2) + p.box('teal', 13.3, 4.7, 7.7, 14.6, 2.2),
    rowStack: p.box('blue', 4.2, 3, 15.6, 7.7, 2.2) + p.box('teal', 4.2, 13.3, 15.6, 7.7, 2.2),
    group: p.rail('slate', 'M4 7.8V5.5A1.5 1.5 0 0 1 5.5 4h2.3M16.2 4h2.3A1.5 1.5 0 0 1 20 5.5v2.3M20 16.2v2.3a1.5 1.5 0 0 1-1.5 1.5h-2.3M7.8 20H5.5A1.5 1.5 0 0 1 4 18.5v-2.3') + p.box('blue', 7.8, 7.3, 8.4, 3.8, 1.2) + p.box('teal', 7.8, 13.2, 8.4, 3.8, 1.2),
    ungroup: p.box('blue', 3.2, 3.7, 11.3, 6.3, 2) + p.box('orange', 9.5, 14, 11.3, 6.3, 2),
    padH: p.line('orange', 'M4 4.5v15M20 4.5v15') + p.box('blue', 8.3, 8, 7.4, 8, 1.6),
    padV: p.line('orange', 'M4.5 4h15M4.5 20h15') + p.box('blue', 8, 8.3, 8, 7.4, 1.6),
    padT: p.line('orange', 'M4.5 4h15') + p.box('blue', 7, 8.7, 10, 11, 1.9),
    padB: p.line('orange', 'M4.5 20h15') + p.box('blue', 7, 4.3, 10, 11, 1.9),
    padL: p.line('orange', 'M4 4.5v15') + p.box('blue', 8.7, 7, 11, 10, 1.9),
    padR: p.line('orange', 'M20 4.5v15') + p.box('blue', 4.3, 7, 11, 10, 1.9),
    gap: p.box('blue', 2.8, 4.7, 5.7, 14.6, 1.8) + p.box('blue', 15.5, 4.7, 5.7, 14.6, 1.8) + p.line('orange', 'M12 9v6'),
    outline: dashed(p.quiet('blue', 'M6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11A2.5 2.5 0 0 1 6.5 4z')),
    sides: dashed(p.quiet('slate', 'M4 8.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8.5')) + p.line('purple', 'M4 4.2h16'),
    radius: p.line('purple', 'M4.5 19.5V11.5a7 7 0 0 1 7-7h8', 1.15),
    radiusTL: p.line('purple', 'M5 14.5V11.5A6.5 6.5 0 0 1 11.5 5h3', 1.15) + p.flat('slate', disc(5, 19, 1.3), disc(19, 5, 1.3)),
    radiusTR: p.line('purple', 'M9.5 5h3A6.5 6.5 0 0 1 19 11.5v3', 1.15) + p.flat('slate', disc(5, 5, 1.3), disc(19, 19, 1.3)),
    radiusBR: p.line('purple', 'M19 9.5v3a6.5 6.5 0 0 1-6.5 6.5h-3', 1.15) + p.flat('slate', disc(19, 5, 1.3), disc(5, 19, 1.3)),
    radiusBL: p.line('purple', 'M14.5 19h-3A6.5 6.5 0 0 1 5 12.5v-3', 1.15) + p.flat('slate', disc(5, 5, 1.3), disc(19, 19, 1.3)),
    corners: p.line('purple', 'M4 9V7.5A3.5 3.5 0 0 1 7.5 4H9M20 15v1.5a3.5 3.5 0 0 1-3.5 3.5H15') + p.line('pink', 'M15 4h1.5A3.5 3.5 0 0 1 20 7.5V9M9 20H7.5A3.5 3.5 0 0 1 4 16.5V15'),

    // Text: letters in the text's own colour, what happens to them in another
    lineHeight: p.rail('blue', 'M4 4h16M4 20h16') + p.line('text', 'M8.6 16 12 7.8l3.4 8.2M9.9 13.3h4.2'),
    letterSpacing: p.rail('blue', 'M3.3 4v16M20.7 4v16') + p.line('text', 'M7.7 16.5 12 7l4.3 9.5M9.3 13.3h5.4'),
    fontSize: p.line('text', 'M3.5 7.5V5h10.5v2.5M8.7 5v14M6.5 19H11') + p.rail('blue', 'M15 13v-1.8h6V13M18 11.2V19M16.7 19h2.6'),
    italic: p.line('text', 'M10 4.5h8M6 19.5h8') + p.rail('blue', 'M14 4.5l-4 15'),
    underline: p.line('text', 'M7 4v6.5a5 5 0 0 0 10 0V4') + p.rail('blue', 'M5 20h14'),
    strike: p.line('text', 'M16 7.5A3.7 3.7 0 0 0 12.5 5h-1A3.5 3.5 0 0 0 8 8.5M8 16a3.5 3.5 0 0 0 3.5 3h1a3.5 3.5 0 0 0 3.5-3.3') + p.rail('red', 'M4 12h16'),
    caseUpper: p.line('text', 'M2.8 18 7 6l4.2 12M4.2 14.2h5.6') + p.rail('blue', 'M14.5 18V6h3.2a3 3 0 0 1 0 6h-3.2 3.7a3 3 0 0 1 0 6z'),
    superscript: p.line('text', 'm3.5 8.5 8 10M11.5 8.5l-8 10') + p.rail('blue', 'M15.5 6c0-1.3 1.1-2.2 2.4-2.2s2.4.8 2.4 2c0 1.9-4.7 2.7-4.7 4.9h4.9'),
    subscript: p.line('text', 'm3.5 5.5 8 10M11.5 5.5l-8 10') + p.rail('blue', 'M15.5 15.7c0-1.3 1.1-2.2 2.4-2.2s2.4.8 2.4 2c0 1.9-4.7 2.7-4.7 4.9h4.9'),
    'text-color': p.line('text', 'M7 14.8 12 4.2l5 10.6M8.7 11.5h6.6') + p.flat('red', 'M5 18.4h3.8v3.2H5a1.3 1.3 0 0 1-1.3-1.3v-.6A1.3 1.3 0 0 1 5 18.4z') + p.flat('amber', 'M8.8 18.4h6.4v3.2H8.8z') + p.flat('blue', 'M15.2 18.4H19a1.3 1.3 0 0 1 1.3 1.3v.6a1.3 1.3 0 0 1-1.3 1.3h-3.8z'),
    'clear-format': p.line('text', 'M5.5 5h12M11.5 5l-3 14') + p.rail('red', 'M14.5 14.5l5.5 5.5M20 14.5 14.5 20'),
    highlight: p.shape('pink', 'M14 4.3a1.4 1.4 0 0 1 2 0l3.9 3.9a1.4 1.4 0 0 1 0 2l-6.7 6.7a1.5 1.5 0 0 1-1 .4H8.3a1.4 1.4 0 0 1-1-.4l-.5-.5a1.4 1.4 0 0 1-.4-1v-3.1a1.5 1.5 0 0 1 .4-1z', [5, 19, 20, 4]) + p.mark('pink', 'm11.3 7.7 5.3 5.3') + p.rail('amber', 'M4 20.7h16', 1.2),
    wrap: rows('slate', [4, 5.5, 16], [4, 18.7, 3.5]) + p.line('blue', 'M4 12h12.8a3.35 3.35 0 0 1 0 6.7h-4.8M14.6 16l-2.8 2.7 2.8 2.7'),
    indent: rows('slate', [4, 5, 16], [11, 9.7, 9], [11, 14.4, 9], [4, 19.1, 16]) + p.flat('blue', 'M3.8 8.6 8 12l-4.2 3.5z'),
    format: rows('slate', [4, 5, 16], [4, 19.1, 16]) + rows('indigo', [8.5, 9.7, 11.5]) + rows('pink', [8.5, 14.4, 11.5]),
    'list-bullet': rows('slate', [10, 6, 10], [10, 12, 10], [10, 18, 10]) + p.flat('red', disc(5, 6, 1.8)) + p.flat('orange', disc(5, 12, 1.8)) + p.flat('blue', disc(5, 18, 1.8)),
    'list-number': rows('slate', [10.5, 7, 9.5], [10.5, 12, 9.5], [10.5, 17, 9.5]) + p.quiet('blue', 'M3.9 5.7 5.7 4.5V10.5') + p.quiet('orange', 'M3.7 14.9a1.7 1.7 0 0 1 3.3.4c0 1.5-3.3 2.2-3.3 4.2h3.5'),
    'list-gap': rows('slate', [10.5, 6, 9.5], [10.5, 12, 9.5], [10.5, 18, 9.5]) + p.flat('orange', 'M4.9 3.1 7.6 6.9H2.2z', 'M4.9 20.9 2.2 17.1h5.4z', 'M4 8.7h1.8v6.6H4z'),

    // What an email is made of
    tSection: p.rail('slate', 'M5.3 3.5v17M18.7 3.5v17M3.5 5.3h17M3.5 18.7h17') + p.box('blue', 8.5, 8.5, 7, 7, 1.4),
    tColumn: p.box('indigo', 3.9, 3.4, 16.2, 17.2, 2.8) + p.mark('indigo', 'M12 4v16'),
    tGroup: p.box('indigo', 3.4, 5, 7.2, 14, 2.2) + p.box('teal', 13.4, 5, 7.2, 14, 2.2),
    tWrapper: p.frame('purple', 3, 4, 18, 16, 3) + p.box('purple', 7.4, 8.3, 9.2, 7.4, 1.5),
    tBody: p.box('blue', 4.2, 2.7, 15.6, 18.6, 3) + p.mark('blue', 'M8.3 7.6h7.4M8.3 12h7.4M8.3 16.4h3.7'),
    tHero: p.box('orange', 2.7, 4.5, 18.6, 15, 3) + p.mark('orange', 'M7 10.2h10', 1.2) + p.mark('orange', 'M9.3 14.3h5.4'),
    tText: p.line('blue', 'M5 7.3V5h14v2.3M12 5v14M9.3 19h5.4', 1.1),
    tImage: p.box('pink', 2.8, 4.2, 18.4, 15.6, 3) + p.flat('amber', disc(8.3, 9.3, 1.9)) + p.mark('pink', 'm3.9 17.4 4.2-3.8a1.5 1.5 0 0 1 2 0l2.3 2.1 2-1.9a1.5 1.5 0 0 1 2.1 0l3.6 3.4'),
    tButton: p.box('green', 2.5, 6.8, 19, 10.4, 5.2) + p.mark('green', 'M8.2 12h7.6', 1.1),
    tDivider: rows('slate', [7.5, 6.5, 9], [7.5, 17.5, 9]) + p.line('orange', 'M3.5 12h17'),
    tSpacer: p.rail('slate', 'M4 12h16') + p.line('orange', 'M12 8.7V3.3M8.9 6.2l3.1-3 3.1 3M12 15.3v5.4M8.9 17.8l3.1 3 3.1-3'),
    tSocial: p.rail('slate', 'm8.5 10.8 7-3.5M8.5 13.2l7 3.5') + p.disc('blue', 6, 12, 2.9) + p.disc('pink', 18, 6, 2.9) + p.disc('teal', 18, 18, 2.9),
    tTable: p.box('green', 2.8, 4, 18.4, 16, 2.8) + p.mark('green', 'M3.5 9.6h17M3.5 14.8h17M9.7 9.6v9.8'),
    tRaw: p.line('indigo', 'm8.3 6.5-5.2 5.5 5.2 5.5M15.7 6.5l5.2 5.5-5.2 5.5', 1.1),
    tQuote: p.shape('orange', 'M5 6.5h4a1.3 1.3 0 0 1 1.3 1.3v4.4c0 3-1.5 5.1-4.2 6a.9.9 0 0 1-.7-1.7c1.3-.6 2-1.6 2.1-3H5a1.3 1.3 0 0 1-1.3-1.3V7.8A1.3 1.3 0 0 1 5 6.5z', [3.5, 14, 10.5, 6.5]) + p.shape('orange', 'M15 6.5h4a1.3 1.3 0 0 1 1.3 1.3v4.4c0 3-1.5 5.1-4.2 6a.9.9 0 0 1-.7-1.7c1.3-.6 2-1.6 2.1-3H15a1.3 1.3 0 0 1-1.3-1.3V7.8A1.3 1.3 0 0 1 15 6.5z', [13.5, 14, 20.5, 6.5]),
    tPlay: p.box('red', 2.5, 4.3, 19, 15.4, 3.6) + p.dab('red', 'M9.9 8.9a.8.8 0 0 1 1.2-.7l5 3.1a.8.8 0 0 1 0 1.4l-5 3.1a.8.8 0 0 1-1.2-.7z'),
    tNav: p.line('teal', 'M4 6.5h16') + p.line('blue', 'M4 12h16') + p.line('indigo', 'M4 17.5h16'),
    tAccordion: p.box('purple', 3.3, 3.5, 17.4, 6.5, 2) + p.mark('purple', 'm13.4 5.6 2.4 2.4 2.4-2.4') + p.frame('purple', 3.3, 13.2, 17.4, 7.2, 2),
    tCarousel: p.rail('slate', 'M3 8.2v7.6M21 8.2v7.6') + p.box('pink', 6.7, 4.7, 10.6, 14.6, 2.4),
    tHead: rows('blue', [4, 5, 16], [4, 10, 16], [4, 15, 6]) + p.line('green', 'm13.8 17 2.5 2.5 4.7-5'),

    // The PNG fixer's
    rotateLeft: p.rail('blue', 'M4.7 9.3A8 8 0 1 1 6 16.8') + p.line('blue', 'M4 4.4v5.2h5.2'),
    rotateRight: p.rail('blue', 'M19.3 9.3A8 8 0 1 0 18 16.8') + p.line('blue', 'M20 4.4v5.2h-5.2'),
    flipH: p.rail('slate', 'M12 3.5v17') + p.shape('teal', 'M9 7v9.8H3.6z', [9, 24, 9, 0]) + p.shape('blue', 'M15 7v9.8h5.4z', [15, 24, 15, 0]),
    flipV: p.rail('slate', 'M3.5 12h17') + p.shape('teal', 'M7 9h9.8V3.6z', [0, 9, 24, 9]) + p.shape('blue', 'M7 15h9.8v5.4z', [0, 15, 24, 15]),
    fitIn: tile + p.box('pink', 8.2, 8.2, 7.6, 7.6, 1.5),
    fillFrame: tile + p.box('pink', 6.8, 6.8, 10.4, 10.4, 1),
  };
}
