/**
 * Responsive tiers.
 *
 * An email is either **desktop-first** (the default) or **mobile-first**.
 * The mode's base tier holds the element's regular styles, which
 * get inlined, so clients without media-query support (Outlook desktop)
 * render it. The other tiers are overrides, each inheriting from the ones
 * between it and the base:
 *
 * - desktop-first: Desktop is the base; Tablet and Mobile are
 *   `@media (max-width)` overrides (Mobile inherits Tablet).
 * - mobile-first: Mobile is the base; Tablet and Desktop are
 *   `@media (min-width)` overrides (Desktop inherits Tablet).
 */
export type Tier = 'mobile' | 'tablet' | 'desktop';
/** A tier holding overrides: any tier except the mode's base. */
export type OverrideTier = Tier;

export type ResponsiveMode = 'desktop-first' | 'mobile-first';
export const RESPONSIVE_MODES: ResponsiveMode[] = ['desktop-first', 'mobile-first'];
export const DEFAULT_MODE: ResponsiveMode = 'desktop-first';
export const isResponsiveMode = (value: unknown): value is ResponsiveMode => RESPONSIVE_MODES.includes(value as ResponsiveMode);

/** Display order, narrow to wide (device bar, breakpoint ruler). */
export const TIERS: Tier[] = ['mobile', 'tablet', 'desktop'];

/**
 * What the Design panel's styles are for: every device (`base`, the default),
 * or one device's own on top. Chosen by hand, apart from how wide the canvas is.
 */
export type StyleScope = 'base' | Tier;
export const SCOPES: StyleScope[] = ['base', 'desktop', 'tablet', 'mobile'];
export const isDeviceScope = (scope: StyleScope): scope is Tier => scope !== 'base';

/** Tiers from the base outwards: the cascade order. */
export const tiersOf = (mode: ResponsiveMode): Tier[] => (mode === 'desktop-first' ? ['desktop', 'tablet', 'mobile'] : ['mobile', 'tablet', 'desktop']);
export const baseTierOf = (mode: ResponsiveMode): Tier => tiersOf(mode)[0];
export const overrideTiersOf = (mode: ResponsiveMode): Tier[] => tiersOf(mode).slice(1);

/** Lower edge (px) of the Tablet and Desktop tiers. */
export type Breakpoints = { tablet: number; desktop: number };

/** Mobile-first defaults (480px column breakpoint, then 768px). */
export const DEFAULT_BREAKPOINTS: Breakpoints = { tablet: 480, desktop: 768 };
/** Desktop-first defaults: Desktop from 992px, Tablet from 768px. */
export const DESKTOP_FIRST_BREAKPOINTS: Breakpoints = { tablet: 768, desktop: 992 };
export const defaultBreakpointsFor = (mode: ResponsiveMode): Breakpoints =>
  mode === 'desktop-first' ? DESKTOP_FIRST_BREAKPOINTS : DEFAULT_BREAKPOINTS;
export const BREAKPOINT_MIN = 240;
export const BREAKPOINT_MAX = 1920;

/** Per-component overrides: tier → { mjml-attribute: value }. */
export type TierOverrides = Partial<Record<Tier, Record<string, string>>>;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Coerce any input into a valid, strictly ascending breakpoint pair. */
export function normalizeBreakpoints(input?: Partial<Breakpoints> | null, fallback = DEFAULT_BREAKPOINTS): Breakpoints {
  const toPx = (value: unknown, def: number) => {
    const parsed = Math.round(Number(value));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : def;
  };
  const tablet = clamp(toPx(input?.tablet, fallback.tablet), BREAKPOINT_MIN, BREAKPOINT_MAX - 1);
  const desktop = clamp(toPx(input?.desktop, fallback.desktop), tablet + 1, BREAKPOINT_MAX);
  return { tablet, desktop };
}

export const sameBreakpoints = (a: Breakpoints, b: Breakpoints) => a.tablet === b.tablet && a.desktop === b.desktop;

