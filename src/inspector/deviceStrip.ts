/**
 * What the Design panel's styles are for, beside its search: every device
 * (Base), or the Desktop's, Tablet's or Mobile's own on top, with how much each
 * has. Chosen here only: looking at another width leaves it as it is.
 * Properties that differ on a device say so beside their name; a click goes to
 * that value.
 */
import type { Editor } from 'grapesjs';
import { type UiIconName, uiIcon } from '../icons';
import { SCOPES, type StyleScope, TIERS, type Tier, getResponsive, isDeviceScope } from '../responsive';
import { CLS, h } from './fields';
import { reveal } from './sections';

/** A value of a device's own. */
export interface TierValue {
  /** CSS property, or the name of the field for it. */
  prop: string;
  value: string;
  /** Said before the property's name: `H2`. */
  of?: string;
  /** Not on show in the panel now (another kind of text): counted, not marked. */
  away?: boolean;
}
export type TierValues = Record<Tier, TierValue[]>;
export const noTierValues = (): TierValues => ({ desktop: [], tablet: [], mobile: [] });

export interface DeviceStrip {
  /** The four choices. */
  el: HTMLElement;
  /** Under them while a device's own styles are edited: which, and the way back. */
  note: HTMLElement;
  /** Read the values again; `rows` holds the panel's properties. */
  update(rows: HTMLElement): void;
}

/** Other values are on show: mark them again. */
export const evDeviceValues = 'mah:device-values';

export const SCOPE_NAMES: Record<StyleScope, string> = { base: 'Base', desktop: 'Desktop', tablet: 'Tablet', mobile: 'Mobile' };
export const SCOPE_ICONS: Record<StyleScope, UiIconName> = { base: 'base', desktop: 'desktop', tablet: 'tablet', mobile: 'mobile' };

/** `padding-left` is on the row of `padding`. */
const names = (prop: string) => {
  const parts = prop.split('-');
  return parts.map((_, i) => parts.slice(0, parts.length - i).join('-')).flatMap((p) => [`style:${p}`, p]);
};

/** The field for a property: its own, else the one it is part of. */
function fieldOf(rows: HTMLElement, prop: string): HTMLElement | undefined {
  const all = Array.from(rows.querySelectorAll<HTMLElement>(`.${CLS}-row [data-attr]`));
  for (const name of names(prop)) {
    const hit = all.find((f) => f.dataset.attr === name && !f.closest(`.${CLS}-row`)!.hasAttribute('hidden'));
    if (hit) return hit;
  }
  return undefined;
}

const labelOf = (row: Element | null | undefined) => row?.querySelector(`.${CLS}-row-lab`)?.textContent?.trim() || '';

/** The field to go to once the panel shows the other device. */
const goingTo = new WeakMap<Editor, string>();

/** Edit the styles of every device, or one's own; `attr`: at this field. */
export function goToScope(editor: Editor, scope: StyleScope, attr?: string): void {
  attr ? goingTo.set(editor, attr) : goingTo.delete(editor);
  getResponsive(editor).setScope(scope);
  // The email is laid out anew: the block may be out of sight now.
  const cmp = editor.getSelected();
  cmp && setTimeout(() => cmp.getEl()?.isConnected && editor.getSelected() === cmp && editor.Canvas.scrollTo(cmp, { behavior: 'instant', block: 'nearest' } as any), 350);
}

/** Put the cursor in the field a mark led to. */
export function arrive(editor: Editor, rows: HTMLElement): void {
  const attr = goingTo.get(editor);
  if (!attr) return;
  goingTo.delete(editor);
  const field = Array.from(rows.querySelectorAll<HTMLElement>('[data-attr]')).find((f) => f.dataset.attr === attr);
  if (!field) return;
  reveal(field);
  field.closest(`.${CLS}-row`)?.scrollIntoView?.({ block: 'nearest' });
  field.querySelector<HTMLElement>('input:not([type="color"]), select, button')?.focus({ preventScroll: true });
}

