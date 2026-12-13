/**
 * Passes that need the final inline styles:
 *
 * - `bgcolor` on tables/cells with a plain background color (Outlook).
 * - Boxes: `margin` moves from the cell to its table; rounded cells get
 *   `border-collapse:separate` so the radius shows. `@media` margins on a
 *   box's class follow it there through a generated class on the table.
 * - Buttons: fill and radius move to the cell (`bgcolor`, `mso-padding-alt`),
 *   type and padding stay on the link; with a px width and a radius, a VML
 *   `v:roundrect` gives Outlook desktop a rounded button.
 * - Images: `border="0"`, `display:block` when they sit directly in a cell.
 * - `mso-line-height-rule:exactly` where Outlook would otherwise grow a line.
 * - Temporary `data-mah-*` markers are removed.
 */
import { selectAll } from 'css-select';
import { MahElement, MahNode, getAttr, hasAttr, isElement } from './ast';
import { CssItem, CssRule, Decl, makeAdapter, parseDecls, printStyle, setStyle } from './css';
import { printInline } from './format';
import { MARK } from './lower';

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

function bgcolor(n: MahElement): void {
  if (hasAttr(n, 'bgcolor')) return;
  const list = decls(n);
  const color = plainColor(lastValue(list, 'background-color')) || plainColor(lastValue(list, 'background'));
  if (color) n.attrs.push({ name: 'bgcolor', value: color });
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

function button(table: MahElement): MahNode[] {
  const tr = table.children.find(isElement);
  const td = tr?.children.find(isElement);
  const a = td?.children.find(isElement);
  if (!td || !a) return [table];
  const ad = decls(a);
  const moved = ad.filter((d) => /^background(-color|-image)?$/.test(d.prop));
  const radius = lastValue(ad, 'border-radius');
  const keep = ad.filter((d) => !/^background(-color|-image)?$/.test(d.prop));
  // Vertical spacing written on the button belongs to its table (horizontal
  // margins would undo align="center").
  const margin = keep.filter((d) => /^margin(-|$)/.test(d.prop));
  if (margin.length) {
    keep.splice(0, keep.length, ...keep.filter((d) => !margin.includes(d)));
    setStyle(table, [...decls(table), ...verticalMargins(margin)]);
  }
  const pad = paddingBox(ad);
  const tdDecls: Decl[] = [...moved];
  if (radius) tdDecls.push({ prop: 'border-radius', value: radius, important: false });
  if (pad) tdDecls.push({ prop: 'mso-padding-alt', value: pad.join(' '), important: false });
  setStyle(a, keep);
  setStyle(td, [...decls(td), ...tdDecls]);
  bgcolor(td);

  // VML for Outlook desktop: needs a px width, a radius and a computable height.
  const width = pxNum(getAttr(table, MARK.btn) || undefined);
  const r = pxNum(radius?.split(/\s+/)[0]);
  const fill = plainColor(lastValue(moved, 'background-color')) || plainColor(lastValue(moved, 'background'));
  const fontSize = pxNum(lastValue(keep, 'font-size'));
  const lhRaw = lastValue(keep, 'line-height');
  const lh = pxNum(lhRaw) ?? (lhRaw && /^\d+(\.\d+)?$/.test(lhRaw) && fontSize ? Number(lhRaw) * fontSize : undefined);
  const bw = borderWidth(keep);
  const top = pxNum(pad?.[0]);
  const bottom = pxNum(pad?.[2]);
  if (!width || !r || !fill || lh === undefined || top === undefined || bottom === undefined) return [table];
  const height = Math.round(top + bottom + lh + 2 * bw);
  const arc = Math.min(50, Math.round((r / height) * 100));
  const stroke = bw ? `strokecolor="${borderColor(keep) || fill}" strokeweight="${bw}px"` : 'stroke="f"';
  const font = ['color', 'font-family', 'font-size', 'font-weight', 'letter-spacing']
    .map((p) => [p, lastValue(keep, p)])
    .filter(([, v]) => v)
    .map(([p, v]) => `${p}:${v}`)
    .join(';');
  const label = printInline(a.children).replace(/\s+/g, ' ').trim();
  const href = getAttr(a, 'href') || '';
  const vml =
    `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" ` +
    `style="height:${height}px;v-text-anchor:middle;width:${width}px;" arcsize="${arc}%" fillcolor="${fill}" ${stroke}>` +
    `<w:anchorlock/><center style="${font}">${label}</center></v:roundrect><![endif]-->`;
  return [{ type: 'comment', value: vml }, { type: 'comment', value: '<!--[if !mso]><!-->' }, table, { type: 'comment', value: '<!--<![endif]-->' }];
}

function box(table: MahElement): void {
  const tr = table.children.find(isElement);
  const td = tr?.children.find(isElement);
  if (!td) return;
  const list = decls(td);
  const margin = list.filter((d) => /^margin(-|$)/.test(d.prop));
  const tableDecls = decls(table);
  if (margin.length) {
    setStyle(td, list.filter((d) => !margin.includes(d)));
    tableDecls.push(...margin);
  }
  if (lastValue(list, 'border-radius')) tableDecls.push({ prop: 'border-collapse', value: 'separate', important: false });
  if (margin.length || lastValue(list, 'border-radius')) setStyle(table, tableDecls);
}

/**
 * A box's margin sits on its table (above), so an `@media` rule that sets
 * margin on the box's class would only reach the cell, where margins do
 * nothing. Each such rule gets a twin that targets the tables through a
 * generated `mah-mN` class. Runs before `postProcess` (it needs the markers).
 */
export function boxMediaMargins(roots: MahNode[], items: CssItem[]): void {
  const adapter = makeAdapter(roots);
  const cells = boxCells(roots);
  if (!cells.size) return;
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
      const tables = found.map((td) => cells.get(td)).filter((t): t is MahElement => !!t);
      if (!tables.length) continue;
      const cls = `mah-m${n++}`;
      for (const t of tables) {
        const at = t.attrs.find((a) => a.name === 'class');
        if (at) at.value = `${at.value} ${cls}`;
        else t.attrs.push({ name: 'class', value: cls });
      }
      const twin: CssRule = { type: 'rule', selector: `.${cls}`, decls: margin.map((d) => ({ ...d })) };
      list.splice(++k, 0, twin);
    }
  };
  walk(items, false);
}

