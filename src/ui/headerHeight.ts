/**
 * How tall every header is: the Look's own, or what was chosen (Settings →
 * Appearance, and a right-click on any header). What is in it goes along.
 */
import { type MenuItem, SEP } from '../core/contextMenu';
import { availableCommands, openPaletteStep } from '../core/palette';
import { appPreferences, pref } from '../settings/preferences';

/** 0: as the Look has it. */
export const HEADER_SIZES: readonly { px: number; label: string }[] = [
  { px: 28, label: 'Slimmest' },
  { px: 34, label: 'Slim' },
  { px: 0, label: 'Normal' },
  { px: 52, label: 'Tall' },
  { px: 60, label: 'Tallest' },
];

/** The buttons, tabs and fields in a header of `px`: an even number, with 2 px or more around them. */
export const headerControl = (px: number) => 2 * Math.round(Math.min(px - 6, px * 0.4 + 10) / 2);

/** The header's sizes (headerCss.ts), over the Look's; '' for its own. */
export const headerHeightCss = (px: number) => (px ? `html[data-mjml-theme] { --mj-topbar-h: ${px}px !important; --mj-bar-h: ${headerControl(px)}px !important; }` : '');

/** For the right-click menus of everything in a header. */
export function headerHeightItem(): MenuItem {
  const now = pref('headerHeight');
  const own = !HEADER_SIZES.some((s) => s.px === now);
  const other = availableCommands().find((c) => c.id === 'setting:headerHeight');
  return {
    label: 'Header height',
    icon: 'panelTop',
    items: [
      ...HEADER_SIZES.map(({ px, label }): MenuItem => ({ label, hint: px ? `${px} px` : undefined, checked: px === now || undefined, run: () => appPreferences.set({ headerHeight: px }) })),
      ...(other ? [SEP, { label: 'Other height…', hint: own ? `${now} px` : undefined, checked: own || undefined, run: () => openPaletteStep(other) }] : []),
    ],
  };
}
