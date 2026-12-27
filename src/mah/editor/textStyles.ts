/**
 * Text styles of the whole email, per device: every Heading 2 24/32, and
 * 20/30 on phones, set once. Written as plain rules (`h2 { … }`)
 * into the email's own `<head><style>`. What a text or its class sets itself
 * stays (`markTextStyles` in `../css.ts`).
 */
import type { Component, Editor } from 'grapesjs';
import type { Binding, FieldValue } from '../../inspector/binding';
import { getResponsive } from '../../responsive';
import type { StyleScope } from '../../responsive/breakpoints';
import { CssItem, Decl, desktopFrom, longhands, parseCss } from '../css';
import { getAttrs, readAttr, setAttrs, withValues } from './attrs';
import { documentCss } from './canvas';
import { clearMahTierProps, getMahOverrides, isMahOverrideTier, isMediaOf, mahBreakpoints, readEmailStyleText, tierMaxWidth, writeEmailRule } from './responsive';
import { getMahState } from './state';

export type TextKind = 'p' | 'h1' | 'h2' | 'h3';

export const TEXT_KINDS: { kind: TextKind; label: string; title: string; many: string }[] = [
  { kind: 'p', label: 'Text', title: 'Paragraphs and lists', many: 'texts and lists' },
  { kind: 'h1', label: 'H1', title: 'Heading 1', many: 'Heading 1s' },
  { kind: 'h2', label: 'H2', title: 'Heading 2', many: 'Heading 2s' },
  { kind: 'h3', label: 'H3', title: 'Heading 3', many: 'Heading 3s' },
];

const TAGS: Record<TextKind, string[]> = { p: ['p', 'li'], h1: ['h1'], h2: ['h2'], h3: ['h3'] };
const selectorOf = (kind: TextKind) => TAGS[kind].join(', ');
/** Space above and below is the paragraphs': bullets under each other keep theirs. */
const spaced = (kind: TextKind, prop: string) => (kind === 'p' && prop.startsWith('margin-') ? 'p' : selectorOf(kind));
function writeStyle(editor: Editor, tier: StyleScope, kind: TextKind, values: Record<string, string>, opts: { avoidStore?: boolean } = {}): void {
  const all = selectorOf(kind);
  const own = Object.entries(values).filter(([prop]) => spaced(kind, prop) !== all);
  // Written for both before v1.49.2: no longer for bullets.
  const rest = { ...values, ...Object.fromEntries(own.map(([prop]) => [prop, ''])) };
  writeEmailRule(editor, tier, all, rest, opts);
  own.length && writeEmailRule(editor, tier, 'p', Object.fromEntries(own), opts);
}
export const textKindOf = (cmp: Component): TextKind | undefined => TEXT_KINDS.find((k) => TAGS[k.kind].includes(String(cmp.get('mahTag'))))?.kind;

/** What a text style holds. */
const PROPS = ['font-size', 'line-height', 'font-weight', 'color', 'margin-top', 'margin-bottom'];
const DEVICES = ['desktop', 'tablet', 'mobile'] as const;

const maxWidthOf = (prelude: string) => Number(/\(\s*max-width\s*:\s*(\d+)px\s*\)/i.exec(prelude)?.[1] ?? NaN);
const last = (decls: Decl[], prop: string) => longhands(decls).filter((d) => d.prop === prop).pop()?.value;

/** The email's own value of a text style on one device, not what it takes over. */
function ownValue(editor: Editor, kind: TextKind, tier: StyleScope, prop: string): string {
  const state = getMahState(editor);
  if (!state) return '';
  const items = parseCss(readEmailStyleText(state));
  const bp = mahBreakpoints(editor);
  const rules = isMahOverrideTier(tier) ? items.flatMap((it) => (it.type === 'at' && it.name === 'media' && isMediaOf(it.prelude, tier, bp) ? it.rules || [] : [])) : items;
  return last(rules.flatMap((r) => (r.type === 'rule' && [selectorOf(kind), spaced(kind, prop)].includes(r.selector) ? r.decls : [])), prop) || '';
}

