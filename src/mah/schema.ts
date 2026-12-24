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
}

export interface TagSpec {
  doc: string;
  attrs?: Record<string, AttrSpec>;
  /** Snippet after the name (`$0` = cursor): default a closing tag, or ` />` for void ones. */
  snippet?: string;
  /** Only useful directly inside one of these. */
  inside?: string[];
  /** Never has children. */
  empty?: boolean;
}

const ALIGN: AttrSpec = { doc: 'Where it sits', values: ['left', 'center', 'right'] };
const VALIGN: AttrSpec = { doc: 'Vertical alignment', values: ['top', 'middle', 'bottom'] };
const WIDTH: AttrSpec = { doc: 'Width: px or %' };
const HREF: AttrSpec = { doc: 'Address: https://…, mailto:, tel:, #anchor or a token', kind: 'link' };
const SRC: AttrSpec = { doc: 'Picture: cid:name, assets/… or https://…', kind: 'image' };

/** On any element. */
export const GLOBAL_ATTRS: Record<string, AttrSpec> = {
  class: { doc: 'Classes from the stylesheet', kind: 'class' },
  style: { doc: 'Inline CSS', kind: 'style' },
  id: { doc: 'Links to #id jump here' },
  'hide-on': { doc: 'Hide on phones, or on desktop (and in Outlook)', values: ['mobile', 'desktop'] },
  'hide-at': { doc: 'Width hide-on switches at (px)' },
  dir: { doc: 'Text direction', values: ['ltr', 'rtl'] },
  lang: { doc: 'Language, for screen readers', values: ['en', 'fr', 'de', 'es', 'nl', 'ar'] },
  title: { doc: 'Tooltip' },
  role: { doc: 'ARIA role', values: ['presentation', 'img', 'heading'] },
  'aria-label': { doc: 'Name for screen readers' },
  'aria-hidden': { doc: 'Skipped by screen readers', values: ['true'] },
  into: { doc: 'Content area of the component this goes into' },
};

const BLOCK: Record<string, AttrSpec> = {
  height: { doc: 'At least this tall (px), padding included; Outlook too' },
  valign: { ...VALIGN, doc: 'Where the content sits when a height is set' },
};

