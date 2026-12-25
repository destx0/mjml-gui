/**
 * Design panel (right side): the inspector for the selected element of the
 * open .mah document (`mah/editor/inspector.ts` builds its sections). With
 * nothing selected it shows the email's settings, dark mode, client preview
 * and delivery checks.
 *
 * On Tablet/Mobile, edits become `@media` rules for that tier (the devices at
 * the top switch, see `deviceStrip.ts`); Desktop edits the base styles Outlook shows.
 */
import { evMahState, getMahState, isMahActive } from '../mah/editor/state';
import { namesOf, severalSections, styled } from '../mah/editor/severalSections';
import { severalBinding } from './several';
import { MAH_PANEL_CSS, mahEmailSections, mahSections } from '../mah/editor/inspector';
import { LINK_CSS } from './links';
import { DESIGN_ROWS_CSS } from '../mah/editor/designRows';
import { clearMahTierOverrides, getMahOverrides, targetClassOf, tierMaxWidth } from '../mah/editor/responsive';
import { T as MAH_T } from '../mah/editor/convert';
import type { Component, Editor } from 'grapesjs';
import { altKeyHint, keyHint } from '../core/dom';
import { UiIconName, uiIcon } from '../icons';
import { TierOverrides, getResponsive, evResponsiveUpdate } from '../responsive';
import { TierValues, arrive, createDeviceStrip, evDeviceValues } from './deviceStrip';
import { CLS, escapeHtml, h } from './fields';
import { INSPECTOR_CSS } from './styles';
import { evProjectSettings } from '../library/projectSettings';
import { PANEL_SEARCH_CSS, createPanelSearch } from './panelSearch';
import type { Binding } from './binding';
import { createMahBinding } from '../mah/editor/binding';
import { bodyBinding } from '../mah/editor/inspector';
import { createMahComponentFrom, extractRange } from '../mah/editor/extract';
import { getLibraryActions } from '../library/context';
import { addLibraryKeymaps, libraryHeaderActions } from './library';
import { LOGIC_PANEL_CSS } from './logicSection';
import { darkModeSection } from './emailSettings';
import { WEIGHTS, fontOptions } from './fontOptions';
import { deliverySection } from '../compat/deliveryPanel';
import { onCompatSettings } from '../compat/settings';
import { clientPreviewSection } from '../clientPreview/panel';
import { evClientPreview } from '../clientPreview';

export { fontOptions, WEIGHTS };

const TYPE_META: Record<string, { label: string; icon: UiIconName }> = {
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

/** Blocks of one type drawn with their own icon. */
const TAG_ICONS: Record<string, UiIconName> = { section: 'layout', img: 'tImage', a: 'link', h1: 'tText' };

export const typeMeta = (type: string) => TYPE_META[type] || { label: type.replace(/^mahl?-/, ''), icon: 'blocks' as UiIconName };

/** What Tablet and Mobile have of their own; of several blocks, the values any of them has. */
const ownValues = (own: TierOverrides[]): TierValues => {
  const list = (tier: 'tablet' | 'mobile') => {
    const all = own.flatMap((o) => Object.entries(o[tier] || {}));
    return Array.from(new Set(all.map(([prop]) => prop)), (prop) => ({ prop, value: Array.from(new Set(all.filter(([p]) => p === prop).map(([, v]) => v))).join(' or ') }));
  };
  return { tablet: list('tablet'), mobile: list('mobile') };
};

function ensureCss() {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjf]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjf', '');
  style.textContent = INSPECTOR_CSS + LOGIC_PANEL_CSS + MAH_PANEL_CSS + LINK_CSS + DESIGN_ROWS_CSS + PANEL_SEARCH_CSS;
  document.head.appendChild(style);
}

interface Built {
  update(): void;
}

export interface DesignPanel {
  el: HTMLElement;
  render(): void;
  update(): void;
  /** Put the cursor in the search. */
  search(): void;
  destroy(): void;
}

/**
 * Ctrl+Z in a field: takes back what is being typed. With nothing typed since
 * the field was entered or its value applied, it undoes the email's last
 * change, as everywhere else.
 */
function undoFromFields(editor: Editor, el: HTMLElement): () => void {
  let typed = false;
  const clean = () => void (typed = false);
  const onInput = (e: Event) => void (typed = (e.target as HTMLElement).matches('input:not([type="checkbox"], [type="color"]), textarea'));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') return void queueMicrotask(clean);
    const field = e.target as HTMLElement;
    if (typed || e.altKey || !(e.ctrlKey || e.metaKey) || !field.matches('input, textarea, select')) return;
    const key = e.key.toLowerCase();
    const redo = key === 'y' || (key === 'z' && e.shiftKey);
    if (!redo && key !== 'z') return;
    e.preventDefault();
    e.stopPropagation();
    // A focused field keeps what it shows: out of it while the panel follows the email, then back.
    field.blur();
    editor.runCommand(redo ? 'core:redo' : 'core:undo');
    requestAnimationFrame(() => requestAnimationFrame(() => document.activeElement === document.body && field.isConnected && field.focus()));
  };
  const events: [string, (e: any) => void][] = [['focusin', clean], ['change', clean], ['input', onInput], ['keydown', onKey]];
  events.forEach(([name, fn]) => el.addEventListener(name, fn));
  return () => events.forEach(([name, fn]) => el.removeEventListener(name, fn));
}

