/**
 * Passes that need the final inline styles:
 *
 * - `bgcolor` on tables/cells with a plain background color (Outlook).
 * - Boxes: `margin` moves from the cell to its table; rounded cells get
 *   `border-collapse:separate` so the radius shows. `@media` margins on a
 *   box's class follow it there through a generated class on the table.
 * - Buttons: fill and radius move to the cell (`bgcolor`, `mso-padding-alt`),
 *   type and padding stay on the link; one with a radius gets a VML
 *   `v:roundrect`, so Outlook desktop draws it rounded (as wide as its
 *   `width`, or as its label's estimated width).
 * - Images: `border="0"`, `display:block` when they sit directly in a cell.
 * - `mso-line-height-rule:exactly` where Outlook would otherwise grow a line.
 * - Temporary `data-mah-*` markers are removed.
 */
import { selectAll } from 'css-select';
import { MahAttr, MahDiagnostic, MahElement, MahNode, el, getAttr, hasAttr, isElement, lineCol, setAttr } from './ast';
import { luminance, toHex } from './color';
import { CssItem, CssRule, Decl, longhands, makeAdapter, parseDecls, printStyle, setStyle } from './css';
import { printInline } from './format';
import { marginHolder } from './gaps';
import { MARK } from './lower';
import { textWidth } from './textWidth';

const NON_COLORS = /^(transparent|none|inherit|initial|unset|currentcolor)$/i;

export function plainColor(value: string | undefined): string | undefined {
  if (!value || /url\(/i.test(value)) return undefined;
  const tokens = value.trim().split(/\s+(?![^(]*\))/);
  for (const t of tokens) {
    if (/^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\))$/i.test(t)) return t;
    if (/^[a-z]+$/i.test(t) && !NON_COLORS.test(t) && !/^(no-repeat|repeat|repeat-x|repeat-y|center|top|bottom|left|right|scroll|fixed|cover|contain)$/i.test(t)) return t;
  }
  return undefined;
}

const decls = (n: MahElement) => parseDecls(getAttr(n, 'style') || '');
const lastValue = (list: Decl[], prop: string) => {
  for (let k = list.length - 1; k >= 0; k--) if (list[k].prop === prop) return list[k].value;
  return undefined;
};

/** `bgcolor` for Word, which reads `#rrggbb` only (an rgb(), hsl() or named colour is converted; a see-through one left out). */
function bgcolor(n: MahElement): void {
  if (hasAttr(n, 'bgcolor')) return;
  const list = decls(n);
  const color = toHex(plainColor(lastValue(list, 'background-color')) || plainColor(lastValue(list, 'background')));
  if (color) n.attrs.push({ name: 'bgcolor', value: color });
}

const TABLE_ATTRS: MahAttr[] = [
  { name: 'role', value: 'presentation' },
  { name: 'width', value: '100%' },
  { name: 'cellpadding', value: '0' },
  { name: 'cellspacing', value: '0' },
  { name: 'border', value: '0' },
];

/** A px length as written (`24px`, `0`), or undefined (auto, %, Velocity). */
const pxLen = (v: string | undefined) => {
  if (v === undefined) return undefined;
  if (/^\s*0\s*$/.test(v)) return 0;
  const m = /^\s*(\d+(?:\.\d+)?)px\s*$/.exec(v);
  return m ? Number(m[1]) : undefined;
};

/** Margins → [top, right, bottom, left] as written (shorthand and longhands, in order). */
export function marginBox(list: Decl[]): (string | undefined)[] {
  const box: (string | undefined)[] = [undefined, undefined, undefined, undefined];
  for (const d of list) {
    if (d.prop === 'margin') {
      const v = d.value.trim().split(/\s+/);
      box[0] = v[0];
      box[1] = v[1] ?? v[0];
      box[2] = v[2] ?? v[0];
      box[3] = v[3] ?? v[1] ?? v[0];
    } else if (/^margin-(top|right|bottom|left)$/.test(d.prop)) box[['top', 'right', 'bottom', 'left'].indexOf(d.prop.slice(7))] = d.value;
  }
  return box;
}

/**
 * Space around a block as Word keeps it: padding on a cell around it, never
 * margins (classic Outlook drops or misplaces a table's margins). Horizontal
 * `auto` margins centre it. `classes` go on the cell (`@media` twins target them).
 */
