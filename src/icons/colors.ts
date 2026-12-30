/**
 * The colours of the packs that have their own: Colorful's `--mj-ic-<hue>`, and
 * `--mj-ic-<pack>-<tone>` for Pastel, Warm, Squircle, Jewel and Cute. All are on
 * <html>, one set for dark themes and one for light, so an icon follows a theme
 * switch by itself. On a ground that is a colour already (a primary button) and
 * in a disabled control they become the control's own ink.
 */

import { SEG_ON } from '../ui/designSystem';
import { BAR_ON } from '../ui/headerCss';

export const ICON_HUES = ['blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'amber', 'green', 'teal', 'slate'] as const;
export type IconHue = (typeof ICON_HUES)[number];
/** What is drawn on a filled shape: white, or dark on the light hues (amber, orange), or a dab of another colour. */
export type IconDetail = 'paper' | 'ink' | 'on-amber' | 'on-green' | 'on-blue';
export type IconColour = IconHue | IconDetail;

const DETAILS: Record<IconDetail, string> = {
  paper: '#ffffff',
  ink: '#3d2600',
  'on-amber': '#ffd84d',
  'on-green': '#7df0a0',
  'on-blue': '#7fd4ff',
};

export const ICON_COLOURS: Record<'dark' | 'light', Record<IconColour, string>> = {
  dark: {
    blue: '#409cff',
    indigo: '#8583ff',
    purple: '#c873f8',
    pink: '#ff5f8f',
    red: '#ff625a',
    orange: '#ff9f2e',
    amber: '#ffcc33',
    green: '#34d25f',
    teal: '#45cbe6',
    slate: '#a3adb8',
    ...DETAILS,
  },
  light: {
    blue: '#0a7aff',
    indigo: '#5553d8',
    purple: '#a945e0',
    pink: '#f22c63',
    red: '#ee382e',
    orange: '#d25b00',
    amber: '#ae7300',
    green: '#14923d',
    teal: '#0389af',
    slate: '#69737e',
    ...DETAILS,
  },
};

export type TonedPack = 'pastel' | 'warm' | 'squircle' | 'jewel' | 'cute';
/** A colour in dark themes and in light ones. */
type Tone = readonly [dark: string, light: string];
type Hues = Record<IconHue, Tone>;

/** Pastel: the outline (thin, so in light themes dark enough for text), and the wash inside it (drawn see-through). */
const PASTEL_LINE: Hues = {
  blue: ['#a5cbf2', '#386796'],
  indigo: ['#bcbdf5', '#5959b6'],
  purple: ['#d8b9ef', '#814da5'],
  pink: ['#f3b9cd', '#a54068'],
  red: ['#f3b2ae', '#ab413d'],
  orange: ['#f5c6a5', '#935426'],
  amber: ['#f1dc9c', '#7d5f0e'],
  green: ['#aedfba', '#357048'],
  teal: ['#a3dcdd', '#286e74'],
  slate: ['#bac5cd', '#596671'],
};
const PASTEL_WASH: Hues = {
  blue: ['#7eb2ea', '#86bdf5'],
  indigo: ['#9a9bee', '#a9a9f7'],
  purple: ['#c394e6', '#d3a3f0'],
  pink: ['#ec93b3', '#f7a1c0'],
  red: ['#ec8d87', '#f79c96'],
  orange: ['#f0a878', '#fbb07c'],
  amber: ['#ecca68', '#f7d052'],
  green: ['#84cd97', '#8bd8a0'],
  teal: ['#77c8ca', '#79d2d6'],
  slate: ['#93a3af', '#a9b8c4'],
};
/** Warm: the pigments, laid under an ink line (cream on dark, umber on light), and the same mixed stronger where they stand alone. */
const PIGMENT: Hues = {
  blue: ['#6f96b0', '#8fb4cb'],
  indigo: ['#7f88b0', '#9da5cd'],
  purple: ['#a47a9d', '#c49abb'],
  pink: ['#cf8a80', '#eab0a2'],
  red: ['#c65f4d', '#dc7862'],
  orange: ['#d17a4b', '#ea9866'],
  amber: ['#d6a344', '#edbf5e'],
  green: ['#86a06a', '#a9c188'],
  teal: ['#6fa394', '#90c3b1'],
  slate: ['#a2968a', '#c9bba7'],
};
const BRUSH: Hues = {
  blue: ['#85adc7', '#4f7d99'],
  indigo: ['#959ec8', '#646e9f'],
  purple: ['#ba8fb3', '#8b5d83'],
  pink: ['#dc9c92', '#b3685c'],
  red: ['#d8705d', '#b54a38'],
  orange: ['#e08c5d', '#bf6231'],
  amber: ['#deaf55', '#a37316'],
  green: ['#9ab57d', '#67824a'],
  teal: ['#82b5a6', '#47806f'],
  slate: ['#b9ac98', '#857563'],
};
/** Squircle: the tiles are much the same in both, as an app's icon is. */
const TILE: Hues = {
  blue: ['#2e7bf0', '#1f6fe8'],
  indigo: ['#6460e4', '#5450d2'],
  purple: ['#9c55da', '#8f45cf'],
  pink: ['#e24a7e', '#db3a71'],
  red: ['#e34a42', '#d93a32'],
  orange: ['#dd6d1a', '#d56310'],
  amber: ['#f3b735', '#f0b02a'],
  green: ['#27994c', '#1f8e43'],
  teal: ['#158ea8', '#0f849d'],
  slate: ['#6d7985', '#66717c'],
};
/** Jewel: the lit side of a stone, and the side in shade. */
const JEWEL_LIT: Hues = {
  blue: ['#6b9ffa', '#3f7bef'],
  indigo: ['#9a95f7', '#6a60dc'],
  purple: ['#c288ea', '#9c50d0'],
  pink: ['#f07fab', '#de4581'],
  red: ['#f47276', '#de3b48'],
  orange: ['#ee8a4a', '#e2702a'],
  amber: ['#f4bd45', '#e0a015'],
  green: ['#3fbd84', '#179a61'],
  teal: ['#38b6cc', '#109db8'],
  slate: ['#a9b6c6', '#7a8a9f'],
};
const JEWEL_DEEP: Hues = {
  blue: ['#3a6ad6', '#1d4cb0'],
  indigo: ['#665dd3', '#4238a3'],
  purple: ['#9150c0', '#6b2b96'],
  pink: ['#c44678', '#a8245a'],
  red: ['#c83f4d', '#a81d2e'],
  orange: ['#c4612a', '#b04c0e'],
  amber: ['#c78412', '#c98500'],
  green: ['#1f8f62', '#0b7247'],
  teal: ['#1c879f', '#086b81'],
  slate: ['#738297', '#51617a'],
};
/** Cute: candy, and the darker side of each. */
const CANDY: Hues = {
  blue: ['#5ab4ff', '#2f8ee6'],
  indigo: ['#8b95ff', '#6d75ee'],
  purple: ['#b18cff', '#9a6cf0'],
  pink: ['#ff8fc3', '#ea5296'],
  red: ['#ff7a6e', '#ee5a50'],
  orange: ['#ffa04d', '#e26c0c'],
  amber: ['#ffcb3d', '#e99f12'],
  green: ['#4fd6a0', '#1fa073'],
  teal: ['#45d0dc', '#149aaa'],
  slate: ['#a9b5d0', '#7f8eb2'],
};
const CANDY_DEEP: Hues = {
  blue: ['#2f8ae6', '#1f70c8'],
  indigo: ['#636cea', '#4c52cc'],
  purple: ['#8a62ea', '#7747d2'],
  pink: ['#ec5f9f', '#cb3d7d'],
  red: ['#e44f45', '#c93b34'],
  orange: ['#e87828', '#c65b0e'],
  amber: ['#f09e22', '#d98408'],
  green: ['#25ad7f', '#14825c'],
  teal: ['#1ea9b8', '#0c7f8e'],
  slate: ['#7a88ab', '#5b698e'],
};
const named = (hues: Hues, suffix: string) => Object.fromEntries(Object.entries(hues).map(([hue, tone]) => [hue + suffix, tone]));

export const PACK_TONES: Record<TonedPack, Record<string, Tone>> = {
  pastel: { ...PASTEL_LINE, ...named(PASTEL_WASH, '-wash') },
  warm: { ...PIGMENT, ...named(BRUSH, '-brush'), ink: ['#eadcc3', '#4d3d31'] },
  squircle: { ...TILE, paper: ['#ffffff', '#ffffff'], ink: ['#3b2700', '#3b2700'], quiet: ['#a4afb9', '#66727d'], tint: ['#5da2f7', '#1f6fe8'], go: ['#4cc474', '#1f8e43'], hot: ['#f27068', '#d93a32'], warm: ['#f0944a', '#c9590a'], bloom: ['#bd8bec', '#8f45cf'] },
  jewel: { ...JEWEL_LIT, ...named(JEWEL_DEEP, '-deep'), glint: ['#ffffff', '#ffffff'] },
  cute: { ...CANDY, ...named(CANDY_DEEP, '-deep'), paper: ['#f6f8ff', '#ffffff'], ink: ['#2a2140', '#2a2140'], mist: ['#d3dcf2', '#d5ddf0'] },
};
export const TONED_PACKS = Object.keys(PACK_TONES) as TonedPack[];

const NAMES = [...ICON_HUES, ...Object.keys(DETAILS)] as IconColour[];

/** A colour in an icon's markup. Without the stylesheet (a copied icon, a test) hues are the text's colour. */
export const iconColour = (name: IconColour): string => `var(--mj-ic-${name}, ${name in DETAILS ? DETAILS[name as IconDetail] : 'currentColor'})`;
/** The same for a pack with tones of its own. */
export const toneOf = (pack: TonedPack, tone: string): string => `var(--mj-ic-${pack}-${tone}, ${tone === 'paper' || tone === 'glint' ? '#ffffff' : 'currentColor'})`;

const literal = (name: string, mode: 'dark' | 'light'): string => {
  const pack = TONED_PACKS.find((p) => name.startsWith(`${p}-`));
  return pack ? PACK_TONES[pack][name.slice(pack.length + 1)][mode === 'dark' ? 0 : 1] : ICON_COLOURS[mode][name as IconColour];
};
/** The same markup with the colours written out, for pictures that can't read the page's variables. */
export const withLiteralColours = (markup: string, mode: 'dark' | 'light'): string => markup.replace(/var\(--mj-ic-([\w-]+), [^)]*\)/g, (_, name: string) => literal(name, mode));

