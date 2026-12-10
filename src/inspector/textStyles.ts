/**
 * Text styles: shared typography (font, weight, size, line height, letter
 * spacing, color…) with Mobile / Tablet / Desktop values, applied to text
 * and buttons by name. Stored as presets (`mj-class` + a `mah-<name>`
 * class for the media queries), so they live in the project's
 * `presets.mjml` or the shared Library like any preset. A style is edited
 * and saved in the open email's mode (its base tier = the `mj-class`
 * attributes); emails of the other mode convert it when they compile.
 *
 * Applying one clears the element's own typography for the values the
 * style sets; editing the element afterwards overrides the style there.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { ResponsiveMode, TIERS, Tier, cascadeFor, getOverrides, getResponsive, isOverrideTier, overrideTiersOf, resolveAt, tiersOf } from '../responsive';
import { Preset, getLibraryActions, isTextStyle, listPresets, presetIn, presetNamesOf, presetValuesAt } from '../library/context';
import { confirm, dialog, menu, toast } from '../workspace/ui/kit';
import { Binding, FieldValue } from './binding';
import { CLS, Field, Option, colorField, escapeHtml, h, numberField, segmentedField, selectField } from './fields';
import { WEIGHTS, fontOptions } from './fontOptions';

/** Typography attributes a text style may set. */
export const TEXT_STYLE_ATTRS = ['font-family', 'font-weight', 'font-size', 'line-height', 'letter-spacing', 'color', 'font-style', 'text-transform', 'text-decoration'];
/** Values that may differ per device (what the media queries can override). */
const TIER_ATTRS = new Set(['font-family', 'font-weight', 'font-size', 'line-height', 'letter-spacing', 'color', 'font-style', 'text-transform', 'text-decoration']);

const MJ_CLASS = 'mj-class';
const TIER_LABEL: Record<Tier, string> = { mobile: 'Mobile', tablet: 'Tablet', desktop: 'Desktop' };

export const projectTextStyles = (editor: Editor) => listPresets(undefined, editor).filter(isTextStyle);

/** Text styles of the shared Library not (yet) in the project. */
async function libraryTextStyles(editor: Editor): Promise<Preset[]> {
  const actions = getLibraryActions(editor);
  if (!actions) return [];
  const own = listPresets(undefined, editor);
  try {
    return (await actions.globalPresets()).filter((p) => isTextStyle(p) && !own.some((o) => o.name === p.name));
  } catch {
    return [];
  }
}

const textNames = (editor: Editor) => new Set(projectTextStyles(editor).map((p) => p.name));

/** The text style an element uses (first text style in its `mj-class`). */
export const textStyleOf = (editor: Editor, cmp: Component) => {
  const names = textNames(editor);
  return presetNamesOf(cmp).find((n) => names.has(n)) || '';
};

const normalizeName = (raw: string) =>
  raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]/g, '');

