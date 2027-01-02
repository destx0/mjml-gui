/**
 * What a `.mah` file can contain: every tag with its attributes and their
 * values, as the compiler reads them. The code view completes and explains
 * them from here.
 */
export type AttrKind = 'bool' | 'color' | 'image' | 'link' | 'class' | 'style' | 'text';

export interface AttrSpec {
  doc: string;
  /** Default `text`; `bool` is written without a value (`no-stack`). */
  kind?: AttrKind;
  values?: string[];
  /** What it is when not set, in words or as a value. */
  default?: string;
  /** What an inbox makes of it, when that needs knowing. */
  note?: string;
  /** Does nothing beside these. */
  unless?: string[];
  /** Only does something with this one. */
  needs?: string;
  /** Units a number can take (`16` → `16px`). */
  units?: string[];
  /** Nothing but `values` does something (and `also`, which isn't offered). Without it they are only suggestions. */
  closed?: true;
  also?: string[];
  /** Only a number: `px` may follow, `size` takes % too, `count` nothing. */
  number?: 'px' | 'size' | 'count';
}

/** Would the attribute do something on a tag that has `attrs`? */
export const useful = (spec: AttrSpec, attrs: string[]): boolean => !spec.unless?.some((n) => attrs.includes(n)) && (!spec.needs || attrs.includes(spec.needs));

/** Another way to start a tag, offered beside the plain one. */
export interface TagVariant {
  label: string;
  doc: string;
  /** After the tag's name, like `TagSpec.snippet`. */
  snippet: string;
}

export interface TagSpec {
  doc: string;
  attrs?: Record<string, AttrSpec>;
  /**
   * Snippet after the name (`$0` = cursor): default a closing tag, or ` />` for void ones.
   * One that starts with `$1>` begins after it: Shift+Tab goes back into the tag, for its attributes.
   */
  snippet?: string;
  variants?: TagVariant[];
  /** What the compiler writes for it. */
  writes?: string;
  /** A small piece of email that uses it. */
  example?: string;
  /** What an inbox makes of it, when that needs knowing. */
  note?: string;
  /** Only useful directly inside one of these. */
  inside?: string[];
  /** Never has children. */
  empty?: boolean;
}

const ALIGN: AttrSpec = { doc: 'Where it sits', values: ['left', 'center', 'right'], closed: true, also: ['justify', 'char'] };
const VALIGN: AttrSpec = { doc: 'Vertical alignment', values: ['top', 'middle', 'bottom'], closed: true, also: ['baseline'] };
const WIDTH: AttrSpec = { doc: 'Width: px or %', units: ['px', '%'] };
const HOVER_NOTE = 'Apple Mail, Gmail on the web and Outlook.com show it; elsewhere the button stays as it is.';
const HREF: AttrSpec = { doc: 'Address: https://…, mailto:, tel:, #anchor or a token', kind: 'link' };
const SRC: AttrSpec = { doc: 'Picture: cid:name, assets/… or https://…', kind: 'image' };

/** On any element. */
export const GLOBAL_ATTRS: Record<string, AttrSpec> = {
  class: { doc: 'Classes from the stylesheet', kind: 'class' },
  style: { doc: 'Inline CSS', kind: 'style' },
  id: { doc: 'Links to #id jump here' },
  'hide-on': { doc: 'Hide on phones, or on desktop (and in Outlook)', values: ['mobile', 'desktop'], closed: true },
  'hide-at': { doc: 'Width hide-on switches at (px)', default: 'the width columns stack at', units: ['px'] },
  dir: { doc: 'Text direction', values: ['ltr', 'rtl'], closed: true, also: ['auto'] },
  lang: { doc: 'Language, for screen readers', values: ['en', 'fr', 'de', 'es', 'nl', 'ar'] },
  title: { doc: 'Tooltip' },
  role: { doc: 'ARIA role', values: ['presentation', 'img', 'heading'] },
  'aria-label': { doc: 'Name for screen readers' },
  'aria-hidden': { doc: 'Skipped by screen readers', values: ['true'], closed: true, also: ['false'] },
  into: { doc: 'Content area of the component this goes into' },
};

