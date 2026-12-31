/**
 * Design panel (right side): the settings of the selected block of the open
 * .mah document (`mah/editor/inspector.ts` makes them), or of the email with
 * nothing selected.
 *
 * One long column of sections, filed under categories. A rail of icons
 * (`rail.ts`), on whichever edge it was put, goes to a category and says which
 * one is on show. Beside the search is what the styles are for: every device
 * (Base), or one device's own (`deviceStrip.ts`).
 */
import type { Component, Editor } from 'grapesjs';
import { evClientPreview } from '../clientPreview';
import { clientPreviewSection } from '../clientPreview/panel';
import { deliverySection } from '../compat/deliveryPanel';
import { onCompatSettings } from '../compat/settings';
import { evProjectSettings } from '../library/projectSettings';
import { createMahBinding } from '../mah/editor/binding';
import { onBoard } from '../mah/editor/boardGuard';
import { T as MAH_T } from '../mah/editor/convert';
import { MAH_PANEL_CSS } from '../mah/editor/design/css';
import { bodyBinding } from '../mah/editor/design/email';
import { type Filed, layOut } from '../mah/editor/design/filing';
import { DESIGN_ROWS_CSS } from '../mah/editor/designRows';
import { mahEmailSections, mahSections } from '../mah/editor/inspector';
import { clearMahTierOverrides, getMahOverrides, targetClassOf, tierMaxWidth } from '../mah/editor/responsive';
import { severalSections, styled } from '../mah/editor/severalSections';
import { evMahState, getMahState, isMahActive } from '../mah/editor/state';
import { type StyleScope, TIERS, type Tier, type TierOverrides, evResponsiveUpdate, getResponsive } from '../responsive';
import { onPref, pref } from '../settings/preferences';
import type { Binding } from './binding';
import { categoryOf } from './categories';
import { FIELDS_CSS } from './css/fields';
import { PANEL_CSS } from './css/panel';
import { RAIL_CSS } from './css/rail';
import { SHELL_CSS } from './css/shell';
import { type DeviceStrip, type TierValues, arrive, createDeviceStrip, evDeviceValues, noTierValues } from './deviceStrip';
import { darkModeSection } from './emailSettings';
import { CLS, h } from './fields';
import { WEIGHTS, fontOptions } from './fontOptions';
import { emailHeader, headerOf, headerOfSeveral, iconOfBlock, typeMeta } from './header';
import { addLibraryKeymaps } from './library';
import { LINK_CSS } from './links';
import { LOGIC_PANEL_CSS } from './logicSection';
import { PANEL_SEARCH_CSS, createPanelSearch } from './panelSearch';
import { type ScrollSpy, createRail, spyScroll } from './rail';
import { collapsible, evReveal, setFold, unfoldAround } from './sections';
import { severalBinding } from './several';
import { undoFromFields } from './undoKeys';
import { spaced } from '../ui/spacing/scale';

export { WEIGHTS, fontOptions, typeMeta };

/** What each device has of its own; of several blocks, the values any of them has. */
const ownValues = (own: TierOverrides[]): TierValues => {
  const out = noTierValues();
  TIERS.forEach((tier) => {
    const all = own.flatMap((o) => Object.entries(o[tier] || {}));
    out[tier] = Array.from(new Set(all.map(([prop]) => prop)), (prop) => ({ prop, value: Array.from(new Set(all.filter(([p]) => p === prop).map(([, v]) => v))).join(' or ') }));
  });
  return out;
};

function ensureCss() {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjf]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjf', '');
  style.textContent = spaced(PANEL_CSS + FIELDS_CSS + RAIL_CSS + LOGIC_PANEL_CSS + MAH_PANEL_CSS + LINK_CSS + DESIGN_ROWS_CSS + PANEL_SEARCH_CSS + SHELL_CSS);
  document.head.appendChild(style);
}

/** Says something is set in a row, not only what it inherits or always has. */
const SET = [`[data-set]:not([data-attr^="mah:"], [data-attr$=":mode"], [data-attr="kind"])`, '.mah-chip', `.${CLS}-toggle:not([data-attr^="mah:"]) input:checked`].join();
const isSet = (row: Element) => !!row.querySelector(SET);
const rowsIn = (el: Element) => Array.from(el.querySelectorAll<HTMLElement>(`.${CLS}-row:not([hidden])`));

/** On a folded section: how much in it is set. */
function countFolds(scroller: HTMLElement): void {
  scroller.querySelectorAll<HTMLElement>(`.${CLS}-sec-collapsible`).forEach((sec) => {
    const n = rowsIn(sec).filter(isSet).length;
    const title = sec.querySelector(`.${CLS}-sec-title`);
    let count = title?.querySelector<HTMLElement>(`:scope > .${CLS}-sec-count`);
    if (!n) return void count?.remove();
    if (!count) title?.appendChild((count = h('span', { class: `${CLS}-sec-count` })));
    if (!count) return;
    count.textContent = String(n);
    count.title = `${n} set`;
  });
}

