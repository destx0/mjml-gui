/**
 * `<mah-row>`: shared layout settings, CSS class names, sizing helpers,
 * and canvas stylesheet for mahMail's non-stacking multi-column row.
 *
 * Email HTML compilation is handled natively by `libs/mjml/mah-row`.
 */
import * as geometry from '../../libs/mjml/mah-row/geometry';

/** Class names shared by the canvas and the export. */
export const MAHR = geometry.MAHR;

export const MAH_ROW_TAG = 'mah-row';

export type MobileLayout = 'columns' | 'stack' | 'grid-2';
export type RowLayout = 'row' | 'stack';
export type RowAlign = 'left' | 'center' | 'right';
export type RowVAlign = 'top' | 'middle' | 'bottom';
export type SlotSizing = 'fill' | 'hug' | 'fixed';

export const MAH_ROW_DEFAULTS = geometry.ROW_DEFAULTS as {
  gap: string;
  'vertical-align': RowVAlign;
  'mobile-layout': MobileLayout;
  layout: RowLayout;
  align: RowAlign;
  padding: string;
  'inner-padding': string;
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

/** A row's settings, defaults filled in (same as the export). */
export const rowSettings = (attrs: Record<string, string> = {}): RowSettings =>
  geometry.rowSettings(attrs) as RowSettings;

/** A column's sizing mode from its MJML attributes (same as the export). */
export const slotSizingOf = (attrs: Record<string, string> = {}): SlotSizing =>
  geometry.slotSizing(attrs) as SlotSizing;

/** Canvas flex style for one child slot inside `.mahr-track`. */
export const slotFlexStyle = (
  attrs: Record<string, string> = {},
  siblingCount = 1,
  gap = 12,
): { flex: string; width: string; minWidth: string } => geometry.slotFlexStyle(attrs, siblingCount, gap);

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
