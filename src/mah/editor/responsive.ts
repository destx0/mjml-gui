/**
 * Responsive editing for .mah documents:
 *
 * The base is inline `style` / attributes, which every client shows (Outlook on
 * Windows nothing else). A device's own styles are `@media` rules in the email's
 * `<style>` block in `<head>` (never mutating shared `system.css`): from a
 * width down for Tablet and Mobile, from a width up for Desktop.
 *
 * Breakpoints come from `tokens.css` (`--bp-mobile`, `--bp-tablet`) when set,
 * else `<body stack-at>` and desktop-first defaults (768 / 992).
 */
import type { Component, Editor } from 'grapesjs';
import { DARK_MARKER } from '../../darkMode';
import {
  Breakpoints,
  DESKTOP_FIRST_BREAKPOINTS,
  StyleScope,
  TIERS,
  Tier,
  TierOverrides,
  isDeviceScope,
  normalizeBreakpoints,
} from '../../responsive/breakpoints';
import { evResponsiveUpdate } from '../../responsive/props';
import { MahElement, MahNode, el as mkEl, text as mkText } from '../ast';
import { CssAtRule, CssItem, CssRule, desktopFrom, desktopQuery, parseCss, printCss } from '../css';
import { readAttr, setAttrs } from './attrs';
import { applyCanvasCss, documentCss } from './canvas';
import { MahDocState, getMahState } from './state';
import { mahTokens } from './tokens';
import { docStackAt } from './types';

export const MAH_STYLE_PROP = 'mahHeadStyle';

const styleText = (n: MahElement) => n.children.map((c) => (c.type === 'text' ? c.value : '')).join('');
const headOf = (prefix: MahNode[]) => prefix.find((n): n is MahElement => n.type === 'element' && n.name === 'head');
const isEmailStyle = (n: MahNode): n is MahElement =>
  n.type === 'element' && n.name === 'style' && !styleText(n).includes(DARK_MARKER);

/** Breakpoints for the open .mah document (lower edges of Tablet and Desktop). */
export function mahBreakpoints(editor: Editor): Breakpoints {
  const { breakpoints } = mahTokens(editor);
  const mobileMax = breakpoints.mobile ?? docStackAt(editor);
  const tablet = mobileMax + 1;
  const desktop = breakpoints.tablet ? Math.max(tablet + 1, breakpoints.tablet + 1) : Math.max(tablet + 1, DESKTOP_FIRST_BREAKPOINTS.desktop);
  return normalizeBreakpoints({ tablet, desktop }, DESKTOP_FIRST_BREAKPOINTS);
}

/** `max-width` (px) for a desktop-first override tier. */
export function tierMaxWidth(tier: 'mobile' | 'tablet', bp: Breakpoints): number {
  return tier === 'mobile' ? bp.tablet - 1 : bp.desktop - 1;
}

/** Extract `max-width` in px from a `@media` prelude, or null. */
function mediaMaxWidth(prelude: string): number | null {
  const m = /\(\s*max-width\s*:\s*(\d+)\s*px\s*\)/i.exec(prelude);
  return m ? Number(m[1]) : null;
}

/** Whether an `@media` prelude is the one a device's own styles are in. */
export function isMediaOf(prelude: string, tier: Tier, bp: Breakpoints): boolean {
  return tier === 'desktop' ? desktopFrom(prelude) === bp.desktop : mediaMaxWidth(prelude) === tierMaxWidth(tier, bp);
}

/** Raw text of the email's own `<head><style>` (non-dark), trimmed. */
export function readEmailStyleText(state: MahDocState): string {
  const head = headOf(state.prefix);
  const style = head?.children.find(isEmailStyle);
  return style ? styleText(style).trim() : '';
}

/** Sync `state.prefix`'s email `<style>` node from CSS text (called on edit and undo/redo). */
export function writeEmailStyleToHead(state: MahDocState, css: string): void {
  const trimmed = css.trim();
  let head = headOf(state.prefix);
  if (!head) {
    if (!trimmed) return;
    head = mkEl('head', [], []);
    state.prefix.push(head, mkText('\n'));
  }
  const kids = head.children;
  const at = kids.findIndex(isEmailStyle);
  if (!trimmed) {
    at >= 0 && kids.splice(at, 1);
    return;
  }
  const indented = trimmed
    .split('\n')
    .map((line) => (line ? `    ${line}` : ''))
    .join('\n');
  const node = mkEl('style', [], [mkText(`\n${indented}\n  `)]);
  if (at >= 0) kids[at] = node;
  else {
    // Place before any generated dark-mode <style>, or at the end of <head>.
    const darkAt = kids.findIndex((n) => n.type === 'element' && n.name === 'style' && styleText(n).includes(DARK_MARKER));
    if (darkAt >= 0) kids.splice(darkAt, 0, node);
    else kids.push(node);
  }
}

