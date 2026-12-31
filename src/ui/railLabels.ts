/**
 * The words under the icons of every rail (the bottom bar's: barLabels.ts): the editor's docks, the Design panel
 * and Studio's side panel. Settings → Appearance → Labels on icons, and a
 * right-click on a rail. Off: icons alone, their names in the tooltip.
 */
import type { MenuItem } from '../core/contextMenu';
import { appPreferences } from '../settings/preferences';

export const RAIL_LABEL = 'mj-rail-label';
/** Read to nobody: the button says its name itself. */
export const railLabel = (text: string) => `<span class="${RAIL_LABEL}" aria-hidden="true">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`;

const BUTTON = ':is(.mj-dock-rail-btn, .mjf-cat, .mhw-rail-tab)';
const RAIL = ':is(.mj-dock-rail, .mhw-rail)';

export function railLabelsCss(on: boolean): string {
  if (!on) return `.${RAIL_LABEL} { display: none; }`;
  return `
.${RAIL_LABEL} { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; font-weight: 500; line-height: 12px; letter-spacing: 0; pointer-events: none; }
html .mj-dock-slot { --mj-dock-rail: 54px; }
html .mjf-work { --mjf-rail: 46px; }
html .mjf-work:is([data-edge="top"], [data-edge="bottom"]), html .mj-dock-slot:is([data-rail-side="top"], [data-rail-side="bottom"]) { --mjf-rail: calc(42px + var(--mah-ctl, 0px)); --mj-dock-rail: calc(42px + var(--mah-ctl, 0px)); }
html .mhw-rail[aria-orientation="vertical"] { width: 54px; }
html .mhw-rail[aria-orientation="horizontal"] { height: calc(42px + var(--mah-ctl, 0px)); }
html ${BUTTON} { width: 50px; height: calc(38px + var(--mah-ctl, 0px)); grid-template-rows: 16px 12px; gap: 2px; align-content: center; }
html .mjf-cat { width: 42px; }
html [aria-orientation="horizontal"] > ${BUTTON} { width: auto; min-width: 42px; padding: 0 4px; }
/* The count goes to the icon's corner, off the word. */
html ${BUTTON} > :is(.mj-dock-rail-badge, .mjf-cat-n), html .mhw-rail-tab[data-badge]::after { inset: 2px auto auto calc(50% + 5px); }
html ${RAIL}[aria-orientation="vertical"] :is(.mj-dock-rail-tail, .mhw-rail-more) { align-items: center; }
`;
}

/**
 * What the words take of the right dock, which has two rails: the dock is that
 * much wider while they show, so the fields between them stay as they were.
 * The width that is kept is the one without them.
 */
export const labelsRoom = (): number => (appPreferences.get().railLabels ? 36 : 0);

/** For the right-click menu of a rail. */
export const railLabelsItem = (): MenuItem => {
  const on = appPreferences.get().railLabels;
  return { label: 'Labels on icons', icon: 'tText', checked: on, run: () => void appPreferences.set({ railLabels: !on }) };
};
