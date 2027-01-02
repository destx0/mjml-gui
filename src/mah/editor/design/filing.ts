/**
 * Where each setting of the Design panel stands: a category (the rail's), a
 * section in it, and its place there. Rows are made by what a block is
 * (`layout.ts`, `look.ts`); which of them stand together is only said here.
 */
import type { BlockCategory, EmailCategory } from '../../../inspector/categories';
import { categoryRank } from '../../../inspector/categories';
import { CLS, type Field } from '../../../inspector/fields';
import { categoryEl, collapsible, rowOf, section } from '../../../inspector/sections';

export interface Drawer {
  cat: BlockCategory | EmailCategory;
  title: string;
  /** Rows by the attribute they set first; one without: `label:` and its name. */
  keys: readonly string[];
  /** Folded at first (it says how much in it is set); `unset`: only where nothing is. */
  folded?: true | 'unset';
}

/** What a block is about, before what all blocks have. */
const CONTENT: Record<string, Drawer[]> = {
  btn: [{ cat: 'content', title: 'Link', keys: ['href'] }],
  a: [{ cat: 'content', title: 'Link', keys: ['href'] }],
  img: [{ cat: 'content', title: 'Picture', keys: ['src', 'dark-src', 'alt', 'href', 'role'] }],
  row: [
    { cat: 'content', title: 'Columns', keys: ['mah:layout', 'label:', 'gap', 'valign'] },
    { cat: 'content', title: 'Stacking', keys: ['stack-on', 'stack-at', 'stack-reverse', 'fluid', 'dir'] },
  ],
  grid: [{ cat: 'content', title: 'Grid', keys: ['cols', 'mobile-cols', 'gap', 'valign'] }],
  menu: [{ cat: 'content', title: 'Links', keys: ['label:', 'layout', 'align', 'link-color', 'item-padding', 'separator', 'separator-color'] }],
  social: [{ cat: 'content', title: 'Icons', keys: ['label:', 'size', 'align'] }],
  video: [{ cat: 'content', title: 'Video', keys: ['src', 'poster', 'label:', 'alt'] }],
  table: [{ cat: 'content', title: 'Table', keys: ['label:', 'stripe', 'lines', 'cell-padding'] }],
  td: [{ cat: 'content', title: 'Cell', keys: ['label:Remove'] }],
  th: [{ cat: 'content', title: 'Cell', keys: ['label:Remove'] }],
  hr: [{ cat: 'content', title: 'Line', keys: ['line:width', 'line:color'] }],
  raw: [{ cat: 'content', title: 'HTML', keys: ['label:'] }],
};

const REUSE = { title: 'Reuse this look', keys: ['label:All others', 'mah:defaults'] };

const BLOCK: Drawer[] = [
  { cat: 'size', title: 'Size', keys: ['width', 'style:width', 'height', 'style:height', 'align', 'valign', 'max-width', 'full-bleed', 'full-at', 'outlook-width', 'gap'] },
  { cat: 'size', title: 'Spacing', keys: ['style:padding', 'style:margin'] },
  { cat: 'type', title: 'Text', keys: ['mah:tag', 'style:font-family', 'style:font-size', 'style:font-weight', 'style:line-height', 'style:text-align', 'style:color', 'hover-color', 'mah:links'] },
  { cat: 'type', title: 'Letters', keys: ['style:letter-spacing', 'style:text-transform'], folded: true },
  { cat: 'look', title: 'Fill', keys: ['style:background-color', 'hover-bg', 'style:opacity'] },
  { cat: 'look', title: 'Background image', keys: ['bg:image', 'bg:fit', 'bg:position'], folded: 'unset' },
  { cat: 'look', title: 'Border', keys: ['style:border:sides', 'style:border-radius'] },
  { cat: 'show', title: 'When it shows', keys: ['mah:show-when', 'hide-on', 'mah:show-hidden'] },
  { cat: 'code', title: 'Class', keys: ['label:Class', 'id'] },
];

/** A block's drawers; `text`: it is a text, and its look is mostly its letters. */
export function blockDrawers(tag: string, text = false): Drawer[] {
  const all = [...(CONTENT[tag] || []), ...BLOCK];
  const at = all.findIndex((d) => d.title === (text ? 'Letters' : 'Border'));
  all.splice(at + 1, 0, { cat: text ? 'type' : 'look', ...REUSE });
  return all;
}

export const EMAIL_DRAWERS: Drawer[] = [
  { cat: 'inbox', title: 'Inbox', keys: ['label:Title', 'label:Preview text'] },
  { cat: 'body', title: 'Email body', keys: ['width', 'side', 'style:background-color'] },
  { cat: 'body', title: 'More', keys: ['stack-at', 'trim-end', 'lang', 'dir', 'class'], folded: true },
  { cat: 'text', title: 'Text', keys: ['color', 'style:font-family', 'phone-text'] },
  { cat: 'text', title: 'Links', keys: ['link-color', 'link-hover', 'link-underline'] },
];

/** What a row is filed by. */
export const keyOf = (row: HTMLElement): string =>
  row.dataset.key || row.querySelector<HTMLElement>('[data-attr]')?.dataset.attr || `label:${row.querySelector(`.${CLS}-row-name`)?.textContent || ''}`;

/** Something filed: a section, and the category it stands in. */
export interface Filed {
  cat: string;
  el: HTMLElement;
}

/** A row no drawer takes still shows: here, with the block's own settings. */
export const LEFT_OVER = 'Other';

/** A section that folds, remembered by its category and name. */
export function drawer(cat: string, title: string, { open = true, rows = [] as HTMLElement[] } = {}) {
  const sec = section(title);
  sec.content.append(...rows);
  collapsible(sec, { key: `${cat}/${title}`, open });
  return sec;
}

export function fileRows(rows: HTMLElement[], drawers: Drawer[]): Filed[] {
  const left = new Set(rows);
  const out = drawers.flatMap((d): Filed[] => {
    const rank = new Map(d.keys.map((k, i) => [k, i]));
    const mine = Array.from(left).filter((r) => rank.has(keyOf(r))).sort((a, b) => rank.get(keyOf(a))! - rank.get(keyOf(b))!);
    if (!mine.length) return [];
    mine.forEach((r) => left.delete(r));
    const open = !d.folded || (d.folded === 'unset' && mine.some((r) => r.querySelector('[data-set]')));
    return [{ cat: d.cat, el: drawer(d.cat, d.title, { rows: mine, open }).el }];
  });
  const cat = categoryRank(drawers[0].cat) < categoryRank('inbox') ? 'content' : drawers[0].cat;
  if (left.size) out.push({ cat, el: drawer(cat, LEFT_OVER, { rows: Array.from(left) }).el });
  return out;
}

/** The categories there is something in, in the rail's order. */
export function layOut(filed: Filed[]): HTMLElement[] {
  const cats = Array.from(new Set(filed.map((f) => f.cat))).sort((a, b) => categoryRank(a) - categoryRank(b));
  return cats.map((id) => {
    const el = categoryEl(id);
    el.append(...filed.filter((f) => f.cat === id).map((f) => f.el));
    return el;
  });
}

/** Rows as they are made, before they are filed. */
export interface Sheet {
  rows: HTMLElement[];
  fields: Field[];
  add(label: string, ...items: (Field | HTMLElement)[]): HTMLElement;
}
export function sheet(fields: Field[]): Sheet {
  const rows: HTMLElement[] = [];
  return {
    rows,
    fields,
    add(label, ...items) {
      const row = rowOf(label, fields, ...items);
      rows.push(row);
      return row;
    },
  };
}
