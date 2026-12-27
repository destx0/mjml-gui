import type { TierValues } from '../../../inspector/deviceStrip';

/** Sections made: `el` holds their categories. */
export interface Built {
  el: HTMLElement;
  update(): void;
  /** What each device has of its own (the whole email's). */
  tiers?(): TierValues;
}