const px = (v?: string) => (v ? v.replace(/px$/, '') : '');
const familyName = (stack?: string) => (stack || '').split(',')[0].replace(/['"]/g, '').trim();

/** "Hurme Geometric Sans 4 · 700 · 28/34 → 36/44" */
export function describeTextStyle(p: Preset) {
  const at = (tier: Tier) => presetValuesAt([p.name], tier, undefined, [p]);
  const sizes = (tier: Tier) => {
    const v = at(tier);
    return [px(v['font-size']), px(v['line-height'])].filter(Boolean).join('/');
  };
  const mobile = sizes('mobile');
  const desktop = sizes('desktop');
  return [familyName(p.attrs['font-family']), p.attrs['font-weight'], mobile && desktop && mobile !== desktop ? `${mobile} → ${desktop}` : mobile]
    .filter(Boolean)
    .join(' · ');
}

/** Inline CSS showing a style at `tier`; lists cap the size and skip the color (the panel is themed). */
function previewCss(p: Preset, tier: Tier, maxSize?: number) {
  const v = presetValuesAt([p.name], tier, undefined, [p]);
  const size = parseFloat(v['font-size'] || '');
  const css: string[] = [];
  v['font-family'] && css.push(`font-family:${v['font-family']}`);
  v['font-weight'] && css.push(`font-weight:${v['font-weight']}`);
  v['font-style'] && css.push(`font-style:${v['font-style']}`);
  v['text-transform'] && css.push(`text-transform:${v['text-transform']}`);
  v['text-decoration'] && css.push(`text-decoration:${v['text-decoration']}`);
  v['letter-spacing'] && css.push(`letter-spacing:${v['letter-spacing']}`);
  !maxSize && v.color && css.push(`color:${v.color}`);
  if (Number.isFinite(size)) css.push(`font-size:${maxSize ? Math.min(size, maxSize) : size}px`);
  if (!maxSize && v['line-height']) css.push(`line-height:${v['line-height']}`);
  return css.join(';').replace(/"/g, "'");
}

/**
 * Apply (or with `''` remove) a text style. Other presets stay; the
 * element's own typography for what the style sets is cleared so the style
 * shows (own values would win over it, like MJML's mj-class).
 */
export async function applyTextStyle(editor: Editor, cmp: Component, style: Preset | null, fromLibrary = false) {
  const actions = getLibraryActions(editor);
  if (style && fromLibrary) await actions?.usePreset(style);
  const texts = new Set(Array.from(textNames(editor)).concat(style ? [style.name] : []));
  const rest = presetNamesOf(cmp).filter((n) => !texts.has(n));
  const attrs = { ...cmp.getAttributes() } as Record<string, string>;
  delete attrs.style;
  const names = style ? [style.name, ...rest] : rest;
  names.length ? (attrs[MJ_CLASS] = names.join(' ')) : delete attrs[MJ_CLASS];
  if (style) {
    const sets = new Set([...Object.keys(style.attrs), ...TIERS.flatMap((t) => Object.keys(style.tiers?.[t] || {}))]);
    sets.forEach((k) => TEXT_STYLE_ATTRS.includes(k) && delete attrs[k]);
    const ctrl = getResponsive(editor);
    const own = getOverrides(cmp);
    ctrl.overrideTiers().forEach((tier) => {
      const cur = own[tier];
      if (!cur || !Object.keys(cur).some((k) => sets.has(k))) return;
      const next = { ...cur };
      sets.forEach((k) => delete next[k]);
      ctrl.setTierStyle(cmp, tier, next);
    });
  }
  cmp.setAttributes(attrs);
}

/** The element's current typography (own values over its presets), per tier, in the email's mode: seeds a new style. */
function typographyOf(editor: Editor, cmp: Component): Draft {
  const ctrl = getResponsive(editor);
  const defaults = (cmp.get('style-default') || {}) as Record<string, string>;
  const own = cmp.getAttributes() as Record<string, string>;
  const fromPresets = presetValuesAt(presetNamesOf(cmp), ctrl.baseTier(), editor);
  const attrs: Record<string, string> = {};
  TEXT_STYLE_ATTRS.forEach((k) => {
    const mine = own[k] && own[k] !== defaults[k] ? own[k] : '';
    const v = mine || fromPresets[k] || own[k] || '';
    if (v) attrs[k] = v;
  });
  const tiers: Draft['tiers'] = {};
  ctrl.overrideTiers().forEach((tier) => {
    const at = ctrl.inheritedStyle(cmp, tier);
    const o = getOverrides(cmp)[tier] || {};
    const below = tier === 'tablet' ? attrs : { ...attrs, ...(tiers.tablet || {}) };
    const diff: Record<string, string> = {};
    TEXT_STYLE_ATTRS.forEach((k) => {
      const v = o[k] || at[k];
      if (v && v !== below[k] && TIER_ATTRS.has(k)) diff[k] = v;
    });
    if (Object.keys(diff).length) tiers[tier] = diff;
  });
  return { attrs, tiers };
}

/* ------------------------------------------------------------------------ */
/* Design panel: "Text style" picker (Typography section)                    */
/* ------------------------------------------------------------------------ */

export function textStylePicker(editor: Editor, cmp: Component): Field | null {
  if (!getLibraryActions(editor)) return null;
  const btn = h('button', { type: 'button', class: `${CLS}-input ${CLS}-full ${CLS}-ts-pick`, 'aria-haspopup': 'menu', title: 'Text style' });
  const update = () => {
    const name = textStyleOf(editor, cmp);
    const style = projectTextStyles(editor).find((p) => p.name === name);
    btn.toggleAttribute('data-empty', !style);
    btn.innerHTML = `<span class="${CLS}-ts-name"${style ? ` style="${escapeHtml(previewCss(style, getResponsive(editor).baseTier(), 13))}"` : ''}>${escapeHtml(style ? style.name : 'None')}</span><span class="${CLS}-chev">${uiIcon('chevron')}</span>`;
    btn.title = style ? describeTextStyle(style) : 'Apply a shared text style';
  };
  btn.addEventListener('click', async () => {
    const current = textStyleOf(editor, cmp);
    const own = projectTextStyles(editor);
    const lib = await libraryTextStyles(editor);
    const item = (p: Preset, fromLibrary: boolean) => ({
      label: p.name,
      hint: describeTextStyle(p),
      checked: p.name === current,
      run: () => applyTextStyle(editor, cmp, p, fromLibrary),
    });
    const items: any[] = [{ label: 'None', checked: !current, run: () => applyTextStyle(editor, cmp, null) }];
    if (own.length) items.push({ separator: true, label: '' }, { label: 'This project', heading: true }, ...own.map((p) => item(p, false)));
    if (lib.length) items.push({ separator: true, label: '' }, { label: 'Library', heading: true }, ...lib.map((p) => item(p, true)));
    items.push({ separator: true, label: '' });
    const cur = own.find((p) => p.name === current);
    cur && items.push({ label: `Edit “${cur.name}”…`, icon: 'style', run: () => openTextStyleEditor(editor, { preset: cur }) });
    items.push({
      label: 'New text style from this…',
      icon: 'plus',
      run: () => openTextStyleEditor(editor, { seed: typographyOf(editor, cmp), applyTo: cmp }),
    });
    menu(btn, items, { align: 'right' });
  });
  update();
  return { el: btn, update };
}

/* ------------------------------------------------------------------------ */
/* Nothing selected: the project's text styles                               */
/* ------------------------------------------------------------------------ */

export function textStylesSection(editor: Editor): HTMLElement | null {
  if (!getLibraryActions(editor)) return null;
  const sec = h('section', { class: `${CLS}-sec ${CLS}-sec-ts` });
  const head = h('div', { class: `${CLS}-sec-head` }, `<span class="${CLS}-sec-title">${uiIcon('tText')}Text styles</span>`);
  const add = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: 'New text style', 'aria-label': 'New text style' }, uiIcon('plus'));
  add.addEventListener('click', () => openTextStyleEditor(editor, {}));
  head.appendChild(add);
  const body = h('div', { class: `${CLS}-sec-body ${CLS}-ts-list` });
  sec.append(head, body);

  const used = (name: string) => {
    let n = 0;
    editor.getWrapper()?.onAll((c) => presetNamesOf(c).includes(name) && n++);
    return n;
  };
  const row = (p: Preset, fromLibrary: boolean) => {
    const r = h('button', { type: 'button', class: `${CLS}-ts-row`, title: `${describeTextStyle(p)}${fromLibrary ? ' — from the Library; click to add to this project' : ''}` });
    const count = fromLibrary ? 0 : used(p.name);
    r.innerHTML =
      `<span class="${CLS}-ts-sample" style="${escapeHtml(previewCss(p, getResponsive(editor).baseTier(), 18))}">${escapeHtml(p.name)}</span>` +
      `<span class="${CLS}-ts-meta">${escapeHtml(fromLibrary ? 'Library' : count ? `${count} here` : '')}</span>`;
    r.addEventListener('click', async () => {
      if (fromLibrary) {
        await getLibraryActions(editor)?.usePreset(p);
        toast(`Added “${p.name}” to this project`);
        return;
      }
      openTextStyleEditor(editor, { preset: p });
    });
    return r;
  };
  const own = projectTextStyles(editor);
  own.forEach((p) => body.appendChild(row(p, false)));
  libraryTextStyles(editor).then((lib) => {
    if (!lib.length) return;
    own.length && body.appendChild(h('div', { class: `${CLS}-ts-sub` }, 'Library'));
    lib.forEach((p) => body.appendChild(row(p, true)));
  });
  return sec;
}

/* ------------------------------------------------------------------------ */
/* Editor dialog                                                             */
/* ------------------------------------------------------------------------ */

/** A text style being edited, in the email's mode (`attrs` = its base tier). */
interface Draft {
  attrs: Record<string, string>;
  tiers: Partial<Record<Tier, Record<string, string>>>;
}

/** A Binding over a draft text style, so the Design panel's fields edit it. */
function draftBinding(editor: Editor, draft: Draft, tier: Tier, mode: ResponsiveMode, changed: () => void): Binding {
  const override = isOverrideTier(tier, mode) ? tier : null;
  const inheritedAt = (attr: string) => {
    let v = draft.attrs[attr] || '';
    cascadeFor(tier, mode)
      .filter((t) => t !== tier)
      .forEach((t) => draft.tiers[t]?.[attr] && (v = draft.tiers[t]![attr]));
    return v;
  };
  const binding: Binding = {
    editor,
    cmp: null as unknown as Component,
    tier,
    type: 'mj-text',
    base: (attr) => draft.attrs[attr] || '',
    get(attr): FieldValue {
      if (!override) return { value: draft.attrs[attr] || '', inherited: false, overridden: false, baseOnly: false };
      if (!TIER_ATTRS.has(attr)) return { value: draft.attrs[attr] || '', inherited: false, overridden: false, baseOnly: true };
      const own = draft.tiers[override]?.[attr];
      if (own) return { value: own, inherited: false, overridden: true, baseOnly: false };
      return { value: inheritedAt(attr), inherited: true, overridden: false, baseOnly: false };
    },
    set(values) {
      Object.keys(values).forEach((attr) => {
        const v = values[attr];
        if (override && TIER_ATTRS.has(attr)) {
          const t = { ...(draft.tiers[override] || {}) };
          v ? (t[attr] = v) : delete t[attr];
          Object.keys(t).length ? (draft.tiers[override] = t) : delete draft.tiers[override];
        } else {
          v ? (draft.attrs[attr] = v) : delete draft.attrs[attr];
        }
      });
      changed();
    },
    reset(list) {
      if (!override) return;
      binding.set(Object.fromEntries(list.map((a) => [a, ''])));
    },
    isOverrideTier: () => !!override,
    canOverride: (attr) => !!override && TIER_ATTRS.has(attr),
    commit(values) {
      binding.set(values);
    },
  };
  return binding;
}

const SAMPLE = 'Save more for your future';

export async function openTextStyleEditor(editor: Editor, opts: { preset?: Preset; seed?: Draft; applyTo?: Component }) {
  const actions = getLibraryActions(editor);
  if (!actions) return;
  const existing = opts.preset;
  const ctrl = getResponsive(editor);
  const mode = ctrl.getMode();
  const inMode = existing && presetIn(existing, mode);
  const draft: Draft = inMode
    ? { attrs: { ...inMode.attrs }, tiers: JSON.parse(JSON.stringify(inMode.tiers || {})) }
    : opts.seed
      ? { attrs: { ...opts.seed.attrs }, tiers: JSON.parse(JSON.stringify(opts.seed.tiers || {})) }
      : { attrs: { 'font-size': '16px', 'line-height': '24px' }, tiers: {} };
  const baseTier = ctrl.baseTier();
  let tier: Tier = baseTier;

  const body = h('div', { class: `${CLS}-ts-editor` });
  const nameInput = h('input', { class: `${CLS}-ts-name-input`, type: 'text', placeholder: 'heading-1', value: existing?.name || '', 'aria-label': 'Name' });
  const nameRow = h('div', { class: `${CLS}-row` });
  if (existing) {
    // Elements refer to it by name: no renaming (shown as text, not a field).
    nameRow.append(
      h('div', { class: `${CLS}-row-lab` }, 'Name'),
      h('div', { class: `${CLS}-ts-fixed-name`, title: 'Elements refer to a text style by name, so it can’t be renamed. Make a new one instead.' }, escapeHtml(existing.name)),
    );
  } else {
    const nameBox = h('label', { class: `${CLS}-input ${CLS}-full` });
    nameBox.appendChild(nameInput);
    nameRow.append(h('div', { class: `${CLS}-row-lab` }, 'Name'), nameBox);
  }

  const tabs = h('div', { class: `${CLS}-seg ${CLS}-full ${CLS}-ts-tabs`, role: 'tablist', 'aria-label': 'Device' });
  const tabBtns = TIERS.map((t) => {
    const b = h(
      'button',
      {
        type: 'button',
        role: 'tab',
        class: `${CLS}-seg-btn`,
        'data-value': t,
        title: t === baseTier ? 'Base values: every device and Outlook' : `${TIER_LABEL[t]} values (media query; not in Outlook desktop)`,
      },
      `${uiIcon(t)}<span>${TIER_LABEL[t]}</span>`,
    );
    b.addEventListener('click', () => {
      tier = t;
      build();
    });
    tabs.appendChild(b);
    return b;
  });

  const fieldsBox = h('div', { class: `${CLS}-ts-fields` });
  const preview = h('div', { class: `${CLS}-ts-preview`, 'aria-label': 'Preview' });
  body.append(nameRow, tabs, fieldsBox, preview);

  let fields: Field[] = [];
  const asPreset = (): Preset => ({ name: nameInput.value || 'preview', kind: 'text', attrs: { ...draft.attrs }, tiers: draft.tiers, ...(mode === 'mobile-first' ? {} : { mode }) });
  const paintPreview = () => {
    const p = asPreset();
    const v = presetValuesAt([p.name], tier, undefined, [p]);
    preview.innerHTML = `<div class="${CLS}-ts-preview-text" style="${escapeHtml(previewCss(p, tier))}">${SAMPLE}</div><div class="${CLS}-ts-preview-meta">${escapeHtml(
      [TIER_LABEL[tier], familyName(v['font-family']), v['font-weight'], [px(v['font-size']), px(v['line-height'])].filter(Boolean).join('/')].filter(Boolean).join(' · '),
    )}</div>`;
  };
  const changed = () => {
    fields.forEach((f) => f.update());
    paintPreview();
  };

  const row = (label: string, ...items: Field[]) => {
    const r = h('div', { class: `${CLS}-row` });
    r.appendChild(h('div', { class: `${CLS}-row-lab` }, escapeHtml(label)));
    const holder = items.length > 1 ? h('div', { class: `${CLS}-row2` }) : r;
    items.forEach((f) => holder.appendChild(f.el));
    holder !== r && r.appendChild(holder);
    fields.push(...items);
    fieldsBox.appendChild(r);
  };

  function build() {
    tabBtns.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.value === tier)));
    tabBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.value === tier)));
    fieldsBox.innerHTML = '';
    fields = [];
    const binding = draftBinding(editor, draft, tier, mode, changed);
    const fonts: Option[] = fontOptions(editor);
    row('Font', selectField(binding, { attr: 'font-family', options: fonts, full: true, allowEmpty: 'Default' }));
    row('Style', selectField(binding, { attr: 'font-weight', options: WEIGHTS, allowEmpty: 'Weight' }), numberField(binding, { attr: 'font-size', icon: 'fontSize', title: 'Font size', min: 1 }));
    row(
      'Spacing',
      numberField(binding, { attr: 'line-height', icon: 'lineHeight', title: 'Line height', min: 0, placeholder: 'Auto' }),
      numberField(binding, { attr: 'letter-spacing', icon: 'letterSpacing', title: 'Letter spacing', step: 0.5, placeholder: '0' }),
    );
    row('Color', colorField(binding, { attr: 'color', title: 'Text color' }));
    const decos = h('div', { class: `${CLS}-decos` });
    const toggles = [
      segmentedField(binding, { attr: 'font-style', toggle: true, title: 'Italic', segments: [{ value: 'italic', icon: 'italic', title: 'Italic' }] }),
      segmentedField(binding, { attr: 'text-transform', toggle: true, title: 'Uppercase', segments: [{ value: 'uppercase', icon: 'caseUpper', title: 'Uppercase' }] }),
      segmentedField(binding, {
        attr: 'text-decoration',
        toggle: true,
        title: 'Decoration',
        segments: [
          { value: 'underline', icon: 'underline', title: 'Underline' },
          { value: 'line-through', icon: 'strike', title: 'Strikethrough' },
        ],
      }),
    ];
    toggles.forEach((t) => decos.appendChild(t.el));
    fields.push(...toggles);
    const r = h('div', { class: `${CLS}-row` });
    r.append(h('div', { class: `${CLS}-row-lab` }, 'Decoration'), decos);
    fieldsBox.appendChild(r);
    paintPreview();
  }
  build();

  const buttons = [
    ...(existing ? [{ label: 'Delete', value: 'delete', danger: true }] : []),
    { label: 'Cancel', value: '' },
    { label: existing ? 'Save' : 'Create', value: 'ok', primary: true },
  ];
  const result = await dialog({ title: existing ? `Text style “${existing.name}”` : 'New text style', body, buttons, wide: true });

  if (result === 'delete' && existing) {
    let n = 0;
    editor.getWrapper()?.onAll((c) => presetNamesOf(c).includes(existing.name) && n++);
    const ok = await confirm('Delete text style?', `“${existing.name}” is removed from this project${n ? ` and from ${n} element${n === 1 ? '' : 's'} in this email` : ''}. Other emails keep the name but lose the style.`, 'Delete', true);
    if (!ok) return;
    editor.getWrapper()?.onAll((c) => {
      if (!presetNamesOf(c).includes(existing.name)) return;
      const attrs = { ...c.getAttributes() } as Record<string, string>;
      delete attrs.style;
      const rest = presetNamesOf(c).filter((x) => x !== existing.name);
      rest.length ? (attrs[MJ_CLASS] = rest.join(' ')) : delete attrs[MJ_CLASS];
      c.setAttributes(attrs);
    });
    await actions.deletePreset(existing.name);
    toast(`Deleted text style “${existing.name}”`);
    return;
  }
  if (result !== 'ok') return;

  const name = existing?.name || normalizeName(nameInput.value);
  if (!name) return toast('Give the text style a name.', { kind: 'error' });
  if (!existing && listPresets(undefined, editor).some((p) => p.name === name)) return toast(`A style or preset named “${name}” already exists.`, { kind: 'error' });
  // Override values equal to what they'd inherit add nothing.
  const tiers: Draft['tiers'] = {};
  overrideTiersOf(mode).forEach((t) => {
    const order = tiersOf(mode);
    const below = resolveAt(draft.attrs, tiers, order[order.indexOf(t) - 1], mode);
    const own = Object.fromEntries(Object.entries(draft.tiers[t] || {}).filter(([k, v]) => v && v !== below[k]));
    if (Object.keys(own).length) tiers[t] = own;
  });
  const preset: Preset = {
    name,
    kind: 'text',
    attrs: { ...draft.attrs },
    ...(mode === 'mobile-first' ? {} : { mode }),
    ...(Object.keys(tiers).length ? { tiers } : {}),
  };
  await actions.savePreset(preset);
  if (opts.applyTo) await applyTextStyle(editor, opts.applyTo, preset);
  toast(existing ? `Saved “${name}”` : `Created text style “${name}”`);
}
