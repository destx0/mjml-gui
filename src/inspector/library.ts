/**
 * Design panel ↔ project library: presets (MJML `mj-class`) and linked
 * components. Shown only when an app (the workspace) provides library actions.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { COMPONENT_TAG, ComponentLevel, Preset, getLibraryActions, isTextStyle, listPresets, presetIn } from '../library/context';
import { TIERS, Tier, TierOverrides, getOverrides, getResponsive, overrideTiersOf, resolveAt, tiersOf } from '../responsive';
import { cmdDetach, evEditComponent, isInstance, refOf } from '../components/LinkedComponent';
import { confirm, dialog, menu, prompt, toast } from '../workspace/ui/kit';
import { CLS, escapeHtml, h } from './fields';
import { isMahActive } from '../mah/editor/state';
import { canExtractMah, createMahComponentFrom } from '../mah/editor/extract';

const PRESET_ATTR = 'mj-class';
/** Content attributes that never belong in a preset. */
const NOT_STYLE = new Set(['id', PRESET_ATTR, 'css-class', 'src', 'href', 'alt', 'title', 'name', 'rel', 'target', 'ref', 'srcset', 'usemap', 'style']);
const NO_PRESETS = new Set(['wrapper', 'mjml', 'mj-head', 'mj-body', COMPONENT_TAG, 'mj-raw', 'textnode']);
const SECTION_LEVEL = new Set(['mj-section', 'mj-wrapper', 'mj-hero']);

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const classesOf = (cmp: Component) => String(cmp.getAttributes()[PRESET_ATTR] || '').split(/\s+/).filter(Boolean);
/** Presets that aren't text styles (those have their own picker). */
const plainPresets = (editor: Editor) => listPresets(undefined, editor).filter((p) => !isTextStyle(p));
const textStyleNames = (editor: Editor) => new Set(listPresets(undefined, editor).filter(isTextStyle).map((p) => p.name));
const setClasses = (cmp: Component, names: string[]) => {
  const attrs = { ...cmp.getAttributes() };
  if (names.length) attrs[PRESET_ATTR] = names.join(' ');
  else delete attrs[PRESET_ATTR];
  cmp.setAttributes(attrs);
};

/** The element's own style attributes (what a new preset captures). */
function ownStyle(cmp: Component) {
  const defaults = (cmp.get('style-default') || {}) as Record<string, string>;
  const attrs = cmp.getAttributes() as Record<string, string>;
  const out: Record<string, string> = {};
  Object.keys(attrs).forEach((k) => {
    const v = attrs[k];
    if (NOT_STYLE.has(k) || k.startsWith('data-') || v === '' || v == null || v === defaults[k]) return;
    out[k] = String(v);
  });
  return out;
}

/** The element's own per-device values (Tablet/Desktop overrides) that a preset can take. */
function ownTiers(editor: Editor, cmp: Component): TierOverrides {
  const ctrl = getResponsive(editor);
  const all = getOverrides(cmp);
  const out: TierOverrides = {};
  ctrl.overrideTiers().forEach((tier) => {
    const own = Object.fromEntries(Object.entries(all[tier] || {}).filter(([k, v]) => v && !NOT_STYLE.has(k)));
    if (Object.keys(own).length) out[tier] = own;
  });
  return out;
}

const tierKeys = (tiers: TierOverrides) => TIERS.flatMap((t) => Object.keys(tiers[t] || {}));

/** Base + per-device values of an element: what "Save as preset" / "Update preset" capture. */
export function captureStyle(editor: Editor, cmp: Component): { attrs: Record<string, string>; tiers: TierOverrides } {
  return { attrs: ownStyle(cmp), tiers: ownTiers(editor, cmp) };
}

/** Drop the element's own copies of what a preset now holds (the preset shows through). */
function clearCaptured(editor: Editor, cmp: Component, captured: { attrs: Record<string, string>; tiers: TierOverrides }, addPreset?: string) {
  const ctrl = getResponsive(editor);
  const own = getOverrides(cmp);
  (Object.keys(captured.tiers) as Tier[]).forEach((tier) => {
    const next = { ...(own[tier] || {}) };
    Object.keys(captured.tiers[tier] || {}).forEach((k) => delete next[k]);
    ctrl.setTierStyle(cmp, tier, next);
  });
  // Read after the tier changes (they may touch the element's classes).
  const attrs = { ...cmp.getAttributes() };
  Object.keys(captured.attrs).forEach((k) => delete attrs[k]);
  if (addPreset && !classesOf(cmp).includes(addPreset)) attrs[PRESET_ATTR] = [...classesOf(cmp), addPreset].join(' ');
  cmp.setAttributes(attrs);
}