const declare = (of: (name: IconColour) => string) => NAMES.map((n) => `--mj-ic-${n}: ${of(n)};`).join(' ');
/** One ink; what lies on a shape is the ground showing through it. */
const mono = (ground: string) => declare((n) => (n in DETAILS ? ground : 'currentColor'));

const tones = (pack: TonedPack, of: (tone: string) => string) => Object.keys(PACK_TONES[pack]).map((t) => `--mj-ic-${pack}-${t}: ${of(t)};`).join(' ');
const allTones = (i: 0 | 1) => TONED_PACKS.map((p) => tones(p, (t) => PACK_TONES[p][t][i])).join('\n  ');
const thin = (percent: number) => `color-mix(in srgb, currentColor ${percent}%, transparent)`;
/** Each pack in one ink: its second tone is that ink, thinner. */
const inOneInk: Record<TonedPack, (tone: string, ground: string) => string> = {
  pastel: () => 'currentColor',
  warm: (t) => (t in PIGMENT ? thin(38) : 'currentColor'),
  squircle: (t) => (t in TILE ? thin(24) : 'currentColor'),
  jewel: (t, ground) => (t === 'glint' ? ground : t.endsWith('-deep') ? thin(62) : 'currentColor'),
  cute: (t, ground) => (t === 'paper' || t === 'ink' ? ground : t === 'mist' ? thin(30) : t.endsWith('-deep') ? thin(66) : 'currentColor'),
};

