/**
 * How close together everything is, on every page: panel headers, rows,
 * buttons and the room around them. Settings → Appearance → Spacing, the
 * Layouts menu, and a right-click on any header. What it moves is in scale.ts.
 */
import type { MenuItem } from '../../core/contextMenu';
import { type AppPreferences, appPreferences, onPref, pref } from '../../settings/preferences';

export type SpacingId = AppPreferences['spacing'];

interface Level {
  id: SpacingId;
  label: string;
  /** Distances are multiplied by this… */
  gap: number;
  /** …buttons, fields and rows get this many px taller… */
  ctl: number;
  /** …and headers and bars this many. */
  bar: number;
}

/** Whole pixels, so lines stay sharp; a control always fits its bar. */
export const SPACINGS: readonly Level[] = [
  { id: 'slimmest', label: 'Slimmest', gap: 0.5, ctl: -6, bar: -10 },
  { id: 'slimmer', label: 'Slimmer', gap: 0.65, ctl: -4, bar: -7 },
  { id: 'slim', label: 'Slim', gap: 0.8, ctl: -2, bar: -4 },
  { id: 'normal', label: 'Normal', gap: 1, ctl: 0, bar: 0 },
  { id: 'roomy', label: 'Roomy', gap: 1.25, ctl: 2, bar: 4 },
  { id: 'roomiest', label: 'Roomiest', gap: 1.5, ctl: 4, bar: 8 },
];

export const spacingLevel = (id: SpacingId = pref('spacing')): Level => SPACINGS.find((s) => s.id === id) ?? SPACINGS[3];

/** '' for Normal: every size as it is written. */
export function spacingCss(id: SpacingId): string {
  const { gap, ctl, bar } = spacingLevel(id);
  return id === 'normal' ? '' : `html { --mah-gap: ${gap}; --mah-ctl: ${ctl}px; --mah-bar: ${bar}px; }`;
}

/** The rows of the file trees: they are placed by script, so they need the number. */
export const treeRowHeight = () => 24 + spacingLevel().ctl;

/** Keeps a tree's rows at that height; gives back how to stop. */
export const followSpacing = (tree: object) => onPref(['spacing'], () => (tree as { setItemHeight?: (px: number) => void }).setItemHeight?.(treeRowHeight()));

export const spacingItem = (): MenuItem => ({
  label: 'Spacing',
  icon: 'rowCols',
  items: SPACINGS.map(({ id, label }): MenuItem => ({ label, checked: id === pref('spacing') || undefined, run: () => appPreferences.set({ spacing: id }) })),
});
