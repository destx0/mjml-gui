/**
 * Design panel ↔ project library: presets (MJML `mj-class`) and linked
 * components. Shown only when an app (the workspace) provides library actions.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { COMPONENT_TAG, ComponentLevel, Preset, getLibraryActions, isTextStyle, listPresets } from '../library/context';
import { cmdDetach, evEditComponent, isInstance, refOf } from '../components/LinkedComponent';
import { menu, prompt, toast } from '../workspace/ui/kit';
import { CLS, h } from './fields';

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
        chip.append(h('span', { class: `${CLS}-chip-ico` }, uiIcon('preset')), h('span', { class: `${CLS}-chip-name` }, esc(name)));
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
    const style = ownStyle(cmp);
    if (!Object.keys(style).length) return toast('Style this element first: a preset saves its colors, fonts and spacing.');
    const suggested = `${String(cmp.get('type')).replace(/^mj-/, '')}-${Object.keys(listPresets(undefined, editor)).length + 1}`;
    const raw = await prompt('Save as preset', { label: 'Name', placeholder: suggested, ok: 'Save preset', hint: `Captures ${Object.keys(style).join(', ')}. This element then uses the preset.` });
    if (!raw) return;
    const name = raw.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '');
    if (!name) return;
    if (listPresets(undefined, editor).some((p) => p.name === name)) return toast(`A preset named “${name}” already exists.`, { kind: 'error' });
    await actions!.savePreset({ name, attrs: style });
    // The element now follows the preset instead of its own copies.
    const attrs = { ...cmp.getAttributes() };
    Object.keys(style).forEach((k) => delete attrs[k]);
    attrs[PRESET_ATTR] = [...classesOf(cmp), name].join(' ');
    cmp.setAttributes(attrs);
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
    cmp && getLibraryActions(editor)?.createComponent && createComponentFrom(editor, cmp);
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