/** Each box cell → its table. */
function boxCells(roots: MahNode[]): Map<MahElement, MahElement> {
  const map = new Map<MahElement, MahElement>();
  const visit = (list: MahNode[]) =>
    list.forEach((n) => {
      if (!isElement(n)) return;
      if (n.name === 'table' && hasAttr(n, MARK.box)) {
        const td = n.children.find(isElement)?.children.find(isElement);
        if (td) map.set(td, n);
      }
      visit(n.children);
    });
  visit(roots);
  return map;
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

function image(img: MahElement, parent: MahElement | null): void {
  if (!hasAttr(img, 'border')) img.attrs.push({ name: 'border', value: '0' });
  const list = decls(img);
  const block = parent && ['td', 'div', 'th', 'center'].includes(parent.name);
  if (block && !list.some((d) => d.prop === 'display')) list.unshift({ prop: 'display', value: 'block', important: false });
  if (!list.some((d) => d.prop === 'border')) list.push({ prop: 'border', value: '0', important: false });
  img.attrs = img.attrs.filter((a) => a.name !== 'style');
  img.attrs.push({ name: 'style', value: printStyle(list) });
}

export function postProcess(nodes: MahNode[], parent: MahElement | null = null): MahNode[] {
  const out: MahNode[] = [];
  for (const n of nodes) {
    if (n.type !== 'element') {
      out.push(n);
      continue;
    }
    n.children = postProcess(n.children, n);
    let replaced: MahNode[] = [n];
    if (n.name === 'table' && hasAttr(n, MARK.box)) box(n);
    if (n.name === 'table' && hasAttr(n, MARK.btn)) replaced = button(n);
    if (n.name === 'table' || n.name === 'td') bgcolor(n);
    if (n.name === 'img') image(n, parent);
    lineHeightRule(n);
    n.attrs = n.attrs.filter((a) => !a.name.startsWith('data-mah-'));
    out.push(...replaced);
  }
  return out;
}
