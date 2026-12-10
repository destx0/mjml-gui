/**
 * `<mah-row>`: shared layout settings, CSS class names, sizing helpers,
 * and canvas stylesheet for mahMail's non-stacking multi-column row.
 *
 * Email HTML compilation is handled natively by `libs/mjml/mah-row`.
 */
import { paddingBox, toPx } from './iconCardMjml';

export const MAH_ROW_TAG = 'mah-row';

export const MAHR = {
  root: 'mahr',
  track: 'mahr-track',
  col: 'mahr-col',
  hug: 'mahr-col--hug',
  stack: 'mahr-stack',
  grid2: 'mahr-grid2',
  /** Canvas: the row is stacked on the tier being edited. */
  tierStack: 'mahr-tier-stack',
};

export type MobileLayout = 'columns' | 'stack' | 'grid-2';
export type RowLayout = 'row' | 'stack';
export type RowAlign = 'left' | 'center' | 'right';
export type RowVAlign = 'top' | 'middle' | 'bottom';
export type SlotSizing = 'fill' | 'hug' | 'fixed';

export const MAH_ROW_DEFAULTS = {
  gap: '12px',
  'vertical-align': 'top' as RowVAlign,
  'mobile-layout': 'columns' as MobileLayout,
  layout: 'row' as RowLayout,
  align: 'left' as RowAlign,
  padding: '0px',
  'inner-padding': '0px',
};

export const isMobileLayout = (value: unknown): value is MobileLayout =>
  value === 'columns' || value === 'stack' || value === 'grid-2';

export const isRowVAlign = (value: unknown): value is RowVAlign =>
  value === 'top' || value === 'middle' || value === 'bottom';

export const isSlotSizing = (value: unknown): value is SlotSizing =>
  value === 'fill' || value === 'hug' || value === 'fixed';

export interface RowSettings {
  gap: number;
  valign: RowVAlign;
  mobileLayout: MobileLayout;
  padding: { top: number; right: number; bottom: number; left: number };
  innerPadding: { top: number; right: number; bottom: number; left: number };
}

export function rowSettings(attrs: Record<string, string> = {}): RowSettings {
  const a = { ...MAH_ROW_DEFAULTS, ...attrs } as Record<string, string>;
  return {
    gap: Math.max(0, Math.round(toPx(a.gap, 12))),
    valign: isRowVAlign(a['vertical-align']) ? a['vertical-align'] : 'top',
    mobileLayout: isMobileLayout(a['mobile-layout']) ? a['mobile-layout'] : 'columns',
    padding: paddingBox(attrs, MAH_ROW_DEFAULTS.padding),
    innerPadding: paddingBox(attrs, MAH_ROW_DEFAULTS['inner-padding'], 'inner-padding'),
  };
}

/** Resolve a column's sizing mode from its MJML attributes. */
export function slotSizingOf(attrs: Record<string, string> = {}): SlotSizing {
  const s = String(attrs.sizing || '').toLowerCase();
  if (isSlotSizing(s)) return s;
  const w = String(attrs.width || '').trim().toLowerCase();
  if (w === 'auto' || w === 'hug') return 'hug';
  if (w) return 'fixed';
  return 'fill';
}

/** Canvas flex style for one child slot inside `.mahr-track`. */
export function slotFlexStyle(
  attrs: Record<string, string> = {},
  siblingCount = 1,
  gap = 12,
): { flex: string; width: string; minWidth: string } {
  const mode = slotSizingOf(attrs);
  if (mode === 'hug') {
    return { flex: '0 0 auto', width: 'auto', minWidth: '0' };
  }
  if (mode === 'fixed') {
    const raw = String(attrs.width || '').trim();
    if (raw.endsWith('%')) {
      const pct = Math.max(1, Math.min(100, parseFloat(raw) || 100 / Math.max(1, siblingCount)));
      const totalGap = Math.max(0, siblingCount - 1) * gap;
      const basis = totalGap > 0 ? `calc((100% - ${totalGap}px) * ${(pct / 100).toFixed(6)})` : `${pct}%`;
      return { flex: `0 0 ${basis}`, width: basis, minWidth: '0' };
    }
    if (raw) {
      return { flex: `0 0 ${raw}`, width: raw, minWidth: '0' };
    }
  }
  return { flex: '1 1 0%', width: 'auto', minWidth: '0' };
}

/**
 * Canvas CSS for `<mah-row>`:
 * - Keeps columns side-by-side across all widths by default (`columns`).
 * - Applies `stack` or `grid-2` under `mobileBreakpoint` px.
 * - Shows a dashed placeholder for empty columns.
 */
export function rowCanvasCss(mobileBreakpoint = 480): string {
  const maxW = Math.max(1, Math.round(mobileBreakpoint) - 1);
  return `
.${MAHR.root} { width: 100%; box-sizing: border-box; }
.${MAHR.track} {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  width: 100%;
  box-sizing: border-box;
  gap: var(--mahr-gap, 12px);
}
.${MAHR.track} > * {
  box-sizing: border-box;
  min-width: 0;
}
.${MAHR.track} > [data-mahr-slot="hug"] {
  flex: 0 0 auto;
  width: auto;
}
.${MAHR.track} > [data-mahr-slot="fill"] {
  flex: 1 1 0%;
}
.${MAHR.track} > [data-gjs-type="mj-column"] {
  display: flex;
  flex-direction: column;
}
.${MAHR.track} > [data-gjs-type="mj-column"] > table {
  width: 100%;
}
.${MAHR.track} > [data-gjs-type="mj-column"] > table:has(> tbody:empty),
.${MAHR.track} > [data-gjs-type="mj-column"] > table:empty {
  min-height: 44px;
  outline: 1px dashed color-mix(in srgb, var(--mj-sel, #0d99ff) 45%, transparent);
  outline-offset: -1px;
}
.${MAHR.tierStack} > .${MAHR.track} {
  flex-direction: column !important;
}
.${MAHR.tierStack} > .${MAHR.track} > * {
  flex: 0 0 auto !important;
  width: 100% !important;
  max-width: 100% !important;
}
.${MAHR.track}.mahr-ghost-transition > * {
  transition: flex-basis 140ms ease, width 140ms ease, transform 140ms ease;
}
@media only screen and (max-width: ${maxW}px) {
  .${MAHR.stack} > .${MAHR.track} {
    flex-direction: column !important;
  }
  .${MAHR.stack} > .${MAHR.track} > * {
    flex: 0 0 auto !important;
    width: 100% !important;
    max-width: 100% !important;
  }
  .${MAHR.grid2} > .${MAHR.track} {
    flex-wrap: wrap !important;
  }
  .${MAHR.grid2} > .${MAHR.track} > * {
    flex: 0 0 calc(50% - var(--mahr-gap, 12px) / 2) !important;
    width: calc(50% - var(--mahr-gap, 12px) / 2) !important;
    max-width: calc(50% - var(--mahr-gap, 12px) / 2) !important;
  }
}
`;
}
