/**
 * The columns of a `<row>` once the width of their place is known: each as
 * wide as a browser's own flexbox would make it, with the gap between them
 * and never in them.
 *
 * - Columns without a width share what's left equally, whatever is in them
 *   (a table alone goes by their text).
 * - The gap is a padding on the column after it. One that has a colour, a
 *   border or a padding of its own there gets an empty cell before it instead,
 *   and so does one that shares the row with others on a phone too, where a
 *   padding would take a larger part of it.
 */
import { MahAttr, MahElement, MahNode, el, getAttr, hasAttr, isElement, text } from './ast';
import { Decl, parseDecls, setStyle } from './css';
import { directiveKind } from './editor/directives';
import { MARK } from './marks';

/** A column's gap (`MARK.colGap`). */
export interface ColGap {
  px: number;
  near: 'left' | 'right';
  /** The columns are under each other on desktop. */
  under: boolean;
  /** On desktop there is a column before it, and it is there itself. */
  desk: boolean;
  /** The same where the row changes, and whether the columns are under each other there. */
  steps: { bp: number; under: boolean; on: boolean }[];
  /** Its cells are placed by a grid's own rules on phones: always a padding. */
  plain?: boolean;
}

export type AddRule = (bp: number, selector: string, decls: Record<string, string>) => void;

const declsOf = (n: MahElement) => parseDecls(getAttr(n, 'style') || '');
const last = (list: Decl[], prop: string) => list.filter((d) => d.prop === prop).pop()?.value;
const decl = (prop: string, value: string): Decl => ({ prop, value, important: false });
const num = (v: string | null | undefined, unit: string): number | undefined => {
  const m = new RegExp(`^\\s*(\\d+(?:\\.\\d+)?)${unit}\\s*$`).exec(v ?? '');
  return m ? Number(m[1]) : undefined;
};
const isCell = (n: MahNode): n is MahElement => isElement(n) && n.name === 'td';
export const hiddenOnDesktop = (td: MahElement) => last(declsOf(td), 'display') === 'none';

export const colGapOf = (td: MahElement): ColGap | undefined => {
  const value = getAttr(td, MARK.colGap);
  return value ? (JSON.parse(value) as ColGap) : undefined;
};

/** Whether a cell's own edge is seen: a colour, a picture, a border, a shadow. */
export function paints(td: MahElement): boolean {
  if (hasAttr(td, 'bgcolor') || hasAttr(td, 'background')) return true;
  return declsOf(td).some((d) => {
    const v = d.value.trim().toLowerCase();
    if (/^background(-color|-image)?$/.test(d.prop)) return !/^(none|transparent|inherit|initial|unset)$/.test(v);
    if (/^border(-(top|right|bottom|left))?$/.test(d.prop)) return !/^(0(px)?|none|initial|unset)\b/.test(v);
    return d.prop === 'box-shadow' && v !== 'none';
  });
}

/** Left and right padding and borders, px. */
function insets(list: Decl[]): number {
  const side = { left: 0, right: 0 };
  const edge = { left: 0, right: 0 };
  for (const d of list) {
    if (d.prop === 'padding') {
      const v = d.value.trim().split(/\s+/);
      side.right = num(v[1] ?? v[0], '(?:px)?') ?? 0;
      side.left = num(v[3] ?? v[1] ?? v[0], '(?:px)?') ?? 0;
    } else if (/^padding-(left|right)$/.test(d.prop)) side[d.prop.slice(8) as 'left'] = num(d.value, '(?:px)?') ?? 0;
    else if (/^border(-(left|right))?(-width)?$/.test(d.prop)) {
      const w = Number(/(?:^|\s)(\d+(?:\.\d+)?)(?:px)?(?=\s|$)/.exec(d.value)?.[1] ?? 0);
      for (const s of ['left', 'right'] as const) if (!/left|right/.test(d.prop) || d.prop.includes(s)) edge[s] = w;
    }
  }
  return side.left + side.right + edge.left + edge.right;
}

/** The most that is there at once: of the branches of a condition only one. Undefined with a loop. */
function most(nodes: MahNode[], of: (td: MahElement) => number): number | undefined {
  const open: { before: number; best: number }[] = [];
  let sum = 0;
  for (const n of nodes) {
    if (isCell(n)) sum += of(n);
    if (n.type !== 'directive') continue;
    const kind = directiveKind(n.value);
    if (kind === 'foreach') return undefined;
    if (kind === 'if') open.push({ before: sum, best: 0 });
    const at = open[open.length - 1];
    if (!at || (kind !== 'else' && kind !== 'elseif' && kind !== 'end')) continue;
    at.best = Math.max(at.best, sum - at.before);
    sum = at.before;
    if (kind === 'end') sum += open.pop()!.best;
  }
  return sum;
}