/** Drop tier values equal to what they'd inherit (they add nothing). */
function trimTiers(attrs: Record<string, string>, tiers: TierOverrides, mode: ReturnType<ReturnType<typeof getResponsive>['getMode']>): TierOverrides {
  const out: TierOverrides = {};
  const order = tiersOf(mode);
  overrideTiersOf(mode).forEach((t) => {
    const below = resolveAt(attrs, out, order[order.indexOf(t) - 1], mode);
    const own = Object.fromEntries(Object.entries(tiers[t] || {}).filter(([k, v]) => v && v !== below[k]));
    if (Object.keys(own).length) out[t] = own;
  });
  return out;
}

/** A preset written in the email's mode, from base values + per-device values. */
function presetFrom(editor: Editor, base: Preset | { name: string }, attrs: Record<string, string>, tiers: TierOverrides): Preset {
  const mode = getResponsive(editor).getMode();
  const trimmed = trimTiers(attrs, tiers, mode);
  const out: Preset = { ...(base as Preset), name: base.name, attrs: { ...attrs } };
  delete out.tiers;
  delete out.mode;
  if (mode !== 'mobile-first') out.mode = mode;
  if (Object.keys(trimmed).length) out.tiers = trimmed;
  return out;
}

/**
 * Fold the element's own style into an applied preset (every element using
 * it follows), then let the preset show through on this one.
 */
export async function updatePresetFromSelection(editor: Editor, cmp: Component, name: string) {
  const actions = getLibraryActions(editor);
  const preset = listPresets(undefined, editor).find((p) => p.name === name);
  if (!actions || !preset) return;
  const captured = captureStyle(editor, cmp);
  if (!Object.keys(captured.attrs).length && !tierKeys(captured.tiers).length) return toast('This element has no own style to put in the preset.');
  const mode = getResponsive(editor).getMode();
  const cur = presetIn(preset, mode);
  const tiers: TierOverrides = JSON.parse(JSON.stringify(cur.tiers || {}));
  (Object.keys(captured.tiers) as Tier[]).forEach((t) => (tiers[t] = { ...(tiers[t] || {}), ...captured.tiers[t] }));
  await actions.savePreset(presetFrom(editor, cur, { ...cur.attrs, ...captured.attrs }, tiers));
  clearCaptured(editor, cmp, captured);
  toast(`Updated preset “${name}”`);
}

const TIER_LABEL: Record<Tier, string> = { mobile: 'Mobile', tablet: 'Tablet', desktop: 'Desktop' };

