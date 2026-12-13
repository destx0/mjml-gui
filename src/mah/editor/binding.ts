/**
 * The Design panel's `Binding` over a .mah component: plain names read and
 * write attributes (`gap`, `href`, `width`…, in source order), `style:prop`
 * names read and write inline `style` on Desktop (the base tier) and
 * `@media (max-width)` rules in the email's `<head><style>` on Tablet / Mobile.
 */
import type { Component, Editor } from 'grapesjs';
import type { Binding, FieldValue, SetOptions } from '../../inspector/binding';
import { getResponsive } from '../../responsive';
import type { MahAttr } from '../ast';
import { parseDecls, printStyle } from '../css';
import { getMahOverrides, isMahOverrideTier, setMahTierStyle } from './responsive';

export const STYLE_PREFIX = 'style:';

export const getAttrs = (cmp: Component): MahAttr[] =>
  ((cmp.get('mahAttrs') as MahAttr[]) || []).map((a) => ({ ...a }));

export function readAttr(cmp: Component, name: string): string | null | undefined {
  if (name.startsWith(STYLE_PREFIX)) {
    const prop = name.slice(STYLE_PREFIX.length);
    const style = getAttrs(cmp).find((a) => a.name === 'style')?.value || '';
    const decl = parseDecls(style)
      .reverse()
      .find((d) => d.prop === prop);
    return decl?.value;
  }
  return getAttrs(cmp).find((a) => a.name === name)?.value;
}

/**
 * Attributes with `values` applied: `''`/undefined removes, `null` writes a
 * bare attribute (`no-stack`). New attributes go last; existing ones keep
 * their place, so diffs stay small.
 */
export function withValues(attrs: MahAttr[], values: Record<string, string | null | undefined>): MahAttr[] {
  let next = attrs.map((a) => ({ ...a }));
  const styleEdits: Record<string, string> = {};
  Object.keys(values).forEach((name) => {
    const value = values[name];
    if (name.startsWith(STYLE_PREFIX)) {
      styleEdits[name.slice(STYLE_PREFIX.length)] = value ?? '';
      return;
    }
    const at = next.findIndex((a) => a.name === name);
    if (value === '' || value === undefined) {
      at >= 0 && next.splice(at, 1);
    } else if (at >= 0) next[at] = { name, value };
    else next.push({ name, value });
  });
  if (Object.keys(styleEdits).length) {
    const at = next.findIndex((a) => a.name === 'style');
    let decls = parseDecls(at >= 0 ? next[at].value || '' : '');
    Object.keys(styleEdits).forEach((prop) => {
      const value = styleEdits[prop];
      const i = decls.findIndex((d) => d.prop === prop);
      if (!value) decls = decls.filter((d) => d.prop !== prop);
      else if (i >= 0) decls[i] = { ...decls[i], value };
      else decls.push({ prop, value, important: false });
    });
    const style = printStyle(decls);
    if (!style) next = next.filter((a) => a.name !== 'style');
    else if (at >= 0) next[at] = { name: 'style', value: style };
    else next.push({ name: 'style', value: style });
  }
  return next;
}

export function setAttrs(
  cmp: Component,
  values: Record<string, string | null | undefined>,
  opts: { avoidStore?: boolean } = {},
): void {
  cmp.set('mahAttrs', withValues(getAttrs(cmp), values), opts);
}

export function createMahBinding(editor: Editor, cmp: Component): Binding {
  const ctrl = getResponsive(editor);
  const currentTier = () => ctrl.getTier();

  const readBase = (attr: string) => String(readAttr(cmp, attr) ?? '');

  const get = (attr: string): FieldValue => {
    const tier = currentTier();
    if (!attr.startsWith(STYLE_PREFIX)) {
      return { value: readBase(attr), inherited: false, overridden: false, baseOnly: isMahOverrideTier(tier) };
    }
    if (!isMahOverrideTier(tier)) {
      return { value: readBase(attr), inherited: false, overridden: false, baseOnly: false };
    }
    const prop = attr.slice(STYLE_PREFIX.length);
    const overrides = getMahOverrides(editor, cmp);
    const own = overrides[tier]?.[prop];
    if (own !== undefined && own !== '') {
      return { value: own, inherited: false, overridden: true, baseOnly: false };
    }
    const inherited =
      tier === 'mobile' && overrides.tablet?.[prop] !== undefined && overrides.tablet[prop] !== ''
        ? overrides.tablet[prop]
        : readBase(attr);
    return { value: inherited, inherited: true, overridden: false, baseOnly: false };
  };

  const apply = (values: Record<string, string | null | undefined>, opts: SetOptions = {}) => {
    const tier = currentTier();
    const attrEdits: Record<string, string | null | undefined> = {};
    const tierEdits: Record<string, string> = {};
    Object.keys(values).forEach((name) => {
      if (isMahOverrideTier(tier) && name.startsWith(STYLE_PREFIX)) {
        tierEdits[name.slice(STYLE_PREFIX.length)] = String(values[name] ?? '');
      } else {
        attrEdits[name] = values[name];
      }
    });
    const setOpts = opts.transient ? { avoidStore: true } : {};
    if (Object.keys(attrEdits).length) setAttrs(cmp, attrEdits, setOpts);
    if (isMahOverrideTier(tier) && Object.keys(tierEdits).length) {
      setMahTierStyle(editor, cmp, tier, tierEdits, setOpts);
    }
  };

  return {
    editor,
    cmp,
    get tier() {
      return currentTier();
    },
    type: String(cmp.get('type') || ''),
    get,
    base: readBase,
    set(values: Record<string, string>, opts: SetOptions = {}) {
      apply(values, opts);
    },
    reset(attrs: string[]) {
      const tier = currentTier();
      if (!isMahOverrideTier(tier)) return;
      const tierEdits: Record<string, string> = {};
      attrs.forEach((a) => {
        if (a.startsWith(STYLE_PREFIX)) tierEdits[a.slice(STYLE_PREFIX.length)] = '';
      });
      if (Object.keys(tierEdits).length) setMahTierStyle(editor, cmp, tier, tierEdits);
    },
    isOverrideTier: () => isMahOverrideTier(currentTier()),
    canOverride: (attr: string) => attr.startsWith(STYLE_PREFIX),
    commit(values, before) {
      // One undo step from `before` (transient previews were not stored).
      apply(before, { transient: true });
      apply(values);
    },
  };
}
