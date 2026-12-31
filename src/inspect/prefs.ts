/** How the Inspector is used, the same in the editor and Studio: also changed from the palette and Settings. */
import { createPrefStore } from '../core/storage';

export type InspectTab = 'styles' | 'why';

/** Kept for next time, the same in the editor and Studio. */
export interface InspectPrefs {
  tab: InspectTab;
  /** A change to a rule: for all it is for, or for the picked element alone. */
  only: boolean;
  /** Chrome's DevTools instead. */
  devtools: boolean;
  /** How wide the tree is beside the styles, in %. */
  split: number;
}
export const inspectPrefs = createPrefStore<InspectPrefs>(
  'mahmail-inspect',
  () => ({ tab: 'styles', only: false, devtools: false, split: 42 }),
  (raw, base) => ({
    tab: raw.tab === 'why' ? 'why' : base.tab,
    only: raw.only === true,
    devtools: raw.devtools === true,
    split: typeof raw.split === 'number' ? Math.min(75, Math.max(20, raw.split)) : base.split,
  }),
);
