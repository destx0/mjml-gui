/**
 * Elements for .mah documents: layout tags, text, button, image, Velocity
 * and the project's .mah components (as `<Name />` tags). The Elements panel
 * shows these while a .mah file is open and hides them otherwise
 * (`isBlockForFormat`).
 */
import type { Editor } from 'grapesjs';
import { uiIcon, UiIconName } from '../../icons';
import { componentContentAreas, componentLists, componentProps, componentTarget } from '../include';
import { MahNode, el as mkEl, text as mkText } from '../ast';
import { NEW_IMAGE } from './newImages';
import { T } from './convert';
import { componentUse } from './extract';
import { componentPreviewSvg } from './preview';
import { starterItems } from './propFields';
import { evMahState, getMahState, isMahActive } from './state';

export const MAH_BLOCK_PREFIX = 'mahb-';
const INCLUDE_PREFIX = `${MAH_BLOCK_PREFIX}inc-`;
/** Component blocks with a preview take a whole row of the Elements grid. */
export const COMPONENT_BLOCK_CLASS = 'mah-cmp-block';

const icon = (name: UiIconName) => uiIcon(name).replace('<svg ', '<svg class="mj-block-icon" ');

const CAT = {
  layout: { id: 'mahb-layout', label: 'Layout', order: 0 },
  content: { id: 'mahb-content', label: 'Content', order: 1 },
  logic: { id: 'mahb-logic', label: 'Velocity', order: 2 },
  components: { id: 'mahb-components', label: 'Components', order: -2 },
};

const text = (tag: string, content: string, attrs: { name: string; value: string | null }[] = []) => ({
  type: T.text,
  tagName: tag,
  mahTag: tag,
  mahAttrs: attrs,
  content,
});
/** Empty: the canvas shows where to drop. */
const col = (width: string) => ({
  type: T.col,
  tagName: 'td',
  mahTag: 'col',
  mahAttrs: width ? [{ name: 'width', value: width }] : [],
  components: [] as any[],
});
const row = (cols: any[], gap = '16px') => ({
  type: T.row,
  tagName: 'table',
  mahTag: 'row',
  mahAttrs: [{ name: 'gap', value: gap }],
  components: cols,
});
const tr = (cells: string[], tag = 'td') => ({
  type: T.el,
  tagName: 'tr',
  mahTag: 'tr',
  mahAttrs: [],
  components: cells.map((c) => text(tag, c)),
});
const directive = (code: string) => ({ type: T.directive, mahValue: code });
/** A built-in block: its source (`mahInner`) is what's saved; the canvas draws what it compiles to. */
const prim = (tag: string, attrs: { name: string; value: string | null }[], inner: MahNode[]) => ({
  type: T.prim,
  tagName: 'div',
  mahTag: tag,
  mahAttrs: attrs,
  mahInner: inner,
});
const p = (value: string) => mkEl('p', [], [mkText(value)]);

/** Other words people look for, by block. */
const BLOCK_WORDS: Record<string, string> = {
  section: 'band wrapper container full width background',
  box: 'container card wrapper div panel border',
  'row-2': 'two row side by side layout split',
  'row-3': 'three row layout',
  'row-4': 'four row layout',
  'row-1-2': 'two row sidebar layout',
  'row-2-1': 'two row sidebar layout',
  'row-icon': 'feature list media row',
  h2: 'title h1 h3 heading headline',
  p: 'paragraph copy body',
  btn: 'cta link call to action',
  img: 'picture photo logo banner',
  quote: 'blockquote testimonial',
  table: 'rows cells price order',
  raw: 'code html custom',
  hr: 'line separator rule',
  list: 'ul ol bullets numbered li',
  'bg-box': 'hero banner background image overlay cover',
  grid: 'gallery cards products columns',
  menu: 'navigation links nav bar',
  social: 'facebook instagram linkedin twitter x youtube follow',
  video: 'youtube play poster',
  spacer: 'space gap margin height blank',
  if: 'condition show hide personalise velocity',
  'if-else': 'condition show hide personalise velocity',
  foreach: 'loop repeat list velocity',
  set: 'variable assign velocity',
};

/** What the Elements search looks in: name, kind, category, other words, a component's props. */
export function blockWords(block: any): string {
  const id = String(block.id).replace(/^mahb-(?:inc-|lib-|ready-)?/, '');
  const category = block.get('category');
  const content = [block.get('content')].flat()[0];
  return [
    // "IconCard" is found by "card" too.
    String(block.get('label')).replace(/([a-z])([A-Z])/g, '$1 $2'),
    block.get('label'),
    id,
    category?.get?.('label') ?? category?.label ?? '',
    content?.mahTag ?? '',
    BLOCK_WORDS[id] ?? '',
    String(block.get('attributes')?.title ?? '').replace(/:? drag onto.*$/, ''),
  ].join(' ');
}

/** Is this block shown? (.mah blocks, while a .mah file is open.) */
export const isBlockForFormat = (editor: Editor, id: string) => isMahActive(editor) && String(id).startsWith(MAH_BLOCK_PREFIX);

