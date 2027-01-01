/**
 * Whole-app switchable icon packs: duotone, line, solid and sharp in the text's
 * own colour; colorful, pastel, warm, squircle, jewel and cute in theirs (colors.ts).
 *
 * Every pack covers 100% of registered `UiIconName` entries offline, with
 * zero CDN URLs and zero CSS filters. Switching packs updates:
 *   1. All non-Svelte `svg[data-i]` elements in place (preserving `.mj-m`
 *      hover motion, classes, dimensions, and attributes; skipping Svelte icons).
 *   2. Reactive Svelte `<Icon />` instances via `onIconPackChange`.
 *   3. Early-captured icon strings (panels, toolbar, blocks) via subscription.
 *
 * The default pack (cute) is part of the app; each other one is a file of its
 * own, loaded when it is first used. Until it is there the icons stay as they
 * are, and a picture of it (the theme picker) is drawn in the default one.
 */
import { lazy } from '../core/lazy';
import { ensureIconColours } from './colors';
import { CUTE, ensureCuteMotion } from './cute';
import { UI_ICON_NAMES, type UiIconName } from './names';

export { UI_ICON_NAMES };
export type { UiIconName };
export type IconPackId = 'duotone' | 'line' | 'solid' | 'sharp' | 'colorful' | 'pastel' | 'warm' | 'squircle' | 'jewel' | 'cute';

export const ICON_PACK_KEY = 'mahmail.iconPack';
export const DEFAULT_ICON_PACK: IconPackId = 'cute';

export interface IconPackInfo {
  readonly id: IconPackId;
  readonly name: string;
  readonly tagline: string;
  readonly keywords: string;
  readonly sample: readonly UiIconName[];
}

export const ICON_PACKS: readonly IconPackInfo[] = [
  {
    id: 'duotone',
    name: 'Duotone',
    tagline: 'Layered strokes with soft tinted fills',
    keywords: 'duotone two-tone layered soft icons glyphs icon style',
    sample: ['folder', 'mail', 'layers', 'settings', 'star', 'trash'],
  },
  {
    id: 'line',
    name: 'Line',
    tagline: 'Minimal 1.5 px technical outlines',
    keywords: 'line outline thin minimal stroke linear raycast icons glyphs icon style',
    sample: ['folder', 'mail', 'layers', 'settings', 'star', 'trash'],
  },
  {
    id: 'solid',
    name: 'Solid',
    tagline: 'Bold filled forms with crisp cutouts',
    keywords: 'solid filled bold glyph sf symbols figma icons glyphs icon style',
    sample: ['folder', 'mail', 'layers', 'settings', 'star', 'trash'],
  },
  {
    id: 'sharp',
    name: 'Sharp',
    tagline: 'Angular 0-radius architectural geometry',
    keywords: 'sharp angular geometric square miter swiss vscode icons glyphs icon style',
    sample: ['folder', 'mail', 'layers', 'settings', 'star', 'trash'],
  },
  {
    id: 'colorful',
    name: 'Colorful',
    tagline: 'iOS-inspired multi-color icons',
    keywords: 'colorful colourful ios apple macos sf symbols multicolor multi-color vivid rainbow color colour icons glyphs icon style',
    sample: ['folder', 'mail', 'layers', 'palette', 'tImage', 'trash'],
  },
  {
    id: 'pastel',
    name: 'Pastel Soft',
    tagline: 'Soft pastel tinted icons',
    keywords: 'pastel soft calm gentle airy light tint tinted low glare notion macos sky lavender mint peach rose multicolor color colour colorful icons glyphs icon style',
    sample: ['folder', 'mail', 'layers', 'palette', 'tImage', 'trash'],
  },
  {
    id: 'warm',
    name: 'Warm Pigment',
    tagline: 'Earthy terracotta, ochre & sage icons',
    keywords: 'warm pigment earth earthy terracotta ochre sage clay sand natural organic botanical editorial paper print riso ink retro everforest multicolor color colour colorful icons glyphs icon style',
    sample: ['folder', 'mail', 'layers', 'palette', 'tImage', 'trash'],
  },
  {
    id: 'squircle',
    name: 'App Squircle',
    tagline: 'iOS home-screen squircle tile icons',
    keywords: 'app squircle tile tiles badge ios iphone apple macos home screen settings rounded square launcher multicolor color colour colorful icons glyphs icon style',
    sample: ['folder', 'mail', 'layers', 'palette', 'tImage', 'trash'],
  },
  {
    id: 'jewel',
    name: 'Studio Jewel',
    tagline: 'Deep jewel-toned two-color icons',
    keywords: 'jewel studio gem stone facet deep rich two-tone two-color cobalt emerald ruby marigold plum linear arc pro multicolor color colour colorful icons glyphs icon style',
    sample: ['folder', 'mail', 'layers', 'palette', 'tImage', 'trash'],
  },
  {
    id: 'cute',
    name: 'Cute',
    tagline: 'Candy icons that play when pointed at',
    keywords: 'cute default kawaii candy sweet fun playful friendly face faces smile animated animation motion moving lively chunky bubbly cartoon multicolor color colour colorful icons glyphs icon style',
    sample: ['folder', 'mail', 'layers', 'palette', 'tImage', 'trash'],
  },
];