export const TAGS: Record<string, TagSpec> = {
  section: {
    doc: 'Full-width band with its own background; Outlook draws its background image',
    attrs: { 'max-width': { doc: 'Wider than the email (px)' }, 'full-bleed': { doc: 'Background across the window', kind: 'bool' }, align: ALIGN, ...BLOCK },
  },
  box: { doc: 'Container: background, padding, border', attrs: { width: WIDTH, align: ALIGN, ...BLOCK } },
  row: {
    doc: 'Row of columns: side by side, stacked on phones',
    snippet: '>\n\t<col>$1</col>\n\t<col>$0</col>\n</row>',
    attrs: {
      gap: { doc: 'Space between columns (px)', values: ['8px', '16px', '24px'] },
      'stack-at': { doc: 'Columns stack below this width (px)' },
      'no-stack': { doc: 'Stay side by side on phones', kind: 'bool' },
      'stack-on': { doc: 'The devices columns are stacked on, side by side on the others', values: ['desktop', 'desktop tablet', 'desktop mobile', 'tablet', 'tablet mobile', 'mobile'] },
      'tablet-at': { doc: 'Tablets are up to this wide, for stack-on (px)' },
      fluid: { doc: 'Stack without media queries (Gmail apps)', kind: 'bool' },
      valign: VALIGN,
      dir: { doc: 'rtl: the last column shows first on desktop', values: ['ltr', 'rtl'] },
      width: WIDTH,
      align: ALIGN,
    },
  },
  col: { doc: 'Column of a <row>', inside: ['row'], attrs: { width: { doc: 'px or %; empty shares the rest', values: ['50%', '33%', '67%', '25%'] }, valign: VALIGN, align: ALIGN } },
  btn: {
    doc: 'Button that works everywhere: rounded in Outlook too',
    snippet: ' href="${1:https://}">$0</btn>',
    attrs: {
      href: HREF,
      width: { doc: 'Fixed width (px); empty fits the label' },
      align: ALIGN,
      'full-at': { doc: 'Full width below this screen width (px)' },
      'hover-bg': { doc: 'Fill under the pointer', kind: 'color' },
      'hover-color': { doc: 'Label colour under the pointer', kind: 'color' },
      'hover-border': { doc: 'Border colour under the pointer', kind: 'color' },
      target: { doc: 'Where the link opens', values: ['_blank'] },
    },
  },
  img: {
    doc: 'Image',
    snippet: ' src="$1" alt="$2" width="$3" />$0',
    attrs: { src: SRC, alt: { doc: 'What it shows; empty when decorative' }, width: { doc: 'Width in px (Outlook needs it)' }, height: { doc: 'Height in px' }, align: ALIGN, srcset: { doc: 'Retina sources' } },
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
  ol: { doc: 'Numbered list', snippet: '>\n\t<li>$0</li>\n</ol>', attrs: { start: { doc: 'First number' }, type: { doc: 'Numbering', values: ['1', 'a', 'A', 'i', 'I'] } } },
  li: { doc: 'List item', inside: ['ul', 'ol'] },
  hr: { doc: 'Divider line', snippet: ' />$0', attrs: { align: ALIGN } },
  blockquote: { doc: 'Quote' },
  grid: {
    doc: 'Children in a grid of equal cells',
    snippet: ' cols="${1:2}" gap="${2:16px}">\n\t$0\n</grid>',
    attrs: { cols: { doc: 'Cells a row', values: ['2', '3', '4'] }, gap: { doc: 'Space between cells (px)' }, 'row-gap': { doc: 'Space between rows (px)' }, valign: VALIGN },
  },
  menu: {
    doc: 'Row of links',
    snippet: '>\n\t<a href="${1:https://}">$0</a>\n</menu>',
    attrs: {
      separator: { doc: 'Between the links on desktop', values: ['|', '·', '•'] },
      'separator-color': { doc: 'Separator colour', kind: 'color' },
      'link-color': { doc: 'Link colour', kind: 'color' },
      'item-padding': { doc: 'Around each link', values: ['5px 15px'] },
      layout: { doc: 'On a line, or one a row', values: ['horizontal', 'vertical'] },
      align: ALIGN,
    },
  },
  social: {
    doc: 'Row of icons that link',
    snippet: '>\n\t<a href="${1:https://}" icon="${2:cid:}" title="${3}"></a>$0\n</social>',
    attrs: { size: { doc: 'Icon width and height (px)', values: ['24', '32', '40'] }, gap: { doc: 'Space between icons (px)' }, align: ALIGN },
  },
  video: {
    doc: 'Poster picture that links to the video',
    snippet: ' src="${1:https://www.youtube.com/watch?v=}" poster="$2" alt="${3:Play the video}" />$0',
    empty: true,
    attrs: { src: { doc: 'Video page', kind: 'link' }, poster: { ...SRC, doc: 'Picture; YouTube’s own when empty' }, alt: { doc: 'What the picture says' }, width: WIDTH },
  },
  table: {
    doc: 'Data table',
    snippet: '>\n\t<tr>\n\t\t<th>$1</th>\n\t</tr>\n\t<tr>\n\t\t<td>$0</td>\n\t</tr>\n</table>',
    attrs: { stripe: { doc: 'Colour of every other row', kind: 'color' }, lines: { doc: 'Line under each row', values: ['1px solid #dddddd'] }, 'cell-padding': { doc: 'Inside each cell', values: ['8px 12px'] }, width: WIDTH, align: ALIGN },
  },
  thead: { doc: 'Header rows', inside: ['table'] },
  tbody: { doc: 'Rows', inside: ['table'] },
  tr: { doc: 'Table row', inside: ['table', 'thead', 'tbody'] },
  td: { doc: 'Cell', inside: ['tr'], attrs: { colspan: { doc: 'Columns it spans' }, rowspan: { doc: 'Rows it spans' }, align: ALIGN, valign: VALIGN, width: WIDTH } },
  th: { doc: 'Header cell', inside: ['tr'], attrs: { colspan: { doc: 'Columns it spans' }, scope: { doc: 'What it heads', values: ['col', 'row'] }, align: ALIGN } },
  raw: { doc: 'HTML written to the email exactly as is' },
  include: { doc: 'Use a component file by path', snippet: ' src="$1" />$0', attrs: { src: { doc: 'components/Name.mah' } } },
  content: { doc: 'In a component: where the content of its use goes', snippet: ' />$0', attrs: { name: { doc: 'Name of the area (filled with into="name")' } } },
  each: { doc: 'In a component: repeats for every <item> of its use', snippet: '>\n\t$0\n</each>', attrs: { name: { doc: 'Name of the list (filled with into="name")' } } },
  item: { doc: 'One item of the component’s list' },
  style: { doc: 'CSS of this email' },
  head: { doc: 'Title, preview text and stylesheets' },
  title: { doc: 'Title of the email', inside: ['head'] },
  meta: { doc: 'Preview text', inside: ['head'], snippet: ' name="preheader" content="$1" />$0', attrs: { name: { doc: 'What it sets', values: ['preheader'] }, content: { doc: 'Its value' } } },
  link: { doc: 'Stylesheet of the project', inside: ['head'], snippet: ' rel="stylesheet" href="$1" />$0', attrs: { rel: { doc: 'Kind', values: ['stylesheet'] }, href: { doc: 'styles/….scss' } } },
  body: {
    doc: 'The email and its settings',
    attrs: {
      width: { doc: 'Content width (px)', values: ['600', '640', '680'] },
      'stack-at': { doc: 'Columns stack below this width (px)' },
      'text-color': { doc: 'Paragraphs and lists that don’t set their own colour', kind: 'color' },
      'link-color': { doc: 'Links that don’t set their own colour', kind: 'color' },
      'link-hover': { doc: 'Text links under the pointer', kind: 'color' },
      'link-underline': { doc: 'Underline text links: never, or under the pointer', values: ['none', 'hover'] },
      'trim-end': { doc: 'No space under the last text of a box or column' },
      'phone-text': { doc: 'Body text at least this big on phones (px)', values: ['16'] },
    },
  },
};
