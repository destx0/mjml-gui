/** Reading and writing CSS values: numbers with units, boxes, corners, borders. No DOM. */

export const splitUnit = (value: string): { num: number | null; unit: string } => {
  const match = /^\s*(-?\d*\.?\d+)\s*([a-z%]*)\s*$/i.exec(String(value ?? ''));
  if (!match) return { num: null, unit: '' };
  return { num: parseFloat(match[1]), unit: match[2] };
};

export const round = (n: number, step: number) => {
  const decimals = (String(step).split('.')[1] || '').length;
  return parseFloat((Math.round(n / step) * step).toFixed(decimals));
};

/**
 * Turn what was typed into an attribute value: bare numbers get `unit`,
 * anything else (`auto`, `50%`, `1.5`, `normal`) is kept as typed.
 */
export const normalizeInput = (raw: string, unit: string): string => {
  const text = raw.trim();
  if (!text) return '';
  if (/^-?\d*\.?\d+$/.test(text)) return unit ? `${text}${unit}` : text;
  return text;
};

const UNITS = /^(px|pt|em|rem|ex|ch|%|vw|vh|vmin|vmax|in|cm|mm|pc)?$/i;
const SIZE_WORDS = /^(auto|normal|none|inherit|initial|unset|thin|medium|thick)$/i;
/** Whether a number field can take this as written: sizes, size words, and variables or `calc()`. Sums are worked out first. */
export const isNumberValue = (text: string): boolean =>
  /[${(]/.test(text) ||
  text
    .trim()
    .split(/\s+/)
    .every((part) => part === '' || SIZE_WORDS.test(part) || (splitUnit(part).num !== null && UNITS.test(splitUnit(part).unit)));

/* ---------------------------------------------------------------- boxes */

export type Side = 'top' | 'right' | 'bottom' | 'left';
export const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
export type Box = Record<Side, string>;

export const parseBoxValue = (value: string): Box => {
  const parts = String(value || '').trim().split(/\s+/).filter(Boolean);
  const [top = '0px', right = top, bottom = top, left = right] = parts;
  return { top, right, bottom, left };
};

const pxNum = (value: string) => splitUnit(value).num ?? 0;
/** As a length: a bare number is px; a word (`auto`) stays one. */
export const withPx = (value: string) => (splitUnit(value).num === null ? value || '0px' : splitUnit(value).unit ? value : `${pxNum(value)}px`);

/** CSS shorthand from four sides (shortest form). */
export function boxShorthand(box: Box): string {
  const [t, r, b, l] = SIDES.map((side) => withPx(box[side]));
  if (t === b && r === l) return t === r ? t : `${t} ${r}`;
  if (r === l) return `${t} ${r} ${b}`;
  return `${t} ${r} ${b} ${l}`;
}

/** Every length of a box up or down by `by`, never under 0; a word stays. */
export function moved<K extends string>(box: Record<K, string>, by: number): Record<K, string> {
  const out = { ...box };
  (Object.keys(box) as K[]).forEach((k) => {
    const { num, unit } = splitUnit(box[k]);
    if (num !== null) out[k] = `${Math.max(0, round(num + by, Number.isInteger(num) ? 1 : 0.01))}${unit || 'px'}`;
  });
  return out;
}

/* -------------------------------------------------------------- corners */

export type Corner = 'tl' | 'tr' | 'br' | 'bl';
export const CORNERS: Corner[] = ['tl', 'tr', 'br', 'bl'];

export const parseRadius = (value: string): Record<Corner, string> => {
  const { top, right, bottom, left } = parseBoxValue(value);
  return { tl: top, tr: right, br: bottom, bl: left };
};

/** CSS `border-radius` shorthand from four corners (shortest form). */
export const radiusShorthand = (r: Record<Corner, string>): string => boxShorthand({ top: r.tl, right: r.tr, bottom: r.br, left: r.bl });

/* -------------------------------------------------------------- borders */

export const BORDER_STYLES = ['solid', 'dashed', 'dotted', 'double', 'none'];
export const BORDER_SIDES = ['top', 'right', 'bottom', 'left'] as const;

export function parseBorder(value: string): { width: string; style: string; color: string } {
  const out = { width: '', style: '', color: '' };
  String(value || '')
    .trim()
    .split(/\s+(?![^(]*\))/)
    .filter(Boolean)
    .forEach((part) => {
      if (BORDER_STYLES.includes(part) || ['groove', 'ridge', 'inset', 'outset', 'hidden'].includes(part)) out.style = part;
      else if (/^-?\d*\.?\d+[a-z%]*$/i.test(part)) out.width = part;
      else out.color = part;
    });
  return out;
}

export const borderShorthand = (parts: { width: string; style: string; color: string }) =>
  parts.style === 'none' || (!parts.color && !parts.width && !parts.style) ? '' : `${withPx(parts.width || '1px')} ${parts.style || 'solid'} ${parts.color || '#000000'}`;
