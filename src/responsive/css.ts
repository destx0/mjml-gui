import {
  Breakpoints,
  OverrideTier,
  ResponsiveMode,
  TIERS,
  Tier,
  TierOverrides,
  baseTierOf,
  cascadeFor,
  defaultBreakpointsFor,
  DEFAULT_MODE,
  isResponsiveMode,
  mediaQueryFor,
  normalizeBreakpoints,
  overrideTiersOf,
} from './breakpoints';
import { RESPONSIVE_TARGETS } from './targets';

/** Class added to a component's `css-class` when it has overrides. */
export const RESPONSIVE_CLASS_PREFIX = 'mjr-';

/**
 * Tag inside the generated `<mj-style>` comment. The comment carries the
 * overrides as JSON so they survive a round-trip through MJML source
 * (import, code dock edits) without reverse-engineering the CSS.
 */
export const RESPONSIVE_MARKER = 'grapesjs-mjml:responsive';

export interface ResponsiveEntry {
  /** MJML tag, e.g. `mj-text`. */
  type: string;
  className: string;
  overrides: TierOverrides;
  /**
   * The element's own overrides, when `overrides` adds derived ones (kept
   * out of the round-trip meta so re-imports don't turn them into edits).
   */
  own?: TierOverrides;
}

/**
 * Extra rules contributed by components (e.g. the icon card's fixed column
 * widths), per tier. The base tier's rules are emitted without a media query.
 */
export type TierCss = Partial<Record<Tier, string[]>>;

export interface ResponsiveMeta {
  /** Absent in files written before modes existed: those are mobile-first. */
  mode: ResponsiveMode;
  breakpoints: Breakpoints;
  /** className → overrides */
  overrides: Record<string, TierOverrides>;
}

/** Strip anything that could break out of a CSS declaration. */
const cssValue = (value: string) =>
  String(value)
    .replace(/!important/gi, '')
    .replace(/[;{}<>]/g, '')
    .trim();

/** `selector { prop: value !important; … }` rules for one tier of one component. */
export function tierRules({ type, className, overrides }: ResponsiveEntry, tier: OverrideTier): string[] {
  const targets = RESPONSIVE_TARGETS[type];
  const style = overrides[tier];
  if (!targets || !style) return [];

  // Group declarations by selector, keeping first-seen order.
  const bySelector = new Map<string, string[]>();
  Object.keys(style).forEach((attr) => {
    const value = cssValue(style[attr]);
    if (!value) return;
    (targets[attr] || []).forEach(({ selectors, property, value: fixed, map }) => {
      const out = fixed ?? (map ? map[value] : value);
      if (out === undefined) return;
      const selector = selectors.map((sel) => sel.replace(/&/g, `.${className}`)).join(', ');
      const decls = bySelector.get(selector) || [];
      decls.push(`${property || attr}: ${out} !important;`);
      bySelector.set(selector, decls);
    });
  });

  return Array.from(bySelector, ([selector, decls]) => `${selector} { ${decls.join(' ')} }`);
}

const indent = (lines: string[], pad = '  ') => lines.map((line) => pad + line);

/**
 * Export CSS: one media query per override tier (`max-width` desktop-first,
 * `min-width` mobile-first), plus the JSON meta comment used to restore the
 * overrides on import.
 */
