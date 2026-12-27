/** Fields that are about devices: where it is hidden, where columns stack. */
import { type Component, type Editor, batch } from 'grapesjs';
import { uiIcon } from '../../../icons';
import { CLS, type Field, h } from '../../../inspector/fields';
import { setStackedOn, stackedOn } from '../rowLayout';
import { type Tier, hiddenOn, setHiddenOn, toggleHidden } from '../visibility';

/** Devices as buttons, any of them on. */
export function deviceField(attr: string, label: string, titles: Record<Tier, string>, read: () => Tier[], toggle: (tier: Tier) => void, some: () => Tier[] = () => []): Field {
  const el = h('div', { class: `${CLS}-seg`, role: 'group', 'aria-label': label, 'data-attr': attr });
  const devices: Tier[] = ['mobile', 'tablet', 'desktop'];
  const update = () => {
    const on = read();
    const part = some();
    buttons.forEach((b, i) => b.setAttribute('aria-checked', on.includes(devices[i]) ? 'true' : part.includes(devices[i]) ? 'mixed' : 'false'));
  };
  const buttons = devices.map((tier) => {
    const btn = h('button', { type: 'button', role: 'checkbox', class: `${CLS}-seg-btn`, title: titles[tier], 'aria-label': titles[tier] }, uiIcon(tier));
    btn.addEventListener('click', () => (toggle(tier), update()));
    el.appendChild(btn);
    return btn;
  });
  update();
  return { el, update };
}

export const hideOnField = (editor: Editor, list: Component[]): Field => {
  const on = (tier: Tier) => list.filter((c) => hiddenOn(editor, c).includes(tier)).length;
  const tiers: Tier[] = ['mobile', 'tablet', 'desktop'];
  return deviceField(
    'hide-on',
    'Hide on',
    { mobile: 'Hidden on phones', tablet: 'Hidden on tablets', desktop: 'Hidden on desktop and in Outlook' },
    () => tiers.filter((t) => on(t) === list.length),
    (tier) => {
      const all = on(tier) === list.length;
      batch(
        () =>
          void editor.UndoManager.group(() =>
            list.forEach((c) => {
              const was = hiddenOn(editor, c);
              was.includes(tier) === all && setHiddenOn(editor, c, toggleHidden(was, tier));
            }),
          ),
      );
    },
    () => tiers.filter((t) => on(t) > 0),
  );
};

/** Where the columns are one under the other; side by side on the rest. */
export const stackOnField = (editor: Editor, row: Component): Field =>
  deviceField('stack-on', 'Stack on', { mobile: 'One under the other on phones', tablet: 'One under the other on tablets', desktop: 'One under the other on desktop and in Outlook' }, () => stackedOn(editor, row), (tier) => {
    const on = stackedOn(editor, row);
    setStackedOn(editor, row, on.includes(tier) ? on.filter((t) => t !== tier) : [...on, tier]);
  });