export function spaced(nodes: MahNode[], margin: (string | undefined)[], classes: string[] = [], align?: string): MahNode[] {
  const [top, right, bottom, left] = margin.map(pxLen);
  const centre = margin[1]?.trim() === 'auto' && margin[3]?.trim() === 'auto';
  const pads: Decl[] = [];
  const add = (side: string, v: number | undefined) => v && v > 0 && pads.push({ prop: `padding-${side}`, value: `${v}px`, important: false });
  add('top', top);
  add('right', right);
  add('bottom', bottom);
  add('left', left);
  if (!pads.length && !classes.length && !centre) return nodes;
  const hide = takeHiding(nodes.find(isElement));
  const tdAttrs: MahAttr[] = [];
  if (align || centre) tdAttrs.push({ name: 'align', value: align || 'center' });
  if (classes.length) tdAttrs.push({ name: 'class', value: classes.join(' ') });
  if (pads.length) tdAttrs.push({ name: 'style', value: printStyle(pads) });
  return [el('table', [...TABLE_ATTRS.map((a) => ({ ...a })), ...hide], [el('tr', [], [el('td', tdAttrs, nodes)])])];
}

/** The classes for the cell around a block (`mah-mN`, `mah-tN`), taken off it. */
export function takeTwins(n: MahElement): string[] {
  return takeClasses(n, /^mah-[mt]\d+$/);
}

function takeClasses(n: MahElement, which: RegExp): string[] {
  const cls = n.attrs.find((a) => a.name === 'class');
  const all = (cls?.value || '').split(/\s+/).filter(Boolean);
  const taken = all.filter((c) => which.test(c));
  if (!taken.length) return [];
  const rest = all.filter((c) => !which.test(c));
  if (rest.length) cls!.value = rest.join(' ');
  else n.attrs = n.attrs.filter((a) => a !== cls);
  return taken;
}

/** `hide-on` moves to the table around a block, so its spacing hides with it. */
function takeHiding(n: MahElement | undefined): MahAttr[] {
  if (!n) return [];
  const classes = takeClasses(n, /^mah-h(m|d[a-z]?)\d+$/);
  if (!classes.length) return [];
  const list = decls(n);
  const hidden = classes.some((c) => c.startsWith('mah-hd'));
  const isHiding = (d: Decl) => (d.prop === 'display' && d.value === 'none') || d.prop === 'mso-hide' || (d.prop === 'max-height' && d.value === '0') || (d.prop === 'overflow' && d.value === 'hidden');
  const moved = hidden ? list.filter(isHiding) : [];
  if (moved.length) setStyle(n, list.filter((d) => !isHiding(d)));
  return [{ name: 'class', value: classes.join(' ') }, ...(moved.length ? [{ name: 'style', value: printStyle(moved) }] : [])];
}

const pxNum = (v: string | undefined) => {
  const m = /^(-?\d+(?:\.\d+)?)(px)?$/.exec((v || '').trim());
  return m ? Number(m[1]) : undefined;
};

/** [top, right, bottom, left] padding from shorthand + longhands, as written. */
function paddingBox(list: Decl[]): string[] | undefined {
  let box: string[] | undefined;
  for (const d of list) {
    if (d.prop === 'padding') {
      const v = d.value.split(/\s+/);
      box = [v[0], v[1] ?? v[0], v[2] ?? v[0], v[3] ?? v[1] ?? v[0]];
    } else if (/^padding-(top|right|bottom|left)$/.test(d.prop)) {
      box = box || ['0', '0', '0', '0'];
      box[['top', 'right', 'bottom', 'left'].indexOf(d.prop.slice(8))] = d.value;
    }
  }
  return box;
}

function borderWidth(list: Decl[]): number {
  const w = lastValue(list, 'border-width');
  if (w !== undefined) return pxNum(w.split(/\s+/)[0]) ?? 0;
  const b = lastValue(list, 'border');
  if (!b || /^(none|0)$/i.test(b.trim())) return 0;
  const m = /(\d+(?:\.\d+)?)px/.exec(b);
  return m ? Number(m[1]) : 0;
}

function borderColor(list: Decl[]): string | undefined {
  const c = lastValue(list, 'border-color');
  if (c) return c;
  const b = lastValue(list, 'border');
  return b ? plainColor(b.replace(/\d+(\.\d+)?px/g, '').replace(/\b(solid|dashed|dotted|double)\b/g, '')) : undefined;
}

