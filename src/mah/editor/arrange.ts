/**
 * Changes to blocks that are already in the email, asked for by name (the
 * right-click menu, the palette, Ctrl+G): around several of them (`group`),
 * apart again (`ungroup`), something else in their place (`replaceWith`), and
 * the rows, columns and items of tables, lists and column rows.
 * Each is one step for Undo.
 */
import type { Component, Editor } from 'grapesjs';
import { batch } from 'grapesjs';
import { readAttr, setAttrs } from './attrs';
import { MAH_BLOCK_PREFIX } from './blocks';
import { T } from './convert';
import { applyRowLayout, detachComponent } from './designRows';
import { cardDef } from './drag/combine';
import { colsOf, shareWidths, unwrap } from './drag/fit';
import { type Item, attrsOf, closest, contentOf, holdsBlocks, isDirective, isSpacer, itemsIn, kids, kindOf, plainOf } from './drag/kinds';
import { draggable } from './drag';
import { type Load, accepts, emailWidth, placeBeside, placeIn, put, tableOf, textDef } from './drag/place';
import { extractRange } from './extract';
import { insertBlock } from './keys';
import { directiveBlock, unwrapMahBlock } from './logic';

/** Room for content in a block as it is on the canvas. */
function roomIn(editor: Editor, c: Component): number {
  const el = c.getEl?.() as HTMLElement | undefined;
  if (!el?.clientWidth) return emailWidth(editor);
  const s = el.ownerDocument.defaultView!.getComputedStyle(el);
  return Math.max(0, el.clientWidth - (parseFloat(s.paddingLeft) || 0) - (parseFloat(s.paddingRight) || 0));
}
const loadOf = (editor: Editor, items: Item[]): Load => ({ editor, items, widthOf: (c) => roomIn(editor, c) });

/** One step for Undo, drawn once. */
function once<R>(editor: Editor, change: () => R): R {
  let out!: R;
  batch(() => editor.UndoManager.group(() => (out = change())));
  return out;
}

/* ---------- group ---------- */

export type GroupKind = 'box' | 'card' | 'section' | 'columns';

/** The selected blocks, when something can go around them. */
export function groupable(editor: Editor, kind: GroupKind = 'box'): Component[] {
  const list = draggable(editor.getSelectedAll() as Component[], true);
  const blocks = list.filter((c) => !isDirective(c));
  const parent = list[0]?.parent();
  if (!parent || !blocks.length || !holdsBlocks(parent) || list.some((c) => ['col', 'tr', 'cell', 'item'].includes(kindOf(c)))) return [];
  // Half a condition can't go in without the other half.
  if (list.some(isDirective) && !extractRange(list)) return [];
  if (kind === 'columns') return blocks.length > 1 && blocks.length === list.length && blocks.every((c) => !['section', 'line', 'row'].includes(kindOf(c))) ? list : [];
  if (blocks.some((c) => kindOf(c) === 'section')) return [];
  return kind !== 'section' || parent.get('type') === 'wrapper' || parent.get('type') === T.slot ? list : [];
}

/** Puts a box, card or section around the selected blocks, or stands them side by side. */
export function group(editor: Editor, kind: GroupKind = 'box'): Component | undefined {
  const list = groupable(editor, kind);
  const [first] = list;
  if (!first) return undefined;
  const made = once(editor, () => {
    if (kind === 'columns') {
      let last = first;
      list.slice(1).forEach((c) => {
        placeBeside(loadOf(editor, [c]), last, 'right');
        last = c;
      });
      return closest(first, (c) => kindOf(c) === 'row');
    }
    const tag = kind === 'section' ? 'section' : 'box';
    const def = kind === 'card' ? cardDef(editor, ['card', 'box']) : { type: T.box, tagName: 'div', mahTag: tag, mahAttrs: [] };
    const box = put(first.parent()!, def, first.index());
    placeIn(loadOf(editor, list), box, 0);
    return box;
  });
  if (made?.collection) {
    editor.select(made);
    editor.trigger('mah:done', kind === 'columns' ? 'Side by side' : 'Grouped', made);
  }
  return made;
}

/** What comes apart: boxes, sections, quotes, column rows, components, lists, and conditions around a block. */
export function canUngroup(c: Component | null | undefined): boolean {
  if (!c?.parent() || c.get('mahFrozen')) return false;
  const kind = kindOf(c);
  if (kind === 'use') return true;
  if (isDirective(c)) return (directiveBlock(c)?.branches.length ?? 0) === 1;
  return ['box', 'section', 'quote', 'row', 'list'].includes(kind) && kids(c).some((k) => kind !== 'row' || kids(k).length > 0);
}

