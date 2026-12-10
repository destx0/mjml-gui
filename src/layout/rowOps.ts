/**
 * High-level layout operations for `<mah-row>` (split, collapse, equalize,
 * smart hug-vs-fill sizing, magnetic ratio snapping, and horizontal↔vertical
 * axis flipping).
 *
 * All mutations run synchronously within a single tick so GrapesJS's
 * UndoManager records each operation as one atomic undo step.
 */
import type { Component, Editor } from 'grapesjs';
import {
  getRowSettings,
  isMahRow,
  setRowAttrs,
  slotSizingOf,
  syncRowSlotStyles,
  type as typeMahRow,
} from '../components/MahRow';
import { SlotSizing } from '../components/mahRowMjml';
import { toPx } from '../components/iconCardMjml';

const typeOf = (cmp?: Component | null) => String(cmp?.get?.('type') || '');

const addOne = (parent: Component, def: any, opts?: any): Component => {
  const res: any = parent.components().add(def, opts);
  return (Array.isArray(res) ? res[0] : res) as Component;
};

/** Content elements that can be dropped inside a column or split into a row. */
export const CONTENT_TYPES = new Set([
  'mj-text',
  'mj-image',
  'mj-button',
  'mj-divider',
  'mj-spacer',
  'mj-table',
  'mj-social',
  'mj-icon-card',
  'mj-navbar',
  'mj-accordion',
  'mj-carousel',
  'mj-raw',
  typeMahRow,
]);

export const isContentComponent = (cmp?: Component | null): boolean => CONTENT_TYPES.has(typeOf(cmp));

/**
 * Smart Hug heuristic: small fixed-width images (<= 120px) and buttons look
 * much better hugging their natural width when placed beside fluid text.
 */
export function isCompactContent(cmp?: Component | null): boolean {
  if (!cmp) return false;
  const t = typeOf(cmp);
  if (t === 'mj-button') return true;
  if (t === 'mj-image') {
    const w = toPx(cmp.getAttributes?.()?.width, 0);
    return w > 0 && w <= 120;
  }
  if (t === 'mj-column') {
    const children = cmp.components().models as Component[];
    return children.length === 1 && isCompactContent(children[0]);
  }
  return false;
}

export function isFluidContent(cmp?: Component | null): boolean {
  if (!cmp) return false;
  const t = typeOf(cmp);
  if (['mj-text', 'mj-table', 'mj-icon-card', typeMahRow].includes(t)) return true;
  if (t === 'mj-column') {
    const children = cmp.components().models as Component[];
    return children.length > 1 || (children.length === 1 && isFluidContent(children[0]));
  }
  return false;
}

/** Decide whether a freshly created 2-column pair should auto-hug one side. */
export function smartPairSizing(a: Component, b: Component): [SlotSizing, SlotSizing] {
  if (isCompactContent(a) && isFluidContent(b)) return ['hug', 'fill'];
  if (isCompactContent(b) && isFluidContent(a)) return ['fill', 'hug'];
  return ['fill', 'fill'];
}

/** Magnetic snap targets (%) for column divider dragging. */
export const RATIO_SNAPS: { pct: number; label: string }[] = [
  { pct: 20, label: '1/5' },
  { pct: 25, label: '1/4' },
  { pct: 33.33, label: '1/3' },
  { pct: 50, label: '1/2' },
  { pct: 66.67, label: '2/3' },
  { pct: 75, label: '3/4' },
  { pct: 80, label: '4/5' },
];

export const MIN_COL_PCT = 10;

export function snapColumnPct(
  pct: number,
  { alt = false, shift = false, threshold = 2.2 }: { alt?: boolean; shift?: boolean; threshold?: number } = {},
): { pct: number; snap: string | null } {
  const clamped = Math.max(MIN_COL_PCT, Math.min(100 - MIN_COL_PCT, pct));
  if (alt) return { pct: Math.round(clamped * 10) / 10, snap: null };
  if (shift) return { pct: Math.round(clamped / 5) * 5, snap: null };
  for (const target of RATIO_SNAPS) {
    if (Math.abs(clamped - target.pct) <= threshold) {
      return { pct: target.pct, snap: target.label };
    }
  }
  return { pct: Math.round(clamped * 10) / 10, snap: null };
}