/** margin / margin-top / margin-bottom → margin-top + margin-bottom only. */
function verticalMargins(list: Decl[]): Decl[] {
  let top: string | undefined;
  let bottom: string | undefined;
  for (const d of list) {
    if (d.prop === 'margin') {
      const v = d.value.split(/\s+/);
      top = v[0];
      bottom = v[2] ?? v[0];
    } else if (d.prop === 'margin-top') top = d.value;
    else if (d.prop === 'margin-bottom') bottom = d.value;
  }
  return [
    ...(top !== undefined ? [{ prop: 'margin-top', value: top, important: false }] : []),
    ...(bottom !== undefined ? [{ prop: 'margin-bottom', value: bottom, important: false }] : []),
  ];
}

/**
 * Pure black fills: Apple Mail and iOS dark mode turn `#000000` into their
 * own dark grey; `#010101` looks the same and is left alone.
 */
export function darkSafeFill(d: Decl): Decl {
  if (!/^background(-color)?$/.test(d.prop)) return d;
  const next = d.value.replace(/(^|\s)(#000000|#000|black)(?=\s|$)/i, '$1#010101');
  return next === d.value ? d : { ...d, value: next };
}

/** In a button's drawn shape until the layout is known (outlook.ts): its width as a share of its place, and the px it gets without one. */
export const SHARE = 'mah-share(';
export const SHARE_OF = /mah-share\(([\d.]+)\|(\d+)\)/g;

/** Text styles a button's label takes from around it (Word gives a VML shape's text none). */
const LABEL_PROPS = ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform', 'text-align'];
type Inherited = Record<string, string>;

export interface PostContext {
  diagnostics: MahDiagnostic[];
  file?: string;
  src?: string;
}

const ENTITIES: Record<string, string> = { nbsp: '\u00a0', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rarr: '→', raquo: '»', rsaquo: '›', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', eacute: 'é', copy: '©', reg: '®', trade: '™', zwnj: '', shy: '' };

/** A label's lines as they read, or undefined where its width can't be known (Velocity, tokens, an unsized image). */
function labelLines(nodes: MahNode[]): { text: string; extra: number }[] | undefined {
  const lines = [{ text: '', extra: 0 }];
  let known = true;
  const walk = (list: MahNode[]) =>
    list.forEach((n) => {
      const line = lines[lines.length - 1];
      if (n.type === 'text') {
        if (/\$!?[{a-zA-Z_]|\{\{|#\{?(if|foreach|else|end|set)\b/.test(n.value)) known = false;
        line.text += n.value
          .replace(/\s+/g, ' ')
          .replace(/&#(x?)([0-9a-f]+);/gi, (_m, x: string, v: string) => String.fromCodePoint(Math.min(0x10ffff, parseInt(v, x ? 16 : 10) || 32)))
          .replace(/&([a-z]+);/gi, (_m, name: string) => ENTITIES[name.toLowerCase()] ?? 'm');
      } else if (n.type === 'directive') known = false;
      else if (isElement(n)) {
        if (n.name === 'br') lines.push({ text: '', extra: 0 });
        else if (n.name === 'img') {
          const w = pxNum(getAttr(n, 'width') || undefined);
          if (w === undefined) known = false;
          else line.extra += w;
        } else walk(n.children);
      }
    });
  walk(nodes);
  return known ? lines.map((l) => ({ ...l, text: l.text.trim() })) : undefined;
}

function button(table: MahElement, inherited: Inherited, ctx?: PostContext): MahNode[] {
  const tr = table.children.find(isElement);
  const td = tr?.children.find(isElement);
  const a = td?.children.find(isElement);
  if (!td || !a) return [table];
  const ad = decls(a);
  // Fill and border belong to the cell: Word draws neither on a link.
  const toCell = (p: string) => /^background(-color|-image)?$/.test(p) || /^border(-(top|right|bottom|left))?(-(width|style|color))?$/.test(p);
  const moved = ad.filter((d) => toCell(d.prop)).map(darkSafeFill);
  const radius = lastValue(ad, 'border-radius');
  const keep = ad.filter((d) => !toCell(d.prop));
  // Vertical spacing written on the button: padding on a cell around it
  // (horizontal margins would undo align="center").
  const margin = keep.filter((d) => /^margin(-|$)/.test(d.prop));
  let around: (string | undefined)[] | undefined;
  if (margin.length) {
    keep.splice(0, keep.length, ...keep.filter((d) => !margin.includes(d)));
    const box = marginBox(verticalMargins(margin));
    around = [box[0], undefined, box[2], undefined];
  }
  // A label's words stay whole (the email breaks long words elsewhere).
  if (!keep.some((d) => d.prop === 'word-break')) keep.push({ prop: 'word-break', value: 'normal', important: false });
  // A light label on a darker button: iOS and Apple Mail dark mode can't darken it into the fill.
  const labelColor = lastValue(keep, 'color');
  const fillColor = plainColor(lastValue(moved, 'background-color')) || plainColor(lastValue(moved, 'background'));
  const lLabel = luminance(labelColor);
  const lFill = luminance(fillColor);
  if (labelColor && lLabel !== undefined && lFill !== undefined && lLabel > lFill && !keep.some((d) => d.prop === '-webkit-text-fill-color')) {
    keep.push({ prop: '-webkit-text-fill-color', value: labelColor, important: false });
  }
  const pad = paddingBox(ad);
  const tdDecls: Decl[] = [...moved];
  if (radius) tdDecls.push({ prop: 'border-radius', value: radius, important: false });
  if (pad) tdDecls.push({ prop: 'mso-padding-alt', value: pad.join(' '), important: false });
  setStyle(a, keep);
  setStyle(td, [...decls(td), ...tdDecls]);
  bgcolor(td);
  if (radius || moved.some((d) => d.prop.startsWith('border'))) setStyle(table, [...decls(table), { prop: 'border-collapse', value: 'separate', important: false }]);
  const align = getAttr(table, 'align') || undefined;
  const twins = takeTwins(table);
  const wrap = (nodes: MahNode[]) => (around || twins.length ? spaced(nodes, around || [], twins, align) : nodes);
  // Hidden on desktop: Outlook never sees it, so no VML for it either.
  if (hasAttr(table, MARK.hidden)) return wrap([table]);

  // VML for Outlook desktop: needs a radius, a width and a computable height.
  const r = pxNum(radius?.split(/\s+/)[0]);
  if (!r) return wrap([table]);
  const look = (p: string) => lastValue(keep, p) ?? inherited[p];
  const fill = toHex(plainColor(lastValue(moved, 'background-color')) || plainColor(lastValue(moved, 'background')));
  const fontSize = pxNum(look('font-size') ?? '16');
  const lhRaw = look('line-height');
  // (A unitless "24" would be 24×: only what has px or is a small factor.)
  const factor = !lhRaw || lhRaw === 'normal' ? 1.2 : /^\d*\.?\d+$/.test(lhRaw) && Number(lhRaw) < 6 ? Number(lhRaw) : /^\d+(\.\d+)?%$/.test(lhRaw) ? parseFloat(lhRaw) / 100 : undefined;
  const lh = factor !== undefined ? (fontSize === undefined ? undefined : factor * fontSize) : pxNum(lhRaw);
  const bw = borderWidth(ad);
  const [top, right, bottom, left] = pad ? pad.map(pxNum) : [0, 0, 0, 0];
  const lines = labelLines(a.children);
  const share = /^([\d.]+)%$/.exec(getAttr(table, MARK.btn) || '')?.[1];
  // A label from data: the width the author says Outlook is to draw.
  let width = pxNum(getAttr(table, MARK.btn) || undefined) ?? (lines ? undefined : pxNum(getAttr(table, MARK.wordWidth) || undefined));
  if (!width && lines && fontSize && left !== undefined && right !== undefined) {
    const weight = look('font-weight') || '';
    const bold = /bold|[6-9]00/.test(weight) || (a.children.length === 1 && isElement(a.children[0]) && ['b', 'strong'].includes(a.children[0].name));
    const upper = look('text-transform') === 'uppercase';
    const wide = Math.max(...lines.map((l) => l.extra + textWidth(upper ? l.text.toUpperCase() : l.text, { size: fontSize, bold, family: look('font-family'), spacing: pxNum(look('letter-spacing')) })));
    // A little room to spare: text that doesn't fit would wrap onto a second line.
    if (wide) width = Math.ceil(wide * 1.03 + left + right + 2 * bw + 4);
  }
  const drawn = share ? `${SHARE}${share}|${width ?? 200})` : width;
  // Outlined buttons have no fill; a picture or a colour Word can't read can't be drawn as one.
  const outline = !fill && bw > 0 && !moved.some((d) => /^background/.test(d.prop) && !/^\s*(transparent|none)\s*$/i.test(d.value));
  if (!drawn || (!fill && !outline) || lh === undefined || top === undefined || bottom === undefined) {
    const at = Number(getAttr(a, MARK.at));
    const why = !drawn
      ? lines
        ? 'its side padding isn’t in px'
        : 'its label comes from data, so its width isn’t known'
      : !fill
        ? 'its fill isn’t a plain colour'
        : 'its height isn’t in px';
    if (fill || bw)
      ctx?.diagnostics.push({
        level: 'warning',
        code: 'mah/btn-square',
        message: `Classic Outlook draws this button with square corners: ${why}.${!drawn ? (lines ? ' Give it a width.' : ' Give it a width, or an outlook-width.') : ''}`,
        ...(ctx.file ? { file: ctx.file } : {}),
        ...(ctx.src !== undefined && Number.isFinite(at) ? lineCol(ctx.src, at) : {}),
      });
    return wrap([table]);
  }
  const height = Math.round(top + bottom + lh * Math.max(1, lines?.length ?? 1) + 2 * bw);
  const arc = Math.min(50, Math.round((r / height) * 100));
  const stroke = bw ? `strokecolor="${toHex(borderColor(ad)) || fill || '#000000'}" strokeweight="${bw}px"` : 'stroke="f"';
  const font = ['color', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-transform']
    .map((p) => [p, look(p)])
    .filter(([, v]) => v)
    .map(([p, v]) => `${p}:${v}`)
    .join(';');
  const label = printInline(a.children).replace(new RegExp(` ${MARK.at}="\\d+"`, 'g'), '').replace(/\s+/g, ' ').trim();
  const href = getAttr(a, 'href') || '';
  // The shape sits on the line like text; a table is placed by its align alone. (Spacing around the button aligns it already.)
  const spacing = !!around?.some((m) => pxLen(m));
  const place = spacing ? undefined : align || (/^(center|right)$/.test(inherited['text-align'] || '') ? 'left' : undefined);
  // Without a cell of its own it would share a line with the button next to it.
  const [open, close] = spacing ? ['', ''] : [`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td${place ? ` align="${place}"` : ''}>`, '</td></tr></table>'];
  const vml =
    `<!--[if mso]>${open}<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" ` +
    `style="height:${height}px;v-text-anchor:middle;width:${drawn}px;" arcsize="${arc}%" ${fill ? `fillcolor="${fill}"` : 'filled="f"'} ${stroke}>` +
    `<w:anchorlock/><center style="${font}">${label}</center></v:roundrect>${close}<![endif]-->`;
  return wrap([{ type: 'comment', value: vml }, { type: 'comment', value: '<!--[if !mso]><!-->' }, table, { type: 'comment', value: '<!--<![endif]-->' }]);
}

/**
 * A box: its margins become padding on a cell around it (Word drops a
 * table's margins or paints its background into them); `@media` margin
 * twins (`mah-mN`) move there with them. Rounded or bordered cells keep
 * their borders apart.
 */
function box(table: MahElement): MahNode[] {
  const tr = table.children.find(isElement);
  const td = tr?.children.find(isElement);
  if (!td) return [table];
  const list = decls(td);
  const margin = list.filter((d) => /^margin(-|$)/.test(d.prop));
  const tableDecls = decls(table);
  if (margin.length) setStyle(td, list.filter((d) => !margin.includes(d)));
  if (lastValue(list, 'border-radius') || list.some((d) => /^border(-|$)/.test(d.prop) && !/^border-(radius|collapse)/.test(d.prop))) {
    tableDecls.push({ prop: 'border-collapse', value: 'separate', important: false });
    setStyle(table, tableDecls);
  }
  const twins = takeTwins(table);
  const box = marginBox(margin);
  if (box[1]?.trim() === 'auto' && box[3]?.trim() === 'auto' && !hasAttr(table, 'align')) table.attrs.push({ name: 'align', value: 'center' });
  return spaced([table], [box[0], box[1]?.trim() === 'auto' ? undefined : box[1], box[2], box[3]?.trim() === 'auto' ? undefined : box[3]], twins);
}

/**
 * A box's margin becomes padding on a cell around it (above), so an `@media`
 * rule that sets margin on the box's class would only reach the box's own
 * cell, where margins do nothing. Each such rule gets a twin for the cell
 * around it, through a generated `mah-mN` class. The same for rows, buttons,
 * lists and dividers; there the rule would add its margin to that padding, so
 * `mah-z` takes it off. Runs before `postProcess` (it needs the markers).
 */
export function boxMediaMargins(roots: MahNode[], items: CssItem[]): void {
  const adapter = makeAdapter(roots);
  const blocks = paddedBlocks(roots);
  if (!blocks.size) return;
  let n = 0;
  const walk = (list: CssItem[], inMedia: boolean) => {
    for (let k = 0; k < list.length; k++) {
      const it = list[k];
      if (it.type !== 'rule') {
        if (it.rules) walk(it.rules, inMedia || it.name === 'media');
        continue;
      }
      const margin = it.decls.filter((d) => /^margin(-|$)/.test(d.prop));
      if (!inMedia || !margin.length) continue;
      let found: MahElement[] = [];
      try {
        found = selectAll(it.selector, roots as any, { adapter: adapter as any, xmlMode: false }) as unknown as MahElement[];
      } catch {
        continue;
      }
      const holders = found.filter((n) => blocks.has(n));
      const tables = holders.map((n) => blocks.get(n)!);
      if (!tables.length) continue;
      const cls = `mah-m${n++}`;
      for (const t of tables) {
        const at = t.attrs.find((a) => a.name === 'class');
        if (at) at.value = `${at.value} ${cls}`;
        else t.attrs.push({ name: 'class', value: cls });
      }
      // The twin sets the padding of the cell around the box (see box()).
      const twin: CssRule = { type: 'rule', selector: `.${cls}`, decls: margin.map((d) => ({ ...d, prop: d.prop.replace('margin', 'padding'), value: d.value.replace(/\bauto\b/g, '0') })) };
      list.splice(++k, 0, twin);
      const outer = holders.filter((n) => n.name !== 'td');
      if (!outer.length) continue;
      for (const n of outer) if (!/(^|\s)mah-z(\s|$)/.test(getAttr(n, 'class') || '')) setAttr(n, 'class', `${getAttr(n, 'class') || ''} mah-z`.trim());
      list.splice(++k, 0, { type: 'rule', selector: '.mah-z.mah-z.mah-z', decls: [{ prop: 'margin', value: '0', important: true }] });
    }
  };
  walk(items, false);
}

/** A row (grid, menu, icons, data table) with a margin: padding on a cell around it, as Word drops a table's margins. */
function spacedRow(table: MahElement): MahNode[] {
  const list = decls(table);
  const margin = list.filter((d) => /^margin(-|$)/.test(d.prop));
  if (margin.length) setStyle(table, list.filter((d) => !margin.includes(d)));
  const box = marginBox(margin);
  const auto = box[1]?.trim() === 'auto' || box[3]?.trim() === 'auto';
  return spaced([table], box, takeTwins(table), auto ? undefined : getAttr(table, 'align') || undefined);
}

/** Each element whose margins become padding on a cell around it → the element that carries the cell's classes. */
function paddedBlocks(roots: MahNode[]): Map<MahElement, MahElement> {
  const map = new Map<MahElement, MahElement>();
  const visit = (list: MahNode[]) =>
    list.forEach((n) => {
      if (!isElement(n)) return;
      const at = marginHolder(n);
      if (at?.pad) map.set(at.holder, at.carrier);
      visit(n.children);
    });
  visit(roots);
  return map;
}

/**
 * A `<div>` with a fill, a height and nothing in it (a dot, a bar): Word
 * leaves an empty paragraph out, colour and all. A space in a line of that
 * height draws it, and changes nothing elsewhere.
 */
function filledBar(n: MahElement): void {
  if (n.name !== 'div' || n.children.some((c) => c.type !== 'text' || c.value.trim())) return;
  const list = decls(n);
  const height = pxNum(lastValue(list, 'height'));
  if (!height || !(lastValue(list, 'background-color') || lastValue(list, 'background'))) return;
  const set = (prop: string, value: string) => {
    for (let i = list.length - 1; i >= 0; i--) if (list[i].prop === prop) list.splice(i, 1);
    list.push({ prop, value, important: false });
  };
  set('font-size', '1px');
  set('line-height', `${height}px`);
  set('mso-line-height-rule', 'exactly');
  setStyle(n, list);
  n.children = [{ type: 'text', value: '&nbsp;' }];
}

/**
 * Outlook desktop treats line-height as a minimum ("at least"), so a line
 * tighter than Word's natural one (about 1.2× the font size) or a spacer's
 * 0–2px line comes out taller. `mso-line-height-rule:exactly` fixes those;
 * looser lines render the same either way, so they don't carry it.
 */
function lineHeightRule(n: MahElement): void {
  const list = decls(n);
  const lh = lastValue(list, 'line-height');
  if (!lh || list.some((d) => d.prop === 'mso-line-height-rule')) return;
  const size = pxNum(lastValue(list, 'font-size'));
  const unitless = /^[\d.]+$/.test(lh.trim());
  const pct = /^([\d.]+)%$/.exec(lh.trim());
  const ratio = unitless ? Number(lh) : pct ? Number(pct[1]) / 100 : size ? (pxNum(lh) ?? Infinity) / size : undefined;
  const tiny = (pxNum(lh) ?? Infinity) <= 2;
  if (!tiny && (ratio === undefined || ratio >= 1.25)) return;
  const i = list.findIndex((d) => d.prop === 'line-height');
  list.splice(i, 0, { prop: 'mso-line-height-rule', value: 'exactly', important: false });
  setStyle(n, list);
}

function image(img: MahElement, parent: MahElement | null, around: Inherited): void {
  if (!hasAttr(img, 'border')) img.attrs.push({ name: 'border', value: '0' });
  const list = decls(img);
  const block = parent && ['td', 'div', 'th', 'center'].includes(parent.name);
  if (block && !list.some((d) => d.prop === 'display')) list.unshift({ prop: 'display', value: 'block', important: false });
  // A block doesn't follow the text alignment around it (Word's does): its side margins do. A cell's own `align` places it already.
  const at = parent && hasAttr(parent, 'align') && !lastValue(decls(parent), 'text-align') ? '' : around['text-align'];
  if (block && lastValue(list, 'display') === 'block' && (at === 'center' || at === 'right')) {
    const full = longhands(list);
    for (const [prop, value] of [['margin-left', 'auto'], ['margin-right', at === 'center' ? 'auto' : '0']]) {
      if ((lastValue(full, prop) ?? '0') !== value) list.push({ prop, value, important: false });
    }
  }
  if (!list.some((d) => d.prop === 'border')) list.push({ prop: 'border', value: '0', important: false });
  // Fluid: never wider than its place (phones), its height in proportion to the width it gets.
  // Word sizes it by its width and height attributes.
  if (!list.some((d) => d.prop === 'max-width')) list.push({ prop: 'max-width', value: '100%', important: false });
  if (/^\d+$/.test(getAttr(img, 'width') || '') && !list.some((d) => d.prop === 'height')) list.push({ prop: 'height', value: 'auto', important: false });
  img.attrs = img.attrs.filter((a) => a.name !== 'style');
  img.attrs.push({ name: 'style', value: printStyle(list) });
}

export function postProcess(nodes: MahNode[], parent: MahElement | null = null, ctx?: PostContext, inh: Inherited = {}): MahNode[] {
  const out: MahNode[] = [];
  for (const n of nodes) {
    if (n.type !== 'element') {
      out.push(n);
      continue;
    }
    let own = inh;
    for (const d of decls(n)) if (LABEL_PROPS.includes(d.prop) && d.value !== 'inherit') own = { ...own, [d.prop]: d.value };
    n.children = postProcess(n.children, n, ctx, own);
    let replaced: MahNode[] = [n];
    if (n.name === 'table' || n.name === 'td' || n.name === 'th') bgcolor(n);
    if (n.name === 'table' && hasAttr(n, MARK.box)) replaced = box(n);
    if (n.name === 'table' && hasAttr(n, MARK.spacedRow)) replaced = spacedRow(n);
    if (n.name === 'table' && hasAttr(n, MARK.btn)) replaced = button(n, inh, ctx);
    if (n.name === 'img') image(n, parent, inh);
    filledBar(n);
    lineHeightRule(n);
    out.push(...replaced);
  }
  return out;
}
