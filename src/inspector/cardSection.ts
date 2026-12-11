/**
 * "Icon card" section of the Design panel, shown when the card itself is
 * selected: layout, the icon (image, size on the previewed device, shape),
 * gap and alignment, stacking on phones. The card's parts (icon, texts…)
 * show their own settings when selected.
 */
import type { Component, Editor } from 'grapesjs';
import { addCardIcon, cardPositionAt, getCardIcon, getCardSettings, setCardAttrs, type as typeCard } from '../components/IconCard';
import { DEFAULT_ICON_WIDTH, isStackedPosition } from '../components/iconCardMjml';
import { getResponsive } from '../responsive';
import { uiIcon } from '../icons';
import { displayImageUrl } from '../templating/templateImages';
import { createBinding } from './binding';
import { CLS, Field, colorField, escapeHtml, h, numberField, segmentedField, toggleField } from './fields';
import { dotLabel, setDotLabel } from '../components/Dot';

export function openImagePicker(editor: Editor, image: Component) {
  editor.runCommand('core:open-assets', {
    target: image,
    types: ['image'],
    accept: 'image/*',
    select(asset: any, complete: boolean) {
      const src = asset?.getSrc?.() ?? asset?.get?.('src') ?? asset;
      if (src) {
        image.set('src', src);
        image.addAttributes({ src });
      }
      complete && editor.Modal.close();
    },
  });
}

export interface SectionView {
  el: HTMLElement;
  update(): void;
}

/** A card attribute shown as is (card settings are the same on every device). */
const plain = (value: string) => ({ value, inherited: false, overridden: false, baseOnly: false });

