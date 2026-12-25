/**
 * What a Design panel field reads and writes through: one component's
 * values on the current tier (see `mah/editor/binding.ts`).
 */
import type { Component, Editor } from 'grapesjs';
import type { Tier } from '../responsive/breakpoints';

export interface FieldValue {
  /** Effective value (override, inherited or base). */
  value: string;
  /** Shown value comes from a lower tier (no override here). */
  inherited: boolean;
  /** An override exists on the current tier. */
  overridden: boolean;
  /** Writes go to the base attributes even on Tablet/Desktop. */
  baseOnly: boolean;
  /** The shown (inherited) value comes from this preset / text style. */
  from?: string;
  /** Several blocks with values that differ: all of them (`value` is empty). */
  mixed?: string[];
}

export interface SetOptions {
  /** Live preview step (drag/scrub): not recorded for undo. */
  transient?: boolean;
}

export interface Binding {
  editor: Editor;
  cmp: Component;
  tier: Tier;
  type: string;
  get(attr: string): FieldValue;
  /** Base attribute value (Mobile). */
  base(attr: string): string;
  /** Set attributes (`''` clears). */
  set(attrs: Record<string, string>, opts?: SetOptions): void;
  /** Remove this tier's override for `attrs`. */
  reset(attrs: string[]): void;
  isOverrideTier(): boolean;
  canOverride(attr: string): boolean;
  /** Finish a transient edit: one undo step from the value before it started. */
  commit(attrs: Record<string, string>, before: Record<string, string>): void;
  /* Of several blocks at once (`several.ts`): */
  /** Each block's own. */
  each?: Binding[];
  /** Like `set`, with values that depend on the block's own. */
  setEach?(make: (b: Binding) => Record<string, string>, opts?: SetOptions): void;
  /** Take back what transient edits did. */
  restore?(): void;
}
