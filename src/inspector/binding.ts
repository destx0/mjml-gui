/**
 * Reads and writes MJML attributes of one component for the Design panel,
 * tier-aware: on Mobile (base) values are the component's attributes; on
 * Tablet / Desktop, overridable attributes read/write that tier's overrides
 * (unset → the inherited value is shown) and the rest write the base value
 * (they apply to every device).
 */
import type { Component, Editor } from 'grapesjs';
import { Tier, getOverrides, getResponsive, isOverrideTier, supportsResponsiveProperty } from '../responsive';

export interface FieldValue {
  /** Effective value (override, inherited or base). */
  value: string;
  /** Shown value comes from a lower tier (no override here). */
  inherited: boolean;
  /** An override exists on the current tier. */
  overridden: boolean;
  /** Writes go to the base attributes even on Tablet/Desktop. */
  baseOnly: boolean;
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
}

export function createBinding(editor: Editor, cmp: Component): Binding {
  const ctrl = getResponsive(editor);
  const tier = ctrl.getTier();
  const type = String(cmp.get('type') || '');
  const override = isOverrideTier(tier) ? tier : null;
  const canOverride = (attr: string) => !!override && supportsResponsiveProperty(type, attr);

  const attrs = () => {
    const { style, id, ...rest } = cmp.getAttributes() || {};
    return rest as Record<string, string>;
  };

  const binding: Binding = {
    editor,
    cmp,
    tier,
    type,

    base: (attr) => (attrs()[attr] ?? '') as string,

    get(attr) {
      if (!override || !canOverride(attr)) {
        return { value: binding.base(attr), inherited: false, overridden: false, baseOnly: !!override };
      }
      const own = getOverrides(cmp)[override] || {};
      if (own[attr] !== undefined && own[attr] !== '') {
        return { value: own[attr], inherited: false, overridden: true, baseOnly: false };
      }
      const inherited = ctrl.inheritedStyle(cmp, override)[attr] ?? '';
      return { value: inherited, inherited: true, overridden: false, baseOnly: false };
    },

    set(values, opts = {}) {
      const setOpts = opts.transient ? { avoidStore: true } : {};
      const baseAdd: Record<string, string> = {};
      const baseRemove: string[] = [];
      const tierStyle: Record<string, string> = {};
      let touchesTier = false;

      Object.keys(values).forEach((attr) => {
        const value = values[attr];
        if (override && canOverride(attr)) {
          touchesTier = true;
          tierStyle[attr] = value;
        } else if (value === '' || value === undefined || value === null) {
          baseRemove.push(attr);
        } else {
          baseAdd[attr] = value;
        }
      });

      if (Object.keys(baseAdd).length || baseRemove.length) {
        const next = { ...attrs(), ...baseAdd };
        baseRemove.forEach((attr) => delete next[attr]);
        cmp.setAttributes(next, setOpts);
      }
      if (touchesTier && override) {
        const current = { ...(getOverrides(cmp)[override] || {}) };
        Object.keys(tierStyle).forEach((attr) => {
          if (tierStyle[attr] === '') delete current[attr];
          else current[attr] = tierStyle[attr];
        });
        ctrl.setTierStyle(cmp, override, current, setOpts);
      }
    },

    reset(list) {
      if (!override) return;
      const current = { ...(getOverrides(cmp)[override] || {}) };
      list.forEach((attr) => delete current[attr]);
      ctrl.setTierStyle(cmp, override, current);
    },

    isOverrideTier: () => !!override,
    canOverride,

    commit(values, before) {
      // Restore the starting values silently, then apply the final ones as
      // a single undoable change.
      binding.set(before, { transient: true });
      binding.set(values);
    },
  };
  return binding;
}