/** Takes the block away and leaves what was in it, in its place and order. */
export function ungroup(editor: Editor, c: Component): Component[] {
  if (!canUngroup(c)) return [];
  if (kindOf(c) === 'use') return detachComponent(editor, c);
  if (isDirective(c)) {
    unwrapMahBlock(editor, c);
    return editor.getSelectedAll() as Component[];
  }
  const out = once(editor, () => {
    const parent = c.parent()!;
    if (kindOf(c) === 'row') {
      const inside = colsOf(c).flatMap(kids);
      inside.forEach((k) => k.move(parent, { at: c.index() }));
      c.remove();
      return inside;
    }
    if (kindOf(c) === 'list') {
      const made = kids(c).map((li) => put(parent, kindOf(li) === 'item' ? textDef('p', contentOf(li)) : li, c.index()));
      c.remove();
      return made;
    }
    const inside = kids(c).slice();
    unwrap(c);
    return inside;
  });
  const live = out.filter((k) => k.collection && !isDirective(k));
  live.length && editor.select(live);
  return out;
}

/* ---------- replace ---------- */

const TEXT_KINDS = ['heading', 'text', 'list', 'quote', 'button'];
const HOLDERS = ['box', 'section', 'quote', 'row'];
const ROWS: Record<string, string> = { 'row-2': '1-1', 'row-1-2': '1-2', 'row-2-1': '2-1', 'row-3': '1-1-1', 'row-4': '1-1-1-1' };
const keyOf = (blockId: string) => blockId.replace(MAH_BLOCK_PREFIX, '');

/** The definitions a block of Elements puts in. */
function defsOf(editor: Editor, blockId: string): Record<string, any>[] {
  const content = (editor.Blocks as any).get(blockId)?.get('content');
  return content ? ([] as any[]).concat(JSON.parse(JSON.stringify(content))) : [];
}

/** Its words, one entry for each line of a list. */
function wordsOf(c: Component): string[] {
  const kind = kindOf(c);
  if (kind === 'list') return kids(c).filter((k) => kindOf(k) === 'item').map(contentOf);
  if (kind === 'quote') return kids(c).map(contentOf).filter(Boolean);
  return [contentOf(c)];
}
const hasOnlyText = (c: Component) => kindOf(c) !== 'quote' || kids(c).every((k) => ['text', 'heading'].includes(kindOf(k)));

/** What of `c` stays when this block takes its place: its words, what is in it, or nothing. */
export function keeps(editor: Editor, c: Component, blockId: string): 'text' | 'content' | '' {
  const [def, ...more] = defsOf(editor, blockId);
  if (!def || more.length) return '';
  const [from, to] = [kindOf(c), kindOf(def)];
  if (isSpacer(c) || isSpacer(def)) return '';
  if (TEXT_KINDS.includes(from) && TEXT_KINDS.includes(to) && hasOnlyText(c)) return 'text';
  // A cover or an icon row brings a content of its own.
  if (HOLDERS.includes(from) && ((HOLDERS.includes(to) && !itemsIn(def).length) || keyOf(blockId) in ROWS)) return kids(c).length ? 'content' : '';
  if (from === 'use' && to === 'use') return attrsOf(c).some((a) => attrsOf(def).some((b) => b.name === a.name)) ? 'content' : '';
  return '';
}

/** Can this block stand where `c` is? */
export function canReplaceWith(editor: Editor, c: Component, blockId: string): boolean {
  const parent = c.parent();
  const defs = defsOf(editor, blockId);
  if (!parent || !defs.length || c.get('mahFrozen') || ['col', 'tr', 'cell', 'item'].includes(kindOf(c)) || (kindOf(c) === 'line' && !/^(hr|raw|div)$/.test(String(c.get('mahTag'))))) return false;
  // The same again changes nothing.
  if (defs.length === 1 && defs[0].mahTag === c.get('mahTag') && kindOf(c) !== 'row' && !['section', 'use'].includes(kindOf(c))) return false;
  return accepts(parent, defs) || (defs.every((d) => isDirective(d as Item)) && holdsBlocks(parent));
}

/** Another element in the place of this one, with its words or its content where they fit. */
export function replaceWith(editor: Editor, c: Component, blockId: string): Component | undefined {
  if (!canReplaceWith(editor, c, blockId)) return undefined;
  const kept = keeps(editor, c, blockId);
  const row = ROWS[keyOf(blockId)];
  const next = once(editor, () => {
    if (row && kindOf(c) === 'row') {
      applyRowLayout(c, row);
      return c;
    }
    const parent = c.parent()!;
    const at = c.index();
    const words = kept === 'text' ? wordsOf(c) : [];
    const plain = plainOf(c);
    const inside = kept === 'content' && kindOf(c) !== 'use' ? (kindOf(c) === 'row' ? colsOf(c).flatMap(kids) : kids(c).slice()) : [];
    const props = kindOf(c) === 'use' ? attrsOf(c) : [];
    const made = insertBlock(editor, blockId, { parent, at });
    if (!made) return undefined;
    if (kept === 'text') {
      const kind = kindOf(made);
      if (kind === 'list') made.components(words.filter(Boolean).map((w) => textDef('li', w)) as any);
      else if (kind === 'quote') made.components(words.map((w) => textDef('p', w)) as any);
      else {
        made.components('');
        made.set({ content: kind === 'button' ? plain : words.join('<br>') });
        (made as any).view?.render();
      }
      // A button's look is its own; a text's place on the line goes along.
      const align = readAttr(c, 'style:text-align');
      align && kind !== 'button' && setAttrs(made, { 'style:text-align': align });
    } else if (inside.length) {
      const to = row ? colsOf(made)[0] : made;
      inside.forEach((k) => put(to, k));
    } else if (kept === 'content') {
      setAttrs(made, Object.fromEntries(props.filter((a) => attrsOf(made).some((b) => b.name === a.name)).map((a) => [a.name, a.value])));
    }
    c.remove();
    return made;
  });
  next?.collection && editor.select(next);
  return next;
}