/** Set a column's sizing mode (`fill` | `hug` | `fixed`) and optional width. */
export function setSlotSizing(col: Component, mode: SlotSizing, width?: string) {
  if (mode === 'fill') {
    col.removeAttributes(['width', 'sizing']);
  } else if (mode === 'hug') {
    col.removeAttributes(['width']);
    col.addAttributes({ sizing: 'hug' });
  } else {
    const w = width?.trim() || col.getAttributes().width || '50%';
    col.addAttributes({ sizing: 'fixed', width: w });
  }
  const parent = col.parent();
  if (parent && isMahRow(parent)) syncRowSlotStyles(parent);
}

/** Reset every column in `<mah-row>` to equal `fill` widths. */
export function equalizeRow(row: Component) {
  if (!isMahRow(row)) return;
  (row.components().models as Component[]).forEach((child) => {
    child.removeAttributes(['width', 'sizing']);
  });
  syncRowSlotStyles(row);
}

/** Format a percentage cleanly (e.g. `33.33%`, `50%`). */
export const formatPct = (pct: number): string => {
  const r = Math.round(pct * 100) / 100;
  return `${Number.isInteger(r) ? r : r}%`;
};

/**
 * Normalize explicit `%` widths when inserting a new column into an existing
 * `<mah-row>`: if all siblings are fixed `%`, scale them down proportionally to
 * make room for the new equal slice; otherwise let the new column be `fill`.
 */
function rebalancePercentSiblings(row: Component, insertedCol: Component) {
  const cols = row.components().models as Component[];
  if (cols.length < 2) return;
  const others = cols.filter((c) => c !== insertedCol);
  const allPct = others.length > 0 && others.every((c) => String(c.getAttributes().width || '').trim().endsWith('%'));
  if (!allPct) return;
  const share = 100 / cols.length;
  const scale = (100 - share) / 100;
  others.forEach((c) => {
    const cur = parseFloat(String(c.getAttributes().width || '0')) || 100 / others.length;
    c.addAttributes({ sizing: 'fixed', width: formatPct(cur * scale) });
  });
  insertedCol.addAttributes({ sizing: 'fixed', width: formatPct(share) });
}

/** Append or prepend a new column with `content` into a `<mah-row>`. */
export function insertRowColumn(
  row: Component,
  index: number,
  content: string | Component = '<mj-text>New column</mj-text>',
): Component {
  const col = addOne(row, { tagName: 'mj-column', type: 'mj-column' }, { at: index });
  if (typeof content === 'string') {
    col.components().add(content);
  } else {
    content.move(col, { at: 0 });
  }
  rebalancePercentSiblings(row, col);
  syncRowSlotStyles(row);
  return col;
}

/**
 * Resolve a dropped payload (either an existing moved Component, a Block HTML
 * string, or a Component definition object) into a freshly attached Component
 * inside `destCol`.
 */
function placeIntoColumn(destCol: Component, dropped: Component | string | Record<string, any>): Component | undefined {
  if (dropped && typeof (dropped as any).move === 'function') {
    const cmp = dropped as Component;
    const oldParent = cmp.parent();
    cmp.move(destCol, { at: 0 });
    if (oldParent && typeOf(oldParent) === 'mj-column') {
      collapseEmptyColumn(oldParent);
    }
    return cmp;
  }
  const added = destCol.components().add(dropped as any, { at: 0 });
  return (Array.isArray(added) ? added[0] : added) as Component | undefined;
}

export type SplitSide = 'left' | 'right';
export type SplitScope = 'element' | 'column';

