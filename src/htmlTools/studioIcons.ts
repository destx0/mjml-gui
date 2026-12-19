/**
 * Studio's file tree icons: filled and flat in the Everforest colours, like
 * the client brand icons beside the preview (no outline icons). Files take
 * them from a sprite (`byPath`); folders keep the tree's chevron, so you can
 * see what opens, and draw their folder after it (CSS, open and closed).
 */

const C = {
  blue: '#7fbbb3',
  blueLight: '#b3d9d3',
  blueDeep: '#5f9d95',
  orange: '#e69875',
  orangeLight: '#f6c9ab',
  purple: '#d699b6',
  green: '#a7c080',
  greenDeep: '#83a05f',
  yellow: '#dbbc7f',
  yellowLight: '#ecd5a3',
  yellowDeep: '#c4a05d',
  white: '#fdf6e3',
};

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${body}</svg>`;
const glyph = (d: string, color = C.white, w = 1.35) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** An email (.html, .vm): an envelope. */
const MAIL = `<rect x="1" y="3" width="14" height="10" rx="2" fill="${C.blue}"/><path d="M1.5 4.1C1.8 3.4 2.4 3 3 3h10c.6 0 1.2.4 1.5 1.1L8 8.9Z" fill="${C.blueLight}"/>`;
/** Test data (.xml): a page with </>. */
const XML = `<path d="M4 1h5.6L13.5 4.9V14a1 1 0 0 1-1 1h-8.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1Z" fill="${C.orange}"/><path d="M9.6 1v2.9a1 1 0 0 0 1 1h2.9Z" fill="${C.orangeLight}"/>${glyph('M6.6 8 5 9.7l1.6 1.7M9.4 8 11 9.7l-1.6 1.7')}`;
/** Derived values (derived.vm): fx. */
const DERIVED = `<rect x="1.5" y="1.5" width="13" height="13" rx="3.2" fill="${C.purple}"/>${glyph('M8.3 4.2c-.9-.3-1.6.1-1.8 1l-1.2 6.3c-.2.9-.7 1.2-1.5 1M4.8 7h3M8.9 8.3l2.7 3.2M11.6 8.3l-2.7 3.2')}`;
/** A person on a card (the cases folder). */
const PERSON = (x: number, y: number) =>
  `<circle cx="${x}" cy="${y}" r="1.6" fill="${C.white}"/><path d="M${x - 2.7} ${y + 4.5}c.4-1.4 1.4-2.1 2.7-2.1s2.3.7 2.7 2.1Z" fill="${C.white}"/>`;
/** The previewed case (a decoration, in the row's colour). */
const EYE = `<path fill="currentColor" fill-rule="evenodd" d="M8 3.6C4.4 3.6 1.4 8 1.4 8s3 4.4 6.6 4.4S14.6 8 14.6 8 11.6 3.6 8 3.6Zm0 2.1a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6Z"/><circle cx="8" cy="8" r="1.1" fill="currentColor"/>`;

const folderShut = (back: string, front: string) =>
  `<path d="M1 4a1.5 1.5 0 0 1 1.5-1.5h3.3l1.6 1.6h6.1A1.5 1.5 0 0 1 15 5.6v6.9a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 1 12.5Z" fill="${back}"/><path d="M1 6.3h14v6.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 1 12.5Z" fill="${front}"/>`;
const folderOpen = (back: string, front: string) =>
  `<path d="M1 4a1.5 1.5 0 0 1 1.5-1.5h3.3l1.6 1.6h5.6A1.5 1.5 0 0 1 14.5 5.6V7H1Z" fill="${back}"/><path d="M2.5 7h12.2a.8.8 0 0 1 .77 1l-1.3 4.9a1.5 1.5 0 0 1-1.45 1.1H2.4A1.4 1.4 0 0 1 1 12.4l.7-4.7a.8.8 0 0 1 .8-.7Z" fill="${front}"/>`;
const ENVELOPE_BADGE = `<rect x="5" y="8.2" width="6" height="4.2" rx=".8" fill="${C.white}"/><path d="M5.4 8.6 8 10.4l2.6-1.8" fill="none" stroke="${C.blueDeep}" stroke-width=".9" stroke-linejoin="round"/>`;
const CARDS = `<rect x="3.6" y="1.5" width="11" height="9" rx="1.8" fill="${C.greenDeep}"/><rect x="1.4" y="4.5" width="11" height="10" rx="1.8" fill="${C.green}"/>${PERSON(5.3, 8.1)}<rect x="8.3" y="7.4" width="2.8" height="1.2" rx=".6" fill="${C.white}" fill-opacity=".85"/>`;

const STACK = `<rect x="3.6" y="1.4" width="11" height="8.2" rx="1.7" fill="${C.blueDeep}"/><rect x="1.2" y="4.6" width="12" height="9.4" rx="1.8" fill="${C.blue}"/><path d="M1.7 5.7c.3-.7.9-1.1 1.5-1.1h8.6c.6 0 1.2.4 1.5 1.1L7.2 10Z" fill="${C.blueLight}"/>`;

/** An image: a picture with a hill and a sun. */
const IMAGE = `<rect x="1" y="2.5" width="14" height="11" rx="2" fill="${C.green}"/><circle cx="10.8" cy="5.9" r="1.4" fill="${C.white}"/><path d="M1 11.2 5.3 7l3.4 3.3 1.5-1.4L15 12.4v-.1a1.6 1.6 0 0 1 0 .2A1.5 1.5 0 0 1 13.5 13.5h-11A1.5 1.5 0 0 1 1 12Z" fill="${C.greenDeep}"/>`;
const PICTURE_BADGE = `<rect x="5" y="7.9" width="6.2" height="4.6" rx=".8" fill="${C.white}"/><path d="M5.4 12.1 7.3 10l1.3 1.2.7-.6 1.5 1.5Z" fill="${C.greenDeep}"/><circle cx="9.6" cy="9.2" r=".6" fill="${C.greenDeep}"/>`;

/** Image ID map (cid-map.json): linked braces. */
const MAP = `<rect x="1.5" y="1.5" width="13" height="13" rx="3.2" fill="${C.yellowDeep}"/>${glyph('M6.2 4.8c-.9 0-1.2.4-1.2 1.2v1.1c0 .5-.3.9-.8.9.5 0 .8.4.8.9V10c0 .8.3 1.2 1.2 1.2M9.8 4.8c.9 0 1.2.4 1.2 1.2v1.1c0 .5.3.9.8.9-.5 0-.8.4-.8.9V10c0 .8-.3 1.2-1.2 1.2')}`;

const FILES: Record<string, string> = {
  'mhw-ico-mail': MAIL,
  'mhw-ico-image': IMAGE,
  'mhw-ico-map': MAP,
  'mhw-ico-xml': XML,
  'mhw-ico-derived': DERIVED,
  'mhw-ico-eye': EYE,
};

/** Symbols for `@pierre/trees` (`icons.spriteSheet`). */
export const TREE_SPRITE = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${Object.entries(FILES)
  .map(([id, body]) => `<symbol id="${id}" viewBox="0 0 16 16">${body}</symbol>`)
  .join('')}</svg>`;

