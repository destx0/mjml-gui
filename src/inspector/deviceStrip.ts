/**
 * The devices at the top of the Design panel: which one is being edited, how
 * much each has of its own, and a click to go there. Properties that differ on
 * another device say so beside their name; a click goes to that value.
 */
import type { Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { TIERS, Tier, getResponsive } from '../responsive';
import { CLS, h } from './fields';

export type NarrowTier = 'tablet' | 'mobile';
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
export type TierValues = Record<NarrowTier, TierValue[]>;

export interface DeviceStrip {
  el: HTMLElement;
  /** Read the values again; `rows` holds the panel's properties. */
  update(rows: HTMLElement): void;
}

/** Other values are on show: mark them again. */
export const evDeviceValues = 'mah:device-values';

const NARROW: NarrowTier[] = ['tablet', 'mobile'];
const NAMES: Record<Tier, string> = { mobile: 'Mobile', tablet: 'Tablet', desktop: 'Desktop' };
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

export function goToDevice(editor: Editor, tier: Tier, attr?: string): void {
  attr ? goingTo.set(editor, attr) : goingTo.delete(editor);
  getResponsive(editor).setTier(tier);
  // The email is laid out anew: the block may be out of sight now.
  const cmp = editor.getSelected();
  cmp && setTimeout(() => editor.getSelected() === cmp && cmp.getEl()?.isConnected && editor.Canvas.scrollTo(cmp, { behavior: 'instant', block: 'nearest' } as any), 350);
}

/** Put the cursor in the field a mark led to. */
export function arrive(editor: Editor, rows: HTMLElement): void {
  const attr = goingTo.get(editor);
  if (!attr) return;
  goingTo.delete(editor);
  const field = Array.from(rows.querySelectorAll<HTMLElement>('[data-attr]')).find((f) => f.dataset.attr === attr);
  field?.closest(`.${CLS}-row`)?.scrollIntoView?.({ block: 'nearest' });
  field?.querySelector<HTMLElement>('input:not([type="color"]), select, button')?.focus({ preventScroll: true });
}

export function createDeviceStrip(editor: Editor, o: { values: () => TierValues; clear?: (tier: NarrowTier) => void; notes: Record<Tier, string> }): DeviceStrip {
  const ctrl = getResponsive(editor);
  const now = ctrl.getTier();
  const el = h('div', { class: `${CLS}-devices` });
  const seg = h('div', { class: `${CLS}-seg`, role: 'radiogroup', 'aria-label': 'Device being edited' });
  const buttons = TIERS.map((tier) => {
    const on = tier === now;
    const btn = h(
      'button',
      { type: 'button', role: 'radio', class: `${CLS}-seg-btn`, 'data-device': tier, 'aria-checked': String(on), tabindex: on ? '0' : '-1' },
      `${uiIcon(tier)}${on ? `<span class="${CLS}-devices-name">${NAMES[tier]}</span>` : ''}<span class="${CLS}-devices-count"></span>`,
    );
    btn.addEventListener('click', () => tier !== ctrl.getTier() && goToDevice(editor, tier));
    seg.appendChild(btn);
    return btn;
  });
  seg.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    goToDevice(editor, TIERS[(TIERS.indexOf(ctrl.getTier()) + step + TIERS.length) % TIERS.length]);
  });
  el.appendChild(seg);
  const clear = h('button', { type: 'button', class: `${CLS}-icon-btn ${CLS}-devices-clear`, title: `Clear everything set for ${NAMES[now]}`, 'aria-label': `Clear everything set for ${NAMES[now]}` }, uiIcon('reset'));
  const end = h('div', { class: `${CLS}-devices-end` });
  el.appendChild(end);
  if (now !== 'desktop') {
    end.appendChild(h('span', { class: `${CLS}-devices-warn`, title: 'Outlook on Windows ignores this and shows the Desktop values' }, uiIcon('alert')));
    o.clear && end.appendChild(clear);
    clear.addEventListener('click', () => o.clear!(now as NarrowTier));
  }

  const update = (rows: HTMLElement) => {
    rows.querySelectorAll(`.${CLS}-devs`).forEach((n) => n.remove());
    const values = o.values();
    const marks = new Map<HTMLElement, { tier: NarrowTier; attr: string; says: string[] }[]>();
    NARROW.forEach((tier) => {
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
      const btn = buttons[TIERS.indexOf(tier)];
      btn.querySelector(`.${CLS}-devices-count`)!.textContent = said.size ? String(said.size) : '';
      btn.title = [NAMES[tier], ...Array.from(said, ([name, all]) => `${name}: ${all.join(', ')}`), ...(said.size ? [] : ['Nothing of its own']), '', o.notes[tier]].join('\n');
      btn.setAttribute('aria-label', said.size ? `${NAMES[tier]}, ${said.size} of its own` : NAMES[tier]);
      if (tier === now) clear.hidden = !said.size;
    });
    const base = buttons[TIERS.indexOf('desktop')];
    base.title = `${NAMES.desktop}\n${o.notes.desktop}`;
    base.setAttribute('aria-label', NAMES.desktop);

    const folded = new Map<HTMLElement, Set<NarrowTier>>();
    marks.forEach((list, row) => {
      const others = list.filter((m) => m.tier !== now);
      const lab = row.querySelector<HTMLElement>(`.${CLS}-row-lab`);
      if (!others.length || !lab) return;
      const box = h('span', { class: `${CLS}-devs` });
      others.forEach((m) => {
        const title = `${NAMES[m.tier]}: ${m.says.join(', ')}`;
        const btn = h('button', { type: 'button', class: `${CLS}-dev`, title: `${title}\nClick to edit it`, 'aria-label': `${labelOf(row)} on ${title}` }, uiIcon(m.tier));
        btn.addEventListener('click', () => goToDevice(editor, m.tier, m.attr));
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
      const where = Array.from(tiers, (t) => NAMES[t]).join(' and ');
      sec.querySelector(`.${CLS}-sec-title`)?.appendChild(h('span', { class: `${CLS}-devs ${CLS}-devs-in`, title: `Something in here differs on ${where}` }, Array.from(tiers, (t) => uiIcon(t)).join('')));
    });
  };
  return { el, update };
}
