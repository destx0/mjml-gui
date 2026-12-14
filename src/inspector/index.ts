/**
 * Design panel (right side): a Figma-like inspector for the selected MJML
 * component. Sections are built from what the component supports (its
 * `stylable` attributes plus a few known MJML extras); anything not covered
 * by a dedicated control lands in "Advanced" as a plain text field, so every
 * attribute stays editable from the UI.
 *
 * Tier-aware through `Binding`: on Tablet/Desktop, overridable attributes
 * become overrides (purple), the rest keep editing the base value.
 */
import { evMahState, isMahActive } from '../mah/editor/state';
import { MAH_PANEL_CSS, mahEmailSections, mahSections } from '../mah/editor/inspector';
import { clearMahTierOverrides, getMahOverrides, isMahOverrideTier, targetClassOf, tierMaxWidth } from '../mah/editor/responsive';
import { T as MAH_T } from '../mah/editor/convert';
import type { Component, Editor } from 'grapesjs';
import { UiIconName, uiIcon } from '../icons';
import { TIERS, Tier, getOverrides, getResponsive, hiddenTiers, setHidden, supportsResponsive, supportsVisibility, evResponsiveUpdate, tierRange } from '../responsive';
import { closestCard } from '../components/IconCard';
import { Binding, createBinding } from './binding';
import { SectionView, cardSection, dotLabelField, openImagePicker } from './cardSection';
import { rowSection } from './rowSection';
import {
  CLS,
  Field,
  borderField,
  sidedBorderField,
  boxField,
  colorField,
  escapeHtml,
  h,
  numberField,
  radiusField,
  segmentedField,
  selectField,
  textField,
  toggleField,
} from './fields';
import { INSPECTOR_CSS } from './styles';
import { addLibraryKeymaps, instanceSection, libraryHeaderActions, managePresetsSection, presetSection } from './library';
import { onLibraryContext } from '../library/context';
import { TEMPLATE_PANEL_CSS, addBranch, onMarkerEdit, takeFocus, templateHeaderActions, templateSection, unwrapBlock } from './template';
import { LOGIC_PANEL_CSS, logicSection } from './logicSection';
import { isLogic } from '../templating/logic';
import { isMarker } from '../templating/component';
import { displayImageUrl } from '../templating/templateImages';
import { imageSourceField, pickImageInto } from './imageSource';
import { SOCIAL_NETWORKS, socialBinding } from './socialSection';
import { darkModeSection, documentSettingsSection, emailSettingsSection } from './emailSettings';
import { WEIGHTS, fontOptions } from './fontOptions';
import { textStylePicker, textStylesSection } from './textStyles';
import { compatSection } from '../compat/panel';
import { deliverySection } from '../compat/deliveryPanel';
import { onCompatSettings } from '../compat/settings';
import { clientPreviewSection } from '../clientPreview/panel';
import { evClientPreview } from '../clientPreview';

export { fontOptions, WEIGHTS };

/** Extra MJML attributes (not in `stylable`) worth a control. */
const EXTRA_ATTRS: Record<string, string[]> = {
  'mj-button': ['inner-padding', 'line-height', 'letter-spacing', 'vml'],
  'mj-icon-card': ['inner-padding'],
  'mah-row': ['inner-padding'],
  'mj-social-element': ['icon-padding'],
  'mj-column': ['inner-background-color', 'inner-border', 'inner-border-radius'],
  'mj-image': ['fluid-on-mobile'],
  'mj-social': ['icon-padding', 'inner-padding'],
  'mj-body': [],
};

/** Attributes that never show in "Advanced" (handled elsewhere or not real MJML). */
const SKIP = new Set([
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-left-radius',
  'border-bottom-right-radius',
  'border-detached',
  'css-class',
]);

const TYPE_META: Record<string, { label: string; icon: UiIconName }> = {
  mjml: { label: 'Document', icon: 'tBody' },
  'mj-body': { label: 'Body', icon: 'tBody' },
  'mj-head': { label: 'Head', icon: 'tHead' },
  'mj-wrapper': { label: 'Wrapper', icon: 'tWrapper' },
  'mj-section': { label: 'Section', icon: 'tSection' },
  'mj-group': { label: 'Group', icon: 'tGroup' },
  'mj-column': { label: 'Column', icon: 'tColumn' },
  'mj-text': { label: 'Text', icon: 'tText' },
  'mj-image': { label: 'Image', icon: 'tImage' },
  'mj-button': { label: 'Button', icon: 'tButton' },
  'mj-divider': { label: 'Divider', icon: 'tDivider' },
  'mj-spacer': { label: 'Spacer', icon: 'tSpacer' },
  'mah-dot': { label: 'Dot', icon: 'dot' },
  'mah-box': { label: 'Box', icon: 'card' },
  'mj-social': { label: 'Social', icon: 'tSocial' },
  'mj-social-element': { label: 'Social link', icon: 'link' },
  'mj-table': { label: 'Table', icon: 'tTable' },
  'mj-raw': { label: 'Raw HTML', icon: 'tRaw' },
  'mj-hero': { label: 'Hero', icon: 'tHero' },
  'mj-component': { label: 'Component instance', icon: 'instance' },
  'mj-tpl': { label: 'Template code', icon: 'logic' },
  'mah-if': { label: 'If', icon: 'logic' },
  'mah-elseif': { label: 'Else if', icon: 'logic' },
  'mah-else': { label: 'Else', icon: 'logic' },
  'mah-each': { label: 'For each', icon: 'loop' },
  'mj-navbar': { label: 'Navbar', icon: 'tNav' },
  'mj-navbar-link': { label: 'Nav link', icon: 'link' },
  'mj-accordion': { label: 'Accordion', icon: 'tAccordion' },
  'mj-carousel': { label: 'Carousel', icon: 'tCarousel' },
  'mj-icon-card': { label: 'Icon card', icon: 'card' },
  'mah-row': { label: 'Row', icon: 'tGroup' },
  'mahl-box': { label: 'Box', icon: 'card' },
  'mahl-row': { label: 'Row', icon: 'rowCols' },
  'mahl-col': { label: 'Column', icon: 'tColumn' },
  'mahl-btn': { label: 'Button', icon: 'tButton' },
  'mahl-include': { label: 'Component', icon: 'component' },
  'mahl-slot': { label: 'Content area', icon: 'layout' },
  'mahl-directive': { label: 'Velocity', icon: 'logic' },
  'mahl-comment': { label: 'Note', icon: 'info' },
  'mahl-text': { label: 'Text', icon: 'tText' },
  'mahl-el': { label: 'Element', icon: 'blocks' },
};

