import type { Editor, BlockProperties } from 'grapesjs';
import { RequiredPluginOptions } from '.';
import { blockCategories, blockIconCss, blockIcons, categoryOrder } from './blockIcons';
import { PLACEHOLDER_ICON, PLACEHOLDER_IMAGE } from './components/IconCard';

export default (editor: Editor, opts: RequiredPluginOptions) => {
  const { Blocks } = editor;
  const imagePlaceholderSrc = opts.imagePlaceholderSrc || PLACEHOLDER_IMAGE;

  opts.resetBlocks && Blocks.getAll().reset();

  const t = (key: string) => editor.I18n.t(key) as string | undefined;
  // A non-empty `grapesjs-mjml.category` translation keeps the legacy
  // single-category list; otherwise blocks are grouped by kind.
  const legacyCategory = t('grapesjs-mjml.category');
  const categoryOf = (id: string) => {
    if (legacyCategory) return legacyCategory;
    const key = blockCategories[id];
    if (!key) return '';
    const label = t(`grapesjs-mjml.categories.${key}`);
    return { id: key, label: label || key, open: key !== 'advanced' };
  };

  if (typeof document !== 'undefined' && !document.head.querySelector('style[data-mjml-blocks]')) {
    const style = document.createElement('style');
    style.setAttribute('data-mjml-blocks', '');
    style.textContent = blockIconCss;
    document.head.appendChild(style);
  }

  // Blocks are collected and added at the end, grouped by category: the
  // block panel creates category sections in the order blocks are added.
  const pending: [string, BlockProperties][] = [];
  const addBlock = (id: string, def: BlockProperties) => {
    opts.blocks.indexOf(id)! >= 0 && pending.push([id, {
      select: true,
      category: categoryOf(id) as any,
      media: blockIcons[id],
      ...def,
      ...opts.block(id),
    }]);
  };

  // @ts-ignore
  const getI18nLabel = (label: string) => editor.I18n.t(`grapesjs-mjml.components.names.${label}`);

  addBlock('mj-1-column', {
    label: getI18nLabel('oneColumn'),
    content: `<mj-section>
        <mj-column><mj-text>Content 1</mj-text></mj-column>
      </mj-section>`,
  });

  addBlock('mj-2-columns', {
    label: getI18nLabel('twoColumn'),
    content: `<mj-section>
      <mah-row gap="12px">
        <mj-column><mj-text>Content 1</mj-text></mj-column>
        <mj-column><mj-text>Content 2</mj-text></mj-column>
      </mah-row>
    </mj-section>`,
  });

  addBlock('mj-3-columns', {
    label: getI18nLabel('threeColumn'),
    content: `<mj-section>
      <mah-row gap="12px">
        <mj-column><mj-text>Content 1</mj-text></mj-column>
        <mj-column><mj-text>Content 2</mj-text></mj-column>
        <mj-column><mj-text>Content 3</mj-text></mj-column>
      </mah-row>
    </mj-section>`,
  });

  addBlock('mah-row', {
    label: getI18nLabel('row'),
    content: `<mah-row gap="12px">
      <mj-column><mj-text>Column 1</mj-text></mj-column>
      <mj-column><mj-text>Column 2</mj-text></mj-column>
    </mah-row>`,
  });

  addBlock('mj-text', {
    label: getI18nLabel('text'),
    content: '<mj-text>Insert text here</mj-text>',
    activate: true,
  });

  addBlock('mj-button', {
    label: getI18nLabel('button'),
    content: '<mj-button>Button</mj-button>',
  });

  addBlock('mj-image', {
    label: getI18nLabel('image'),
    content: `<mj-image src="${imagePlaceholderSrc}"/>`,
    activate: true,
  });

  addBlock('mj-divider', {
    label: getI18nLabel('divider'),
    content: '<mj-divider/>',
  });

  addBlock('mj-social-group', {
    label: getI18nLabel('socialGroup'),
    // Direct links to the profiles (-noshare), not share buttons.
    content: `<mj-social font-size="12px" icon-size="24px" border-radius="12px" mode="horizontal" inner-padding="4px 8px">
        <mj-social-element name="facebook-noshare" href="https://www.facebook.com/"></mj-social-element>
        <mj-social-element name="x-noshare" href="https://x.com/"></mj-social-element>
        <mj-social-element name="linkedin-noshare" href="https://www.linkedin.com/"></mj-social-element>
        <mj-social-element name="instagram-noshare" href="https://www.instagram.com/"></mj-social-element>
      </mj-social>`,
  });

  addBlock('mj-social-element', {
    label: getI18nLabel('socialElement'),
    content: '<mj-social-element name="facebook-noshare" href="https://www.facebook.com/" />',
  });

  addBlock('mj-spacer', {
    label: getI18nLabel('spacer'),
    content: '<mj-spacer/>',
  });

  // Dot (legend key) and badge (a dot with text): <mah-dot>, see components/Dot.ts.
  addBlock('mah-dot', {
    label: getI18nLabel('dot') || 'Legend item',
    content: `<mj-icon-card icon-position="left" gap="8px" vertical-align="top">
      <mah-dot width="18px" padding="3px 0 0" background-color="#295a76"></mah-dot>
      <mj-text padding="0" font-size="16px" line-height="24px">Label<br /><b>Value</b></mj-text>
    </mj-icon-card>`,
  });

  addBlock('mah-badge', {
    label: getI18nLabel('badge') || 'Badge',
    content: '<mah-dot width="28px" font-size="14px">1</mah-dot>',
  });

  // Card / panel: <mah-box>, see components/Box.ts.
  addBlock('mah-box', {
    label: getI18nLabel('box') || 'Box',
    content: `<mah-box background-color="#f4f6f7" border-radius="8px" inner-padding="16px">
      <mj-text padding="0" font-size="16px" line-height="24px">Card content</mj-text>
    </mah-box>`,
  });

  addBlock('mj-navbar', {
    label: getI18nLabel('navBar'),
    content: `<mj-navbar>
      <mj-navbar-link>Getting started</mj-navbar-link>
      <mj-navbar-link>Try it live</mj-navbar-link>
      <mj-navbar-link>Templates</mj-navbar-link>
      <mj-navbar-link>Components</mj-navbar-link>
    </mj-navbar>`,
  });

  addBlock('mj-navbar-link', {
    label: getI18nLabel('navLink'),
    content: `<mj-navbar-link>Link</mj-navbar-link>`,
  });

  addBlock('mj-hero', {
    label: getI18nLabel('hero'),
    content: `<mj-hero mode="fixed-height" height="469px" background-width="600px" background-height="469px" background-url="https://cloud.githubusercontent.com/assets/1830348/15354890/1442159a-1cf0-11e6-92b1-b861dadf1750.jpg" background-color="#2a3448" padding="100px 0px">
      <mj-text padding="20px" color="#ffffff" font-family="Helvetica" align="center" font-size="45px" line-height="45px" font-weight="900">
        GO TO SPACE
      </mj-text>
      <mj-button href="https://mjml.io/" align="center">
        ORDER YOUR TICKET NOW
      </mj-button>
    </mj-hero>`,
  });

  addBlock('mj-wrapper', {
    label: getI18nLabel('wrapper'),
    content: `<mj-wrapper border="1px solid #000000" padding="50px 30px">
      <mj-section border-top="1px solid #aaaaaa" border-left="1px solid #aaaaaa" border-right="1px solid #aaaaaa" padding="20px">
        <mj-column>
          <mj-image padding="0" src="${imagePlaceholderSrc}" />
        </mj-column>
      </mj-section>
      <mj-section border-left="1px solid #aaaaaa" border-right="1px solid #aaaaaa" padding="20px" border-bottom="1px solid #aaaaaa">
        <mj-column border="1px solid #dddddd">
          <mj-text padding="20px"> First line of text </mj-text>
          <mj-divider border-width="1px" border-style="dashed" border-color="lightgrey" padding="0 20px" />
          <mj-text padding="20px"> Second line of text </mj-text>
        </mj-column>
      </mj-section>
    </mj-wrapper>`,
  });

  addBlock('mj-group', {
    label: getI18nLabel('group'),
    content: `<mj-section>
      <mj-group>
        <mj-column><mj-text>Content 1</mj-text></mj-column>
        <mj-column><mj-text>Content 2</mj-text></mj-column>
      </mj-group>
    </mj-section>`,
  });

  addBlock('mj-table', {
    label: getI18nLabel('table'),
    content: `<mj-table cellpadding="0" cellspacing="0" width="100%">
      <tr>
        <td style="padding-right: 12px; vertical-align: middle;" width="52">
          <img src="cid:avatar" width="40" height="40" style="display: block; width: 40px; height: 40px; border-radius: 50%;" />
        </td>
        <td style="vertical-align: middle;">
          <div style="font-size: 14px; font-weight: bold;">Title</div>
          <div style="font-size: 13px; color: #6b7280;">Text next to the logo</div>
        </td>
      </tr>
    </mj-table>`,
  });

  // Icon cards: <mj-icon-card> (custom component, see components/IconCard.ts).
  // The first child image is the icon; every other child is ordinary content.
  const cardIcon = PLACEHOLDER_ICON;
  const cardTitle = (text: string, extra = '') =>
    `<mj-text padding="0" font-size="17px" font-weight="bold" line-height="24px" color="#1f2d3d"${extra}>${text}</mj-text>`;
  const cardText = (text: string, extra = '') =>
    `<mj-text padding="4px 0 0 0" font-size="14px" line-height="21px" color="#5b6b7b"${extra}>${text}</mj-text>`;

  addBlock('mj-icon-card', {
    label: getI18nLabel('iconCard'),
    content: `<mj-icon-card icon-position="left" gap="16px" vertical-align="middle">
      <mj-image src="${cardIcon}" width="56px" padding="0" border-radius="50%" alt=""></mj-image>
      ${cardTitle('Card title')}
      ${cardText('A short description goes here.')}
    </mj-icon-card>`,
  });

  addBlock('mj-icon-card-right', {
    label: getI18nLabel('iconCardRight'),
    content: `<mj-icon-card icon-position="right" gap="16px" vertical-align="middle">
      <mj-image src="${cardIcon}" width="56px" padding="0" border-radius="50%" alt=""></mj-image>
      ${cardTitle('Card title')}
      ${cardText('A short description goes here.')}
    </mj-icon-card>`,
  });

  addBlock('mj-icon-card-top', {
    label: getI18nLabel('iconCardTop'),
    content: `<mj-icon-card icon-position="top" gap="16px" background-color="#f3f6fb" border-radius="12px" inner-padding="24px 16px">
      <mj-image src="${cardIcon}" width="64px" padding="0" border-radius="50%" align="center" alt=""></mj-image>
      ${cardTitle('Feature title', ' align="center" font-size="20px" line-height="26px"')}
      ${cardText('Describe the feature in a sentence or two.', ' align="center" padding="8px 0 0 0" font-size="15px" line-height="22px"')}
    </mj-icon-card>`,
  });

  const limited = { title: 'Interactive: works in Apple Mail and some webmail. Gmail and Outlook show every item open or only the first image.' };

  addBlock('mj-accordion', {
    label: getI18nLabel('accordion'),
    attributes: limited,
    content: `<mj-accordion>
      <mj-accordion-element>
        <mj-accordion-title>Why use an accordion?</mj-accordion-title>
        <mj-accordion-text>Because emails are boring without it.</mj-accordion-text>
      </mj-accordion-element>
    </mj-accordion>`,
  });

  addBlock('mj-carousel', {
    label: getI18nLabel('carousel'),
    attributes: limited,
    content: `<mj-carousel>
      <mj-carousel-image src="${imagePlaceholderSrc}" />
      <mj-carousel-image src="${imagePlaceholderSrc}" />
    </mj-carousel>`,
  });

  addBlock('mj-raw', {
    label: getI18nLabel('raw'),
    attributes: { title: 'Raw HTML, sent as is (not responsive, not checked).' },
    content: `<mj-raw><!-- Your HTML here --></mj-raw>`,
  });

  const rank = (id: string) => {
    const index = categoryOrder.indexOf(blockCategories[id]);
    return index < 0 ? categoryOrder.length : index;
  };
  const sorted = pending
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (legacyCategory ? 0 : rank(a.entry[0]) - rank(b.entry[0])) || a.index - b.index)
    .map(({ entry }) => entry);
  // Advanced waits until other modules (Logic blocks) have added theirs.
  const later = legacyCategory ? [] : sorted.filter(([id]) => blockCategories[id] === 'advanced');
  sorted.filter((e) => !later.includes(e)).forEach(([id, def]) => Blocks.add(id, def));
  deferred.set(editor, () => later.forEach(([id, def]) => Blocks.add(id, def)));
};

const deferred = new WeakMap<Editor, () => void>();
/** Add the blocks kept for last (the collapsed Advanced category). */
export function addDeferredBlocks(editor: Editor) {
  deferred.get(editor)?.();
  deferred.delete(editor);
}