/** Everything the text styles have of their own on a device. */
export const textStylesOn = (editor: Editor, tier: StyleScope): { kind: TextKind; prop: string; value: string }[] =>
  TEXT_KINDS.flatMap(({ kind }) => PROPS.map((prop) => ({ kind, prop, value: ownValue(editor, kind, tier, prop) }))).filter((v) => v.value);

/** What a plain text of a kind has on a device: the stylesheets', then the email's own. */
export function textStyleAt(editor: Editor, kind: TextKind, tier: StyleScope, prop: string): string {
  const state = getMahState(editor);
  if (!state) return '';
  const bp = mahBreakpoints(editor);
  const applies = (prelude: string) =>
    tier === 'base' ? false : tier === 'desktop' ? (desktopFrom(prelude) ?? Infinity) <= bp.desktop : maxWidthOf(prelude) >= tierMaxWidth(tier, bp);
  const found: Decl[] = [];
  const from = (items: CssItem[]) =>
    items.forEach((it) => {
      if (it.type === 'rule') {
        // The canvas' twin of a device's rule carries what it leaves alone.
        const plain = it.selector.replace(/:where\(:not\(.*?\)\)(?=,|$)/g, '');
        plain.split(',').some((s) => s.trim() === kind) && found.push(...it.decls);
      } else if (it.name === 'media' && it.rules && applies(it.prelude)) from(it.rules);
    });
  from(parseCss(documentCss(state)));
  const important = found.filter((d) => d.important);
  return last(important, prop) ?? last(found, prop) ?? '';
}

/** Every text of a kind that may be edited here. */
function textsOf(editor: Editor, kind: TextKind): Component[] {
  const out: Component[] = [];
  editor.getWrapper()?.onAll((c) => void (!c.get('mahFrozen') && textKindOf(c) === kind && out.push(c)));
  return out;
}

const ownLook = (cmp: Component) => {
  const decls = longhands(String(readAttr(cmp, 'style') || '').split(';').flatMap((d): Decl[] => (d.includes(':') ? [{ prop: d.slice(0, d.indexOf(':')).trim(), value: d.slice(d.indexOf(':') + 1).trim(), important: false }] : [])));
  return (prop: string) => last(decls, prop) || '';
};

/** Remove properties of a text style from a text, on every device: it follows the email's again. */
function letFollow(editor: Editor, cmp: Component, props: string[]): void {
  const own = ownLook(cmp);
  const values: Record<string, string> = {};
  // A margin written in one goes to its sides first.
  if (props.some((p) => p.startsWith('margin-')) && readAttr(cmp, 'style:margin')) {
    values['style:margin'] = '';
    ['top', 'right', 'bottom', 'left'].forEach((s) => (values[`style:margin-${s}`] = own(`margin-${s}`)));
  }
  props.forEach((p) => (values[`style:${p}`] = ''));
  const next = withValues(getAttrs(cmp), values);
  if (JSON.stringify(next) !== JSON.stringify(getAttrs(cmp))) setAttrs(cmp, values);
  clearMahTierProps(editor, cmp, props);
}

/** Texts of a kind that set something of the text style themselves. */
export const withOwnLook = (editor: Editor, kind: TextKind): Component[] =>
  textsOf(editor, kind).filter((c) => {
    const own = ownLook(c);
    const tiers = getMahOverrides(editor, c);
    return PROPS.some((p) => own(p) || DEVICES.some((d) => tiers[d]?.[p]));
  });

/** Texts that say what the text style already says follow it, so another device's value reaches them. */
function dropRepeats(editor: Editor, kind: TextKind, prop: string, was: string): void {
  textsOf(editor, kind).forEach((c) => {
    const value = ownLook(c)(prop);
    if (c.get('mahTag') === 'li' && prop.startsWith('margin-')) return;
    if (!value || value !== was) return;
    const tiers = getMahOverrides(editor, c);
    if (!DEVICES.some((d) => tiers[d]?.[prop])) letFollow(editor, c, [prop]);
  });
}

export const followAll = (editor: Editor, kind: TextKind): void => editor.UndoManager.group(() => withOwnLook(editor, kind).forEach((c) => letFollow(editor, c, PROPS)));