const FULL_AT: AttrSpec = { doc: 'Full width below this screen width (px); without a value, where columns stack', values: ['480px', '600px'], default: 'never', units: ['px'] };

const BLOCK: Record<string, AttrSpec> = {
  height: { doc: 'At least this tall (px), padding included; Outlook too', default: 'as tall as its content', units: ['px'] },
  valign: { ...VALIGN, doc: 'Where the content sits when a height is set', needs: 'height', default: 'middle' },
};

export const TAGS: Record<string, TagSpec> = {
  box: {
    doc: 'Container: background, padding, border. Right in the email it is a band, which can be wider than it; inside something else a card, which can be narrower',
    snippet: '$1>$2</box>$0',
    writes: 'A table with one cell, so padding, borders and a background picture hold in Outlook',
    example: '<box style="background-color:#eef3f1;padding:24px">\n  <h2>Your order</h2>\n</box>',
    variants: [{ label: 'box full width', doc: 'Right in the email: its background goes across the window', snippet: ' full-bleed$1>\n\t$2\n</box>$0' }],
    attrs: {
      width: { ...WIDTH, unless: ['full-bleed', 'max-width'] },
      align: ALIGN,
      ...BLOCK,
      gap: { doc: 'Space between the blocks in it (px), instead of their own margins', values: ['8px', '16px', '24px'], units: ['px'], note: 'A larger margin in a block’s own style stands. First and last block: no space at the edge.' },
      'max-width': { doc: 'Right in the email: wider than it (px)', default: 'the email’s width', units: ['px'], unless: ['full-bleed'] },
      'full-bleed': { doc: 'Right in the email: background across the window', kind: 'bool' },
    },
  },
  row: {
    doc: 'Row of columns: side by side, stacked on phones',
    snippet: '$1>\n\t<col>$2</col>\n\t<col>$3</col>\n</row>$0',
    writes: 'A table with a cell for each column',
    example: '<row gap="16px">\n  <col width="60px"><img src="cid:icon" alt="" width="60"></col>\n  <col><p>Fast delivery</p></col>\n</row>',
    variants: [
      { label: 'row 3 columns', doc: 'Three columns, 16px apart', snippet: ' gap="16px"$1>\n\t<col>$2</col>\n\t<col>$3</col>\n\t<col>$4</col>\n</row>$0' },
      { label: 'row icon + text', doc: 'A small picture beside its text, on phones too', snippet: ' gap="16px" valign="middle" no-stack$1>\n\t<col width="60px"><img src="$2" width="60" height="60" alt=""></col>\n\t<col>\n\t\t<p>$3</p>\n\t</col>\n</row>$0' },
      { label: 'row fluid', doc: 'Two columns that stack without media queries (Gmail apps)', snippet: ' gap="16px" fluid$1>\n\t<col>$2</col>\n\t<col>$3</col>\n</row>$0' },
    ],
    attrs: {
      gap: { doc: 'Space between columns (px)', values: ['8px', '16px', '24px'], default: '0', units: ['px'], note: 'Outside their colours, and besides their own padding.' },
      'no-stack': { doc: 'Stay side by side on phones', kind: 'bool', unless: ['stack-on', 'stack-at', 'fluid'] },
      'stack-at': { doc: 'Columns stack below this width (px)', unless: ['no-stack'], values: ['480px', '600px'], default: 'the email’s stack-at', units: ['px'] },
      valign: { ...VALIGN, default: 'top' },
      fluid: { doc: 'Stack without media queries (Gmail apps)', kind: 'bool', unless: ['no-stack', 'stack-on'], note: 'Gmail’s apps drop media queries for some accounts: a fluid row stacks there too.' },
      'stack-on': { default: 'mobile', unless: ['no-stack', 'fluid'], doc: 'The devices columns are stacked on, side by side on the others', values: ['desktop', 'desktop tablet', 'desktop mobile', 'tablet', 'tablet mobile', 'mobile'] },
      'tablet-at': { needs: 'stack-on', doc: 'Tablets are up to this wide, for stack-on (px)', default: '991px', units: ['px'] },
      'stack-reverse': { doc: 'Stacked, the last column is on top', kind: 'bool', unless: ['no-stack'], note: 'The email has the last column first, so screen readers read it first too.' },
      dir: { doc: 'rtl: the last column shows first on desktop', values: ['ltr', 'rtl'], closed: true, also: ['auto'], default: 'ltr' },
      width: { ...WIDTH, default: '100%' },
      align: ALIGN,
    },
  },
  col: {
    doc: 'Column of a <row>',
    inside: ['row'],
    writes: 'A cell of the row’s table',
    example: '<col width="33%"><p>A third of the row</p></col>',
    attrs: { width: { doc: 'px or %; empty shares the rest', values: ['50%', '33%', '67%', '25%'], default: 'an equal share of the rest', units: ['px', '%'] }, valign: { ...VALIGN, default: 'the row’s valign' }, align: ALIGN },
  },
  btn: {
    doc: 'Button that works everywhere: rounded in Outlook too',
    snippet: ' href="${1:https://}">$0</btn>',
    writes: 'A link in a table; with rounded corners, a drawn shape for classic Outlook',
    example: '<btn href="https://example.com" align="center">Track your parcel</btn>',
    note: 'Classic Outlook needs side padding in px, or a width, to round the corners.',
    variants: [{ label: 'btn full on phones', doc: 'As wide as the screen below 480px', snippet: ' href="${1:https://}" full-at="480px">$0</btn>' }],
    attrs: {
      href: HREF,
      width: { doc: 'Width: px, or % of its place; empty fits the label', default: 'as wide as its label', values: ['100%'], units: ['px', '%'] },
      'outlook-width': { doc: 'Width classic Outlook draws (px) when the label comes from data', units: ['px'], note: 'Only for a rounded button without a width whose label has a variable in it: make it wide enough for the longest one.' },
      align: ALIGN,
      'full-at': FULL_AT,
      'hover-bg': { doc: 'Fill under the pointer', kind: 'color', note: HOVER_NOTE },
      'hover-color': { doc: 'Label colour under the pointer', kind: 'color', note: HOVER_NOTE },
      'hover-border': { doc: 'Border colour under the pointer', kind: 'color', note: HOVER_NOTE },
      target: { doc: 'Where the link opens', values: ['_blank'] },
    },
  },
  img: {
    doc: 'Image',
    example: '<img src="cid:logo" alt="Little Wren Coffee" width="160">',
    note: 'Classic Outlook ignores a width set in CSS: give it the attribute.',
    snippet: ' src="${1:cid:image}" alt="$2" width="${3:300}" height="${4:200}" />$0',
    attrs: { src: SRC, 'dark-src': { ...SRC, doc: 'Picture shown in dark mode instead, like a light logo', note: 'Apple Mail and some others swap it. Gmail and classic Outlook keep the first: it should be readable on dark too. An email without dark colours of its own gets them: each colour turned over.' }, 'full-at': { ...FULL_AT, note: 'Needs media queries: where an inbox drops them it keeps its width.' }, alt: { doc: 'What it shows; empty when decorative' }, width: { doc: 'Width in px (Outlook needs it)', number: 'size' }, height: { doc: 'Height in px', number: 'size' }, align: { ...ALIGN, also: ['top', 'middle', 'bottom', 'baseline', 'texttop', 'absmiddle', 'absbottom'] }, srcset: { doc: 'Retina sources' } },
  },
  a: { doc: 'Link', snippet: ' href="${1:https://}">$0</a>', attrs: { href: HREF, target: { doc: 'Where it opens', values: ['_blank'] }, rel: { doc: 'With target="_blank"', values: ['noopener'] } } },
  p: { doc: 'Paragraph' },
  h1: { doc: 'Main heading (once per email)' },
  h2: { doc: 'Heading' },
  h3: { doc: 'Smaller heading' },
  h4: { doc: 'Small heading' },
  div: { doc: 'Block' },
  span: { doc: 'Inline text' },
  strong: { doc: 'Bold' },
  em: { doc: 'Italic' },
  b: { doc: 'Bold' },
  i: { doc: 'Italic' },
  u: { doc: 'Underline' },
  s: { doc: 'Strikethrough' },
  small: { doc: 'Smaller text' },
  sup: { doc: 'Superscript' },
  sub: { doc: 'Subscript' },
  br: { doc: 'Line break', snippet: ' />$0' },
  ul: { doc: 'Bulleted list', snippet: '>\n\t<li>$0</li>\n</ul>' },
  ol: { doc: 'Numbered list', snippet: '>\n\t<li>$0</li>\n</ol>', attrs: { start: { doc: 'First number' }, type: { doc: 'Numbering', values: ['1', 'a', 'A', 'i', 'I'], closed: true } } },
  li: { doc: 'List item', inside: ['ul', 'ol'] },
  hr: { doc: 'Divider line', snippet: ' />$0', attrs: { align: ALIGN } },
  blockquote: { doc: 'Quote' },
  grid: {
    doc: 'Children in a grid of equal cells',
    writes: 'A table for each row, with cells of one width',
    example: '<grid cols="3" gap="10px">\n  <img src="cid:one" alt="" width="180">\n  <img src="cid:two" alt="" width="180">\n  <img src="cid:three" alt="" width="180">\n</grid>',
    snippet: ' cols="${1:2}" gap="${2:16px}">\n\t$0\n</grid>',
    attrs: { cols: { doc: 'Cells a row', number: 'count', values: ['2', '3', '4'], default: '2' },
      gap: { doc: 'Space between cells (px)', values: ['8px', '16px', '24px'], default: '0', units: ['px'] },
      'row-gap': { doc: 'Space between rows (px)', values: ['8px', '16px', '24px'], default: 'the same as gap', units: ['px'] },
      'mobile-cols': { doc: 'Cells a row on phones, instead of one', number: 'count', values: ['2', '3'], default: '1' },
      'no-stack': { doc: 'Stay side by side on phones', kind: 'bool', unless: ['stack-on', 'stack-at', 'fluid', 'mobile-cols'] },
      'stack-at': { doc: 'Cells stack below this width (px)', unless: ['no-stack'], values: ['480px', '600px'], default: 'the email’s stack-at', units: ['px'] },
      fluid: { doc: 'Stack without media queries (Gmail apps)', kind: 'bool', unless: ['no-stack', 'stack-on', 'mobile-cols'] },
      valign: { ...VALIGN, default: 'top' },
    },
  },
  menu: {
    doc: 'Row of links',
    writes: 'Links on one line that wrap where they don’t fit; a table in classic Outlook',
    example: '<menu separator="|">\n  <a href="#">Shop</a>\n  <a href="#">Contact</a>\n</menu>',
    snippet: '>\n\t<a href="${1:https://}">$0</a>\n</menu>',
    attrs: {
      separator: { doc: 'Between the links on desktop', values: ['|', '·', '•'] },
      'separator-color': { doc: 'Separator colour', kind: 'color' },
      'link-color': { doc: 'Link colour', kind: 'color' },
      'item-padding': { doc: 'Around each link', values: ['5px 15px'], default: '5px 15px' },
      layout: { doc: 'On a line, or one a row', values: ['horizontal', 'vertical'], closed: true, default: 'horizontal' },
      align: { ...ALIGN, default: 'center' },
    },
  },
  social: {
    doc: 'Row of icons that link',
    writes: 'A table with a cell for each icon, side by side on phones too',
    example: '<social size="32" gap="12px">\n  <a href="#" icon="cid:facebook" title="Facebook"></a>\n</social>',
    snippet: '>\n\t<a href="${1:https://}" icon="${2:cid:}" title="${3}"></a>$0\n</social>',
    attrs: { size: { doc: 'Icon width and height (px)', number: 'px', values: ['24', '32', '40'], default: '32' }, gap: { doc: 'Space between icons (px)', values: ['8px', '12px', '16px'], default: '8px', units: ['px'] }, align: { ...ALIGN, default: 'center' } },
  },
  video: {
    doc: 'Poster picture that links to the video',
    writes: 'The poster, as a picture that links to the video',
    note: 'Email can’t play a video in most inboxes, so it opens where the video is.',
    example: '<video src="https://example.com/film" poster="cid:film" alt="Play the film" />',
    snippet: ' src="${1:https://www.youtube.com/watch?v=}" poster="$2" alt="${3:Play the video}" />$0',
    empty: true,
    attrs: { src: { doc: 'Video page', kind: 'link' }, poster: { ...SRC, doc: 'Picture; YouTube’s own when empty', default: 'YouTube’s own' }, alt: { doc: 'What the picture says' }, width: WIDTH },
  },
  table: {
    doc: 'Data table',
    example: '<table stripe="#f6f6f6" cell-padding="8px 12px">\n  <tr><th>Item</th><th>Price</th></tr>\n  <tr><td>Coffee</td><td>£9</td></tr>\n</table>',
    snippet: '>\n\t<tr>\n\t\t<th>$1</th>\n\t</tr>\n\t<tr>\n\t\t<td>$0</td>\n\t</tr>\n</table>',
    attrs: { stripe: { doc: 'Colour of every other row', kind: 'color' }, lines: { doc: 'Line under each row', values: ['1px solid #dddddd'] }, 'cell-padding': { doc: 'Inside each cell', values: ['8px 12px'] }, width: WIDTH, align: ALIGN },
  },
  thead: { doc: 'Header rows', inside: ['table'] },
  tbody: { doc: 'Rows', inside: ['table'] },
  tr: { doc: 'Table row', inside: ['table', 'thead', 'tbody'] },
  td: { doc: 'Cell', inside: ['tr'], attrs: { colspan: { doc: 'Columns it spans', number: 'count' }, rowspan: { doc: 'Rows it spans', number: 'count' }, align: ALIGN, valign: VALIGN, width: WIDTH } },
  th: { doc: 'Header cell', inside: ['tr'], attrs: { colspan: { doc: 'Columns it spans', number: 'count' }, scope: { doc: 'What it heads', values: ['col', 'row'], closed: true, also: ['colgroup', 'rowgroup'] }, align: ALIGN } },
  raw: { doc: 'HTML written to the email exactly as is' },
  include: { doc: 'Use a component file by path', snippet: ' src="$1" />$0', attrs: { src: { doc: 'components/Name.mah' } } },
  content: { doc: 'In a component: where the content of its use goes', snippet: ' />$0', attrs: { name: { doc: 'Name of the area (filled with into="name")' } } },
  each: { doc: 'In a component: repeats for every <item> of its use', snippet: '>\n\t$0\n</each>', attrs: { name: { doc: 'Name of the list (filled with into="name")' } } },
  item: { doc: 'One item of the component’s list' },
  style: { doc: 'CSS of this email', inside: ['head'] },
  head: { doc: 'Title, preview text and stylesheets' },
  title: { doc: 'Title of the email', inside: ['head'] },
  meta: { doc: 'Preview text', inside: ['head'], snippet: ' name="preheader" content="$1" />$0', attrs: { name: { doc: 'What it sets', values: ['preheader'] }, content: { doc: 'Its value' } } },
  link: { doc: 'Stylesheet of the project', inside: ['head'], snippet: ' rel="stylesheet" href="$1" />$0', attrs: { rel: { doc: 'Kind', values: ['stylesheet'] }, href: { doc: 'styles/….css' } } },
  body: {
    doc: 'The email and its settings',
    example: '<body width="600" stack-at="480px" lang="en">\n  …\n</body>',
    attrs: {
      width: { doc: 'Content width (px)', number: 'px', values: ['600', '640', '680'], default: '600' },
      'stack-at': { doc: 'Columns stack below this width (px)', values: ['480px', '600px'], default: '600px', units: ['px'] },
      'text-color': { doc: 'Paragraphs and lists that don’t set their own colour', kind: 'color' },
      'link-color': { doc: 'Links that don’t set their own colour', kind: 'color' },
      'link-hover': { doc: 'Text links under the pointer', kind: 'color' },
      'link-underline': { doc: 'Underline text links: never, or under the pointer', values: ['none', 'hover'], closed: true },
      'trim-end': { doc: 'No space under the last text of a box or column', kind: 'bool' },
      'phone-text': { doc: 'Body text at least this big on phones (px)', number: 'px', values: ['16'] },
    },
  },
};