/** A field for an element-defaults attribute (Document → Text defaults…). */
function defaultsField(binding: Binding, attr: string): Field | null {
  if (/padding$/.test(attr)) return boxField(binding, { attr });
  if (/color$/.test(attr)) return colorField(binding, { attr, title: attr });
  if (attr === 'border') return borderField(binding, { attr });
  if (attr === 'border-radius') return radiusField(binding, { attr });
  if (attr === 'font-weight') return selectField(binding, { attr, options: WEIGHTS, full: true, allowEmpty: 'Default' });
  if (attr === 'font-size' || attr === 'line-height') return numberField(binding, { attr, label: attr === 'font-size' ? 'Size' : 'LH', title: attr, min: 0, placeholder: 'Default', full: true });
  return textField(binding, { attr, placeholder: 'Default', mono: true });
}

export const typeMeta = (type: string) => TYPE_META[type] || { label: type.replace(/^(?:mj|mah)-/, ''), icon: 'blocks' as UiIconName };

const tierLabel = (tier: Tier) => tier[0].toUpperCase() + tier.slice(1);

function ensureCss() {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjf]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjf', '');
  style.textContent = INSPECTOR_CSS + TEMPLATE_PANEL_CSS + LOGIC_PANEL_CSS;
  document.head.appendChild(style);
}

interface Built {
  update(): void;
}

const TIER_NAME: Record<Tier, string> = { mobile: 'Mobile', tablet: 'Tablet', desktop: 'Desktop' };

/** Which devices show the element (pressed = shown). Hidden on Desktop also hides it in Outlook desktop. */
function visibilityField(cmp: Component): Field {
  const el = h('div', { class: `${CLS}-seg ${CLS}-full ${CLS}-vis`, role: 'group', 'aria-label': 'Show on', 'data-attr': 'visibility' });
  const btns = TIERS.map((tier) => {
    const b = h('button', { type: 'button', class: `${CLS}-seg-btn`, 'data-value': tier }, `${uiIcon(tier)}<span>${TIER_NAME[tier]}</span>`);
    b.addEventListener('click', () => {
      const hidden = hiddenTiers(cmp);
      // Hiding it everywhere would lose it: keep at least one device.
      if (!hidden.includes(tier) && hidden.length === TIERS.length - 1) return;
      setHidden(cmp, tier, !hidden.includes(tier));
      update();
    });
    el.appendChild(b);
    return b;
  });
  const update = () => {
    const hidden = hiddenTiers(cmp);
    btns.forEach((b) => {
      const tier = b.dataset.value as Tier;
      const shown = !hidden.includes(tier);
      b.setAttribute('aria-pressed', String(shown));
      b.setAttribute('aria-checked', String(shown));
      b.title = shown
        ? `Shown on ${TIER_NAME[tier]} — click to hide${tier === 'desktop' ? ' (also hides it in Outlook desktop)' : ''}`
        : `Hidden on ${TIER_NAME[tier]} — click to show`;
    });
  };
  update();
  return { el, update };
}