/** Update the email's `<head><style>` through the wrapper model so UndoManager tracks it. */
export function setEmailStyleText(editor: Editor, css: string, opts: { avoidStore?: boolean } = {}): void {
  const state = getMahState(editor);
  if (!state) return;
  writeEmailStyleToHead(state, css);
  const wrapper = editor.getWrapper();
  wrapper?.set(MAH_STYLE_PROP, css.trim(), opts);
  applyCanvasCss(editor);
  if (!opts.avoidStore) editor.trigger('update');
  editor.trigger(evResponsiveUpdate);
}

/** Classes on a component (in author order). */
export function classListOf(cmp: Component): string[] {
  return String(readAttr(cmp, 'class') || '')
    .split(/\s+/)
    .filter(Boolean);
}

/** Count how many non-frozen components in the open document carry each class. */
function classUsageCounts(editor: Editor): Map<string, number> {
  const counts = new Map<string, number>();
  const walk = (c: Component) => {
    if (c.get('mahFrozen')) return;
    classListOf(c).forEach((name) => counts.set(name, (counts.get(name) || 0) + 1));
    c.components().forEach(walk);
  };
  const wrapper = editor.getWrapper();
  wrapper && walk(wrapper);
  return counts;
}

/** Classes that appear as single `.name` selectors inside `@media` in the email's `<style>`. */
function classesInEmailMedia(items: CssItem[]): Set<string> {
  const set = new Set<string>();
  for (const it of items) {
    if (it.type !== 'at' || it.name !== 'media' || !it.rules) continue;
    for (const r of it.rules) {
      if (r.type !== 'rule') continue;
      const m = /^\.([a-zA-Z_][\w-]*)$/.exec(r.selector.trim());
      if (m) set.add(m[1]);
    }
  }
  return set;
}

/** Allocate a clean, readable class name (`box-1`, `p-1`, `btn-1`…) not used anywhere in the email. */
function allocateClassName(editor: Editor, cmp: Component, counts: Map<string, number>): string {
  const state = getMahState(editor);
  const used = new Set<string>(counts.keys());
  if (state) {
    const css = documentCss(state);
    const re = /\.([a-zA-Z_][\w-]*)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(css))) used.add(m[1]);
  }
  const tag = String(cmp.get('mahTag') || 'el').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'el';
  for (let i = 1; ; i++) {
    const cand = `${tag}-${i}`;
    if (!used.has(cand)) return cand;
  }
}

/**
 * Class selector that owns per-tier overrides for `cmp`:
 * 1. An existing class on `cmp` that is unique in the email and already in `<head><style>` `@media`.
 * 2. Any existing class on `cmp` that is unique in the email (no generated class needed!).
 * 3. When `create` is true, allocates a clean class (`p-1`, `box-1`…) and adds it to `cmp`.
 */
export function targetClassOf(editor: Editor, cmp: Component, create = false, opts: { avoidStore?: boolean } = {}): string | null {
  const state = getMahState(editor);
  if (!state) return null;
  const own = classListOf(cmp);
  const counts = classUsageCounts(editor);
  const inMedia = classesInEmailMedia(parseCss(readEmailStyleText(state)));

  // Prefer a unique class already targeted in the email's <style>.
  const uniqueInMedia = own.find((c) => inMedia.has(c) && (counts.get(c) || 0) <= 1);
  if (uniqueInMedia) return uniqueInMedia;

  // Otherwise any unique class on this element.
  const unique = own.find((c) => (counts.get(c) || 0) <= 1);
  if (unique) return unique;

  if (!create) {
    // For read-only inspection, check if any class on the element has rules in the email's <style>.
    return own.find((c) => inMedia.has(c)) || null;
  }

  const fresh = allocateClassName(editor, cmp, counts);
  setAttrs(cmp, { class: [...own, fresh].join(' ') }, opts);
  return fresh;
}

/**
 * Read `@media` overrides for `cmp` from the email's own `<head><style>`,
 * keyed by tier (`desktop`, `tablet`, `mobile`) → `{ cssProp: value }`.
 */
export function getMahOverrides(editor: Editor, cmp: Component): TierOverrides {
  const state = getMahState(editor);
  if (!state) return {};
  const cls = targetClassOf(editor, cmp, false);
  if (!cls) return {};
  const css = readEmailStyleText(state);
  if (!css) return {};
  const bp = mahBreakpoints(editor);
  const sel = `.${cls}`;
  const out: TierOverrides = {};

  for (const it of parseCss(css)) {
    if (it.type !== 'at' || it.name !== 'media' || !it.rules) continue;
    const tier = TIERS.find((t) => isMediaOf(it.prelude, t, bp));
    if (!tier) continue;
    for (const r of it.rules) {
      if (r.type !== 'rule' || r.selector.trim() !== sel) continue;
      const bag = out[tier] || (out[tier] = {});
      r.decls.forEach((d) => (bag[d.prop] = d.value));
    }
  }
  return out;
}