/**
 * How wide each column is without its gap. Undefined for those that are
 * right as they are: in px, or the only one that takes the rest.
 */
export function columnWidths(tr: MahElement, width: number): Map<MahElement, number | undefined> {
  const out = new Map<MahElement, number | undefined>();
  const cells = tr.children.filter(isCell).filter((td) => !hiddenOnDesktop(td));
  const kinds = new Map(
    cells.map((td) => {
      const list = declsOf(td);
      const css = last(list, 'width');
      const said = css && css !== 'auto' ? css : getAttr(td, 'width');
      const pct = num(said, '%');
      if (pct !== undefined) return [td, { pct }] as const;
      const px = num(said, '(?:px)?');
      // (A CSS width is without the padding, the attribute with it.)
      if (px !== undefined) return [td, { px: px + (said === css && last(list, 'box-sizing') !== 'border-box' ? insets(list) : 0) }] as const;
      return [td, {}] as const;
    }),
  );
  const kind = (td: MahElement): { px?: number; pct?: number } => kinds.get(td) ?? { px: 0 };
  const gapOf = (td: MahElement) => {
    const g = kinds.has(td) ? colGapOf(td) : undefined;
    return g?.desk ? g.px : 0;
  };
  const free = cells.filter((td) => kind(td).px === undefined && kind(td).pct === undefined);
  const shares = cells.filter((td) => kind(td).pct !== undefined);
  const fixed = cells.length - free.length - shares.length;
  cells.forEach((td) => out.set(td, undefined));
  const code = tr.children.some((c) => c.type === 'directive');
  if (!free.length && !shares.length) return out;
  // With conditions between columns of several kinds nobody knows what is left.
  if (code && (fixed || (free.length && shares.length))) return out;
  const gaps = most(tr.children, gapOf);
  const px = most(tr.children, (td) => kind(td).px ?? 0);
  if (gaps === undefined || px === undefined) return out;
  const rest = Math.max(0, width - gaps - px);
  if (!free.length) {
    if (!gaps) return out;
    const all = most(tr.children, (td) => kind(td).pct ?? 0) || 1;
    shares.forEach((td) => out.set(td, (rest * kind(td).pct!) / all));
    return out;
  }
  if (free.length === 1 && !shares.some(gapOf)) return out;
  const taken = shares.reduce((s, td) => s + (width * kind(td).pct!) / 100, 0);
  const count = most(tr.children, (td) => (free.includes(td) ? 1 : 0)) || 1;
  shares.forEach((td) => out.set(td, (width * kind(td).pct!) / 100));
  free.forEach((td) => out.set(td, Math.max(0, rest - taken) / count));
  return out;
}

const addClass = (td: MahElement, name: string) => {
  const a = td.attrs.find((x) => x.name === 'class');
  if (!a) td.attrs.push({ name: 'class', value: name });
  else if (!(a.value || '').split(/\s+/).includes(name)) a.value = [a.value, name].filter(Boolean).join(' ');
};

const SPACER = (g: ColGap): Record<'under' | 'beside' | 'none', Record<string, string>> => ({
  under: { display: 'block', width: '100%', 'min-width': '0', height: `${g.px}px` },
  beside: { display: 'table-cell', width: `${g.px}px`, 'min-width': `${g.px}px`, height: 'auto' },
  none: { display: 'none' },
});

/** The empty cell before a column. */
function spacer(td: MahElement, g: ColGap, rule: AddRule): MahElement {
  const looks = SPACER(g);
  const start = g.desk ? (g.under ? 'under' : 'beside') : 'none';
  const names: string[] = [];
  let now: keyof typeof looks = start;
  for (const step of g.steps) {
    const next = step.on ? (step.under ? 'under' : 'beside') : 'none';
    if (next !== now) {
      const name = `mah-v${step.bp}-${next[0]}${next === 'none' ? '' : g.px}`;
      rule(step.bp, `.${name}`, looks[next]);
      names.push(name);
    }
    now = next;
  }
  // Hidden later than the row changes.
  for (const c of (getAttr(td, 'class') || '').split(/\s+/)) if (/^mah-hm\d/.test(c) && g.steps.every(({ bp }) => Number(c.slice(6)) < bp)) names.push(c);
  const attrs: MahAttr[] = [];
  if (start === 'beside') attrs.push({ name: 'width', value: String(g.px) });
  if (names.length) attrs.push({ name: 'class', value: names.join(' ') });
  const cell = el('td', attrs, [text('&nbsp;')]);
  const size = [decl('font-size', '0'), decl('line-height', '0')];
  if (start === 'none') setStyle(cell, [decl('display', 'none'), decl('mso-hide', 'all'), ...size]);
  else if (start === 'under') setStyle(cell, [decl('display', 'block'), decl('width', '100%'), decl('height', `${g.px}px`), ...size]);
  else setStyle(cell, [decl('width', `${g.px}px`), decl('min-width', `${g.px}px`), ...size]);
  return cell;
}

