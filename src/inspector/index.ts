/**
 * Design panel (right side): the inspector for the selected element of the
 * open .mah document (`mah/editor/inspector.ts` builds its sections). With
 * nothing selected it shows the email's settings, dark mode, client preview
 * and delivery checks.
 *
 * On Tablet/Mobile, edits become `@media` rules for that tier (the strip at
 * the top says so); Desktop edits the base styles Outlook shows.
 */
import { evMahState, getMahState, isMahActive } from '../mah/editor/state';
import { MAH_PANEL_CSS, mahEmailSections, mahSections } from '../mah/editor/inspector';
import { LINK_CSS } from './links';
import { DESIGN_ROWS_CSS } from '../mah/editor/designRows';
import { clearMahTierOverrides, getMahOverrides, isMahOverrideTier, targetClassOf, tierMaxWidth } from '../mah/editor/responsive';
import { T as MAH_T } from '../mah/editor/convert';
import type { Component, Editor } from 'grapesjs';
import { altKeyHint, keyHint } from '../core/dom';
import { UiIconName, uiIcon } from '../icons';
import { Tier, getResponsive, evResponsiveUpdate } from '../responsive';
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

const tierLabel = (tier: Tier) => tier[0].toUpperCase() + tier.slice(1);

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
    // ("Inside Icon card", the parent's name selects it).
    const named = cmp.getName() !== meta.label && !String(type).startsWith('mahl-');
    if (named) {
      head.appendChild(h('div', { class: `${CLS}-head-type` }, escapeHtml(meta.label)));
    } else if (parent && String(parent.get('type')) !== 'wrapper') {
      const sub = h('div', { class: `${CLS}-head-type` }, 'Inside ');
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
  const renderSeveral = (list: Component[]) => {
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
    head.appendChild(actions);
    const items = h('div', { class: `${CLS}-scroll ${CLS}-several` });
    list.forEach((c) => {
      const btn = h('button', { type: 'button', class: `${CLS}-btn`, title: 'Select only this one' }, `<span>${escapeHtml(c.getName())}</span>`);
      btn.addEventListener('click', () => editor.select(c));
      items.appendChild(btn);
    });
    el.append(head, items);
    lastCmp = undefined;
  };

  const render = () => {
    raf = 0;
    if (destroyed) return;
    const cmp = editor.getSelected() as Component | undefined;
    const scroll = el.querySelector(`.${CLS}-scroll`)?.scrollTop || 0;
    const searching = search.el.contains(document.activeElement);
    el.innerHTML = '';
    built = null;
    if (!isMahActive(editor)) {
      el.appendChild(h('div', { class: `${CLS}-head` }, `<div class="${CLS}-head-title"><span class="${CLS}-head-ico">${uiIcon('tBody')}</span><span class="${CLS}-head-name">Email</span></div><div class="${CLS}-head-type">No email open</div>`));
      return;
    }
    const all = editor.getSelectedAll() as Component[];
    if (all.length > 1) {
      renderSeveral(all);
      return;
    }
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
    el.appendChild(search.el);
    searching && search.el.querySelector('input')?.focus();
    const scroller = h('div', { class: `${CLS}-scroll` });
    const client = cmp ? null : clientPreviewSection(editor);
    client && scroller.appendChild(client);
    const mah = cmp ? mahSections(editor, cmp) : mahEmailSections(editor);
    scroller.appendChild(mah.el);
    const dark = cmp ? null : darkModeSection(editor);
    dark && scroller.appendChild(dark.el);
    if (!cmp) scroller.appendChild(deliverySection(editor));
    el.appendChild(scroller);
    built = { update: () => (mah.update(), dark?.update(), search.update(), find()) };
    cssBinding = !cmp ? (getMahState(editor)?.body ? bodyBinding(editor) : null) : hasStyle ? createMahBinding(editor, cmp) : null;
    find();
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
      // "Clear" appears/disappears with this tier's @media rules.
      if (cmp && isMahOverrideTier(ctrl.getTier())) {
        const tier = ctrl.getTier() as 'tablet' | 'mobile';
        const has = !!Object.keys(getMahOverrides(editor, cmp)[tier] || {}).length;
        const shown = Array.from(el.querySelectorAll(`.${CLS}-tierbar .${CLS}-link`)).some((b) => /^Clear/.test(b.textContent || ''));
        has !== shown && schedule();
      }
    };
    upRaf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : (setTimeout(run) as unknown as number);
  };

  const onUpdate = (cmp: Component) => {
    const sel = editor.getSelected();
    if (!sel || cmp === sel) update();
  };

  editor.on('component:toggled', schedule);
  editor.on(evProjectSettings, update);
  editor.on(evMahState, schedule);
  editor.on('component:update:mahAttrs', (cmp: Component) => cmp === editor.getSelected() && update());
  const offCompat = onCompatSettings(schedule);
  editor.on(`device:select ${evResponsiveUpdate} ${evClientPreview}`, schedule);
  editor.on('component:update', onUpdate);
  editor.on('component:styleUpdate undo redo', update);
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