/** Edit a preset's values per device (attribute → value rows), like the text style editor. */
export async function openPresetEditor(editor: Editor, preset: Preset) {
  const actions = getLibraryActions(editor);
  if (!actions) return;
  const ctrl = getResponsive(editor);
  const mode = ctrl.getMode();
  const inMode = presetIn(preset, mode);
  const draft = { attrs: { ...inMode.attrs }, tiers: JSON.parse(JSON.stringify(inMode.tiers || {})) as TierOverrides };
  const baseTier = ctrl.baseTier();
  let tier: Tier = baseTier;

  const body = h('div', { class: `${CLS}-ts-editor ${CLS}-preset-editor` });
  const nameRow = h('div', { class: `${CLS}-row` });
  nameRow.append(
    h('div', { class: `${CLS}-row-lab` }, 'Name'),
    h('div', { class: `${CLS}-ts-fixed-name`, title: 'Elements refer to a preset by name, so it can’t be renamed.' }, escapeHtml(preset.name)),
  );
  const tabs = h('div', { class: `${CLS}-seg ${CLS}-full ${CLS}-ts-tabs`, role: 'tablist', 'aria-label': 'Device' });
  const tabBtns = TIERS.map((t) => {
    const b = h(
      'button',
      { type: 'button', role: 'tab', class: `${CLS}-seg-btn`, 'data-value': t, title: t === baseTier ? 'Base values: every device and Outlook' : `${TIER_LABEL[t]} values (media query; not in Outlook desktop)` },
      `${uiIcon(t)}<span>${TIER_LABEL[t]}</span>`,
    );
    b.addEventListener('click', () => {
      tier = t;
      build();
    });
    tabs.appendChild(b);
    return b;
  });
  const rows = h('div', { class: `${CLS}-ts-fields` });
  body.append(nameRow, tabs, rows);

  const values = () => (tier === baseTier ? draft.attrs : (draft.tiers[tier] = draft.tiers[tier] || {}));
  const inherited = (attr: string) => (tier === baseTier ? '' : resolveAt(draft.attrs, draft.tiers, tiersOf(mode)[tiersOf(mode).indexOf(tier) - 1], mode)[attr] || '');

  function build() {
    tabBtns.forEach((b) => (b.setAttribute('aria-checked', String(b.dataset.value === tier)), b.setAttribute('aria-selected', String(b.dataset.value === tier))));
    rows.innerHTML = '';
    const vals = values();
    // Every attribute the preset sets somewhere, so a device can override it.
    const keys = Array.from(new Set([...Object.keys(draft.attrs), ...tierKeys(draft.tiers)]));
    keys.forEach((attr) => {
      const r = h('div', { class: `${CLS}-row`, 'data-attr': attr });
      const box = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full` });
      const input = h('input', { type: 'text', value: vals[attr] || '', placeholder: inherited(attr) || '—', 'aria-label': attr });
      input.addEventListener('change', () => {
        const v = input.value.trim();
        v ? (vals[attr] = v) : delete vals[attr];
      });
      box.appendChild(input);
      const del = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: tier === baseTier ? `Remove ${attr}` : `Clear the ${TIER_LABEL[tier]} value`, 'aria-label': `Remove ${attr}` }, uiIcon('close'));
      del.addEventListener('click', () => {
        if (tier === baseTier) TIERS.forEach((t) => draft.tiers[t] && delete draft.tiers[t]![attr]), delete draft.attrs[attr];
        else delete vals[attr];
        build();
      });
      const holder = h('div', { class: `${CLS}-row2` });
      holder.append(box, del);
      r.append(h('div', { class: `${CLS}-row-lab`, title: attr }, escapeHtml(attr)), holder);
      rows.appendChild(r);
    });
    const add = h('div', { class: `${CLS}-row` });
    const keyBox = h('label', { class: `${CLS}-input ${CLS}-text` });
    const keyIn = h('input', { type: 'text', placeholder: 'attribute', 'aria-label': 'New attribute', 'data-new': 'attr' });
    keyBox.appendChild(keyIn);
    const valBox = h('label', { class: `${CLS}-input ${CLS}-text` });
    const valIn = h('input', { type: 'text', placeholder: 'value', 'aria-label': 'New value', 'data-new': 'value' });
    valBox.appendChild(valIn);
    const commitNew = () => {
      const k = keyIn.value.trim().toLowerCase();
      const v = valIn.value.trim();
      if (!k || !v || NOT_STYLE.has(k)) return;
      values()[k] = v;
      build();
    };
    valIn.addEventListener('keydown', (ev) => ev.key === 'Enter' && commitNew());
    const plus = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: 'Add attribute', 'aria-label': 'Add attribute' }, uiIcon('plus'));
    plus.addEventListener('click', commitNew);
    const holder = h('div', { class: `${CLS}-row2` });
    holder.append(keyBox, valBox, plus);
    add.append(h('div', { class: `${CLS}-row-lab` }, 'Add'), holder);
    rows.appendChild(add);
  }
  build();

  const result = await dialog({
    title: `Preset “${preset.name}”`,
    body,
    buttons: [
      { label: 'Delete', value: 'delete', danger: true },
      { label: 'Cancel', value: '' },
      { label: 'Save', value: 'ok', primary: true },
    ],
    wide: true,
  });
  if (result === 'delete') {
    const ok = await confirm('Delete preset?', `“${preset.name}” is removed from this project. Elements keep the name but lose its values.`, 'Delete', true);
    if (!ok) return;
    await actions.deletePreset(preset.name);
    toast(`Deleted preset “${preset.name}”`);
    return;
  }
  if (result !== 'ok') return;
  // A pending "Add" row counts too.
  (rows.querySelectorAll('input') as NodeListOf<HTMLInputElement>).forEach((i) => i.dispatchEvent(new Event('change')));
  await actions.savePreset(presetFrom(editor, inMode, draft.attrs, draft.tiers));
  toast(`Saved preset “${preset.name}”`);
}

const describe = (p: Preset) =>
  Object.keys(p.attrs)
    .slice(0, 3)
    .map((k) => `${k.replace(/-(color|size|family|weight)$/, ' $1')}: ${p.attrs[k]}`)
    .join(', ');

export const canHavePreset = (cmp: Component) => !NO_PRESETS.has(String(cmp.get('type'))) && !isInstance(cmp);

/** "Preset" section: applied presets, apply / save as / detach. */
export function presetSection(editor: Editor, cmp: Component): HTMLElement | null {
  const actions = getLibraryActions(editor);
  if (!actions || !canHavePreset(cmp)) return null;
  const sec = h('section', { class: `${CLS}-sec ${CLS}-sec-preset` });
  const head = h('div', { class: `${CLS}-sec-head` }, `<span class="${CLS}-sec-title">${uiIcon('preset')}Preset</span>`);
  const body = h('div', { class: `${CLS}-sec-body` });
  sec.append(head, body);

  const applyBtn = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: 'Apply a preset', 'aria-label': 'Apply a preset' }, uiIcon('plus'));
  head.appendChild(applyBtn);

  const paint = () => {
    body.innerHTML = '';
    const texts = textStyleNames(editor);
    const applied = classesOf(cmp).filter((n) => !texts.has(n));
    const known = plainPresets(editor);
    if (applied.length) {
      const chips = h('div', { class: `${CLS}-chips` });
      applied.forEach((name) => {
        const preset = known.find((p) => p.name === name);
        const chip = h('span', { class: `${CLS}-chip${preset ? '' : ` ${CLS}-chip-missing`}`, title: preset ? describe(preset) : 'This preset no longer exists' });
        const chipName = h('span', { class: `${CLS}-chip-name` }, esc(name));
        if (preset) {
          chipName.setAttribute('role', 'button');
          chipName.setAttribute('tabindex', '0');
          chipName.addEventListener('click', () => openPresetEditor(editor, preset));
        }
        chip.append(h('span', { class: `${CLS}-chip-ico` }, uiIcon('preset')), chipName);
        const x = h('button', { type: 'button', class: `${CLS}-chip-x`, title: `Remove ${name}`, 'aria-label': `Remove ${name}` }, uiIcon('close'));
        x.addEventListener('click', () => setClasses(cmp, classesOf(cmp).filter((n) => n !== name)));
        chip.appendChild(x);
        chips.appendChild(chip);
      });
      body.appendChild(chips);
    }
    const row = h('div', { class: `${CLS}-preset-actions` });
    const save = h('button', { type: 'button', class: `${CLS}-link` }, 'Save style as preset…');
    save.addEventListener('click', saveAsPreset);
    row.appendChild(save);
    const updatable = applied.filter((n) => known.some((p) => p.name === n));
    const captured = captureStyle(editor, cmp);
    if (updatable.length && (Object.keys(captured.attrs).length || tierKeys(captured.tiers).length)) {
      const upd = h('button', { type: 'button', class: `${CLS}-link`, 'data-action': 'update-preset', title: 'Put this element’s own values into the preset (every element using it follows)' }, updatable.length === 1 ? `Update “${esc(updatable[0])}”` : 'Update preset…');
      upd.addEventListener('click', () =>
        updatable.length === 1 ? updatePresetFromSelection(editor, cmp, updatable[0]) : menu(upd, updatable.map((n) => ({ label: n, run: () => updatePresetFromSelection(editor, cmp, n) }))),
      );
      row.appendChild(upd);
    }
    if (applied.length) {
      const detach = h('button', { type: 'button', class: `${CLS}-link`, title: 'Copy the preset values onto this element and unlink it' }, 'Detach');
      detach.addEventListener('click', detachPresets);
      row.appendChild(detach);
    }
    sec.toggleAttribute('data-applied', applied.length > 0);
    save.title = 'Save this style once; every element using it follows changes.';
    body.appendChild(row);
  };

  applyBtn.addEventListener('click', async () => {
    const own = plainPresets(editor);
    const all = listPresets(undefined, editor);
    const global = (await actions.globalPresets()).filter((g) => !isTextStyle(g) && !all.some((p) => p.name === g.name));
    const applied = classesOf(cmp);
    const item = (p: Preset, fromLibrary: boolean) => ({
      label: p.name,
      hint: describe(p),
      checked: applied.includes(p.name),
      run: async () => {
        if (fromLibrary) await actions.usePreset(p);
        const cur = classesOf(cmp);
        setClasses(cmp, cur.includes(p.name) ? cur.filter((n) => n !== p.name) : [...cur, p.name]);
      },
    });
    const items: any[] = [];
    if (own.length) items.push({ label: 'This project', heading: true }, ...own.map((p) => item(p, false)));
    if (global.length) items.push({ label: 'Library', heading: true }, ...global.map((p) => item(p, true)));
    if (!items.length) items.push({ label: 'No presets yet — save this element’s style as one', disabled: true });
    menu(applyBtn, items, { align: 'right' });
  });

  async function saveAsPreset() {
    const captured = captureStyle(editor, cmp);
    const style = captured.attrs;
    if (!Object.keys(style).length && !tierKeys(captured.tiers).length) return toast('Style this element first: a preset saves its colors, fonts and spacing.');
    const suggested = `${String(cmp.get('type')).replace(/^mj-/, '')}-${Object.keys(listPresets(undefined, editor)).length + 1}`;
    const raw = await prompt('Save as preset', { label: 'Name', placeholder: suggested, ok: 'Save preset', hint: `Captures ${Array.from(new Set([...Object.keys(style), ...tierKeys(captured.tiers)])).join(', ')}. This element then uses the preset.` });
    if (!raw) return;
    const name = raw.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '');
    if (!name) return;
    if (listPresets(undefined, editor).some((p) => p.name === name)) return toast(`A preset named “${name}” already exists.`, { kind: 'error' });
    await actions!.savePreset(presetFrom(editor, { name }, style, captured.tiers));
    // The element now follows the preset instead of its own copies.
    clearCaptured(editor, cmp, captured, name);
    toast(`Saved preset “${name}”`);
  }

  function detachPresets() {
    const known = listPresets(undefined, editor);
    const attrs = { ...cmp.getAttributes() } as Record<string, string>;
    const defaults = (cmp.get('style-default') || {}) as Record<string, string>;
    const texts = textStyleNames(editor);
    classesOf(cmp).forEach((name) => {
      if (texts.has(name)) return;
      const preset = known.find((p) => p.name === name);
      preset &&
        Object.keys(preset.attrs).forEach((k) => {
          // The element's own values win, like in MJML.
          if (!attrs[k] || attrs[k] === defaults[k]) attrs[k] = preset.attrs[k];
        });
    });
    // Text styles stay applied (they have their own picker).
    const keep = classesOf(cmp).filter((n) => texts.has(n));
    keep.length ? (attrs[PRESET_ATTR] = keep.join(' ')) : delete attrs[PRESET_ATTR];
    cmp.setAttributes(attrs);
  }

  paint();
  return sec;
}

export const levelFor = (cmp: Component): ComponentLevel | null => {
  const type = String(cmp.get('type'));
  if (SECTION_LEVEL.has(type)) return 'section';
  const parent = String(cmp.parent()?.get('type') || '');
  if (parent === 'mj-column' || parent === 'mj-hero') return 'content';
  return null;
};

/** Turn the selection into a linked component and put an instance in its place. */
export async function createComponentFrom(editor: Editor, cmp: Component) {
  const actions = getLibraryActions(editor);
  const level = levelFor(cmp);
  if (!actions?.createComponent || !level) return;
  const raw = await prompt('Create component', {
    label: 'Name',
    placeholder: level === 'section' ? 'Header' : 'Signature',
    ok: 'Create component',
    hint: 'Edits to it update every copy.',
  });
  if (!raw?.trim()) return;
  try {
    const name = await actions.createComponent(raw.trim(), level, cmp.toHTML());
    const parent = cmp.parent();
    if (!parent) return;
    const at = cmp.index();
    const added = parent.components().add({ type: COMPONENT_TAG, attributes: { ref: name } }, { at }) as unknown as Component | Component[];
    const instance = Array.isArray(added) ? added[0] : added;
    editor.select(undefined as any);
    cmp.remove();
    instance && editor.select(instance);
    toast(`Created component “${name}”`);
  } catch (err: any) {
    toast(`Couldn't create the component: ${err?.message || err}`, { kind: 'error' });
  }
}

/** Extra Design-header buttons for the library. */
export function libraryHeaderActions(editor: Editor, cmp: Component, act: (icon: any, label: string, fn: () => void, disabled?: boolean) => void) {
  const actions = getLibraryActions(editor);
  if (!actions) return;
  if (isMahActive(editor)) {
    if (actions.createMahComponent && canExtractMah(cmp)) act('component', 'Create component (⌥⌘K)', () => createMahComponentFrom(editor, cmp));
    return;
  }
  if (isInstance(cmp)) {
    act('component', 'Edit main component', () => editor.trigger(evEditComponent, { ref: refOf(cmp), component: cmp }));
    act('instance', 'Detach instance', () => editor.runCommand(cmdDetach, { component: cmp }));
    return;
  }
  if (actions.createComponent && levelFor(cmp)) act('component', 'Create component (⌥⌘K)', () => createComponentFrom(editor, cmp));
}

/** ⌥⌘K: make the selection a component. */
export function addLibraryKeymaps(editor: Editor) {
  editor.Keymaps.add('mjml:create-component', '⌘+alt+k, ctrl+alt+k', () => {
    const cmp = editor.getSelected();
    if (!cmp) return;
    if (isMahActive(editor)) {
      getLibraryActions(editor)?.createMahComponent && createMahComponentFrom(editor, cmp);
      return;
    }
    getLibraryActions(editor)?.createComponent && createComponentFrom(editor, cmp);
  }, { prevent: true } as any);
}

/** Nothing selected: the project's presets, to review and delete. */
export function managePresetsSection(editor: Editor): HTMLElement | null {
  const actions = getLibraryActions(editor);
  if (!actions) return null;
  const presets = plainPresets(editor);
  const sec = h('section', { class: `${CLS}-sec ${CLS}-sec-preset` });
  sec.innerHTML = `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title">${uiIcon('preset')}Presets</span></div>`;
  const body = h('div', { class: `${CLS}-sec-body` });
  sec.appendChild(body);
  // None yet: nothing to manage (elements offer “Save style as preset”).
  if (!presets.length) return null;
  const used = (name: string) => {
    let n = 0;
    editor.getWrapper()?.onAll((c) => classesOf(c).includes(name) && n++);
    return n;
  };
  presets.forEach((p) => {
    const row = h('div', { class: `${CLS}-preset-row`, title: describe(p) });
    const count = used(p.name);
    row.append(
      h('span', { class: `${CLS}-chip-ico` }, uiIcon('preset')),
      h('span', { class: `${CLS}-preset-name` }, esc(p.name)),
      h('span', { class: `${CLS}-preset-count` }, count ? `${count} here` : ''),
    );
    const edit = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: `Edit ${p.name}`, 'aria-label': `Edit ${p.name}` }, uiIcon('style'));
    edit.addEventListener('click', () => openPresetEditor(editor, p));
    row.appendChild(edit);
    const del = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: `Delete ${p.name}`, 'aria-label': `Delete ${p.name}` }, uiIcon('trash'));
    del.addEventListener('click', async () => {
      await actions.deletePreset(p.name);
      toast(`Deleted preset “${p.name}”`);
    });
    row.appendChild(del);
    body.appendChild(row);
  });
  return sec;
}