export interface PackSvgAttrs {
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth: string;
  readonly strokeLinecap: 'round' | 'square' | 'butt';
  readonly strokeLinejoin: 'round' | 'miter' | 'bevel';
  readonly style: string;
}

/** Every shape says its own colour (colors.ts). */
const COLOURED: PackSvgAttrs = {
  fill: 'currentColor',
  stroke: 'none',
  strokeWidth: '2.2',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  style: 'fill:currentColor;stroke:none',
};

const PACK_ATTRS: Record<IconPackId, PackSvgAttrs> = {
  duotone: {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.8',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    style: 'fill:none;stroke:currentColor',
  },
  line: {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.5',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    style: 'fill:none;stroke:currentColor',
  },
  solid: {
    fill: 'currentColor',
    stroke: 'none',
    strokeWidth: '0',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    style: 'fill:currentColor;stroke:none',
  },
  sharp: {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.75',
    strokeLinecap: 'square',
    strokeLinejoin: 'miter',
    style: 'fill:none;stroke:currentColor',
  },
  colorful: COLOURED,
  pastel: COLOURED,
  warm: COLOURED,
  squircle: COLOURED,
  jewel: { ...COLOURED, strokeLinecap: 'butt', strokeLinejoin: 'miter' },
  cute: COLOURED,
};

const ICON_NAME_SET = new Set<string>(UI_ICON_NAMES);

export function isIconPackId(value: unknown): value is IconPackId {
  return typeof value === 'string' && Object.hasOwn(PACK_ATTRS, value);
}

export function isUiIconName(value: unknown): value is UiIconName {
  return typeof value === 'string' && ICON_NAME_SET.has(value);
}

export function getIconPackInfo(id: IconPackId): IconPackInfo {
  return ICON_PACKS.find((p) => p.id === id) ?? ICON_PACKS[0];
}

export function readIconPack(fallback: IconPackId = DEFAULT_ICON_PACK): IconPackId {
  try {
    const raw = globalThis.localStorage?.getItem(ICON_PACK_KEY);
    if (isIconPackId(raw)) return raw;
  } catch {
    // storage unavailable
  }
  return fallback;
}

let activePack: IconPackId | null = null;
let storageBound = false;
const listeners = new Set<(pack: IconPackId) => void>();

function ensureActivePack(): IconPackId {
  if (activePack) return activePack;
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-mah-icons');
    if (isIconPackId(attr)) {
      activePack = attr;
      return activePack;
    }
  }
  activePack = readIconPack();
  return activePack;
}