/** Folder kinds, set on the row as data-folder (see `getRowAttributes`). */
export type FolderKind = 'plain' | 'mail' | 'cases' | 'series' | 'images';
const FOLDERS: Record<FolderKind, { open: string; shut: string }> = {
  plain: { shut: folderShut(C.yellowDeep, C.yellow), open: folderOpen(C.yellowDeep, C.yellowLight) },
  // An email with its test data.
  mail: { shut: folderShut(C.blueDeep, C.blue) + ENVELOPE_BADGE, open: folderOpen(C.blueDeep, C.blue) + ENVELOPE_BADGE },
  cases: { shut: CARDS, open: CARDS },
  // promo-1.vm, promo-2.vm…: a stack of emails.
  series: { shut: STACK, open: STACK },
  // The image library.
  images: { shut: folderShut(C.greenDeep, C.green) + PICTURE_BADGE, open: folderOpen(C.greenDeep, C.green) + PICTURE_BADGE },
};
const url = (body: string) => `url("data:image/svg+xml,${encodeURIComponent(svg(body))}")`;

/** CSS for the tree's shadow DOM: each folder's icon after its chevron. */
export const FOLDER_ICON_CSS = (Object.keys(FOLDERS) as FolderKind[])
  .map((k) => {
    const sel = `[data-type="item"][data-folder="${k}"] [data-item-section="content"]::before`;
    return `${sel} { background-image: ${url(FOLDERS[k].shut)}; }\n[data-type="item"][data-folder="${k}"][aria-expanded="true"] [data-item-section="content"]::before { background-image: ${url(FOLDERS[k].open)}; }`;
  })
  .join('\n')
  .concat(`
[data-type="item"][data-folder] [data-item-section="content"]::before {
  content: ''; flex: none; width: 16px; height: 16px; margin-right: 1px;
  background-size: 16px 16px; background-repeat: no-repeat; background-position: center;
}`);