/** Tier a viewport of `width` px falls into. `null` (fluid) → desktop. */
export function tierForWidth(width: number | null, bp: Breakpoints): Tier {
  if (width === null) return 'desktop';
  if (width >= bp.desktop) return 'desktop';
  if (width >= bp.tablet) return 'tablet';
  return 'mobile';
}

/** Typical desktop viewport. */
export const DESKTOP_PREVIEW_WIDTH = 1024;

/**
 * Canvas width used to preview a tier, guaranteed to fall inside it.
 * Desktop is a real desktop viewport (not the canvas width, which may sit
 * below the Desktop breakpoint).
 */
export function previewWidthFor(tier: Tier, bp: Breakpoints): number {
  switch (tier) {
    case 'mobile':
      return Math.min(320, bp.tablet - 1);
    case 'tablet':
      return clamp(600, bp.tablet, bp.desktop - 1);
    default:
      return Math.max(DESKTOP_PREVIEW_WIDTH, bp.desktop);
  }
}

/** Override tiers that apply at `tier`, nearest the base first (the cascade). */
export function cascadeFor(tier: Tier, mode: ResponsiveMode): Tier[] {
  const order = tiersOf(mode);
  return order.slice(1, order.indexOf(tier) + 1);
}

export const isOverrideTier = (tier: Tier, mode: ResponsiveMode): boolean => tier !== baseTierOf(mode);

/**
 * The media query an override tier's rules go in: `min-width` from the
 * tier's lower edge (mobile-first) or `max-width` below the next tier up
 * (desktop-first).
 */
export function mediaQueryFor(tier: Tier, bp: Breakpoints, mode: ResponsiveMode): string {
  if (mode === 'desktop-first') {
    const below = tier === 'mobile' ? bp.tablet : bp.desktop;
    return `only screen and (max-width: ${below - 1}px)`;
  }
  return `only screen and (min-width: ${tier === 'desktop' ? bp.desktop : bp.tablet}px)`;
}

/** Values of a base + overrides spec at `tier`. */
export function resolveAt(base: Record<string, string>, tiers: TierOverrides | undefined, tier: Tier, mode: ResponsiveMode): Record<string, string> {
  const out = { ...base };
  cascadeFor(tier, mode).forEach((t) => Object.assign(out, tiers?.[t] || {}));
  return out;
}

/**
 * The same per-tier values written for another mode: the new base is what
 * the old spec shows at the new base tier, and each override tier keeps only
 * what differs from the tier before it. A value a tier doesn't have, while the
 * tier before does, becomes `fallback(attr)` (`initial` by default).
 */
export function convertTiers(
  base: Record<string, string>,
  tiers: TierOverrides | undefined,
  from: ResponsiveMode,
  to: ResponsiveMode,
  fallback: (attr: string) => string | undefined = () => 'initial',
): { base: Record<string, string>; tiers: TierOverrides } {
  if (from === to) return { base: { ...base }, tiers: JSON.parse(JSON.stringify(tiers || {})) };
  const nextBase = resolveAt(base, tiers, baseTierOf(to), from);
  const out: TierOverrides = {};
  let prev = nextBase;
  overrideTiersOf(to).forEach((tier) => {
    const at = resolveAt(base, tiers, tier, from);
    const diff: Record<string, string> = {};
    new Set([...Object.keys(prev), ...Object.keys(at)]).forEach((attr) => {
      if (at[attr] === prev[attr]) return;
      const value = at[attr] ?? fallback(attr);
      if (value !== undefined && value !== prev[attr]) diff[attr] = value;
    });
    if (Object.keys(diff).length) out[tier] = diff;
    prev = { ...prev, ...diff };
  });
  return { base: nextBase, tiers: out };
}

/** Where an override tier applies, e.g. `768px and up` or `below 992px`. */
export function tierRange(tier: Tier, bp: Breakpoints, mode: ResponsiveMode): string {
  if (mode === 'desktop-first') return `below ${tier === 'mobile' ? bp.tablet : bp.desktop}px`;
  return `${tier === 'desktop' ? bp.desktop : bp.tablet}px and up`;
}
