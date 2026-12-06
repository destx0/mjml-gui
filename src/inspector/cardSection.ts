/**
 * "Icon card" section of the Design panel. Shown whenever the selection is
 * the card or anything inside it, so the card is configured from one place:
 * icon position, icon size per device (slider + Mobile/Tablet/Desktop
 * values), gap, alignment, icon shape and image, stack on mobile.
 */
import type { Component, Editor } from 'grapesjs';
import {
  closestCard,
  commitImageWidth,
  getCardIcon,
  getCardSettings,
  ownImageWidth,
  readIconSizes,
  effectiveIconSize,
  setCardAttrs,
  setImageWidth,
} from '../components/IconCard';
import { TIERS, Tier, getResponsive } from '../responsive';
import { uiIcon } from '../icons';
import { Binding, createBinding } from './binding';
import { CLS, Field, escapeHtml, h, numberField, segmentedField, toggleField } from './fields';

const SIZE_MIN = 12;
const SIZE_MAX = 240;

const tierIcon = { mobile: 'mobile', tablet: 'tablet', desktop: 'desktop' } as const;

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

export function cardSection(editor: Editor, selected: Component): SectionView | null {
  const card = closestCard(selected);
  if (!card) return null;
  const binding: Binding = createBinding(editor, card);
  const ctrl = getResponsive(editor);
  const tier = ctrl.getTier();
  const fields: Field[] = [];
  const el = h('section', { class: `${CLS}-sec ${CLS}-sec-card` });

  // Header: title + "select card" when a part is selected.
  const head = h('div', { class: `${CLS}-sec-head` }, `<span class="${CLS}-sec-title">${uiIcon('card')}Icon card</span>`);
  if (selected !== card) {
    const goCard = h('button', { type: 'button', class: `${CLS}-link`, title: 'Select the whole card' }, 'Select card');
    goCard.addEventListener('click', () => editor.select(card));
    head.appendChild(goCard);
  }
  el.appendChild(head);
  const body = h('div', { class: `${CLS}-sec-body` });
  el.appendChild(body);

  const label = (text: string) => h('div', { class: `${CLS}-row-lab` }, escapeHtml(text));
  const row = (...nodes: HTMLElement[]) => {
    const r = h('div', { class: `${CLS}-row` });
    r.append(...nodes);
    body.appendChild(r);
    return r;
  };
  const add = (field: Field) => (fields.push(field), field.el);

  // Position
  const position = segmentedField(binding, {
    attr: 'icon-position',
    title: 'Icon position',
    full: true,
    fallback: 'left',
    segments: [
      { value: 'left', icon: 'iconLeft', title: 'Icon left' },
      { value: 'top', icon: 'iconTop', title: 'Icon on top' },
      { value: 'right', icon: 'iconRight', title: 'Icon right' },
    ],
    read: () => ({ value: getCardSettings(card).position, inherited: false, overridden: false, baseOnly: false }),
    write: (value) => setCardAttrs(card, { 'icon-position': value }),
  });
  row(label('Position'), add(position));

  // Icon size: slider for the previewed device + per-device values.
  const icon = () => getCardIcon(card);
  const sizeWrap = h('div', { class: `${CLS}-size` });
  const slider = h('input', { type: 'range', min: String(SIZE_MIN), max: String(SIZE_MAX), step: '1', class: `${CLS}-slider`, 'aria-label': 'Icon size' });
  const sizeNum = h('input', { type: 'text', inputmode: 'numeric', class: `${CLS}-size-num`, 'aria-label': 'Icon size (px)' });
  const sizeInput = h('label', { class: `${CLS}-input ${CLS}-size-input` });
  sizeInput.append(sizeNum, h('span', { class: `${CLS}-unit` }, 'px'));
  sizeWrap.append(slider, sizeInput);
  const sizeRow = row(label('Size'), sizeWrap);

  let sliderBefore: number | null | undefined;
  slider.addEventListener('pointerdown', () => {
    const img = icon();
    sliderBefore = img ? ownImageWidth(img, tier) : null;
  });
  slider.addEventListener('input', () => {
    const img = icon();
    if (!img) return;
    if (sliderBefore === undefined) sliderBefore = ownImageWidth(img, tier);
    setImageWidth(editor, img, tier, Number(slider.value), { transient: true });
    sizeNum.value = slider.value;
    paintTiers();
  });
  slider.addEventListener('change', () => {
    const img = icon();
    if (!img) return;
    commitImageWidth(editor, img, tier, Number(slider.value), sliderBefore ?? null);
    sliderBefore = undefined;
  });
  const commitNum = () => {
    const img = icon();
    const n = Math.round(parseFloat(sizeNum.value));
    if (img && n > 0) setImageWidth(editor, img, tier, Math.min(Math.max(n, 1), 1200));
    update();
  };
  sizeNum.addEventListener('change', commitNum);
  sizeNum.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') sizeNum.blur();
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      const img = icon();
      if (!img) return;
      const sizes = readIconSizes(img);
      const next = effectiveIconSize(sizes, tier) + (ev.shiftKey ? 10 : 1) * (ev.key === 'ArrowUp' ? 1 : -1);
      setImageWidth(editor, img, tier, Math.max(next, 1));
    }
  });

  // Per-device values: Mobile is the base; Tablet/Desktop inherit when empty.
  const tiersRow = h('div', { class: `${CLS}-tiers` });
  const tierInputs = {} as Record<Tier, HTMLInputElement>;
  TIERS.forEach((t) => {
    const chip = h('label', {
      class: `${CLS}-tier-chip`,
      'data-tier': t,
      title: t === 'mobile' ? 'Mobile (base size)' : `${t[0].toUpperCase()}${t.slice(1)} — empty = same as the smaller device`,
    });
    const input = h('input', { type: 'text', inputmode: 'numeric', 'aria-label': `Icon size on ${t}` });
    chip.append(h('span', { class: `${CLS}-tier-ico` }, uiIcon(tierIcon[t])), input);
    input.addEventListener('change', () => {
      const img = icon();
      if (!img) return;
      const n = Math.round(parseFloat(input.value));
      if (t === 'mobile') n > 0 && setImageWidth(editor, img, t, n);
      else setImageWidth(editor, img, t, n > 0 ? n : null);
      update();
    });
    input.addEventListener('keydown', (ev) => ev.key === 'Enter' && input.blur());
    chip.addEventListener('dblclick', () => ctrl.setTier(t));
    tierInputs[t] = input;
    tiersRow.appendChild(chip);
  });
  row(label(''), tiersRow);

  const paintTiers = () => {
    const img = icon();
    const sizes = readIconSizes(img);
    TIERS.forEach((t) => {
      const input = tierInputs[t];
      const own = img ? ownImageWidth(img, t) : null;
      input.parentElement!.toggleAttribute?.('data-current', t === tier);
      if (document.activeElement === input) return;
      input.value = own ? String(own) : '';
      input.placeholder = String(effectiveIconSize(sizes, t));
    });
  };

  // Gap + vertical alignment
  const gap = numberField(binding, {
    attr: 'gap',
    icon: 'gap',
    title: 'Gap between icon and content',
    min: 0,
    read: () => ({ value: `${getCardSettings(card).gap}px`, inherited: false, overridden: false, baseOnly: false }),
    write: (value, opts) => card.addAttributes({ gap: value || '0px' }, opts?.transient ? { avoidStore: true } : {}),
    commit: (value, before) => {
      card.addAttributes({ gap: before || '0px' }, { avoidStore: true });
      card.addAttributes({ gap: value || '0px' });
    },
  });
  const valign = segmentedField(binding, {
    attr: 'vertical-align',
    title: 'Vertical alignment',
    fallback: 'middle',
    segments: [
      { value: 'top', icon: 'vTop', title: 'Align top' },
      { value: 'middle', icon: 'vMiddle', title: 'Align middle' },
      { value: 'bottom', icon: 'vBottom', title: 'Align bottom' },
    ],
    read: () => ({ value: getCardSettings(card).valign, inherited: false, overridden: false, baseOnly: false }),
    write: (value) => setCardAttrs(card, { 'vertical-align': value }),
  });
  const gapRow = row(label('Spacing'), h('div', { class: `${CLS}-row2` }));
  gapRow.lastElementChild!.append(add(gap), add(valign));

  // Icon image: thumbnail, replace, shape
  const imgRow = h('div', { class: `${CLS}-img` });
  const thumb = h('button', { type: 'button', class: `${CLS}-thumb`, title: 'Replace image' });
  const replace = h('button', { type: 'button', class: `${CLS}-btn` }, 'Replace…');
  const selectIcon = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: 'Select the icon' }, uiIcon('target'));
  imgRow.append(thumb, replace, selectIcon);
  const pick = () => {
    const img = icon();
    img && openImagePicker(editor, img);
  };
  thumb.addEventListener('click', pick);
  replace.addEventListener('click', pick);
  selectIcon.addEventListener('click', () => {
    const img = icon();
    img && editor.select(img);
  });
  row(label('Icon'), imgRow);

  const shapeBinding = () => {
    const img = icon();
    return img ? createBinding(editor, img) : binding;
  };
  const shape = segmentedField(binding, {
    attr: 'border-radius',
    title: 'Icon shape',
    full: true,
    segments: [
      { value: '0px', label: 'Square', title: 'Square' },
      { value: '8px', label: 'Rounded', title: 'Rounded corners' },
      { value: '50%', label: 'Circle', title: 'Circle' },
    ],
    read: () => {
      const img = icon();
      const value = img ? String(img.getAttributes()['border-radius'] || '0px') : '0px';
      const norm = value === '0' ? '0px' : value;
      return { value: norm, inherited: false, overridden: false, baseOnly: false };
    },
    write: (value) => shapeBinding().set({ 'border-radius': value === '0px' ? '' : value }),
  });
  row(label('Shape'), add(shape));

  // Stack on mobile (side-by-side layouts only)
  const stack = toggleField(binding, {
    attr: 'stack-on-mobile',
    label: 'Stack on mobile',
    read: () => getCardSettings(card).stack,
    write: (on) => setCardAttrs(card, { 'stack-on-mobile': on }),
  });
  const stackRow = row(label(''), add(stack));

  const noIcon = h('div', { class: `${CLS}-note` }, 'No icon: drop an image as the card’s first item.');
  body.appendChild(noIcon);

  function update() {
    const s = getCardSettings(card!);
    const img = icon();
    fields.forEach((f) => f.update());
    const size = effectiveIconSize(readIconSizes(img), tier);
    if (document.activeElement !== slider) slider.value = String(Math.min(Math.max(size, SIZE_MIN), SIZE_MAX));
    if (document.activeElement !== sizeNum) sizeNum.value = img ? String(size) : '';
    slider.style.setProperty('--fill', `${((Math.min(Math.max(size, SIZE_MIN), SIZE_MAX) - SIZE_MIN) / (SIZE_MAX - SIZE_MIN)) * 100}%`);
    sizeRow.querySelector(`.${CLS}-row-lab`)!.textContent = 'Size';
    paintTiers();
    const src = img ? String(img.get('src') || img.getAttributes().src || '') : '';
    thumb.style.backgroundImage = src ? `url("${src.replace(/"/g, '%22')}")` : '';
    thumb.style.borderRadius = img ? String(img.getAttributes()['border-radius'] || '4px') : '4px';
    gapRow.toggleAttribute?.('data-top', s.position === 'top');
    valign.el.hidden = s.position === 'top';
    stackRow.hidden = s.position === 'top' || !img;
    [sizeRow, tiersRow.parentElement!, imgRow.parentElement!, shape.el.parentElement!].forEach((node) => (node.hidden = !img));
    noIcon.hidden = !!img;
  }

  update();
  return { el, update };
}