/**
 * Split `target` by dropping `dropped` to its `left` or `right`.
 *
 * - `scope === 'element'`: if `target` is one of multiple stacked elements
 *   inside an `<mj-column>`, wrap just `[target, dropped]` in a nested
 *   `<mah-row>` in-place (leaving siblings above/below full-width!).
 * - `scope === 'column'`: split the enclosing column (if inside `<mah-row>`,
 *   add a sibling `<mj-column>` next to it; if inside `<mj-section>`, promote
 *   the section's column into a `<mah-row>` with 2 `<mj-column>`s!).
 */
export function splitWithDrop(
  editor: Editor,
  target: Component,
  dropped: Component | string | Record<string, any>,
  side: SplitSide,
  scope: SplitScope = 'column',
): Component | undefined {
  // Guard against dropping a component onto itself or its own descendant.
  if (dropped && typeof (dropped as any).get === 'function') {
    for (let p: Component | undefined = target; p; p = p.parent()) {
      if (p === dropped) return undefined;
    }
  }

  let effectiveScope = scope;
  const targetType = typeOf(target);

  // If targeting a column directly, always split at column scope.
  if (targetType === 'mj-column') effectiveScope = 'column';
  // If targeting an element that is the ONLY child of its column, column scope
  // avoids creating redundant nested rows inside a 1-item column.
  if (effectiveScope === 'element') {
    const parent = target.parent();
    if (!parent || typeOf(parent) !== 'mj-column' || parent.components().length <= 1) {
      effectiveScope = 'column';
    }
  }

  let created: Component | undefined;

  if (effectiveScope === 'element') {
    const parentCol = target.parent()!;
    const idx = target.index();
    const row = addOne(
      parentCol,
      { tagName: typeMahRow, type: typeMahRow, attributes: { gap: '12px' } },
      { at: idx },
    );
    const existingCol = addOne(row, { tagName: 'mj-column', type: 'mj-column' }, { at: 0 });
    const newCol = addOne(
      row,
      { tagName: 'mj-column', type: 'mj-column' },
      { at: side === 'left' ? 0 : 1 },
    );
    target.move(existingCol, { at: 0 });
    created = placeIntoColumn(newCol, dropped);
    if (created) {
      const [sA, sB] = smartPairSizing(target, created);
      setSlotSizing(existingCol, sA);
      setSlotSizing(newCol, sB);
    }
    syncRowSlotStyles(row);
    created && editor.select(created);
    return created;
  }

  // Column scope: find the enclosing mj-column (or mah-row child).
  let col: Component | undefined = target;
  while (col && typeOf(col) !== 'mj-column' && !isMahRow(col.parent())) {
    col = col.parent();
  }
  if (!col) return undefined;

  const colParent = col.parent();
  if (!colParent) return undefined;

  // Case 1: already inside a `<mah-row>` → insert a new sibling column!
  if (isMahRow(colParent)) {
    const colIdx = col.index();
    const insertAt = side === 'left' ? colIdx : colIdx + 1;
    const newCol = addOne(colParent, { tagName: 'mj-column', type: 'mj-column' }, { at: insertAt });
    created = placeIntoColumn(newCol, dropped);
    rebalancePercentSiblings(colParent, newCol);
    // If this row now has 2 columns and neither has custom sizing, apply smart hug/fill.
    if (colParent.components().length === 2 && created) {
      const [c0, c1] = colParent.components().models as Component[];
      if (slotSizingOf(c0.getAttributes()) === 'fill' && slotSizingOf(c1.getAttributes()) === 'fill') {
        const [s0, s1] = smartPairSizing(c0, c1);
        if (s0 !== 'fill' || s1 !== 'fill') {
          setSlotSizing(c0, s0);
          setSlotSizing(c1, s1);
        }
      }
    }
    syncRowSlotStyles(colParent);
    created && editor.select(created);
    return created;
  }

  // Case 2: column inside `<mj-section>` (1-column or standard multi-column) or `<mj-group>`:
  // Promote into a `<mah-row>` inside the section so columns stay side-by-side everywhere!
  const section = typeOf(colParent) === 'mj-group' ? colParent.parent() : colParent;
  if (!section) return undefined;

  const existingCols =
    typeOf(colParent) === 'mj-group'
      ? (colParent.components().models as Component[]).slice()
      : (section.components().models as Component[]).filter((c) => typeOf(c) === 'mj-column');

  const colIndexInList = existingCols.indexOf(col);
  const insertRowAt = typeOf(colParent) === 'mj-group' ? colParent.index() : col.index();

  const row = addOne(
    section,
    { tagName: typeMahRow, type: typeMahRow, attributes: { gap: '12px' } },
    { at: insertRowAt },
  );

  // Move all existing columns into the new `<mah-row>`.
  existingCols.forEach((existing, i) => {
    existing.move(row, { at: i });
  });
  if (typeOf(colParent) === 'mj-group' && colParent.components().length === 0) {
    colParent.remove();
  }

  const newIdx = side === 'left' ? Math.max(0, colIndexInList) : Math.max(0, colIndexInList) + 1;
  const newCol = addOne(row, { tagName: 'mj-column', type: 'mj-column' }, { at: newIdx });
  created = placeIntoColumn(newCol, dropped);

  if (row.components().length === 2 && created) {
    const [c0, c1] = row.components().models as Component[];
    const [s0, s1] = smartPairSizing(c0, c1);
    setSlotSizing(c0, s0);
    setSlotSizing(c1, s1);
  }
  syncRowSlotStyles(row);
  created && editor.select(created);
  return created;
}