/** This text's look, on every device, for all of its kind in the email. Those that looked the same follow; one with another look keeps it. */
export function useForAll(editor: Editor, cmp: Component): void {
  const kind = textKindOf(cmp);
  if (!kind) return;
  const own = ownLook(cmp);
  const tiers = getMahOverrides(editor, cmp);
  const props = cmp.get('mahTag') === 'li' ? PROPS.filter((p) => !p.startsWith('margin-')) : PROPS;
  const base = Object.fromEntries(props.map((p) => [p, own(p)]).filter(([, v]) => v));
  editor.UndoManager.group(() => {
    (['base', ...DEVICES] as const).forEach((tier) => {
      const values = tier === 'base' ? base : Object.fromEntries(props.map((p) => [p, tiers[tier]?.[p] || '']).filter(([, v]) => v));
      if (Object.keys(values).length) writeStyle(editor, tier, kind, values);
    });
    letFollow(editor, cmp, props);
    Object.entries(base).forEach(([prop, value]) => dropRepeats(editor, kind, prop, String(value)));
  });
}

/** Line heights written along with a size: they go on following it. */
const following = new WeakMap<Editor, Record<string, string>>();

/** The Design panel's binding over one text style, in the base or on the device being edited. */
export function textStyleBinding(editor: Editor, kindNow: () => TextKind): Binding {
  const ctrl = getResponsive(editor);
  const prop = (attr: string) => attr.replace(/^style:/, '');
  const get = (attr: string): FieldValue => {
    const tier = ctrl.getScope();
    const own = ownValue(editor, kindNow(), tier, prop(attr));
    return own ? { value: own, inherited: false, overridden: isMahOverrideTier(tier), baseOnly: false } : { value: textStyleAt(editor, kindNow(), tier, prop(attr)), inherited: true, overridden: false, baseOnly: false };
  };
  const write = (values: Record<string, string>, opts: { transient?: boolean } = {}) => {
    const kind = kindNow();
    const tier = ctrl.getScope();
    const edits = Object.fromEntries(Object.entries(values).map(([k, v]) => [prop(k), v ?? '']));
    const store = opts.transient ? { avoidStore: true } : {};
    const run = () => {
      const before = Object.keys(edits).map((p) => [p, textStyleAt(editor, kind, 'base', p)] as const);
      if (edits['font-size'] !== undefined && edits['line-height'] === undefined) {
        const key = `${kind} ${tier}`;
        const mine = following.get(editor) || {};
        const line = ownValue(editor, kind, tier, 'line-height');
        const [size, height, next] = [textStyleAt(editor, kind, tier, 'font-size'), textStyleAt(editor, kind, tier, 'line-height'), edits['font-size']].map(parseFloat);
        // One set by hand stays; `1.5` follows by itself.
        if ((!line || mine[key] === line) && size && next && /px$/.test(textStyleAt(editor, kind, tier, 'line-height'))) {
          edits['line-height'] = `${Math.round((next * height) / size)}px`;
          following.set(editor, { ...mine, [key]: edits['line-height'] });
        } else if (!edits['font-size'] && mine[key] === line) edits['line-height'] = '';
      }
      writeStyle(editor, tier, kind, edits, store);
      if (!opts.transient) before.forEach(([p, was]) => (dropRepeats(editor, kind, p, was), dropRepeats(editor, kind, p, textStyleAt(editor, kind, 'base', p))));
    };
    opts.transient ? run() : editor.UndoManager.group(run);
  };
  return {
    editor,
    cmp: editor.getWrapper() as Component,
    get tier() {
      return ctrl.getScope();
    },
    type: 'wrapper',
    get,
    base: (attr) => ownValue(editor, kindNow(), 'base', prop(attr)),
    set: write,
    reset: (attrs) => write(Object.fromEntries(attrs.map((a) => [a, '']))),
    isOverrideTier: () => isMahOverrideTier(ctrl.getScope()),
    canOverride: () => true,
    commit(values, before) {
      write(before, { transient: true });
      write(values);
    },
  };
}