/** Generic sections for one component. */
function buildSections(editor: Editor, cmp: Component, body: HTMLElement, traitsEl: HTMLElement | null): Built {
  const binding: Binding = createBinding(editor, cmp);
  const type = binding.type;
  const stylable = cmp.get('stylable');
  const list: string[] = Array.isArray(stylable) ? (stylable as unknown as string[]) : [];
  // A row's columns are cells: MJML's column-only extras don't apply there.
  const inRow = type === 'mj-column' && cmp.parent()?.get('type') === 'mah-row';
  const attrs = new Set([...list, ...(inRow ? [] : EXTRA_ATTRS[type] || [])]);
  const handled = new Set<string>();
  // Attributes another section owns (row settings) are skipped everywhere.
  const has = (attr: string) => attrs.has(attr) && !handled.has(attr);
  const use = (...names: string[]) => names.forEach((n) => handled.add(n));
  const fields: Field[] = [];
  const views: SectionView[] = [];

  const section = (title: string, icon?: UiIconName) => {
    const el = h('section', { class: `${CLS}-sec` });
    el.appendChild(h('div', { class: `${CLS}-sec-head` }, `<span class="${CLS}-sec-title">${icon ? uiIcon(icon) : ''}${escapeHtml(title)}</span>`));
    const content = h('div', { class: `${CLS}-sec-body` });
    el.appendChild(content);
    return { el, content, used: false };
  };
  const row = (sec: ReturnType<typeof section>, label: string, ...items: (Field | HTMLElement)[]) => {
    const r = h('div', { class: `${CLS}-row` });
    r.appendChild(h('div', { class: `${CLS}-row-lab` }, escapeHtml(label)));
    const holder = items.length > 1 ? h('div', { class: `${CLS}-row2` }) : r;
    items.forEach((item) => {
      const node = (item as Field).el || (item as HTMLElement);
      (item as Field).update && fields.push(item as Field);
      holder.appendChild(node);
    });
    if (holder !== r) r.appendChild(holder);
    sec.content.appendChild(r);
    sec.used = true;
  };
  const sections: ReturnType<typeof section>[] = [];
  const push = (sec: ReturnType<typeof section>) => sec.used && sections.push(sec);

  // Row-managed attributes (the Row section edits them): not again in
  // Layout or Advanced. Must run before those sections are built.
  if (type === 'mah-row') use('gap', 'mobile-layout', 'vertical-align', 'layout', 'align');
  if (type === 'mj-column') use('sizing');
  // A row's column: Fill / Hug / Fixed + its width live in the Row column section.
  if (inRow) use('width');

  // --- Dot / badge -------------------------------------------------------
  if (type === 'mah-dot') {
    const sec = section('Dot', 'dot');
    row(sec, 'Label', dotLabelField(cmp));
    push(sec);
  }

  // --- Image -------------------------------------------------------------
  if (type === 'mj-image' || type === 'mj-carousel-image' || type === 'mj-social-element') {
    const sec = section(type === 'mj-social-element' ? 'Icon' : 'Image', 'tImage');
    const wrap = h('div', { class: `${CLS}-img` });
    const thumb = h('button', { type: 'button', class: `${CLS}-thumb ${CLS}-thumb-lg`, title: 'Replace image' });
    const replace = h('button', { type: 'button', class: `${CLS}-btn` }, 'Replace…');
    wrap.append(thumb, replace);
    const pick = () => openImagePicker(editor, cmp);
    thumb.addEventListener('click', pick);
    replace.addEventListener('click', pick);
    const paintThumb = () => {
      const src = String(cmp.getAttributes().src || cmp.get('src') || '');
      const size = (attr: string) => parseFloat(String(cmp.getAttributes()[attr] || '')) || undefined;
      thumb.style.backgroundImage = src ? `url("${displayImageUrl(src, editor, size('width'), size('height')).replace(/"/g, '%22')}")` : '';
    };
    paintThumb();
    fields.push({ el: wrap, update: paintThumb });
    if (type === 'mj-social-element') {
      // Network, and a direct link to the profile (default) or a share button.
      const social = socialBinding(editor, cmp, binding);
      row(sec, 'Network', selectField(social, { attr: 'network', options: [...SOCIAL_NETWORKS, { value: 'custom', label: 'Custom' }], full: true }));
      const link = segmentedField(social, {
        attr: 'share',
        full: true,
        title: 'Link type',
        segments: [
          { value: 'direct', label: 'Direct link', title: 'The icon links to the address you give (your profile page)' },
          { value: 'share', label: 'Share button', title: 'The icon shares the address on the network (MJML wraps it in the share URL)' },
        ],
      });
      row(sec, 'Link', link);
      use('name');
    }
    row(sec, 'Image', wrap);
    // The source as text: `cid:logo` (a project image by name) or a URL.
    row(sec, 'CID / URL', imageSourceField(editor, cmp, paintThumb));
    use('src');
    push(sec);
  }

  // --- Layout ------------------------------------------------------------
  {
    const sec = section('Layout', 'layout');
    if (supportsVisibility(cmp)) row(sec, 'Show on', visibilityField(cmp));
    // Text grows with its content: its rarely used height stays in Advanced.
    const sized = (attr: string) => has(attr) && !(attr === 'height' && type === 'mj-text');
    if (sized('width') || sized('height')) {
      const items: Field[] = [];
      sized('width') && items.push(numberField(binding, { attr: 'width', label: 'W', title: 'Width', min: 0 }));
      sized('height') && items.push(numberField(binding, { attr: 'height', label: 'H', title: 'Height', min: 0 }));
      row(sec, 'Size', ...items);
      use(...['width', 'height'].filter(sized));
    }
    if (has('max-width')) {
      const title =
        type === 'mj-image'
          ? 'Max width: caps a fluid (100%) width on a screen size'
          : 'Max width: wider than the email in clients that read CSS (Outlook keeps the email width)';
      row(sec, 'Max width', numberField(binding, { attr: 'max-width', label: 'W', title, min: 0, placeholder: type === 'mj-image' ? 'None' : 'Email', full: true }));
      use('max-width');
    }
    if (has('align')) {
      const isText = ['mj-text', 'mj-table'].includes(type);
      const segs = isText
        ? [
            { value: 'left', icon: 'textLeft' as UiIconName, title: 'Align left' },
            { value: 'center', icon: 'textCenter' as UiIconName, title: 'Align center' },
            { value: 'right', icon: 'textRight' as UiIconName, title: 'Align right' },
            { value: 'justify', icon: 'alignJustify' as UiIconName, title: 'Justify' },
          ]
        : [
            { value: 'left', icon: 'alignLeft' as UiIconName, title: 'Align left' },
            { value: 'center', icon: 'alignCenter' as UiIconName, title: 'Align center' },
            { value: 'right', icon: 'alignRight' as UiIconName, title: 'Align right' },
          ];
      row(sec, 'Align', segmentedField(binding, { attr: 'align', segments: segs, title: 'Alignment', fallback: isText ? 'left' : 'center' }));
      use('align');
    }
    if (has('text-align')) {
      row(
        sec,
        'Align',
        segmentedField(binding, {
          attr: 'text-align',
          title: 'Content alignment',
          fallback: 'center',
          segments: [
            { value: 'left', icon: 'textLeft', title: 'Left' },
            { value: 'center', icon: 'textCenter', title: 'Center' },
            { value: 'right', icon: 'textRight', title: 'Right' },
          ],
        }),
      );
      use('text-align');
    }
    if (has('vertical-align')) {
      row(
        sec,
        'Vertical',
        segmentedField(binding, {
          attr: 'vertical-align',
          title: 'Vertical alignment',
          fallback: 'top',
          segments: [
            { value: 'top', icon: 'vTop', title: 'Top' },
            { value: 'middle', icon: 'vMiddle', title: 'Middle' },
            { value: 'bottom', icon: 'vBottom', title: 'Bottom' },
          ],
        }),
      );
      use('vertical-align');
    }
    if (has('icon-size')) {
      row(sec, 'Icon size', numberField(binding, { attr: 'icon-size', icon: 'width', title: 'Icon size', min: 0 }));
      use('icon-size');
    }
    if (has('fluid-on-mobile')) {
      const fluid = toggleField(binding, { attr: 'fluid-on-mobile', label: 'Full width on Mobile' });
      fluid.el.title = 'Below the Tablet breakpoint the image fills its column (MJML fluid-on-mobile)';
      row(sec, '', fluid);
      use('fluid-on-mobile');
    }
    push(sec);
  }

  // --- Spacing -----------------------------------------------------------
  {
    const sec = section('Spacing', 'padH');
    if (has('padding')) {
      row(sec, 'Padding', boxField(binding, { attr: 'padding', longhands: has('padding-top') }));
      use('padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left');
    }
    if (has('inner-padding')) {
      row(sec, type === 'mj-icon-card' || type === 'mah-box' ? 'Inside' : type === 'mj-social' ? 'Between' : 'Inner', boxField(binding, { attr: 'inner-padding' }));
      use('inner-padding');
    }
    if (has('icon-padding')) {
      const field = boxField(binding, { attr: 'icon-padding' });
      field.el.title = 'Space around the icon, inside its background';
      row(sec, 'Icon', field);
      use('icon-padding');
    }
    push(sec);
  }

  // --- Typography --------------------------------------------------------
  if (['font-size', 'font-family', 'font-weight', 'line-height', 'color'].some(has) && type !== 'mj-body') {
    const sec = section('Typography', 'tText');
    const textStyle = has('font-family') ? textStylePicker(editor, cmp) : null;
    textStyle && row(sec, 'Text style', textStyle);
    if (has('font-family')) {
      const fonts = fontOptions(editor);
      (editor.getWrapper()?.findType('mj-font') || []).forEach((font: Component) => {
        const name = font.getAttributes().name;
        name && fonts.unshift({ value: `${name}, Arial, sans-serif`, label: name });
      });
      row(sec, 'Font', selectField(binding, { attr: 'font-family', options: fonts, full: true, allowEmpty: 'Default' }));
    }
    const pair: Field[] = [];
    has('font-weight') && pair.push(selectField(binding, { attr: 'font-weight', options: WEIGHTS, allowEmpty: 'Weight' }));
    has('font-size') && pair.push(numberField(binding, { attr: 'font-size', icon: 'fontSize', title: 'Font size', min: 1 }));
    pair.length && row(sec, 'Style', ...pair);
    const pair2: Field[] = [];
    has('line-height') && pair2.push(numberField(binding, { attr: 'line-height', icon: 'lineHeight', title: 'Line height', min: 0, placeholder: 'Auto' }));
    has('letter-spacing') && pair2.push(numberField(binding, { attr: 'letter-spacing', icon: 'letterSpacing', title: 'Letter spacing', step: 0.5, placeholder: '0' }));
    pair2.length && row(sec, 'Spacing', ...pair2);
    has('color') && row(sec, 'Color', colorField(binding, { attr: 'color', title: 'Text color' }));
    const decos: Field[] = [];
    has('font-style') &&
      decos.push(segmentedField(binding, { attr: 'font-style', toggle: true, title: 'Italic', segments: [{ value: 'italic', icon: 'italic', title: 'Italic' }] }));
    has('text-decoration') &&
      decos.push(
        segmentedField(binding, {
          attr: 'text-decoration',
          toggle: true,
          title: 'Decoration',
          segments: [
            { value: 'underline', icon: 'underline', title: 'Underline' },
            { value: 'line-through', icon: 'strike', title: 'Strikethrough' },
          ],
        }),
      );
    has('text-transform') &&
      decos.push(segmentedField(binding, { attr: 'text-transform', toggle: true, title: 'Uppercase', segments: [{ value: 'uppercase', icon: 'caseUpper', title: 'Uppercase' }] }));
    if (decos.length) {
      const holder = h('div', { class: `${CLS}-decos` });
      decos.forEach((d) => (holder.appendChild(d.el), fields.push(d)));
      row(sec, 'Decoration', holder);
    }
    use('font-family', 'font-weight', 'font-size', 'line-height', 'letter-spacing', 'color', 'font-style', 'text-decoration', 'text-transform');
    push(sec);
  }

  // --- Fill --------------------------------------------------------------
  {
    const sec = section('Fill', 'style');
    has('background-color') &&
      row(
        sec,
        type === 'mj-button' ? 'Button' : type === 'mj-social-element' ? 'Icon fill' : 'Background',
        // A social icon without a fill shows the network's color: "none" is transparent.
        colorField(binding, { attr: 'background-color', title: 'Background color', ...(type === 'mj-social-element' ? { clearTo: 'transparent' } : {}) }),
      );
    has('container-background-color') && row(sec, 'Behind', colorField(binding, { attr: 'container-background-color', title: 'Container background' }));
    has('inner-background-color') && row(sec, 'Inner', colorField(binding, { attr: 'inner-background-color', title: 'Inner background: fills inside the padding' }));
    if (has('background-url')) {
      const bgSrc = imageSourceField(editor, cmp, undefined, 'background-url');
      const pick = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: 'Choose a background image from the project', 'aria-label': 'Choose background image' }, uiIcon('upload'));
      pick.addEventListener('click', () => pickImageInto(editor, cmp, 'background-url', () => bgSrc.update()));
      const bgRow = h('div', { class: `${CLS}-img` });
      bgRow.append(bgSrc.el, pick);
      row(sec, 'Image', { el: bgRow, update: bgSrc.update });
      has('background-position') &&
        row(
          sec,
          'Position',
          selectField(binding, {
            attr: 'background-position',
            full: true,
            allowEmpty: 'Top center',
            options: ['top', 'center', 'bottom'].flatMap((y) =>
              ['left', 'center', 'right'].map((x) => ({ value: `${y} ${x}`, label: `${y[0].toUpperCase()}${y.slice(1)} ${x}` })),
            ),
          }),
        );
      has('background-size') &&
        row(
          sec,
          'Size',
          selectField(binding, {
            attr: 'background-size',
            full: true,
            allowEmpty: 'Auto',
            options: [
              { value: 'cover', label: 'Cover' },
              { value: 'contain', label: 'Contain' },
            ],
          }),
        );
      has('background-repeat') &&
        row(
          sec,
          'Repeat',
          selectField(binding, {
            attr: 'background-repeat',
            full: true,
            options: [
              { value: 'repeat', label: 'Repeat' },
              { value: 'no-repeat', label: 'No repeat' },
            ],
          }),
        );
    }
    use('background-color', 'container-background-color', 'inner-background-color', 'background-url', 'background-size', 'background-repeat', 'background-position');
    push(sec);
  }

  // --- Border ------------------------------------------------------------
  {
    const sec = section(type === 'mj-divider' ? 'Line' : 'Border', 'sides');
    if (type === 'mj-divider') {
      row(
        sec,
        'Line',
        numberField(binding, { attr: 'border-width', label: 'W', title: 'Line width', min: 0 }),
        selectField(binding, {
          attr: 'border-style',
          options: ['solid', 'dashed', 'dotted'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })),
        }),
      );
      row(sec, 'Color', colorField(binding, { attr: 'border-color', title: 'Line color' }));
      use('border-width', 'border-style', 'border-color');
    } else {
      if (has('border') && has('border-top')) row(sec, 'Stroke', sidedBorderField(binding, { attr: 'border' }));
      else if (has('border')) row(sec, 'Stroke', borderField(binding, { attr: 'border' }));
      if (has('border-radius')) row(sec, 'Radius', radiusField(binding, { attr: 'border-radius' }));
      if (type === 'mj-button') {
        const vml = toggleField(binding, { attr: 'vml', label: 'Outlook shape' });
        vml.el.title = 'Draw the button as a shape in Outlook desktop: rounded corners, exact size, all of it clickable';
        row(sec, '', vml);
        // A VML button without a link is a shape nobody can click in Outlook.
        const vmlNote = h('div', { class: `${CLS}-src-note`, title: 'Outlook desktop shows the shape, but only a link makes it clickable. Set the link in Settings.' });
        vmlNote.innerHTML = `${uiIcon('alert')}<span>Add a link URL so the Outlook button is clickable</span>`;
        const paintVmlNote = () => {
          const a = cmp.getAttributes();
          const on = a.vml === true || a.vml === 'true';
          on && !String(a.href || '').trim() ? vmlNote.setAttribute('data-level', 'warn') : vmlNote.removeAttribute('data-level');
        };
        paintVmlNote();
        row(sec, '', { el: vmlNote, update: paintVmlNote });
        use('vml');
      }
      if (has('inner-border')) row(sec, 'Inner', borderField(binding, { attr: 'inner-border' }));
      if (has('inner-border-radius')) row(sec, 'Inner radius', radiusField(binding, { attr: 'inner-border-radius', title: 'Inner corner radius' }));
      use('border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'border-width', 'border-style', 'border-color', 'inner-border', 'inner-border-radius');
    }
    push(sec);
  }

  // --- Component settings (traits) ----------------------------------------
  // Core's default Id / Title traits mean nothing in an email (MJML has no
  // title on text or sections); images keep Title, which MJML supports.
  try {
    const noise = ['mj-image', 'mj-carousel-image'].includes(type) ? ['id'] : ['id', 'title'];
    const present = noise.filter((name) => (cmp as any).getTrait?.(name));
    present.length && (cmp as any).removeTrait?.(present);
  } catch {
    // traits API unavailable
  }
  const traitCount = ((cmp as any).getTraits?.() || cmp.get('traits')?.models || []).length;
  if (traitsEl && traitCount) {
    const sec = section('Settings', 'settings');
    sec.content.appendChild(traitsEl);
    sec.used = true;
    push(sec);
  }

  // --- Advanced: css-class + everything else ------------------------------
  {
    const sec = section('Advanced', 'code');
    sec.el.classList.add(`${CLS}-sec-collapsible`);
    const rest = list.filter((a) => !handled.has(a) && !SKIP.has(a) && !/^padding-/.test(a));
    rest.forEach((attr) => row(sec, attr, textField(binding, { attr, placeholder: '—', mono: true })));
    if (!['mjml', 'mj-head', 'mj-body'].includes(type)) row(sec, 'Class', textField(binding, { attr: 'css-class', placeholder: 'class names', mono: true }));
    // Collapsed by default: click the title to open.
    const headEl = sec.el.firstElementChild as HTMLElement;
    headEl.setAttribute('role', 'button');
    headEl.tabIndex = 0;
    headEl.appendChild(h('span', { class: `${CLS}-chev ${CLS}-sec-chev` }, uiIcon('chevron')));
    const toggle = () => sec.el.toggleAttribute?.('data-open', !sec.el.hasAttribute('data-open'));
    headEl.addEventListener('click', toggle);
    headEl.addEventListener('keydown', (ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), toggle()));
    push(sec);
  }


  // A card's or row's own settings come first (its parts show just their own).
  const card = cardSection(editor, cmp);
  if (card) {
    views.push(card);
    body.appendChild(card.el);
  }
  const rowSec = rowSection(editor, cmp);
  if (rowSec) {
    views.push(rowSec);
    body.appendChild(rowSec.el);
  }
  sections.forEach((sec) => body.appendChild(sec.el));

  return {
    update() {
      fields.forEach((f) => f.update());
      views.forEach((v) => v.update());
    },
  };
}