export function currentIconPack(): IconPackId {
  return ensureActivePack();
}

export function packSvgAttrs(pack: IconPackId = currentIconPack()): PackSvgAttrs {
  return PACK_ATTRS[drawnPack(pack)];
}

/** What an unknown name shows. */
const FALLBACK_ICON: UiIconName = 'info';
/** Names also come from files (an imported layout): only a known one gets into the page. */
const knownIcon = (name: UiIconName): UiIconName => (isUiIconName(name) ? name : FALLBACK_ICON);
const escapeAttr = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

type Draw = (name: UiIconName) => string;
const coloured = (bodies: Record<UiIconName, string>): Draw => (name) => {
  ensureIconColours();
  return bodies[name];
};
const DISC = '<circle cx="12" cy="12" r="8.5" opacity=".25"/>';

const PACK_FILES: Record<Exclude<IconPackId, 'cute'>, () => Promise<Draw>> = {
  duotone: async () => {
    const { DUOTONE, DUOTONE_TONES } = await import('./duotone');
    return (name) => {
      const tone = DUOTONE_TONES[name];
      return `${tone ? `<g class="mj-tone" fill="currentColor" stroke="none" opacity=".2">${tone}</g>` : name === 'spinner' ? DISC : ''}${DUOTONE[name]}`;
    };
  },
  line: async () => {
    const { LINE } = await import('./line');
    return (name) => `${name === 'spinner' ? DISC : ''}${LINE[name]}`;
  },
  solid: async () => {
    const { SOLID } = await import('./solid');
    return (name) => SOLID[name];
  },
  sharp: async () => {
    const { SHARP } = await import('./sharp');
    return (name) => SHARP[name];
  },
  colorful: async () => coloured((await import('./colorful')).COLORFUL),
  pastel: async () => coloured((await import('./pastel')).PASTEL),
  warm: async () => coloured((await import('./warm')).WARM),
  squircle: async () => coloured((await import('./squircle')).SQUIRCLE),
  jewel: async () => coloured((await import('./jewel')).JEWEL),
};

const drawings = new Map<IconPackId, Draw>([
  [
    'cute',
    (name) => {
      ensureIconColours();
      ensureCuteMotion(name);
      return CUTE[name];
    },
  ],
]);
const loaded = new Set<() => void>();

const loaders = Object.fromEntries(
  Object.entries(PACK_FILES).map(([id, load]) => [
    id,
    lazy(async () => {
      drawings.set(id as IconPackId, await load());
      loaded.forEach((fn) => fn());
    }),
  ]),
) as Partial<Record<IconPackId, () => Promise<void>>>;

/** Fetches what draws `pack`. False: it can't be had now (offline, replaced by a newer build); the next use asks again. */
export async function loadIconPack(pack: IconPackId): Promise<boolean> {
  if (drawings.has(pack)) return true;
  return (loaders[pack]?.() ?? Promise.reject()).then(
    () => true,
    () => false,
  );
}

/** Told whenever another pack can be drawn. */
export function onIconPackLoad(fn: () => void): () => void {
  loaded.add(fn);
  return () => loaded.delete(fn);
}

/** The pack that `pack` is drawn in now: itself, or the default while it loads. */
export function drawnPack(pack: IconPackId): IconPackId {
  if (drawings.has(pack)) return pack;
  if (isIconPackId(pack)) void loadIconPack(pack);
  return DEFAULT_ICON_PACK;
}

/** Inner SVG markup for `name` in `pack` (defaults to the active pack). */
export function iconBody(icon: UiIconName, pack: IconPackId = currentIconPack()): string {
  return drawings.get(drawnPack(pack))!(knownIcon(icon));
}

