/**
 * How wide a line of text is, from Arial's own advance widths: Word needs a
 * px width for a rounded button, and the compiler runs without a browser
 * (CLI, CI), so nothing can measure it. Wider or narrower families are
 * scaled. An estimate: a few px on the wide side.
 */

/** Arial's advance widths (1/1000 em) for U+0020…U+007E. */
const REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

/** Families noticeably wider or narrower than Arial. */
const FAMILY: [RegExp, number][] = [
  [/verdana|bookman/, 1.17],
  [/montserrat|poppins|raleway/, 1.12],
  [/tahoma|trebuchet|georgia|open sans|segoe/, 1.03],
  [/times|garamond|cambria/, 0.92],
];

function charWidth(c: string, bold: boolean): number {
  const code = c.codePointAt(0)!;
  if (code === 0xa0) return 278;
  if (code >= 32 && code < 127) return (bold ? BOLD : REGULAR)[code - 32];
  // An accented letter is as wide as its base one.
  const base = c.normalize('NFD')[0];
  if (base !== c && base.charCodeAt(0) < 127) return charWidth(base, bold);
  if (code >= 0x2000 && code < 0x2010) return code === 0x200b || code === 0x200c || code === 0x200d ? 0 : 500;
  if (code === 0x2014 || code === 0x2026) return 1000;
  if (code >= 0x2010 && code < 0x2070) return 556;
  // CJK, emoji and arrows take a full em.
  return code >= 0x2190 ? 1000 : 667;
}

export interface TextLook {
  /** px */
  size: number;
  bold?: boolean;
  family?: string;
  /** px between letters */
  spacing?: number;
}

/** Width of one line, px. */
export function textWidth(line: string, look: TextLook): number {
  const first = (look.family || '').split(',')[0].toLowerCase();
  const mono = /courier|mono|consolas|menlo/.test(first);
  const scale = FAMILY.find(([re]) => re.test(first))?.[1] ?? 1;
  let units = 0;
  let count = 0;
  for (const c of line) {
    units += mono ? 600 : charWidth(c, !!look.bold);
    count++;
  }
  return (units / 1000) * scale * look.size + count * (look.spacing ?? 0);
}