export interface DesignPanel {
  el: HTMLElement;
  render(): void;
  update(): void;
  destroy(): void;
}

/** Mount the Design panel into `host`. */
export function createDesignPanel(editor: Editor, host: HTMLElement): DesignPanel {
  ensureCss();
  if (typeof document !== 'undefined' && !document.head.querySelector('style[data-mah-panel]')) {
    const style = document.createElement('style');
    style.setAttribute('data-mah-panel', '');
    style.textContent = MAH_PANEL_CSS;
    document.head.appendChild(style);
  }
  const ctrl = getResponsive(editor);
  const el = h('div', { class: `${CLS}-panel` });
  host.appendChild(el);

  // Core trait view, rendered once and moved into the Settings section.
  let traitsEl: HTMLElement | null = null;
  try {
    traitsEl = (editor.TraitManager as any).render?.() || null;
    traitsEl?.classList.add(`${CLS}-traits`);
  } catch {
    traitsEl = null;
  }

  let built: Built | null = null;
  let raf = 0;

  const header = (cmp: Component) => {
    const type = String(cmp.get('type'));
    const meta = typeMeta(type);
    const head = h('div', { class: `${CLS}-head` });
    const title = h('div', { class: `${CLS}-head-title` });
    title.innerHTML = `<span class="${CLS}-head-ico">${uiIcon(meta.icon)}</span><span class="${CLS}-head-name">${escapeHtml(cmp.getName())}</span>`;
    const actions = h('div', { class: `${CLS}-head-actions` });
    const parent = cmp.parent();
    const act = (icon: UiIconName, label: string, fn: () => void, disabled = false) => {
      const btn = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: label, 'aria-label': label }, uiIcon(icon));
      btn.disabled = disabled;
      btn.addEventListener('click', fn);
      actions.appendChild(btn);
    };
    const parentSelectable = parent && !['wrapper', 'mjml'].includes(String(parent.get('type'))) && parent.get('selectable') !== false;
    act('arrowUp', 'Select parent (Esc)', () => parent && editor.select(parent), !parentSelectable);
    act('copy', 'Duplicate (⌘D)', () => editor.runCommand('tlb-clone'), cmp.get('copyable') === false);
    act('trash', 'Delete (⌫)', () => editor.runCommand('core:component-delete'), cmp.get('removable') === false);
    libraryHeaderActions(editor, cmp, act);
    templateHeaderActions(editor, cmp, act);
    head.append(title, actions);
    // Subtitle: the type when the layer was renamed, otherwise where it lives
    // ("Inside Icon card", the parent's name selects it).
    // .mah layers are named after their tag (`mah-row`): that already says the type.
    const named = cmp.getName() !== meta.label && !String(type).startsWith('mahl-');
    if (named) {
      head.appendChild(h('div', { class: `${CLS}-head-type` }, escapeHtml(meta.label)));
    } else if (parent && !['wrapper', 'mjml'].includes(String(parent.get('type')))) {
      const sub = h('div', { class: `${CLS}-head-type` }, 'Inside ');
      if (parentSelectable) {
        const link = h('button', { type: 'button', class: `${CLS}-link ${CLS}-head-parent`, title: 'Select parent (Esc)' }, escapeHtml(parent.getName()));
        link.addEventListener('click', () => editor.select(parent));
        sub.appendChild(link);
      } else sub.append(parent.getName());
      head.appendChild(sub);
    }
    return head;
  };

  /**
   * Which tier the edits go to. The top bar's device switch is the one
   * control; this only says what it means, and warns that overrides are
   * media queries that Outlook desktop (and other clients without <style>
   * support) never apply.
   */
  const tierStrip = (cmp?: Component) => {
    const tier = ctrl.getTier();
    const bp = ctrl.getBreakpoints();
    const strip = h('div', { class: `${CLS}-tierbar`, 'data-tier': tier });
    const override = ctrl.isOverrideTier(tier);
    const responsive = !cmp || supportsResponsive(String(cmp.get('type')));
    const head = (label: string, meta: string, tip: string) =>
      h('div', { class: `${CLS}-tierbar-head`, title: tip }, `${uiIcon(tier as UiIconName)}<span>${label}</span>${meta ? `<span class="${CLS}-tierbar-meta">${meta}</span>` : ''}`);
    if (!override) {
      strip.appendChild(head('Base styles', '', 'Every device and every email client starts from these, Outlook included.'));
      return strip;
    }
    if (cmp && !responsive) {
      strip.appendChild(head('Same on every device', '', `${cmp.getName()} has no ${tierLabel(tier)} overrides; edits change the base styles.`));
      return strip;
    }
    const range = tierRange(tier, bp, ctrl.getMode());
    strip.appendChild(
      head(
        `${tierLabel(tier)} overrides`,
        range,
        `Apply ${range} wide. ${tierLabel(ctrl.baseTier())} and email clients without media queries use the base styles.`,
      ),
    );
    const row = h('div', { class: `${CLS}-tierbar-row` });
    row.appendChild(
      h(
        'span',
        { class: `${CLS}-tierbar-warn`, title: 'Outlook desktop ignores media queries and keeps the base styles. Check the email still works without these.' },
        `${uiIcon('alert')}<span>Not in Outlook desktop</span>`,
      ),
    );
    const base = h('button', { type: 'button', class: `${CLS}-link`, title: 'Switch to base styles' }, 'Edit base');
    base.addEventListener('click', () => ctrl.setTier(ctrl.baseTier()));
    row.appendChild(base);
    const overrides = cmp ? getOverrides(cmp) : {};
    if (cmp && overrides[tier]) {
      const clear = h('button', { type: 'button', class: `${CLS}-link`, title: `Clear this element’s ${tierLabel(tier)} overrides` }, 'Clear');
      clear.addEventListener('click', () => ctrl.setTierStyle(cmp, tier, {}));
      row.appendChild(clear);
    }
    strip.appendChild(row);
    return strip;
  };

  const emptyState = () => {
    const box = h('div', { class: `${CLS}-empty` });
    // A client previewed on the canvas: what it changed comes first.
    const client = clientPreviewSection(editor);
    client && box.appendChild(client);
    const bodyCmp = editor.getWrapper()?.findType('mj-body')[0] as Component | undefined;
    if (bodyCmp) {
      const binding = createBinding(editor, bodyCmp);
      const sec = h('section', { class: `${CLS}-sec` });
      sec.innerHTML = `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title">${uiIcon('tBody')}Email body</span></div>`;
      const content = h('div', { class: `${CLS}-sec-body` });
      const widthField = numberField(binding, { attr: 'width', label: 'W', title: 'Email width', min: 240, placeholder: '600' });
      const bg = colorField(binding, { attr: 'background-color', title: 'Page background' });
      const r1 = h('div', { class: `${CLS}-row` });
      r1.append(h('div', { class: `${CLS}-row-lab` }, 'Width'), widthField.el);
      const r2 = h('div', { class: `${CLS}-row` });
      r2.append(h('div', { class: `${CLS}-row-lab` }, 'Background'), bg.el);
      // The side gutter around the email (per tier: 32px Desktop → 8px Mobile).
      const pad = boxField(binding, { attr: 'padding' });
      pad.el.title = 'Space around the email inside the inbox; set it per device';
      const r3 = h('div', { class: `${CLS}-row` });
      r3.append(h('div', { class: `${CLS}-row-lab` }, 'Padding'), pad.el);
      content.append(r1, r2, r3);
      sec.appendChild(content);
      const inbox = emailSettingsSection(editor, fontOptions(editor));
      const doc = documentSettingsSection(editor, defaultsField);
      box.append(inbox.el, sec, doc.el);
      built = { update: () => (widthField.update(), bg.update(), pad.update(), inbox.update(), doc.update()) };
    }
    const compat = compatSection(editor, undefined, schedule);
    compat && box.appendChild(compat);
    box.appendChild(deliverySection(editor));
    const textStyles = textStylesSection(editor);
    textStyles && box.appendChild(textStyles);
    const presets = managePresetsSection(editor);
    presets && box.appendChild(presets);
    return box;
  };

  const render = () => {
    raf = 0;
    if (destroyed) return;
    const cmp = editor.getSelected() as Component | undefined;
    const scroll = el.querySelector(`.${CLS}-scroll`)?.scrollTop || 0;
    const openAdvanced = !!el.querySelector(`.${CLS}-sec-collapsible[data-open]`);
    el.innerHTML = '';
    built = null;
    traitsEl?.remove();
    // .mah: its own sections, plus @media tier strip for stylable elements.
    if (isMahActive(editor)) {
      if (!cmp) el.appendChild(h('div', { class: `${CLS}-head` }, `<div class="${CLS}-head-title"><span class="${CLS}-head-ico">${uiIcon('tBody')}</span><span class="${CLS}-head-name">Email</span></div><div class="${CLS}-head-type">Nothing selected</div>`));
      else el.appendChild(header(cmp));
      const mahType = cmp ? String(cmp.get('type') || '') : '';
      const hasStyle = cmp && ![MAH_T.directive, MAH_T.comment, MAH_T.include, 'mahl-slot'].includes(mahType);
      if (hasStyle) {
        const tier = ctrl.getTier();
        const bp = ctrl.getBreakpoints();
        const strip = h('div', { class: `${CLS}-tierbar`, 'data-tier': tier });
        const head = (label: string, meta: string, tip: string) =>
          h('div', { class: `${CLS}-tierbar-head`, title: tip }, `${uiIcon(tier as UiIconName)}<span>${label}</span>${meta ? `<span class="${CLS}-tierbar-meta">${meta}</span>` : ''}`);
        if (!isMahOverrideTier(tier)) {
          strip.appendChild(head('Base styles', '', 'Desktop styles are written inline (Outlook shows these).'));
        } else {
          const maxW = tierMaxWidth(tier, bp);
          const cls = targetClassOf(editor, cmp, false);
          const meta = cls ? `≤ ${maxW}px · .${cls}` : `≤ ${maxW}px`;
          strip.appendChild(
            head(
              `${tierLabel(tier)} @media`,
              meta,
              `Writes @media (max-width: ${maxW}px) rules into this email’s <style> block.`,
            ),
          );
          const row = h('div', { class: `${CLS}-tierbar-row` });
          row.appendChild(
            h(
              'span',
              { class: `${CLS}-tierbar-warn`, title: 'Outlook desktop ignores @media rules and keeps the Desktop base styles.' },
              `${uiIcon('alert')}<span>Not in Outlook desktop</span>`,
            ),
          );
          const base = h('button', { type: 'button', class: `${CLS}-link`, title: 'Switch to Desktop base styles' }, 'Edit base');
          base.addEventListener('click', () => ctrl.setTier('desktop'));
          row.appendChild(base);
          const overrides = getMahOverrides(editor, cmp);
          if (overrides[tier] && Object.keys(overrides[tier]!).length) {
            const clear = h('button', { type: 'button', class: `${CLS}-link`, title: `Clear this element’s ${tierLabel(tier)} @media rules` }, 'Clear');
            clear.addEventListener('click', () => clearMahTierOverrides(editor, cmp, tier));
            row.appendChild(clear);
          }
          strip.appendChild(row);
        }
        el.appendChild(strip);
      }
      const scroller = h('div', { class: `${CLS}-scroll` });
      const client = cmp ? null : clientPreviewSection(editor);
      client && scroller.appendChild(client);
      const mah = cmp ? mahSections(editor, cmp) : mahEmailSections(editor);
      scroller.appendChild(mah.el);
      const dark = cmp ? null : darkModeSection(editor);
      dark && scroller.appendChild(dark.el);
      if (!cmp) scroller.appendChild(deliverySection(editor));
      el.appendChild(scroller);
      built = { update: () => (mah.update(), dark?.update()) } as any;
      if (lastCmp === cmp) scroller.scrollTop = scroll;
      lastCmp = cmp;
      return;
    }
    if (!cmp) {
      el.appendChild(h('div', { class: `${CLS}-head` }, `<div class="${CLS}-head-title"><span class="${CLS}-head-ico">${uiIcon('tBody')}</span><span class="${CLS}-head-name">Email</span></div><div class="${CLS}-head-type">Nothing selected</div>`));
      el.appendChild(tierStrip());
      const scroller = h('div', { class: `${CLS}-scroll` });
      scroller.appendChild(emptyState());
      el.appendChild(scroller);
      return;
    }
    el.appendChild(header(cmp));
    if (isLogic(cmp)) {
      // A template block: its condition or loop, and its branches.
      const scroller = h('div', { class: `${CLS}-scroll` });
      const sec = logicSection(editor, cmp, { addBranch: (c, kind) => addBranch(editor, c, kind), unwrap: (c) => unwrapBlock(editor, c) });
      sec && scroller.appendChild(sec.el);
      el.appendChild(scroller);
      if (sec && takeFocus(editor, cmp)) {
        setTimeout(() => {
          const field = sec.el.querySelector('input:not([hidden]), textarea') as HTMLInputElement | HTMLTextAreaElement | null;
          field?.focus();
          field?.select?.();
        });
      }
      built = sec ? ({ update: () => sec.update() } as any) : built;
      lastCmp = cmp;
      return;
    }
    if (isMarker(cmp)) {
      // Template code: just its code and block, no styles.
      const scroller = h('div', { class: `${CLS}-scroll` });
      const sec = templateSection(editor, cmp);
      sec && scroller.appendChild(sec);
      el.appendChild(scroller);
      lastCmp = cmp;
      return;
    }
    el.appendChild(tierStrip(cmp));
    const scroller = h('div', { class: `${CLS}-scroll` });
    el.appendChild(scroller);
    built = buildSections(editor, cmp, scroller, traitsEl);
    // A preset in use matters first; the "save as preset" offer can wait at the end.
    const preset = presetSection(editor, cmp) || instanceSection(editor, cmp);
    if (preset) {
      if (preset.hasAttribute('data-applied') || !preset.classList.contains(`${CLS}-sec-preset`)) scroller.prepend(preset);
      else {
        const tail = Array.from(scroller.children).find((sec) => /^(Settings|Advanced)$/.test(sec.querySelector(`.${CLS}-sec-title`)?.textContent?.trim() || ''));
        scroller.insertBefore(preset, tail || null);
      }
    }
    // Features here that break in some inboxes: first, only when there are any.
    const compat = compatSection(editor, cmp, schedule);
    compat && scroller.prepend(compat);
    if (openAdvanced) scroller.querySelector(`.${CLS}-sec-collapsible`)?.setAttribute('data-open', '');
    // Same component re-rendered (tier switch…): keep the scroll position.
    if (lastCmp === cmp) scroller.scrollTop = scroll;
    lastCmp = cmp;
  };
  let lastCmp: Component | undefined;

  let destroyed = false;
  const schedule = () => {
    if (raf || destroyed) return;
    raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(render) : (setTimeout(render) as unknown as number);
  };

  let upRaf = 0;
  const update = () => {
    if (upRaf || destroyed) return;
    const run = () => {
      upRaf = 0;
      if (destroyed) return;
      built?.update();
      // Header name and override dots can change too.
      const cmp = editor.getSelected();
      const name = el.querySelector(`.${CLS}-head-name`);
      if (cmp && name && name.textContent !== cmp.getName()) name.textContent = cmp.getName();
      // "Clear overrides" appears/disappears with this tier's overrides.
      if (cmp && ctrl.isOverrideTier(ctrl.getTier())) {
        const has = !!getOverrides(cmp)[ctrl.getTier()];
        const shown = Array.from(el.querySelectorAll(`.${CLS}-tierbar .${CLS}-link`)).some((b) => /^Clear/.test(b.textContent || ''));
        has !== shown && schedule();
      }
    };
    upRaf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : (setTimeout(run) as unknown as number);
  };

  const onUpdate = (cmp: Component) => {
    const sel = editor.getSelected();
    if (!sel) return update();
    // The selection, its card, or anything inside that card.
    const card = closestCard(sel);
    if (cmp === sel || (card && (cmp === card || closestCard(cmp) === card))) update();
  };

  editor.on('component:toggled', schedule);
  editor.on(evMahState, schedule);
  editor.on('component:update:mahAttrs', (cmp: Component) => cmp === editor.getSelected() && update());
  const offCompat = onCompatSettings(schedule);
  editor.on(`device:select ${evResponsiveUpdate} ${evClientPreview}`, schedule);
  editor.on('component:update', onUpdate);
  editor.on('component:styleUpdate undo redo', update);
  editor.on('component:add component:remove', () => {
    const sel = editor.getSelected();
    sel && closestCard(sel) ? schedule() : update();
  });
  // Presets: applying one, or the library changing, redraws the panel.
  editor.on('component:update:attributes', (cmp: Component) => {
    if (cmp !== editor.getSelected()) return;
    const prev = (cmp.previous('attributes') || {}) as Record<string, string>;
    if (prev['mj-class'] !== cmp.getAttributes()['mj-class']) schedule();
  });
  const offLibrary = onLibraryContext(schedule, editor);
  addLibraryKeymaps(editor);
  onMarkerEdit(editor, schedule);
  render();

  return {
    el,
    render: schedule,
    update,
    destroy() {
      destroyed = true;
      offLibrary();
      editor.off('component:toggled', schedule);
      offCompat();
      el.remove();
    },
  };
}