/**
 * Write (or remove: '') declarations of one rule in the email's own
 * `<head><style>`. Tag rules (`h2`) come before class rules.
 */
export function writeEmailRule(editor: Editor, tier: StyleScope, sel: string, updates: Record<string, string>, opts: { avoidStore?: boolean } = {}): void {
  const state = getMahState(editor);
  if (!state) return;
  const hasNonEmpty = Object.values(updates).some((v) => v !== '' && v !== undefined);
  const items = parseCss(readEmailStyleText(state));
  const first = !sel.startsWith('.');
  let media: CssAtRule | undefined;
  let rules = items;
  if (isMahOverrideTier(tier)) {
    const bp = mahBreakpoints(editor);
    media = items.find((it): it is CssAtRule => it.type === 'at' && it.name === 'media' && isMediaOf(it.prelude, tier, bp));
    if (!media && hasNonEmpty && tier === 'desktop') {
      media = { type: 'at', name: 'media', prelude: desktopQuery(bp.desktop), rules: [] };
      // The devices' blocks from wide to narrow.
      const at = items.findIndex((it) => it.type === 'at' && it.name === 'media' && mediaMaxWidth(it.prelude) !== null);
      items.splice(at >= 0 ? at : items.length, 0, media);
    } else if (!media && hasNonEmpty && tier !== 'desktop') {
      const maxW = tierMaxWidth(tier, bp);
      media = { type: 'at', name: 'media', prelude: `(max-width: ${maxW}px)`, rules: [] };
      // Keep max-width @media blocks sorted descending (larger width first, narrower last so mobile beats tablet).
      const insertAt = items.findIndex(
        (it) => it.type === 'at' && it.name === 'media' && (mediaMaxWidth(it.prelude) ?? Infinity) < maxW,
      );
      if (insertAt >= 0) items.splice(insertAt, 0, media);
      else items.push(media);
    }
    if (!media) return;
    rules = media.rules || (media.rules = []);
  }

  let rule = rules.find((r): r is CssRule => r.type === 'rule' && r.selector.trim() === sel);
  if (!rule && hasNonEmpty) {
    rule = { type: 'rule', selector: sel, decls: [] };
    if (first) rules.unshift(rule);
    else rules.push(rule);
  }
  if (!rule) return;
  const { decls } = rule;
  Object.entries(updates).forEach(([prop, value]) => {
    const idx = decls.findIndex((d) => d.prop === prop);
    if (!value) idx >= 0 && decls.splice(idx, 1);
    else if (idx >= 0) decls[idx] = { prop, value, important: false };
    else decls.push({ prop, value, important: false });
  });

  // Prune empty rules and empty media blocks.
  const full = (list: CssItem[]) => list.filter((r) => r.type !== 'rule' || r.decls.length > 0);
  if (media) media.rules = full(rules);
  const cleaned = full(items).filter((it) => it.type !== 'at' || !it.rules || it.rules.length > 0);
  setEmailStyleText(editor, printCss(cleaned), opts);
}

/**
 * Write or remove CSS declarations for `cmp` on one device,
 * in the email's own `<head><style>`.
 */
export function setMahTierStyle(
  editor: Editor,
  cmp: Component,
  tier: Tier,
  updates: Record<string, string>,
  opts: { avoidStore?: boolean } = {},
): void {
  const state = getMahState(editor);
  if (!state) return;
  const hasNonEmpty = Object.values(updates).some((v) => v !== '' && v !== undefined);
  const cls = targetClassOf(editor, cmp, hasNonEmpty, opts);
  if (!cls) return;

  writeEmailRule(editor, tier, `.${cls}`, updates, opts);
}

/** Clear some properties of `cmp` on every device: the base's are left. */
export function clearMahTierProps(editor: Editor, cmp: Component, props: string[]): void {
  const now = getMahOverrides(editor, cmp);
  TIERS.forEach((tier) => {
    const set = props.filter((p) => now[tier]?.[p]);
    set.length && setMahTierStyle(editor, cmp, tier, Object.fromEntries(set.map((p) => [p, ''])));
  });
}

/** Clear all overrides for `cmp` at `tier`. */
export function clearMahTierOverrides(editor: Editor, cmp: Component, tier: Tier): void {
  const current = getMahOverrides(editor, cmp)[tier];
  if (!current) return;
  const cleared: Record<string, string> = {};
  Object.keys(current).forEach((k) => (cleared[k] = ''));
  setMahTierStyle(editor, cmp, tier, cleared);
}

/** Whether styles for `scope` are a device's own, on top of the base. */
export const isMahOverrideTier = isDeviceScope;