/** Blender fills what is chosen with the accent: a tab, one of a few, a pressed tool. */
const BLENDER_ON = `:where(html[data-mah-look="blender"]) :where(${SEG_ON}, ${BAR_ON})`;
const ON_ACCENT = `:is(${BLENDER_ON}, .bg-primary, .gjs-pn-options .mjml-export-btn, .mj-dock-dropzone.is-over, .mhw-btn-primary, .mjws-btn-primary, .mjtp-btn-primary, .is-primary, .mah-primary, .gjs-btn-prim, .mahrt-apply)`;
const OFF = ':is(:disabled, [aria-disabled="true"], [data-disabled], .gjs-disabled)';
const COLORFUL = 'svg[data-pack="colorful"]';
const DANGER = ':is([data-level="error"], .mjws-toast-error)';

/** The file trees' own icons (@pierre/trees) for the types we draw none for. */
const TREE: Record<string, IconHue> = {
  gray: 'slate',
  red: 'red',
  vermilion: 'orange',
  orange: 'orange',
  yellow: 'amber',
  green: 'green',
  teal: 'teal',
  cyan: 'teal',
  blue: 'blue',
  indigo: 'indigo',
  purple: 'purple',
  pink: 'pink',
};

const treeColours = (hue: (name: IconHue) => string) => Object.entries(TREE).map(([theirs, ours]) => `--trees-icon-${theirs}: ${hue(ours)};`).join(' ');