export interface DesignPanel {
  el: HTMLElement;
  render(): void;
  update(): void;
  /** Put the cursor in the search. */
  search(): void;
  destroy(): void;
}

/** Mount the Design panel into `host`. */
export function createDesignPanel(editor: Editor, host: HTMLElement): DesignPanel {
  ensureCss();
  const ctrl = getResponsive(editor);
  const el = h('div', { class: `${CLS}-panel` });
  host.appendChild(el);

  let update: (() => void) | null = null;
  let scroller: HTMLElement | null = null;
  let spy: ScrollSpy | undefined;
  let strip: DeviceStrip | undefined;
  let destroyed = false;
  /** The category gone to: the next block shows it too. */
  let wanted = '';

  const search = createPanelSearch(() => find());
  /** What the search's own CSS fields edit. */
  let cssBinding: Binding | null = null;
  const find = () => {
    search.apply(scroller, cssBinding);
    mark();
  };

  const rail = createRail({
    label: 'Settings',
    edge: pref('designRail'),
    onPick(id) {
      const part = partOf(id);
      // Nothing in it is found: it is what people want to see now.
      if (part && search.query() && !part.querySelector('[data-hit]')) search.clear();
      if (part && !part.querySelector(`.${CLS}-sec:not(.${CLS}-sec-collapsible), .${CLS}-sec[data-open]`)) {
        const first = part.querySelector<HTMLElement>(`.${CLS}-sec-collapsible`);
        first && setFold(first, true, false);
      }
      wanted = id;
      spy?.goTo(id);
    },
  });
  const work = h('div', { class: `${CLS}-work`, 'data-edge': pref('designRail') });
  const partOf = (id: string) => scroller?.querySelector<HTMLElement>(`:scope > [data-cat="${id}"]`);

  /** What the rail says of each category. */
  const mark = () => {
    if (!scroller) return;
    countFolds(scroller);
    const finding = !!search.query();
    scroller.querySelectorAll<HTMLElement>(':scope > [data-cat]').forEach((part) => {
      const rows = rowsIn(part);
      const own = rows.filter((r) => r.querySelector(`.${CLS}-devs, [data-overridden]`)).length;
      rail.mark(part.dataset.cat!, {
        set: rows.some(isSet),
        count: own,
        dim: finding && !part.querySelector('[data-hit]'),
        says: own ? `${own} differ${own === 1 ? 's' : ''} on a device` : '',
      });
    });
    spy?.update();
  };

  let lastShown = '';
  const render = () => {
    if (destroyed) return;
    const cmp = editor.getSelected() as Component | undefined;
    const at = scroller?.scrollTop || 0;
    const active = document.activeElement;
    const inSearch = search.el.contains(active);
    const inStrip = !!active?.closest(`.${CLS}-devices, .${CLS}-scope`) && el.contains(active);
    spy?.destroy();
    spy = undefined;
    el.innerHTML = '';
    update = scroller = null;
    if (!isMahActive(editor)) return void el.appendChild(emailHeader('No email open'));

    const all = editor.getSelectedAll() as Component[];
    const several = all.length > 1;
    const type = cmp ? String(cmp.get('type') || '') : '';
    /** The blocks with a style of their own. */
    const blocks = several ? styled(all) : cmp && ![MAH_T.directive, MAH_T.comment, MAH_T.include, MAH_T.slot].includes(type as any) ? [cmp] : [];
    const made = several ? severalSections(editor, all) : cmp ? mahSections(editor, cmp) : mahEmailSections(editor);

    strip = createDeviceStrip(editor, {
      values: () => (cmp ? ownValues(blocks.map((c) => getMahOverrides(editor, c))) : made.tiers?.() || noTierValues()),
      clear: blocks.length ? (tier) => editor.UndoManager.group(() => blocks.forEach((c) => clearMahTierOverrides(editor, c, tier))) : undefined,
      notes: () => notesOf(blocks),
    });
    const bar = h('div', { class: `${CLS}-find` });
    bar.append(search.el, strip.el);

    scroller = h('div', { class: `${CLS}-scroll` });
    const parts = Array.from(made.el.children) as HTMLElement[];
    // The variants side by side aren't an email: no settings of one.
    const email = !cmp && !onBoard(editor);
    const dark = email ? darkModeSection(editor) : null;
    if (email) {
      const more: Filed[] = [{ cat: 'dark', el: dark!.el }];
      const delivery = deliverySection(editor, () => spy?.update());
      collapsible({ el: delivery }, { key: 'delivery/Delivery' });
      more.push({ cat: 'delivery', el: delivery });
      parts.push(...layOut(more));
      const client = clientPreviewSection(editor);
      if (client) {
        collapsible({ el: client }, { key: 'inbox/Client' });
        parts[0].prepend(client);
      }
    }
    scroller.append(...parts);
    const tabs = parts.flatMap((p) => categoryOf(p.dataset.cat || '') || []);
    rail.setTabs(tabs.map((t) => ({ id: t.id, label: t.label, short: t.short, icon: t.id === 'content' && cmp && !several ? iconOfBlock(cmp) : t.icon, controls: `mjf-cat-${t.id}` })));
    // One category is no choice.
    rail.el.hidden = tabs.length < 2;
    work.replaceChildren(rail.el, scroller);
    el.append(several ? headerOfSeveral(editor, all) : cmp ? headerOf(editor, cmp) : emailHeader('Nothing selected'), bar, strip.note, work);
    inSearch && search.el.querySelector('input')?.focus();

    cssBinding = !cmp ? (email && getMahState(editor)?.body ? bodyBinding(editor) : null) : blocks.length ? severalBinding(blocks.map((c) => createMahBinding(editor, c))) : null;
    const box = scroller;
    const drawn = strip;
    update = () => {
      made.update();
      dark?.update();
      search.update();
      drawn.update(box);
      find();
    };
    spy = spyScroll(box, rail.setActive);
    const first = tabs[0]?.id;
    box.addEventListener('scroll', () => (wanted = rail.active() === first ? '' : rail.active()), { passive: true });
    // Folding moves what is under it.
    box.addEventListener('click', () => spy?.update());
    drawn.update(box);
    find();

    const shown = all.map((c) => c.cid).join();
    if (lastShown === shown) box.scrollTop = at;
    else if (wanted && partOf(wanted)) spy.goTo(wanted, false);
    lastShown = shown;
    if (inStrip) drawn.el.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
    arrive(editor, box);
  };

  const notesOf = (blocks: Component[]): Record<StyleScope, string> => {
    const bp = ctrl.getBreakpoints();
    const cls = blocks.length === 1 ? targetClassOf(editor, blocks[0], false) : null;
    const where = `@media rules${cls ? ` for .${cls}` : ''} in this email’s <style>. Not in Outlook on Windows.`;
    const narrow = (tier: Exclude<Tier, 'desktop'>) => `Up to ${tierMaxWidth(tier, bp)}px wide: ${where}`;
    return {
      base: 'Written inline: what every inbox shows, Outlook on Windows too. Each device takes these unless it has its own.',
      desktop: `From ${bp.desktop}px wide: ${where}`,
      tablet: narrow('tablet'),
      mobile: narrow('mobile'),
    };
  };

  /** Once a frame; a dragged value keeps its field until it is let go. */
  const later = (run: () => void) => {
    const frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn: () => void) => setTimeout(fn);
    let waiting = false;
    const go = () => {
      if (document.documentElement.classList.contains('mjf-scrubbing')) return void frame(go);
      waiting = false;
      run();
    };
    return () => {
      if (waiting || destroyed) return;
      waiting = true;
      frame(go);
    };
  };
  const schedule = later(render);
  const refresh = later(() => {
    if (destroyed) return;
    update?.();
    // The header's name can change too.
    const cmp = editor.getSelected();
    const name = el.querySelector(`.${CLS}-head-name`);
    if (cmp && editor.getSelectedAll().length < 2 && name && name.textContent !== cmp.getName()) name.textContent = cmp.getName();
  });

  /** Other styles to edit need other fields' states; another canvas width only new values. */
  const drawnFor = () => JSON.stringify([ctrl.getScope(), ctrl.getBreakpoints()]);
  let was = drawnFor();
  const onResponsive = () => {
    const now = drawnFor();
    now === was ? refresh() : schedule();
    was = now;
  };
  const onUpdate = (cmp: Component) => {
    const sel = editor.getSelectedAll() as Component[];
    if (!sel.length || sel.includes(cmp)) refresh();
  };

  el.addEventListener(evReveal, (ev) => {
    const node = ev.target as Element;
    if (node.closest('[data-miss]')) search.clear();
    unfoldAround(node);
  });
  editor.on('component:toggled', schedule);
  editor.on(`${evMahState} ${evClientPreview}`, schedule);
  editor.on(`device:select ${evResponsiveUpdate}`, onResponsive);
  editor.on('component:update', onUpdate);
  editor.on('component:update:mahAttrs', onUpdate);
  editor.on(`${evProjectSettings} component:styleUpdate undo redo ${evDeviceValues} component:add component:remove`, refresh);
  const offs = [
    onCompatSettings(schedule),
    onPref(['designRail'], (p) => {
      rail.setEdge(p.designRail);
      work.dataset.edge = p.designRail;
    }),
    undoFromFields(editor, el),
    () => editor.off('component:toggled', schedule),
  ];
  addLibraryKeymaps(editor);
  render();
  // Frame callbacks still pending must not touch a destroyed editor.
  editor.on('destroy', () => (destroyed = true));

  return {
    el,
    render: schedule,
    update: refresh,
    search: () => search.focus(),
    destroy() {
      destroyed = true;
      spy?.destroy();
      offs.forEach((off) => off());
      el.remove();
    },
  };
}