/* ---------- columns of a row ---------- */

/** An empty column beside this one (or at the end of the row). */
export function addColumn(editor: Editor, target: Component, side: 'left' | 'right' = 'right'): Component | undefined {
  const row = kindOf(target) === 'row' ? target : target.parent();
  if (!row || kindOf(row) !== 'row') return undefined;
  const at = target === row ? row.components().length : target.index() + (side === 'right' ? 1 : 0);
  const col = once(editor, () => {
    const made = put(row, { type: T.col, tagName: 'td', mahTag: 'col', mahAttrs: [], components: [] }, at);
    shareWidths(row, [made]);
    return made;
  });
  editor.select(col);
  return col;
}

export function removeColumn(editor: Editor, col: Component): void {
  const row = col.parent();
  if (!row) return;
  once(editor, () => {
    col.remove();
    colsOf(row).length ? shareWidths(row) : row.remove();
  });
  editor.select(row.collection ? row : (undefined as never));
}

export function equalColumns(editor: Editor, row: Component): void {
  const cols = colsOf(row);
  once(editor, () => cols.forEach((c) => setAttrs(c, { width: `${Math.round(10000 / cols.length) / 100}%` })));
}

/** The last column first. */
export function reverseColumns(editor: Editor, row: Component): void {
  once(editor, () => colsOf(row).forEach((c) => c.move(row, { at: 0 })));
}

/* ---------- tables and lists ---------- */

const rowsOf = (table: Component): Component[] => kids(table).flatMap((c) => (kindOf(c) === 'tr' ? [c] : /^(thead|tbody|tfoot)$/.test(String(c.get('mahTag'))) ? rowsOf(c) : []));
const cellOf = (c: Component) => closest(c, (p) => kindOf(p) === 'cell');
const rowOf = (c: Component) => closest(c, (p) => kindOf(p) === 'tr');
const cellDef = (tag: string) => textDef(tag, tag === 'th' ? 'Heading' : '—');

export interface TablePlace {
  table: Component;
  row?: Component;
  cell?: Component;
}
/** The table, row and cell a block is in; undefined outside one. */
export function tablePlace(c: Component): TablePlace | undefined {
  const table = tableOf(c);
  return table && { table, row: rowOf(c), cell: cellOf(c) };
}

export function addTableRow(editor: Editor, { table, row }: TablePlace, where: 'above' | 'below' = 'below'): void {
  const from = row || rowsOf(table).pop();
  const count = Math.max(1, from ? kids(from).length : 2);
  const made = once(editor, () => put(from?.parent() || table, { type: T.el, tagName: 'tr', mahTag: 'tr', mahAttrs: [], components: Array.from({ length: count }, () => cellDef('td')) }, from ? from.index() + (where === 'below' ? 1 : 0) : undefined));
  const cell = kids(made)[0];
  cell && editor.select(cell);
}

export function addTableColumn(editor: Editor, { table, cell }: TablePlace, where: 'left' | 'right' = 'right'): void {
  const nth = cell ? kids(cell.parent()!).indexOf(cell) : -1;
  once(editor, () =>
    rowsOf(table).forEach((r) => {
      const cells = kids(r);
      const near = nth < 0 ? cells[cells.length - 1] : cells[Math.min(nth, cells.length - 1)];
      put(r, cellDef(cells.length && cells.every((c) => c.get('mahTag') === 'th') ? 'th' : 'td'), near ? near.index() + (where === 'right' ? 1 : 0) : undefined);
    }),
  );
}

export function removeTableRow(editor: Editor, { table, row }: TablePlace): void {
  if (!row) return;
  editor.select(table);
  once(editor, () => (rowsOf(table).length > 1 ? row : table).remove());
}

export function removeTableColumn(editor: Editor, { table, cell }: TablePlace): void {
  if (!cell) return;
  const cells = kids(cell.parent()!);
  const nth = cells.indexOf(cell);
  editor.select(table);
  once(editor, () => (cells.length > 1 ? rowsOf(table).forEach((r) => kids(r)[nth]?.remove()) : void table.remove()));
}

/** A new item after this one (or at the end of the list), ready to write in. */
export function addListItem(editor: Editor, target: Component): void {
  const list = kindOf(target) === 'list' ? target : target.parent();
  if (!list) return;
  const made = once(editor, () => put(list, textDef('li', 'New point'), target === list ? undefined : target.index() + 1));
  editor.select(made);
}
