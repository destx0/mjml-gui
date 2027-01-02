/**
 * The names every icon pack draws, without a pack: what is needed of them all
 * before any but the one in use is loaded (`packs.ts`). tests/specs/iconPacks.test.ts
 * keeps it equal to duotone.ts.
 */
export const UI_ICON_NAMES = [
  'alert', 'commit', 'dots', 'info', 'mobile', 'tablet', 'desktop', 'base', 'width', 'chevron', 'ruler', 'code', 'import', 'export', 'undo', 'redo',
  'outline', 'eye', 'fullscreen', 'style', 'settings', 'layers', 'blocks', 'layout', 'panelLeft', 'panelRight', 'panelTop', 'panelBottom', 'external',
  'viewCompact', 'viewPictures', 'viewShelf', 'card', 'sun', 'moon', 'star', 'search', 'close', 'plus', 'minus', 'reset', 'trash', 'copy', 'duplicate',
  'cut', 'paste', 'group', 'ungroup', 'swap', 'arrowUp', 'move', 'inspect', 'target', 'link', 'unlink', 'lock', 'alignLeft', 'alignCenter', 'alignRight',
  'alignJustify', 'textLeft', 'textCenter', 'textRight', 'vTop', 'vMiddle', 'vBottom', 'iconLeft', 'iconRight', 'iconTop', 'iconBottom', 'rowCols', 'dot',
  'palette', 'rowStack', 'padH', 'padV', 'padT', 'padR', 'padB', 'padL', 'sides', 'radius', 'corners', 'radiusTL', 'radiusTR', 'radiusBR', 'radiusBL',
  'gap', 'lineHeight', 'letterSpacing', 'fontSize', 'italic', 'underline', 'strike', 'caseUpper', 'noneMark', 'tSection', 'tColumn', 'tGroup', 'tText',
  'tImage', 'tButton', 'tDivider', 'tSpacer', 'tSocial', 'tTable', 'tRaw', 'tQuote', 'tPlay', 'tWrapper', 'tBody', 'tHero', 'tNav', 'tAccordion',
  'tCarousel', 'tHead', 'folder', 'branch', 'history', 'check', 'vscode', 'mail', 'inbox', 'send', 'pin', 'component', 'instance', 'logic', 'loop',
  'data', 'keyboard', 'more', 'arrowLeft', 'grid', 'merge', 'shrink', 'compare', 'preset', 'upload', 'list-bullet', 'list-number', 'superscript',
  'subscript', 'wrap', 'indent', 'clear-format', 'list-gap', 'highlight', 'studio', 'guide', 'spinner', 'release', 'clock', 'text-color', 'chevronRight',
  'chevronUp', 'arrowRight', 'moreVertical', 'grip', 'refresh', 'format', 'fullscreenExit', 'devtools', 'rotateLeft', 'rotateRight', 'flipH', 'flipV',
  'fitIn', 'fillFrame', 'scale', 'zip', 'look', 'shapes', 'review',
] as const;
export type UiIconName = (typeof UI_ICON_NAMES)[number];

/** Those with a part that moves when pointed at (ui/feel.ts). */
export const MOVING: ReadonlySet<UiIconName> = new Set<UiIconName>([
  'import', 'export', 'layers', 'trash', 'copy', 'duplicate', 'paste', 'upload',
]);