/**
 * The Elements entry of a component (`components/Hero.mah` in `files`) for the
 * document `from`: its preview, and a `<Hero />` with its required props and
 * starter items. `hint` lists its props and slots.
 */
export function componentBlock(from: string, path: string, files: Record<string, string>) {
  const src = files[path];
  const host = { readFile: (p: string) => files[p] };
  const props = componentProps(src);
  const required = props.filter((p) => p.default === undefined);
  const areas = componentContentAreas(src);
  const lists = componentLists(src);
  const preview = componentPreviewSvg(src, {
    resolve: (node) => {
      const target = componentTarget(node, path, host).path;
      return target ? files[target] : undefined;
    },
  });
  return {
    label: path.slice(path.lastIndexOf('/') + 1).replace(/\.mah$/, ''),
    media: preview || icon('component'),
    select: true,
    attributes: preview ? { class: COMPONENT_BLOCK_CLASS } : {},
    content: {
      type: T.include,
      tagName: 'div',
      ...componentUse(from, path.slice('components/'.length), required.map((p) => ({ name: p.name, value: p.name }))),
      mahSelfClosing: !areas.length && !lists.length,
      mahInner: starterItems(lists),
    },
    hint: [
      props.length ? `Props: ${props.map((p) => p.name).join(', ')}` : '',
      ...lists.map((l) => `${l.name || 'Items'}: ${l.props.map((p) => p.name).join(', ')}`),
      areas.length ? `Content: ${areas.map((a) => a.name || 'default').join(', ')}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

export default function loadMahBlocks(editor: Editor) {
  const Blocks = editor.Blocks as any;
  const add = (id: string, label: string, name: UiIconName, category: any, content: any) =>
    Blocks.add(`${MAH_BLOCK_PREFIX}${id}`, {
      label,
      media: icon(name),
      category,
      select: true,
      content,
      attributes: { 'data-mah-block': `${MAH_BLOCK_PREFIX}${id}`, title: `${label}: drag onto the email, or click to insert after the selection` },
    });

  add('section', 'Section', 'tSection', CAT.layout, {
    type: T.box,
    tagName: 'div',
    mahTag: 'section',
    mahAttrs: [],
    components: [],
  });
  add('box', 'Box', 'card', CAT.layout, {
    type: T.box,
    tagName: 'div',
    mahTag: 'box',
    mahAttrs: [],
    components: [],
  });
  add('row-2', '2 columns', 'rowCols', CAT.layout, row([col('50%'), col('50%')]));
  add('row-3', '3 columns', 'rowCols', CAT.layout, row([col('33.33%'), col('33.33%'), col('33.33%')]));
  add('row-4', '4 columns', 'rowCols', CAT.layout, row([col('25%'), col('25%'), col('25%'), col('25%')], '12px'));
  add('row-1-2', '1 : 2 columns', 'rowCols', CAT.layout, row([col('33%'), col('67%')]));
  add('row-2-1', '2 : 1 columns', 'rowCols', CAT.layout, row([col('67%'), col('33%')]));
  add('row-icon', 'Icon + text', 'iconLeft', CAT.layout, {
    ...row(
      [
        {
          ...col('60px'),
          components: [
            {
              type: T.el,
              tagName: 'img',
              mahTag: 'img',
              mahAttrs: [
                { name: 'src', value: '' },
                { name: 'width', value: '60' },
                { name: 'height', value: '60' },
                { name: 'alt', value: '' },
              ],
            },
          ],
        },
        { ...col(''), components: [text('p', 'Text next to the icon')] },
      ],
      '16px',
    ),
    mahAttrs: [
      { name: 'gap', value: '16px' },
      { name: 'valign', value: 'middle' },
      { name: 'no-stack', value: null },
    ],
  });
  add('h2', 'Heading', 'fontSize', CAT.content, text('h2', 'Heading'));
  add('p', 'Text', 'tText', CAT.content, text('p', 'Write something here.'));
  add('btn', 'Button', 'tButton', CAT.content, {
    type: T.btn,
    tagName: 'a',
    mahTag: 'btn',
    mahAttrs: [{ name: 'href', value: 'https://' }],
    content: 'Button',
  });
  add('img', 'Image', 'tImage', CAT.content, {
    type: T.el,
    tagName: 'img',
    mahTag: 'img',
    mahAttrs: [
      // Named as it comes in (`newImages.ts`). A picture chosen for it brings its own size.
      { name: 'src', value: '' },
      { name: 'width', value: String(NEW_IMAGE.width) },
      { name: 'height', value: String(NEW_IMAGE.height) },
      { name: 'alt', value: '' },
    ],
  });
  add('quote', 'Quote', 'tQuote', CAT.content, {
    type: T.box,
    tagName: 'div',
    mahTag: 'blockquote',
    mahAttrs: [{ name: 'style', value: 'margin:0 0 16px;padding:16px 20px;background-color:#f4f4f4;font-style:italic' }],
    components: [text('p', 'A quote worth reading.')],
  });
  add('table', 'Data table', 'tTable', CAT.content, {
    type: T.el,
    tagName: 'table',
    mahTag: 'table',
    mahAttrs: [
      { name: 'stripe', value: '#f6f6f6' },
      { name: 'lines', value: '1px solid #e2e2e2' },
      { name: 'cell-padding', value: '8px 12px' },
    ],
    components: [
      tr(['Item', 'Qty', 'Price'], 'th'),
      tr(['First', '1', '€10']),
      tr(['Second', '2', '€20']),
    ],
  });
  add('raw', 'Raw HTML', 'tRaw', CAT.content, {
    type: T.el,
    tagName: 'raw',
    mahTag: 'raw',
    mahAttrs: [],
    mahInline: true,
    content: '<!-- Written to the email as is -->',
  });
  add('hr', 'Divider', 'tDivider', CAT.content, { type: T.el, tagName: 'hr', mahTag: 'hr', mahAttrs: [] });
  add('list', 'List', 'rowStack', CAT.content, {
    type: T.el,
    tagName: 'ul',
    mahTag: 'ul',
    mahAttrs: [],
    components: [text('li', 'First point'), text('li', 'Second point')],
  });
  add('bg-box', 'Text on image', 'tHero', CAT.layout, {
    type: T.box,
    tagName: 'div',
    mahTag: 'section',
    mahAttrs: [
      { name: 'height', value: '320' },
      { name: 'valign', value: 'middle' },
      {
        name: 'style',
        value: 'background-color:#1f2d3d;background-image:url(cid:background);background-size:cover;background-position:center;padding:48px 24px;color:#ffffff;text-align:center',
      },
    ],
    components: [text('h2', 'A headline over a picture'), text('p', 'Outlook gets the picture too (VML).')],
  });
  add('grid', 'Grid', 'grid', CAT.layout, prim('grid', [{ name: 'cols', value: '3' }, { name: 'gap', value: '16px' }], [p('One'), p('Two'), p('Three')]));
  add(
    'menu',
    'Menu',
    'tNav',
    CAT.content,
    prim('menu', [{ name: 'separator', value: '|' }], ['Home', 'Offers', 'Contact'].map((label) => mkEl('a', [{ name: 'href', value: 'https://' }], [mkText(label)]))),
  );
  add(
    'social',
    'Social icons',
    'tSocial',
    CAT.content,
    prim(
      'social',
      [{ name: 'size', value: '32' }, { name: 'gap', value: '12px' }],
      ['Facebook', 'Instagram', 'LinkedIn'].map((name) =>
        mkEl('a', [{ name: 'href', value: 'https://' }, { name: 'icon', value: `cid:${name.toLowerCase()}` }, { name: 'title', value: name }], []),
      ),
    ),
  );
  add(
    'video',
    'Video',
    'tCarousel',
    CAT.content,
    prim('video', [{ name: 'src', value: 'https://www.youtube.com/watch?v=' }, { name: 'poster', value: 'cid:videoPoster' }, { name: 'alt', value: 'Play the video' }], []),
  );
  add(
    'spacer',
    'Spacer',
    'tSpacer',
    CAT.content,
    text('div', '&nbsp;', [{ name: 'style', value: 'height:24px;line-height:24px;font-size:1px' }]),
  );
  // Empty: each branch shows where to drop (`.mahl-directive` in `canvas.ts`).
  add('if', '#if', 'logic', CAT.logic, [directive('#if($condition)'), directive('#end')]);
  add('if-else', '#if / #else', 'logic', CAT.logic, [directive('#if($condition)'), directive('#else'), directive('#end')]);
  add('foreach', '#foreach', 'loop', CAT.logic, [
    directive('#foreach($item in $items)'),
    text('p', '${item}'),
    directive('#end'),
  ]);
  add('set', '#set', 'data', CAT.logic, directive('#set($name = "value")'));

  /** One block per .mah component in the project: inserts `<Name>` with its props and live slots. */
  let key = '';
  const paintComponents = () => {
    const state = getMahState(editor);
    const comps = state
      ? Object.keys(state.files)
          .filter((p) => /^components\/[^/]+\.mah$/.test(p) && p !== state.path)
          .sort()
      : [];
    const next = comps.map((p) => `${p}:${state!.files[p]}`).join('\0');
    if (next === key) return;
    key = next;
    Blocks.getAll()
      .filter((b: any) => String(b.id).startsWith(INCLUDE_PREFIX))
      .forEach((b: any) => Blocks.remove(b.id));
    comps.forEach((path) => {
      const name = path.slice('components/'.length, -'.mah'.length);
      const { hint, ...block } = componentBlock(state!.path, path, state!.files);
      Blocks.add(`${INCLUDE_PREFIX}${name}`, {
        ...block,
        category: CAT.components,
        attributes: { ...block.attributes, 'data-mah-block': `${INCLUDE_PREFIX}${name}`, ...(hint ? { title: hint } : {}) },
      });
    });
  };
  editor.on(evMahState, paintComponents);
}
