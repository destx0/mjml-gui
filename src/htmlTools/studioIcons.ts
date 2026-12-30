/**
 * Studio's file tree icons, in the active theme's colours. With the Duotone
 * pack they are filled and flat, like the client brand icons beside the
 * preview, and in Colorful the same way in its own vivid colours; the other
 * packs draw them with their own icons (src/icons), those with colours of
 * their own with a rose folder for the image library. Files take them from a sprite (`byPath`); folders keep the tree's chevron, so you can see
 * what opens, and draw their folder after it (CSS, open and closed).
 */
import { faceless } from '../icons/cute/pen';
import { currentIconPack, iconBody, packSvgAttrs, type IconPackId, type UiIconName } from '../icons';
import { ICON_COLOURS, TONED_PACKS, iconColour, toneOf, withLiteralColours, type IconColour, type IconHue, type TonedPack } from '../icons/colors';
import { mixHex, type ResolvedThemeTokens } from '../ui/themeTokens';

/** `mix`: some of another colour in it. */
const colours = (of: (token: string) => string, mix: (a: string, b: string, t: number) => string) => {
  const shades = (token: string) => ({ base: of(token), light: mix(of(token), '#ffffff', 0.4), deep: mix(of(token), '#000000', 0.2) });
  const [blue, orange, green, yellow, purple] = ['--mj-blue', '--mj-orange', '--mj-green', '--mj-yellow', '--mj-magenta'].map(shades);
  return {
    blue: blue.base,
    blueLight: blue.light,
    blueDeep: blue.deep,
    orange: orange.base,
    orangeLight: orange.light,
    purple: purple.base,
    purpleDeep: purple.deep,
    green: green.base,
    greenDeep: green.deep,
    yellow: yellow.base,
    yellowDeep: yellow.deep,
    /** What is drawn on a colour: the ground it lies on, which it stands out from in every theme. */
    paper: of('--mj-canvas'),
  };
};
type Colours = ReturnType<typeof colours>;

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${body}</svg>`;
const glyph = (d: string, color: string, w = 1.35) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Folder kinds, set on the row as data-folder (see `getRowAttributes`). */
export type FolderKind = 'plain' | 'vm' | 'html' | 'mail' | 'cases' | 'series' | 'images';

/** On the folders of Velocity and of HTML emails: $ and </>. */
const FOLDER_MARK = {
  vm: 'M9.9 8.3C9.6 7.7 8.9 7.4 8 7.4c-1.1 0-1.9.5-1.9 1.3 0 1.9 3.9.8 3.9 2.7 0 .8-.8 1.3-2 1.3-1 0-1.7-.4-2-1M8 6.5v7.1',
  html: 'M5.4 8.2 3.6 10l1.8 1.8M10.6 8.2l1.8 1.8-1.8 1.8M8.9 7.8l-1.8 4.4',
};

interface Drawings {
  files: Record<string, string>;
  folders: Record<FolderKind, { open: string; shut: string }>;
}

/** The mark on a folder smaller than Studio's own: `size` of it, around the middle of the folder's front. */
const smallMark = (mark: keyof typeof FOLDER_MARK, color: string, size = 0.78, y = 9.6) =>
  `<g transform="translate(8 ${y}) scale(${size}) translate(-8 -10)">${glyph(FOLDER_MARK[mark], color, 1.45)}</g>`;

/** Studio's own icons (Duotone), in these colours. */
function draw(C: Colours): Drawings {
  /** An email (.html, .vm): an envelope. */
  const MAIL = `<rect x="1" y="3" width="14" height="10" rx="2" fill="${C.blue}"/><path d="M1.5 4.1C1.8 3.4 2.4 3 3 3h10c.6 0 1.2.4 1.5 1.1L8 8.9Z" fill="${C.blueLight}"/>`;
  /** Test data (.xml): a page with </>. */
  const XML = `<path d="M4 1h5.6L13.5 4.9V14a1 1 0 0 1-1 1h-8.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1Z" fill="${C.orange}"/><path d="M9.6 1v2.9a1 1 0 0 0 1 1h2.9Z" fill="${C.orangeLight}"/>${glyph('M6.6 8 5 9.7l1.6 1.7M9.4 8 11 9.7l-1.6 1.7', C.paper)}`;
  /** Derived values (derived.vm): fx. */
  const DERIVED = `<rect x="1.5" y="1.5" width="13" height="13" rx="3.2" fill="${C.purple}"/>${glyph('M8.3 4.2c-.9-.3-1.6.1-1.8 1l-1.2 6.3c-.2.9-.7 1.2-1.5 1M4.8 7h3M8.9 8.3l2.7 3.2M11.6 8.3l-2.7 3.2', C.paper)}`;
  /** A person on a card (the cases folder). */
  const PERSON = (x: number, y: number) =>
    `<circle cx="${x}" cy="${y}" r="1.6" fill="${C.paper}"/><path d="M${x - 2.7} ${y + 4.5}c.4-1.4 1.4-2.1 2.7-2.1s2.3.7 2.7 2.1Z" fill="${C.paper}"/>`;
  /** The previewed case (a decoration, in the row's colour). */
  const EYE = `<path fill="currentColor" fill-rule="evenodd" d="M8 3.6C4.4 3.6 1.4 8 1.4 8s3 4.4 6.6 4.4S14.6 8 14.6 8 11.6 3.6 8 3.6Zm0 2.1a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6Z"/><circle cx="8" cy="8" r="1.1" fill="currentColor"/>`;

  const folderShut = (back: string, front: string) =>
    `<path d="M1 4a1.5 1.5 0 0 1 1.5-1.5h3.3l1.6 1.6h6.1A1.5 1.5 0 0 1 15 5.6v6.9a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 1 12.5Z" fill="${back}"/><path d="M1 6.3h14v6.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 1 12.5Z" fill="${front}"/>`;
  const folderOpen = (back: string, front: string) =>
    `<path d="M1 4a1.5 1.5 0 0 1 1.5-1.5h3.3l1.6 1.6h5.6A1.5 1.5 0 0 1 14.5 5.6V7H1Z" fill="${back}"/><path d="M2.5 7h12.2a.8.8 0 0 1 .77 1l-1.3 4.9a1.5 1.5 0 0 1-1.45 1.1H2.4A1.4 1.4 0 0 1 1 12.4l.7-4.7a.8.8 0 0 1 .8-.7Z" fill="${front}"/>`;
  const CARDS = `<rect x="3.6" y="1.5" width="11" height="9" rx="1.8" fill="${C.greenDeep}"/><rect x="1.4" y="4.5" width="11" height="10" rx="1.8" fill="${C.green}"/>${PERSON(5.3, 8.1)}<rect x="8.3" y="7.4" width="2.8" height="1.2" rx=".6" fill="${C.paper}" fill-opacity=".85"/>`;

  const STACK = `<rect x="3.6" y="1.4" width="11" height="8.2" rx="1.7" fill="${C.blueDeep}"/><rect x="1.2" y="4.6" width="12" height="9.4" rx="1.8" fill="${C.blue}"/><path d="M1.7 5.7c.3-.7.9-1.1 1.5-1.1h8.6c.6 0 1.2.4 1.5 1.1L7.2 10Z" fill="${C.blueLight}"/>`;

  /** An image: a picture with a hill and a sun. */
  const IMAGE = `<rect x="1" y="2.5" width="14" height="11" rx="2" fill="${C.green}"/><circle cx="10.8" cy="5.9" r="1.4" fill="${C.paper}"/><path d="M1 11.2 5.3 7l3.4 3.3 1.5-1.4L15 12.4v-.1a1.6 1.6 0 0 1 0 .2A1.5 1.5 0 0 1 13.5 13.5h-11A1.5 1.5 0 0 1 1 12Z" fill="${C.greenDeep}"/>`;
  const PICTURE_BADGE = `<rect x="5" y="7.9" width="6.2" height="4.6" rx=".8" fill="${C.paper}"/><path d="M5.4 12.1 7.3 10l1.3 1.2.7-.6 1.5 1.5Z" fill="${C.greenDeep}"/><circle cx="9.6" cy="9.2" r=".6" fill="${C.greenDeep}"/>`;

  /** Image ID map (cid-map.json): linked braces. */
  const MAP = `<rect x="1.5" y="1.5" width="13" height="13" rx="3.2" fill="${C.yellow}"/>${glyph('M6.2 4.8c-.9 0-1.2.4-1.2 1.2v1.1c0 .5-.3.9-.8.9.5 0 .8.4.8.9V10c0 .8.3 1.2 1.2 1.2M9.8 4.8c.9 0 1.2.4 1.2 1.2v1.1c0 .5.3.9.8.9-.5 0-.8.4-.8.9V10c0 .8-.3 1.2-1.2 1.2', C.paper)}`;

  const files: Record<string, string> = {
    'mhw-ico-mail': MAIL,
    'mhw-ico-image': IMAGE,
    'mhw-ico-map': MAP,
    'mhw-ico-xml': XML,
    'mhw-ico-derived': DERIVED,
    'mhw-ico-eye': EYE,
  };

  const folders: Record<FolderKind, { open: string; shut: string }> = {
    plain: { shut: folderShut(C.yellowDeep, C.yellow), open: folderOpen(C.yellowDeep, C.yellow) },
    vm: { shut: folderShut(C.purpleDeep, C.purple) + glyph(FOLDER_MARK.vm, C.paper, 1.2), open: folderOpen(C.purpleDeep, C.purple) + glyph(FOLDER_MARK.vm, C.paper, 1.2) },
    html: { shut: folderShut(C.blueDeep, C.blue) + glyph(FOLDER_MARK.html, C.paper, 1.2), open: folderOpen(C.blueDeep, C.blue) + glyph(FOLDER_MARK.html, C.paper, 1.2) },
    // An email with test data: the same envelope as any other.
    mail: { shut: MAIL, open: MAIL },
    cases: { shut: CARDS, open: CARDS },
    // promo-1.vm, promo-2.vm…: a stack of emails.
    series: { shut: STACK, open: STACK },
    // The image library.
    images: { shut: folderShut(C.greenDeep, C.green) + PICTURE_BADGE, open: folderOpen(C.greenDeep, C.green) + PICTURE_BADGE },
  };

  return { files, folders };
}

/** The same icons as `pack` draws them, each kind in the colour it always has. */
function drawIn(pack: IconPackId, of: (token: string) => string): Drawings {
  const a = packSvgAttrs(pack);
  const icon = (name: UiIconName, color = 'currentColor') =>
    // A pack's icons are 24 wide, these 16.
    `<g transform="scale(.66667)" color="${color}" fill="${a.fill}" stroke="${a.stroke}" stroke-width="${a.strokeWidth}" stroke-linecap="${a.strokeLinecap}" stroke-linejoin="${a.strokeLinejoin}">${iconBody(name, pack)}</g>`;
  /** Open or closed: its chevron says so. */
  const folder = (name: UiIconName, color: string) => ({ open: icon(name, color), shut: icon(name, color) });
  /** On a filled folder the mark is the ground showing through, in an outlined one it is the folder's colour. */
  const marked = (mark: keyof typeof FOLDER_MARK, color: string) => {
    const body = icon('folder', color) + smallMark(mark, pack === 'solid' ? of('--mj-canvas') : color);
    return { open: body, shut: body };
  };
  const [blue, orange, green, yellow, magenta] = ['--mj-blue', '--mj-orange', '--mj-green', '--mj-yellow', '--mj-magenta'].map(of);
  return {
    files: {
      'mhw-ico-mail': icon('mail', blue),
      'mhw-ico-image': icon('tImage', green),
      'mhw-ico-map': icon('link', yellow),
      'mhw-ico-xml': icon('code', orange),
      'mhw-ico-derived': icon('logic', magenta),
      'mhw-ico-eye': icon('eye'),
    },
    folders: {
      plain: folder('folder', yellow),
      vm: marked('vm', magenta),
      html: marked('html', blue),
      mail: folder('mail', blue),
      cases: folder('data', green),
      series: folder('layers', blue),
      images: folder('folder', green),
    },
  };
}

type Mix = (a: string, b: string, t: number) => string;

/** Colorful: amber folders, a rose image library, and a badge of its own colour for each kind of file. */
function drawColorful(of: (c: IconColour) => string, mix: Mix): Drawings {
  const C: Colours = {
    blue: of('blue'),
    blueLight: of('teal'),
    blueDeep: of('indigo'),
    orange: of('orange'),
    orangeLight: mix(of('orange'), '#ffffff', 0.5),
    purple: of('purple'),
    purpleDeep: mix(of('purple'), '#000000', 0.25),
    green: of('green'),
    greenDeep: mix(of('green'), '#000000', 0.25),
    yellow: of('amber'),
    yellowDeep: of('orange'),
    paper: of('paper'),
  };
  const { files, folders } = draw(C);
  // White is lost on amber and orange.
  const dark = draw({ ...C, paper: of('ink') }).files;
  const rose = draw({ ...C, green: of('pink'), greenDeep: mix(of('pink'), '#000000', 0.25) }).folders;
  const own = drawIn('colorful', () => 'currentColor').files;
  return {
    files: { ...files, 'mhw-ico-mail': own['mhw-ico-mail'], 'mhw-ico-image': own['mhw-ico-image'], 'mhw-ico-map': dark['mhw-ico-map'], 'mhw-ico-xml': dark['mhw-ico-xml'] },
    folders: { ...folders, mail: { shut: own['mhw-ico-mail'], open: own['mhw-ico-mail'] }, images: rose.images },
  };
}

const isToned = (pack: IconPackId): pack is TonedPack => (TONED_PACKS as string[]).includes(pack);

/** What a mark on a folder is drawn with; in Pastel it is the folder's own line. */
const MARK_TONE: Partial<Record<TonedPack, string>> = { warm: 'ink', jewel: 'glint', cute: 'paper' };

/** Pastel, Warm, Squircle, Jewel and Cute: every icon brings its colours, in light and dark (`withLiteralColours`). */
function drawToned(pack: TonedPack): Drawings {
  const { files, folders } = drawIn(pack, () => 'currentColor');
  const inHue = (hue: IconHue) => (body: string) => body.replace(/--mj-ic-(\w+)-(?:amber|orange)/g, `--mj-ic-$1-${hue}`);
  const rose = inHue('pink');
  const marked = (mark: keyof typeof FOLDER_MARK, hue: IconHue) => {
    // Cute's folder smiles, unless it has a mark to show.
    const own = faceless(inHue(hue)(folders.plain.shut));
    // Squircle's folder is small, on a tile: white, with the tile's colour for the mark.
    const body = pack === 'squircle' ? own.replaceAll('--mj-ic-squircle-ink', '--mj-ic-squircle-paper') + smallMark(mark, toneOf(pack, hue), 0.56, 9.15) : own + smallMark(mark, toneOf(pack, MARK_TONE[pack] ?? hue));
    return { shut: body, open: body };
  };
  return {
    // The previewed case is said in the row's colour, like in every other pack.
    files: { ...files, 'mhw-ico-eye': drawIn('solid', () => 'currentColor').files['mhw-ico-eye'] },
    folders: { ...folders, vm: marked('vm', 'purple'), html: marked('html', 'blue'), images: { shut: rose(folders.images.shut), open: rose(folders.images.open) } },
  };
}

const liveMix: Mix = (a, b, t) => `color-mix(in srgb, ${a}, ${b} ${t * 100}%)`;

/** A pack's drawings in colours the page keeps up to date. */
function liveDrawings(pack: IconPackId): Drawings {
  if (pack === 'colorful') return drawColorful(iconColour, liveMix);
  if (isToned(pack)) return drawToned(pack);
  const live = (token: string) => `var(${token})`;
  return pack === 'duotone' ? draw(colours(live, liveMix)) : drawIn(pack, live);
}

/** The same with the theme's colours written out. */
function fixedDrawings(pack: IconPackId, theme: ResolvedThemeTokens): Drawings {
  if (pack === 'colorful') return drawColorful((c) => ICON_COLOURS[theme.mode][c], mixHex);
  if (isToned(pack)) return drawToned(pack);
  const of = (token: string) => theme.vars[token];
  return pack === 'duotone' ? draw(colours(of, mixHex)) : drawIn(pack, of);
}

/** Symbols for `@pierre/trees` (`icons.spriteSheet`): they follow the theme by themselves. */
export function treeSprite(pack: IconPackId = currentIconPack()): string {
  const { files } = liveDrawings(pack);
  const symbols = Object.entries(files).map(([id, body]) => `<symbol id="${id}" viewBox="0 0 16 16">${body}</symbol>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${symbols.join('')}</svg>`;
}

const KINDS: FolderKind[] = ['plain', 'vm', 'html', 'mail', 'cases', 'series', 'images'];

/** The folders are pictures in CSS, which can't read the theme: their drawings, to set on the tree for the theme and icon pack it has. */
export function folderIconVars(theme: ResolvedThemeTokens, pack: IconPackId = currentIconPack()): Record<string, string> {
  const { folders } = fixedDrawings(pack, theme);
  const url = (body: string) => `url("data:image/svg+xml,${encodeURIComponent(svg(withLiteralColours(body, theme.mode)))}")`;
  return Object.fromEntries(KINDS.flatMap((k) => [
    [`--mhw-folder-${k}`, url(folders[k].shut)],
    [`--mhw-folder-${k}-open`, url(folders[k].open)],
  ]));
}

/** CSS for the tree's shadow DOM: each folder's icon after its chevron. */
export const FOLDER_ICON_CSS = KINDS.map((k) => {
  const row = (open: string) => `[data-type="item"][data-folder="${k}"]${open} [data-item-section="content"]::before`;
  return `${row('')} { background-image: var(--mhw-folder-${k}); }\n${row('[aria-expanded="true"]')} { background-image: var(--mhw-folder-${k}-open); }`;
})
  .join('\n')
  .concat(`
[data-type="item"][data-folder] [data-item-section="content"]::before {
  content: ''; flex: none; width: 16px; height: 16px;
  background-size: 16px 16px; background-repeat: no-repeat; background-position: center;
}`);