/** Writes the gap of each column of a row. */
function placeGaps(tr: MahElement, shares: boolean, rule: AddRule): void {
  tr.children = tr.children.flatMap((td): MahNode[] => {
    const g = isCell(td) ? colGapOf(td) : undefined;
    if (!g || !isCell(td)) return [td];
    const list = declsOf(td);
    if (willSpace(td, g, shares)) {
      const cell = spacer(td, g, rule);
      if (!g.desk && !hiddenOnDesktop(td)) return [{ type: 'comment', value: '<!--[if !mso]><!-->' }, cell, { type: 'comment', value: '<!--<![endif]-->' }, td];
      // Outlook's own row for each column: one for the gap too.
      return g.desk && g.under ? [cell, { type: 'comment', value: '<!--[if mso]></tr><tr><![endif]-->' }, td] : [cell, td];
    }
    if (g.desk) setStyle(td, [...list, decl(g.under ? 'padding-top' : `padding-${g.near}`, `${g.px}px`)]);
    let now = g.desk ? (g.under ? 'under' : 'beside') : 'none';
    for (const step of g.steps) {
      const next = step.on ? (step.under ? 'under' : 'beside') : 'none';
      if (next !== now) {
        const r = g.near === 'right' ? 'r' : '';
        const name = next === 'under' ? `mah-g${r}${g.px}` : next === 'beside' ? `mah-n${r}${g.px}` : `mah-g${r}0`;
        addClass(td, name);
        rule(step.bp, `.${step.under ? 'mah-s' : 'mah-b'}${step.bp}.${name}`, { [`padding-${g.near}`]: next === 'beside' ? `${g.px}px` : '0', 'padding-top': next === 'under' ? `${g.px}px` : '0' });
      }
      now = next;
    }
    return [td];
  });
}

/** The cells of a row (its `<tr>`), in a place `width` px wide. */
export function layColumns(tr: MahElement, width: number | undefined, rule: AddRule): void {
  let shares = false;
  if (hasAttr(tr, MARK.cols)) {
    // (Only the shares count where the width isn't known.)
    const of = width || 600;
    const widths = columnWidths(tr, of);
    shares = Array.from(widths.values()).some((w) => w !== undefined);
    widths.forEach((content, td) => {
      if (content === undefined) return;
      const g = colGapOf(td);
      const own = declsOf(td);
      const inside = g?.desk && !willSpace(td, g, shares) ? g.px : 0;
      const share = `${Math.floor(((content + inside) / of) * 10000 + 0.001) / 100}%`;
      td.attrs = td.attrs.filter((a) => a.name !== 'width');
      td.attrs.unshift({ name: 'width', value: width ? String(Math.floor(content + inside + 0.01)) : share });
      setStyle(td, [...own.filter((d) => d.prop !== 'width'), decl('width', share)]);
    });
  }
  placeGaps(tr, shares, rule);
}

/** Whether a column gets a cell before it for its gap, not a padding. `shares`: the row's columns share what is left. */
function willSpace(td: MahElement, g: ColGap, shares: boolean): boolean {
  if (g.plain) return false;
  const places = [{ under: g.under, on: g.desk }, ...g.steps].filter((s) => s.on);
  if (paints(td) || (shares && !(g.steps[g.steps.length - 1]?.under ?? g.under))) return true;
  // Beside each other only on smaller screens: in shares written for those.
  if (g.under && places.some((s) => !s.under)) return true;
  const list = declsOf(td);
  const own = (side: 'top' | 'left' | 'right') =>
    list.reduce((was, d) => (d.prop === 'padding' ? sideOf(d.value, side) : d.prop === `padding-${side}` ? d.value : was), '0');
  const some = (v: string) => !/^0(px)?$/.test(v.trim());
  return (places.some((s) => !s.under) && some(own(g.near))) || (places.some((s) => s.under) && some(own('top')));
}

const sideOf = (padding: string, side: 'top' | 'left' | 'right'): string => {
  const v = padding.trim().split(/\s+/);
  return side === 'top' ? v[0] : side === 'right' ? (v[1] ?? v[0]) : (v[3] ?? v[1] ?? v[0]);
};
