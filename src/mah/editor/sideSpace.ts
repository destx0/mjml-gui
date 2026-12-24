/**
 * Space left and right of the whole email, per device: padding on the email's
 * root. Desktop in `<body style>`; Tablet and Mobile as `@media` rules on one
 * of its classes, in the email's own `<style>`.
 */
import type { Component, Editor } from 'grapesjs';
import type { Binding, FieldValue } from '../../inspector/binding';
import { Tier, getResponsive } from '../../responsive';
import { CssItem, longhands, parseCss, parseDecls } from '../css';
import { withValues } from './attrs';
import { setBodyAttrs } from './emailSettings';
import { isMahOverrideTier, mahBreakpoints, readEmailStyleText, tierMaxWidth, writeEmailRule } from './responsive';
import { getMahState } from './state';

export function sideSpaceBinding(editor: Editor): Binding & { own(tier: Tier): string } {
  const ctrl = getResponsive(editor);
  const attr = (name: string) => String(getMahState(editor)?.body?.find((a) => a.name === name)?.value ?? '');
  const classNow = () => attr('class').split(/\s+/).filter(Boolean)[0];
  const sideOf = (decls: { prop: string; value: string; important: boolean }[]) => longhands(decls).filter((d) => d.prop === 'padding-left').pop()?.value || '';

  const own = (tier = ctrl.getTier()): string => {
    if (!isMahOverrideTier(tier)) return sideOf(parseDecls(attr('style')));
    const state = getMahState(editor);
    const max = `${tierMaxWidth(tier, mahBreakpoints(editor))}px`;
    const items: CssItem[] = state ? parseCss(readEmailStyleText(state)) : [];
    return sideOf(items.flatMap((it) => (it.type === 'at' && it.name === 'media' && it.prelude.replace(/\s/g, '') === `(max-width:${max})` ? it.rules || [] : [])).flatMap((r) => (r.type === 'rule' && r.selector === `.${classNow()}` ? r.decls : [])));
  };
  const drawn = () => {
    const root = editor.Canvas.getDocument()?.querySelector('[data-mah-root]');
    return root ? root.ownerDocument.defaultView?.getComputedStyle(root).paddingLeft || '' : '';
  };
  const get = (): FieldValue => {
    const value = own();
    const override = isMahOverrideTier(ctrl.getTier());
    return value ? { value, inherited: false, overridden: override, baseOnly: false } : { value: drawn(), inherited: true, overridden: false, baseOnly: false };
  };
  const set = (values: Record<string, string>, opts: { transient?: boolean } = {}) => {
    const value = values.side || '';
    const sides = { 'padding-left': value, 'padding-right': value };
    const tier = ctrl.getTier();
    editor.UndoManager.group(() => {
      if (!isMahOverrideTier(tier)) {
        const style = withValues(getMahState(editor)?.body || [], { 'style:padding-left': value, 'style:padding-right': value }).find((a) => a.name === 'style')?.value || '';
        return setBodyAttrs(editor, { style });
      }
      if (!classNow()) setBodyAttrs(editor, { class: 'email' });
      writeEmailRule(editor, tier, `.${classNow()}`, sides, opts.transient ? { avoidStore: true } : {});
    });
  };
  return {
    own,
    editor,
    cmp: editor.getWrapper() as Component,
    get tier() {
      return ctrl.getTier();
    },
    type: 'wrapper',
    get,
    base: () => sideOf(parseDecls(attr('style'))),
    set,
    reset: () => set({ side: '' }),
    isOverrideTier: () => isMahOverrideTier(ctrl.getTier()),
    canOverride: () => true,
    commit: (values) => set(values),
  };
}