export function buildExportCss(entries: ResponsiveEntry[], breakpoints: Breakpoints, extra: TierCss = {}, mode: ResponsiveMode = DEFAULT_MODE): string {
  const base = extra[baseTierOf(mode)] || [];
  const blocks = overrideTiersOf(mode)
    .map((tier) => {
      // Extra (shared) rules first: an element's own overrides, same specificity, win.
      const rules = [...(extra[tier] || []), ...entries.flatMap((entry) => tierRules(entry, tier))];
      if (!rules.length) return '';
      return [`@media ${mediaQueryFor(tier, breakpoints, mode)} {`, ...indent(rules), '}'].join('\n');
    })
    .filter(Boolean);

  // Nothing to style: only a non-default mode, or overrides the components
  // write CSS for themselves (a row's layout), need the meta to survive a reload.
  const overrides = toOverrideMap(entries);
  if (!blocks.length && !base.length && mode === DEFAULT_MODE && !Object.keys(overrides).length) return '';

  // `</` could close the <style> the CSS ends up in.
  return [serializeMeta({ mode, breakpoints, overrides }), ...base, ...blocks].join('\n').replace(/<\//g, '<\\/');
}

/**
 * Canvas preview CSS: the cascade up to `tier`, without media queries, so
 * the canvas always shows exactly the tier being edited.
 */
export function buildPreviewCss(entries: ResponsiveEntry[], tier: Tier, extra: TierCss = {}, mode: ResponsiveMode = DEFAULT_MODE): string {
  return [
    ...(extra[baseTierOf(mode)] || []),
    ...cascadeFor(tier, mode).flatMap((t) => [...(extra[t] || []), ...entries.flatMap((entry) => tierRules(entry, t))]),
  ].join('\n');
}

const toOverrideMap = (entries: ResponsiveEntry[]) =>
  Object.fromEntries(
    entries
      .map(({ className, overrides, own }) => [className, own ?? overrides] as const)
      .filter(([, o]) => Object.keys(o || {}).length),
  );

export function serializeMeta(meta: ResponsiveMeta): string {
  // `*/` would close the comment early; `\/` is a valid JSON escape for `/`.
  const json = JSON.stringify(meta).replace(/\*\//g, '*\\/');
  return `/* ${RESPONSIVE_MARKER} ${json} */`;
}

/** Read the meta comment back from `<mj-style>` text, `null` if absent/invalid. */
export function parseMeta(css: string): ResponsiveMeta | null {
  const start = css.indexOf(RESPONSIVE_MARKER);
  if (start < 0) return null;
  const end = css.indexOf('*/', start);
  const json = css.slice(start + RESPONSIVE_MARKER.length, end < 0 ? undefined : end).trim();

  try {
    const meta = JSON.parse(json);
    const overrides: Record<string, TierOverrides> = {};
    Object.keys(meta?.overrides || {}).forEach((className) => {
      const clean = cleanOverrides(meta.overrides[className]);
      if (clean) overrides[className] = clean;
    });
    const mode: ResponsiveMode = isResponsiveMode(meta?.mode) ? meta.mode : 'mobile-first';
    return { mode, breakpoints: normalizeBreakpoints(meta?.breakpoints, defaultBreakpointsFor(mode)), overrides };
  } catch {
    return null;
  }
}

/** Drop empty tiers/values; `undefined` when nothing is left. */
export function cleanOverrides(input: unknown): TierOverrides | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const result: TierOverrides = {};

  TIERS.forEach((tier) => {
    const style = (input as any)[tier];
    if (!style || typeof style !== 'object') return;
    const clean: Record<string, string> = {};
    Object.keys(style).forEach((attr) => {
      const value = style[attr];
      if (!attr.startsWith('__') && value !== '' && value != null) clean[attr] = String(value);
    });
    if (Object.keys(clean).length) result[tier] = clean;
  });

  return Object.keys(result).length ? result : undefined;
}

interface CssRule {
  /** Enclosing at-rule prelude (`@media …`), normalized; '' at top level. */
  media: string;
  selector: string;
  decls: string[];
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const declKey = (d: string) => d.replace(/\s+/g, '').toLowerCase();

/** Rules of a stylesheet, one at-rule level deep (enough for the generated block). */
function parseRules(css: string): CssRule[] {
  const clean = css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ').replace(/<\\\//g, '</');
  const out: CssRule[] = [];
  const stack: string[] = [];
  const re = /([^{}]*)([{}])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    const head = squash(m[1]);
    if (m[2] === '}') {
      stack.pop();
      continue;
    }
    if (head.startsWith('@')) {
      stack.push(head);
      continue;
    }
    const close = clean.indexOf('}', re.lastIndex);
    const body = clean.slice(re.lastIndex, close < 0 ? undefined : close);
    re.lastIndex = close < 0 ? clean.length : close + 1;
    const decls = body
      .split(';')
      .map(squash)
      .filter((d) => /^[-\w]+\s*:/.test(d));
    out.push({ media: stack[stack.length - 1] || '', selector: head, decls });
  }
  return out;
}

/**
 * CSS typed by hand into the generated block: every declaration of `edited`
 * that the generator doesn't produce (`generated`), kept with its selector
 * and media query. '' when there's none. The generated block is rebuilt from
 * its meta on import, so without this such edits would be lost.
 */
export function handWrittenCss(edited: string, generated: string): string {
  const known = new Set(parseRules(generated).flatMap((r) => r.decls.map((d) => `${squash(r.media)}|${squash(r.selector)}|${declKey(d)}`)));
  const groups = new Map<string, Map<string, string[]>>();
  parseRules(edited).forEach((r) => {
    const extra = r.decls.filter((d) => !known.has(`${r.media}|${r.selector}|${declKey(d)}`));
    if (!extra.length) return;
    const bySel = groups.get(r.media) || new Map<string, string[]>();
    bySel.set(r.selector, [...(bySel.get(r.selector) || []), ...extra]);
    groups.set(r.media, bySel);
  });
  const lines: string[] = [];
  groups.forEach((bySel, media) => {
    const rules = Array.from(bySel, ([sel, decls]) => `${sel} { ${decls.join('; ')}; }`);
    if (media) lines.push(`${media} {`, ...indent(rules), '}');
    else lines.push(...rules);
  });
  return lines.join('\n');
}