/** What Colorful has below, for a pack with tones. */
const tonedCss = (pack: TonedPack) => {
  const icon = `svg[data-pack="${pack}"]`;
  const one = (ground: string) => tones(pack, (t) => inOneInk[pack](t, ground));
  const alarm = Object.keys(PACK_TONES[pack]).filter((t) => t === 'orange' || t.startsWith('orange-'));
  return `
${OFF} ${icon} { ${one('var(--mj-bg)')} }
${ON_ACCENT} ${icon} { ${one('var(--mj-accent)')} }
.mjws-btn-danger ${icon} { ${one('var(--mj-danger)')} }
${DANGER} ${icon}, ${icon}.text-danger { ${alarm.map((t) => `--mj-ic-${pack}-${t}: var(--mj-ic-${pack}-${t.replace('orange', 'red')});`).join(' ')} }
html[data-mah-icons="${pack}"] file-tree-container { ${treeColours((h) => `var(--mj-ic-${pack}-${h})`)} }`;
};

export const ICON_COLOUR_CSS = `
html { ${declare((n) => ICON_COLOURS.dark[n])} }
html[data-mjml-theme="light"] { ${declare((n) => ICON_COLOURS.light[n])} }
${OFF} ${COLORFUL} { ${mono('var(--mj-bg)')} }
${ON_ACCENT} ${COLORFUL} { ${mono('var(--mj-accent)')} }
.mjws-btn-danger ${COLORFUL} { ${mono('var(--mj-danger)')} }
/* An error is red, whatever the icon's own colour. */
${DANGER} ${COLORFUL}, ${COLORFUL}.text-danger { --mj-ic-orange: var(--mj-ic-red); --mj-ic-ink: var(--mj-ic-paper); }
html[data-mah-icons="colorful"] file-tree-container { ${treeColours((h) => `var(--mj-ic-${h})`)} }
html {
  ${allTones(0)}
}
html[data-mjml-theme="light"] {
  ${allTones(1)}
}${TONED_PACKS.map(tonedCss).join('')}
/* A tile is an app's icon: on hover it grows a little, it doesn't tumble. */
svg[data-pack="squircle"][data-i]:has(> .mj-tile) { rotate: none !important; }
`;

const STYLE_ATTR = 'data-mah-icon-colours';
let style: HTMLStyleElement | null = null;

export function ensureIconColours(): void {
  if (typeof document === 'undefined' || style?.isConnected) return;
  style = document.head.querySelector<HTMLStyleElement>(`style[${STYLE_ATTR}]`);
  if (style) return;
  style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = ICON_COLOUR_CSS;
  document.head.append(style);
}