export function createDeviceStrip(editor: Editor, o: { values: () => TierValues; clear?: (tier: Tier) => void; notes: () => Record<StyleScope, string> }): DeviceStrip {
  const ctrl = getResponsive(editor);
  const now = ctrl.getScope();
  const el = h('div', { class: `${CLS}-seg ${CLS}-devices`, role: 'radiogroup', 'aria-label': 'Styles for' });
  const buttons = SCOPES.map((scope) => {
    const on = scope === now;
    const btn = h(
      'button',
      { type: 'button', role: 'radio', class: `${CLS}-seg-btn`, 'data-device': scope, 'aria-checked': String(on), tabindex: on ? '0' : '-1' },
      `${uiIcon(SCOPE_ICONS[scope])}<span class="${CLS}-devices-count"></span>`,
    );
    btn.addEventListener('click', () => scope !== ctrl.getScope() && goToScope(editor, scope));
    el.appendChild(btn);
    return btn;
  });
  el.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    goToScope(editor, SCOPES[(SCOPES.indexOf(ctrl.getScope()) + step + SCOPES.length) % SCOPES.length]);
  });

  const note = h('div', { class: `${CLS}-scope`, role: 'status' });
  note.hidden = !isDeviceScope(now);
  let clear: HTMLButtonElement | undefined;
  let look: HTMLButtonElement | undefined;
  if (isDeviceScope(now)) {
    const name = SCOPE_NAMES[now];
    const act = (cls: string, icon: UiIconName, title: string, run: () => void) => {
      const b = h('button', { type: 'button', class: `${CLS}-icon-btn ${cls}`, title, 'aria-label': title }, uiIcon(icon));
      b.addEventListener('click', run);
      return b;
    };
    const back = h('button', { type: 'button', class: `${CLS}-link ${CLS}-scope-back`, title: 'Edit the styles of every device again' }, 'Back to Base');
    back.addEventListener('click', () => goToScope(editor, 'base'));
    look = act(`${CLS}-scope-look`, 'eye', `Show ${name} on the canvas`, () => ctrl.setTier(now));
    note.append(h('span', { class: `${CLS}-scope-name`, title: 'Outlook on Windows ignores these and shows the Base values' }, `Editing ${name} overrides`), h('span', { 'aria-hidden': 'true' }, '·'), back, look);
    if (o.clear) {
      clear = act(`${CLS}-devices-clear`, 'reset', `Clear everything set for ${name}`, () => o.clear!(now));
      note.append(clear);
    }
  }

  const update = (rows: HTMLElement) => {
    rows.querySelectorAll(`.${CLS}-devs`).forEach((n) => n.remove());
    const values = o.values();
    const notes = o.notes();
    if (look) look.hidden = ctrl.getTier() === now;
    const marks = new Map<HTMLElement, { tier: Tier; attr: string; says: string[] }[]>();
    TIERS.forEach((tier) => {
      const said = new Map<string, string[]>();
      values[tier].forEach(({ prop, value, of, away }) => {
        const field = fieldOf(rows, prop);
        const row = field?.closest<HTMLElement>(`.${CLS}-row`);
        const part = field && ![`style:${prop}`, prop].includes(field.dataset.attr!) ? prop.split('-').pop() : '';
        const name = [of, labelOf(row) || prop].filter(Boolean).join(' ');
        const text = [part, value].filter(Boolean).join(' ');
        said.set(name, [...(said.get(name) || []), text]);
        if (away || !row || !field) return;
        const list = marks.get(row) || [];
        const mark = list.find((m) => m.tier === tier);
        mark ? mark.says.push(text) : list.push({ tier, attr: field.dataset.attr!, says: [text] });
        marks.set(row, list);
      });
      const btn = buttons[SCOPES.indexOf(tier)];
      btn.querySelector(`.${CLS}-devices-count`)!.textContent = said.size ? String(said.size) : '';
      btn.title = [SCOPE_NAMES[tier], ...Array.from(said, ([name, all]) => `${name}: ${all.join(', ')}`), ...(said.size ? [] : ['Nothing of its own']), '', notes[tier]].join('\n');
      btn.setAttribute('aria-label', said.size ? `${SCOPE_NAMES[tier]}, ${said.size} of its own` : SCOPE_NAMES[tier]);
      if (tier === now && clear) clear.hidden = !said.size;
    });
    const base = buttons[SCOPES.indexOf('base')];
    base.title = `${SCOPE_NAMES.base}\n${notes.base}`;
    base.setAttribute('aria-label', SCOPE_NAMES.base);

    const folded = new Map<HTMLElement, Set<Tier>>();
    marks.forEach((list, row) => {
      const others = list.filter((m) => m.tier !== now);
      const lab = row.querySelector<HTMLElement>(`.${CLS}-row-lab`);
      if (!others.length || !lab) return;
      const box = h('span', { class: `${CLS}-devs` });
      others.forEach((m) => {
        const title = `${SCOPE_NAMES[m.tier]}: ${m.says.join(', ')}`;
        const btn = h('button', { type: 'button', class: `${CLS}-dev`, title: `${title}\nClick to edit it`, 'aria-label': `${labelOf(row)} on ${title}` }, uiIcon(m.tier));
        // Its row's name is for dragging.
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('click', () => goToScope(editor, m.tier, m.attr));
        box.appendChild(btn);
      });
      for (let sec = row.closest<HTMLElement>(`.${CLS}-sec-collapsible`); sec; sec = sec.parentElement!.closest(`.${CLS}-sec-collapsible`)) {
        const set = folded.get(sec) || new Set();
        others.forEach((m) => set.add(m.tier));
        folded.set(sec, set);
      }
      lab.appendChild(box);
    });
    // On a folded section, as long as it is: what is in it.
    folded.forEach((tiers, sec) => {
      const where = Array.from(tiers, (t) => SCOPE_NAMES[t]).join(' and ');
      sec.querySelector(`.${CLS}-sec-title`)?.appendChild(h('span', { class: `${CLS}-devs ${CLS}-devs-in`, title: `Something in here differs on ${where}` }, Array.from(tiers, (t) => uiIcon(t)).join('')));
    });
  };
  return { el, note, update };
}