/** A dot's badge text as a field (empty: a plain dot). */
export function dotLabelField(dot: Component): Field {
  const el = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full`, 'data-attr': 'dot-label' });
  const input = h('input', { type: 'text', placeholder: 'None (plain dot)', 'aria-label': 'Badge text', title: 'Text in the dot: a number or a short label turns it into a badge' });
  el.append(input);
  const update = () => {
    if (typeof document === 'undefined' || document.activeElement !== input) input.value = dotLabel(dot);
  };
  input.addEventListener('change', () => setDotLabel(dot, input.value));
  input.addEventListener('keydown', (ev) => ev.key === 'Enter' && input.blur());
  update();
  return { el, update };
}

export function cardSection(editor: Editor, card: Component): SectionView | null {
  if (card.get('type') !== typeCard) return null;
  const binding = createBinding(editor, card);
  const fields: Field[] = [];
  const el = h('section', { class: `${CLS}-sec ${CLS}-sec-card` });
  el.appendChild(h('div', { class: `${CLS}-sec-head` }, `<span class="${CLS}-sec-title">${uiIcon('card')}Icon card</span>`));
  const body = h('div', { class: `${CLS}-sec-body` });
  el.appendChild(body);

  const row = (label: string, ...items: (Field | HTMLElement)[]) => {
    const r = h('div', { class: `${CLS}-row` });
    r.appendChild(h('div', { class: `${CLS}-row-lab` }, escapeHtml(label)));
    const holder = items.length > 1 ? h('div', { class: `${CLS}-row2` }) : r;
    items.forEach((item) => {
      if (item instanceof HTMLElement) return holder.appendChild(item);
      fields.push(item);
      holder.appendChild(item.el);
    });
    if (holder !== r) r.appendChild(holder);
    body.appendChild(r);
    return r;
  };

  row(
    'Layout',
    segmentedField(binding, {
      attr: 'icon-position',
      title: 'Icon position',
      full: true,
      fallback: 'left',
      segments: [
        { value: 'left', icon: 'iconLeft', title: 'Icon left' },
        { value: 'top', icon: 'iconTop', title: 'Icon on top' },
        { value: 'bottom', icon: 'iconBottom', title: 'Icon below' },
        { value: 'right', icon: 'iconRight', title: 'Icon right' },
      ],
    }),
  );

  // The icon: its image, size (on the previewed device, like every size
  // field) and shape. Without one: a button that adds it.
  const icon = getCardIcon(card);
  if (icon && icon.get('type') === 'mah-dot') {
    // A dot as the icon (legend key): its color and size.
    const iconBinding = createBinding(editor, icon);
    const dotRow = h('div', { class: `${CLS}-img` });
    const color = colorField(iconBinding, { attr: 'background-color', title: 'Dot color' });
    const selectDot = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: 'Select the dot (label, text style)', 'aria-label': 'Select the dot' }, uiIcon('target'));
    selectDot.addEventListener('click', () => editor.select(icon));
    dotRow.append(color.el, selectDot);
    row('Dot', { el: dotRow, update: color.update });
    row('Size', numberField(iconBinding, { attr: 'width', icon: 'width', title: 'Dot size', min: 4, placeholder: '18' }));
    row('Label', dotLabelField(icon));
  } else if (icon) {
    const iconBinding = createBinding(editor, icon);
    const wrap = h('div', { class: `${CLS}-img` });
    const thumb = h('button', { type: 'button', class: `${CLS}-thumb`, title: 'Replace image' });
    const replace = h('button', { type: 'button', class: `${CLS}-btn` }, 'Replace…');
    const select = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: 'Select the icon (alt text, link)', 'aria-label': 'Select the icon' }, uiIcon('target'));
    const pick = () => openImagePicker(editor, icon);
    thumb.addEventListener('click', pick);
    replace.addEventListener('click', pick);
    select.addEventListener('click', () => editor.select(icon));
    wrap.append(thumb, replace, select);
    const paintThumb = () => {
      const src = String(icon.getAttributes().src || icon.get('src') || '');
      const size = parseFloat(String(icon.getAttributes().width || '')) || undefined;
      thumb.style.backgroundImage = src ? `url("${displayImageUrl(src, editor, size, size).replace(/"/g, '%22')}")` : '';
      thumb.style.borderRadius = String(icon.getAttributes()['border-radius'] || '4px');
    };
    row('Icon', { el: wrap, update: paintThumb });
    row('Size', numberField(iconBinding, { attr: 'width', icon: 'width', title: 'Icon size', min: 8, placeholder: String(DEFAULT_ICON_WIDTH) }));
    row(
      'Shape',
      segmentedField(iconBinding, {
        attr: 'border-radius',
        title: 'Icon shape',
        full: true,
        segments: [
          { value: '0px', label: 'Square', title: 'Square' },
          { value: '8px', label: 'Rounded', title: 'Rounded corners' },
          { value: '50%', label: 'Circle', title: 'Circle' },
        ],
        read: () => {
          const v = iconBinding.get('border-radius');
          return { ...v, value: !v.value || v.value === '0' ? '0px' : v.value };
        },
        write: (value) => iconBinding.set({ 'border-radius': value === '0px' ? '' : value }),
      }),
    );
  } else {
    const add = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-icon`, title: 'Add an icon image, then pick it' }, `${uiIcon('plus')}<span>Add icon</span>`);
    add.addEventListener('click', () => {
      const image = addCardIcon(card);
      image && openImagePicker(editor, image);
    });
    row('Icon', add);
  }

  const gap = numberField(binding, {
    attr: 'gap',
    icon: 'gap',
    title: 'Gap between icon and content',
    min: 0,
    // On a device override the binding keeps the gap per device.
    ...(binding.isOverrideTier()
      ? {}
      : {
          read: () => plain(`${getCardSettings(card).gap}px`),
          write: (value: string, opts?: { transient?: boolean }) => card.addAttributes({ gap: value || '0px' }, opts?.transient ? { avoidStore: true } : {}),
          commit: (value: string, before?: string) => {
            card.addAttributes({ gap: before || '0px' }, { avoidStore: true });
            card.addAttributes({ gap: value || '0px' });
          },
        }),
  });
  const valign = segmentedField(binding, {
    attr: 'vertical-align',
    title: 'Align icon and content',
    fallback: 'middle',
    segments: [
      { value: 'top', icon: 'vTop', title: 'Align top' },
      { value: 'middle', icon: 'vMiddle', title: 'Align middle' },
      { value: 'bottom', icon: 'vBottom', title: 'Align bottom' },
    ],
    read: () => plain(getCardSettings(card).valign),
    write: (value) => setCardAttrs(card, { 'vertical-align': value }),
  });
  const spacingRow = row('Gap', gap, valign);

  const stack = toggleField(binding, {
    attr: 'stack-on-mobile',
    label: 'Stack on mobile',
    read: () => getCardSettings(card).stack,
    write: (on) => setCardAttrs(card, { 'stack-on-mobile': on }),
  });
  stack.el.title = `Icon above the content on screens under ${getResponsive(editor).getBreakpoints().tablet}px`;
  const stackRow = row('', stack);

  function update() {
    const stacked = isStackedPosition(cardPositionAt(editor, card));
    fields.forEach((f) => f.update());
    // Icon above / below: no side-by-side alignment or stacking.
    valign.el.hidden = stacked;
    spacingRow.querySelector(`.${CLS}-row2`)?.toggleAttribute?.('data-top', stacked);
    stackRow.hidden = stacked || !getCardIcon(card);
  }

  update();
  return { el, update };
}