/** A linked instance: what it's linked to, and the two ways out. */
export function instanceSection(editor: Editor, cmp: Component): HTMLElement | null {
  if (!isInstance(cmp)) return null;
  const ref = refOf(cmp);
  const sec = h('section', { class: `${CLS}-sec ${CLS}-sec-preset` });
  sec.innerHTML = `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title">${uiIcon('component')}Main component</span></div>`;
  const body = h('div', { class: `${CLS}-sec-body` });
  const chip = h('span', { class: `${CLS}-chip`, title: 'A linked copy. Edit the main component to change every copy, or detach this one to edit it here.' });
  chip.append(h('span', { class: `${CLS}-chip-ico` }, uiIcon('component')), h('span', { class: `${CLS}-chip-name` }, esc(ref)));
  const chips = h('div', { class: `${CLS}-chips` });
  chips.append(chip);
  body.append(chips);
  const row = h('div', { class: `${CLS}-preset-actions` });
  const edit = h('button', { type: 'button', class: `${CLS}-link` }, 'Edit main component');
  edit.addEventListener('click', () => editor.trigger(evEditComponent, { ref, component: cmp }));
  const detach = h('button', { type: 'button', class: `${CLS}-link` }, 'Detach');
  detach.addEventListener('click', () => editor.runCommand(cmdDetach, { component: cmp }));
  row.append(edit, detach);
  body.append(row);
  sec.append(body);
  return sec;
}