/** Mount the Design panel into `host`. */
export function createDesignPanel(editor: Editor, host: HTMLElement): DesignPanel {
  ensureCss();
  const ctrl = getResponsive(editor);
  const el = h('div', { class: `${CLS}-panel` });
  host.appendChild(el);

  let built: Built | null = null;
  let raf = 0;
  const search = createPanelSearch(() => find());
  /** What the search's own CSS fields edit. */
  let cssBinding: Binding | null = null;
  const find = () => search.apply(el.querySelector<HTMLElement>(`.${CLS}-scroll`), cssBinding);

  const header = (cmp: Component) => {
    const type = String(cmp.get('type'));
    const meta = typeMeta(type);
    const icon = TAG_ICONS[String(cmp.get('mahTag') || '')] || meta.icon;
    const head = h('div', { class: `${CLS}-head` });
    const title = h('div', { class: `${CLS}-head-title` });
    title.innerHTML = `<span class="${CLS}-head-ico">${uiIcon(icon)}</span><span class="${CLS}-head-name">${escapeHtml(cmp.getName())}</span>`;
    const tag = String(cmp.get('mahTag') || '');
    tag && (title.title = `<${tag}>`);
    const actions = h('div', { class: `${CLS}-head-actions` });
    const parent = cmp.parent();
    const act = (icon: UiIconName, label: string, fn: () => void, disabled = false) => {
      const btn = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: label, 'aria-label': label }, uiIcon(icon));
      btn.disabled = disabled;
      btn.addEventListener('click', fn);
      actions.appendChild(btn);
    };
    const parentSelectable = parent && String(parent.get('type')) !== 'wrapper' && parent.get('selectable') !== false;
    act('arrowUp', 'Select parent (Esc)', () => parent && editor.select(parent), !parentSelectable);
    act('copy', `Duplicate (${keyHint('D')})`, () => editor.runCommand('tlb-clone'), cmp.get('copyable') === false);
    act('trash', 'Delete (⌫)', () => editor.runCommand('core:component-delete'), cmp.get('removable') === false);
    libraryHeaderActions(editor, cmp, act);
    head.append(title, actions);
    // Subtitle: the type when the layer was renamed, otherwise where it lives
    // ("in Icon card", the parent's name selects it).
    const named = cmp.getName() !== meta.label && !String(type).startsWith('mahl-');
    if (named) {
      head.appendChild(h('div', { class: `${CLS}-head-type` }, escapeHtml(meta.label)));
    } else if (parent && String(parent.get('type')) !== 'wrapper') {
      const sub = h('div', { class: `${CLS}-head-type` }, 'in ');
      // A component's content area: the component is what people know.
      const owner = String(parent.get('type')) === 'mahl-slot' ? parent.closestType('mahl-include') : undefined;
      const parentName = escapeHtml((owner || parent).getName());
      if (parentSelectable) {
        const link = h('button', { type: 'button', class: `${CLS}-link ${CLS}-head-parent`, title: 'Select parent (Esc)' }, parentName);
        link.addEventListener('click', () => editor.select(parent));
        sub.appendChild(link);
      } else sub.append((owner || parent).getName());
      head.appendChild(sub);
    }
    return head;
  };

  /** Several blocks selected: what they are, and what can be done with them together. */
  const headerOfSeveral = (list: Component[]) => {
    const head = h('div', { class: `${CLS}-head` }, `<div class="${CLS}-head-title"><span class="${CLS}-head-ico">${uiIcon('layers')}</span><span class="${CLS}-head-name">${list.length} blocks</span></div>`);
    const actions = h('div', { class: `${CLS}-head-actions` });
    const act = (icon: UiIconName, label: string, fn: () => void, disabled = false) => {
      const btn = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: label, 'aria-label': label }, uiIcon(icon));
      btn.disabled = disabled;
      btn.addEventListener('click', fn);
      actions.appendChild(btn);
    };
    if (getLibraryActions(editor)?.createMahComponent) {
      const ok = !!extractRange(list);
      act('component', ok ? `Create one component from these (${altKeyHint('K')})` : 'Blocks of one column or section can become a component together', () => createMahComponentFrom(editor, list), !ok);
    }
    act('trash', 'Delete (⌫)', () => editor.runCommand('core:component-delete'));
    const names = namesOf(list);
    head.append(actions, h('div', { class: `${CLS}-head-type`, title: names }, escapeHtml(names)));
    return head;
  };

  const render = () => {
    raf = 0;
    if (destroyed) return;
    const cmp = editor.getSelected() as Component | undefined;
    const scroll = el.querySelector(`.${CLS}-scroll`)?.scrollTop || 0;
    const searching = search.el.contains(document.activeElement);
    const inStrip = !!document.activeElement?.closest(`.${CLS}-devices`);
    el.innerHTML = '';
    built = null;
    if (!isMahActive(editor)) {
      el.appendChild(h('div', { class: `${CLS}-head` }, `<div class="${CLS}-head-title"><span class="${CLS}-head-ico">${uiIcon('tBody')}</span><span class="${CLS}-head-name">Email</span></div><div class="${CLS}-head-type">No email open</div>`));
      return;
    }
    const all = editor.getSelectedAll() as Component[];
    const several = all.length > 1;
    if (several) el.appendChild(headerOfSeveral(all));
    else if (!cmp) el.appendChild(h('div', { class: `${CLS}-head` }, `<div class="${CLS}-head-title"><span class="${CLS}-head-ico">${uiIcon('tBody')}</span><span class="${CLS}-head-name">Email</span></div><div class="${CLS}-head-type">Nothing selected</div>`));
    else el.appendChild(header(cmp));
    const mahType = cmp ? String(cmp.get('type') || '') : '';
    /** The blocks with a style of their own. */
    const blocks = several ? styled(all) : cmp && ![MAH_T.directive, MAH_T.comment, MAH_T.include, 'mahl-slot'].includes(mahType) ? [cmp] : [];
    const hasStyle = blocks.length > 0;
    const bp = ctrl.getBreakpoints();
    const cls = blocks.length === 1 ? targetClassOf(editor, blocks[0], false) : null;
    const note = (tier: 'tablet' | 'mobile') => `Up to ${tierMaxWidth(tier, bp)}px wide: @media rules${cls ? ` for .${cls}` : ''} in this email’s <style>. Not in Outlook on Windows.`;
    let mah: ReturnType<typeof mahEmailSections> | undefined;
    const strip = createDeviceStrip(editor, {
      values: () => (cmp ? ownValues(blocks.map((c) => getMahOverrides(editor, c))) : mah?.tiers?.() || { tablet: [], mobile: [] }),
      clear: hasStyle ? (tier) => editor.UndoManager.group(() => blocks.forEach((c) => clearMahTierOverrides(editor, c, tier))) : undefined,
      notes: { desktop: 'Written inline: what every inbox shows, Outlook too. Tablet and Mobile take these unless they have their own.', tablet: note('tablet'), mobile: note('mobile') },
    });
    // On the header's second line, beside where the block is.
    const head = el.querySelector(`.${CLS}-head`)!;
    const line = h('div', { class: `${CLS}-head-sub` });
    line.append(head.querySelector(`.${CLS}-head-type`) || '', strip.el);
    head.appendChild(line);
    el.appendChild(search.el);
    searching && search.el.querySelector('input')?.focus();
    const scroller = h('div', { class: `${CLS}-scroll` });
    const client = cmp ? null : clientPreviewSection(editor);
    client && scroller.appendChild(client);
    const sections = (mah = several ? severalSections(editor, all) : cmp ? mahSections(editor, cmp) : mahEmailSections(editor));
    scroller.appendChild(sections.el);
    const dark = cmp ? null : darkModeSection(editor);
    dark && scroller.appendChild(dark.el);
    if (!cmp) scroller.appendChild(deliverySection(editor));
    el.appendChild(scroller);
    built = { update: () => (sections.update(), dark?.update(), search.update(), strip.update(scroller), find()) };
    cssBinding = !cmp ? (getMahState(editor)?.body ? bodyBinding(editor) : null) : hasStyle ? severalBinding(blocks.map((c) => createMahBinding(editor, c))) : null;
    strip.update(scroller);
    find();
    const shown = all.map((c) => c.cid).join();
    if (lastShown === shown) scroller.scrollTop = scroll;
    if (inStrip) strip.el.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    arrive(editor, scroller);
    lastShown = shown;
  };
  let lastShown = '';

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
      // The header's name can change too.
      const cmp = editor.getSelected();
      const name = el.querySelector(`.${CLS}-head-name`);
      if (cmp && editor.getSelectedAll().length < 2 && name && name.textContent !== cmp.getName()) name.textContent = cmp.getName();
    };
    upRaf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : (setTimeout(run) as unknown as number);
  };

  const onUpdate = (cmp: Component) => {
    const sel = editor.getSelectedAll() as Component[];
    if (!sel.length || sel.includes(cmp)) update();
  };

  editor.on('component:toggled', schedule);
  editor.on(evProjectSettings, update);
  editor.on(evMahState, schedule);
  editor.on('component:update:mahAttrs', (cmp: Component) => (editor.getSelectedAll() as Component[]).includes(cmp) && update());
  const offCompat = onCompatSettings(schedule);
  editor.on(`device:select ${evResponsiveUpdate} ${evClientPreview}`, schedule);
  editor.on('component:update', onUpdate);
  editor.on(`component:styleUpdate undo redo ${evDeviceValues}`, update);
  editor.on('component:add component:remove', update);
  addLibraryKeymaps(editor);
  render();
  const offUndo = undoFromFields(editor, el);
  // Frame callbacks still pending must not touch a destroyed editor.
  editor.on('destroy', () => (destroyed = true));

  return {
    el,
    render: schedule,
    update,
    search: () => search.focus(),
    destroy() {
      destroyed = true;
      editor.off('component:toggled', schedule);
      offCompat();
      offUndo();
      el.remove();
    },
  };
}