/** Inline `<svg>` string for a UI icon; sized by surrounding CSS. */
export function uiIcon(icon: UiIconName, className = '', pack: IconPackId = currentIconPack()): string {
  const name = knownIcon(icon);
  const resolved = drawnPack(pack);
  const a = PACK_ATTRS[resolved];
  return (
    `<svg data-i="${name}" data-pack="${resolved}"${className ? ` class="${escapeAttr(className)}"` : ''} viewBox="0 0 24 24" ` +
    `fill="${a.fill}" style="${a.style}" stroke="${a.stroke}" stroke-width="${a.strokeWidth}" ` +
    `stroke-linecap="${a.strokeLinecap}" stroke-linejoin="${a.strokeLinejoin}" aria-hidden="true">` +
    `${iconBody(name, resolved)}</svg>`
  );
}

/**
 * Update all non-Svelte `svg[data-i]` elements in `root` to match `pack`,
 * keeping existing classes, dimensions, custom attributes, and `.mj-m` motion.
 */
export function refreshDomIcons(pack: IconPackId = currentIconPack(), root: ParentNode | null = typeof document !== 'undefined' ? document : null): number {
  if (!root) return 0;
  const resolved = drawnPack(pack);
  const a = PACK_ATTRS[resolved];
  let updated = 0;
  const svgs = root.querySelectorAll<SVGSVGElement>('svg[data-i]');
  svgs.forEach((svg) => {
    // Svelte `<Icon />` instances update reactively through `onIconPackChange`.
    if (svg.hasAttribute('data-svelte-icon')) return;
    // Preview cards show fixed pack samples (`data-pack-preview`) and must stay fixed.
    if (svg.hasAttribute('data-pack-preview')) return;
    const name = svg.getAttribute('data-i');
    if (!isUiIconName(name)) return;
    svg.setAttribute('data-pack', resolved);
    svg.setAttribute('fill', a.fill);
    svg.setAttribute('stroke', a.stroke);
    svg.setAttribute('stroke-width', a.strokeWidth);
    svg.setAttribute('stroke-linecap', a.strokeLinecap);
    svg.setAttribute('stroke-linejoin', a.strokeLinejoin);
    svg.style.fill = a.fill;
    svg.style.stroke = a.stroke;
    svg.innerHTML = iconBody(name, resolved);
    updated++;
  });
  return updated;
}

/** Subscribe to icon pack changes. Returns an unsubscribe function. */
export function onIconPackChange(fn: (pack: IconPackId) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function bindStorageSync() {
  if (storageBound || typeof window === 'undefined') return;
  storageBound = true;
  window.addEventListener('storage', (e) => {
    if (e.key === ICON_PACK_KEY) {
      applyIconPack(isIconPackId(e.newValue) ? e.newValue : DEFAULT_ICON_PACK, false);
    }
  });
}

/** What was asked for last: a slower one before it comes too late. */
let wanted: IconPackId | null = null;

function show(pack: IconPackId) {
  activePack = pack;
  if (typeof document !== 'undefined') {
    ensureIconColours();
    document.documentElement.setAttribute('data-mah-icons', pack);
    refreshDomIcons(pack, document);
  }
  listeners.forEach((fn) => {
    try {
      fn(pack);
    } catch {
      // listener errors never break pack switching
    }
  });
}

/** Apply an icon pack live across the whole document and optionally persist it. One not loaded yet follows once it is. */
export function applyIconPack(pack: IconPackId, persist = false): IconPackId {
  bindStorageSync();
  const resolved = isIconPackId(pack) ? pack : DEFAULT_ICON_PACK;
  wanted = resolved;
  if (persist) {
    try {
      globalThis.localStorage?.setItem(ICON_PACK_KEY, resolved);
    } catch {
      // storage unavailable
    }
  }
  if (drawings.has(resolved)) show(resolved);
  else void loadIconPack(resolved).then((ok) => ok && wanted === resolved && show(resolved));
  return resolved;
}

/** Internal test helper to reset cached module state between test cases. */
export function _resetIconPackState() {
  activePack = wanted = null;
}