/**
 * Auto-collapse an empty `<mj-column>` inside a `<mah-row>`:
 * - Removes the empty column.
 * - Rebalances remaining `%` columns so they still sum to 100%.
 * - If only 1 column remains in `<mah-row>`, unwraps it back into its parent
 *   (or removes the `<mah-row>` completely if 0 columns remain).
 */
export function collapseEmptyColumn(col?: Component | null): boolean {
  if (!col || typeOf(col) !== 'mj-column') return false;
  if (col.components().length > 0) return false;
  const row = col.parent();
  if (!row || !isMahRow(row)) return false;

  col.remove();
  const remaining = row.components().models as Component[];

  if (remaining.length === 0) {
    const rowParent = row.parent();
    row.remove();
    if (rowParent && typeOf(rowParent) === 'mj-column') collapseEmptyColumn(rowParent);
    return true;
  }

  if (remaining.length === 1) {
    const sole = remaining[0];
    const rowParent = row.parent();
    if (!rowParent) return true;
    const rowIdx = row.index();
    const parentType = typeOf(rowParent);

    if (parentType === 'mj-column') {
      // Nested row down to 1 column → unwrap its inner items directly into the parent column.
      const items = (sole.components().models as Component[]).slice();
      items.forEach((item, i) => item.move(rowParent, { at: rowIdx + i }));
      row.remove();
      return true;
    }

    if (parentType === 'mj-section') {
      // Top-level row down to 1 column → unwrap the sole column cleanly into the section.
      sole.removeAttributes(['width', 'sizing']);
      sole.move(rowParent, { at: rowIdx });
      row.remove();
      return true;
    }
  }

  // 2+ columns remain: normalize `%` widths if all remaining are `%`.
  const allPct = remaining.every((c) => String(c.getAttributes().width || '').trim().endsWith('%'));
  if (allPct) {
    const sum = remaining.reduce((acc, c) => acc + (parseFloat(String(c.getAttributes().width || '0')) || 0), 0);
    if (sum > 0 && Math.abs(sum - 100) > 0.1) {
      remaining.forEach((c) => {
        const cur = parseFloat(String(c.getAttributes().width || '0')) || 0;
        c.addAttributes({ sizing: 'fixed', width: formatPct((cur / sum) * 100) });
      });
    }
  }
  syncRowSlotStyles(row);
  return true;
}

/**
 * 1-click Flip Axis (`↔` ↔ `↕`):
 * - On `<mah-row>`: flattens all columns' children into a vertical stack.
 * - On `<mj-column>` with 2+ stacked items: splits them horizontally into a `<mah-row>`.
 */
export function flipAxis(editor: Editor, cmp: Component): Component | undefined {
  const t = typeOf(cmp);

  if (t === typeMahRow) {
    const parent = cmp.parent();
    if (!parent) return undefined;
    const idx = cmp.index();
    const collected: Component[] = [];
    (cmp.components().models as Component[]).forEach((child) => {
      if (typeOf(child) === 'mj-column') {
        collected.push(...(child.components().models as Component[]));
      } else {
        collected.push(child);
      }
    });

    if (typeOf(parent) === 'mj-column') {
      collected.forEach((item, i) => item.move(parent, { at: idx + i }));
      cmp.remove();
      editor.select(parent);
      return parent;
    }

    const col = addOne(parent, { tagName: 'mj-column', type: 'mj-column' }, { at: idx });
    collected.forEach((item, i) => item.move(col, { at: i }));
    cmp.remove();
    editor.select(col);
    return col;
  }

  if (t === 'mj-column') {
    const items = (cmp.components().models as Component[]).slice();
    if (items.length < 2) return undefined;
    const parent = cmp.parent();
    if (!parent) return undefined;

    // If inside an <mj-section> as its sole column, replace with a <mah-row> in the section.
    const replaceWholeColumn = typeOf(parent) === 'mj-section' && parent.components().length === 1;
    const host = replaceWholeColumn ? parent : cmp;
    const at = replaceWholeColumn ? cmp.index() : 0;

    const row = addOne(
      host,
      { tagName: typeMahRow, type: typeMahRow, attributes: { gap: '12px' } },
      { at },
    );

    items.forEach((item, i) => {
      const slot = addOne(row, { tagName: 'mj-column', type: 'mj-column' }, { at: i });
      item.move(slot, { at: 0 });
    });

    if (items.length === 2) {
      const [c0, c1] = row.components().models as Component[];
      const [s0, s1] = smartPairSizing(c0, c1);
      setSlotSizing(c0, s0);
      setSlotSizing(c1, s1);
    }

    if (replaceWholeColumn) cmp.remove();
    syncRowSlotStyles(row);
    editor.select(row);
    return row;
  }

  return undefined;
}

/**
 * Convert every sibling column inside `row` to explicit `%` based on their
 * current rendered widths, then apply new `%` widths to `(leftIdx, rightIdx)`.
 */
export function applyDividerResize(
  row: Component,
  leftIdx: number,
  leftPct: number,
  rightPct: number,
  renderedWidths: number[],
  { transient = false } = {},
) {
  const cols = row.components().models as Component[];
  if (leftIdx < 0 || leftIdx + 1 >= cols.length) return;
  const totalPx = renderedWidths.reduce((a, b) => a + b, 0) || 1;
  const opts = transient ? { avoidStore: true } : {};

  cols.forEach((col, i) => {
    if (i === leftIdx) {
      col.addAttributes({ sizing: 'fixed', width: formatPct(leftPct) }, opts);
    } else if (i === leftIdx + 1) {
      col.addAttributes({ sizing: 'fixed', width: formatPct(rightPct) }, opts);
    } else if (slotSizingOf(col.getAttributes()) === 'fill') {
      const pct = ((renderedWidths[i] || totalPx / cols.length) / totalPx) * 100;
      col.addAttributes({ sizing: 'fixed', width: formatPct(pct) }, opts);
    }
  });
  syncRowSlotStyles(row);
}

/** Convenience: read a row's gap in px. */
export const getRowGap = (row: Component): number => getRowSettings(row).gap;

/** Convenience: set a row's gap in px. */
export const setRowGap = (row: Component, px: number, opts: { transient?: boolean } = {}) => {
  const val = `${Math.max(0, Math.round(px))}px`;
  if (opts.transient) {
    row.addAttributes({ gap: val }, { avoidStore: true });
    const el = row.getEl?.() as HTMLElement | undefined;
    const root = el?.querySelector('.mahr') as HTMLElement | null;
    const track = el?.querySelector('.mahr-track') as HTMLElement | null;
    root?.style.setProperty('--mahr-gap', val);
    if (track) track.style.gap = val;
    syncRowSlotStyles(row);
  } else {
    setRowAttrs(row, { gap: val });
  }
};
