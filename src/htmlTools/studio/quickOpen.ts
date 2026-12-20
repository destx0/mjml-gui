/**
 * Quick Open (`⌘P` / `Ctrl+P`) file picker for Studio.
 */
import { uiIcon } from '../../icons';
import { CLS, Doc, btn, h, isDirty } from './types';

export interface QuickOpenDeps {
  quickBg: HTMLElement;
  getDocs: () => Doc[];
  onPick: (doc: Doc) => void;
}

export function createQuickOpen(deps: QuickOpenDeps) {
  const { quickBg, getDocs, onPick } = deps;

  const close = () => {
    quickBg.hidden = true;
    quickBg.innerHTML = '';
  };

  const open = () => {
    const docs = getDocs();
    if (!docs.length) return;
    quickBg.innerHTML = '';
    const box = h('div', `${CLS}-quick`);
    const headEl = h('div', `${CLS}-quick-head`, uiIcon('search'));
    const input = h('input', `${CLS}-quick-input`);
    input.placeholder = 'Go to file…';
    input.setAttribute('aria-label', 'Go to file');
    headEl.append(input);
    const list = h('div', `${CLS}-quick-list`);
    list.setAttribute('role', 'listbox');
    box.append(headEl, list);
    quickBg.append(box);

    let sel = 0;
    let matches: Doc[] = [];
    const pick = (d: Doc) => {
      close();
      onPick(d);
    };
    const paint = () => {
      const q = input.value.trim().toLowerCase();
      matches = (q ? docs.filter((d) => d.path.toLowerCase().includes(q)) : docs).slice(0, 80);
      if (q) matches.sort((a, b) => Number(!a.name.toLowerCase().includes(q)) - Number(!b.name.toLowerCase().includes(q)));
      sel = Math.min(sel, Math.max(0, matches.length - 1));
      list.innerHTML = '';
      matches.forEach((d, i) => {
        const item = btn(`${CLS}-quick-item${i === sel ? ' is-sel' : ''}`, '', d.path, () => pick(d));
        item.setAttribute('role', 'option');
        const name = h('span');
        name.textContent = d.name;
        if (d.dir) {
          const p = h('span', `${CLS}-quick-path`);
          p.textContent = d.dir;
          name.append(p);
        }
        item.append(name);
        if (isDirty(d)) item.append(h('span', `${CLS}-dot ${CLS}-dot-dirty`));
        list.append(item);
      });
      list.querySelector('.is-sel')?.scrollIntoView?.({ block: 'nearest' });
    };
    input.addEventListener('input', () => {
      sel = 0;
      paint();
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        sel = Math.max(0, Math.min(matches.length - 1, sel + (ev.key === 'ArrowDown' ? 1 : -1)));
        paint();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        matches[sel] && pick(matches[sel]);
      }
    });
    quickBg.onclick = (ev) => ev.target === quickBg && close();
    quickBg.hidden = false;
    paint();
    input.focus();
  };

  return {
    open,
    close,
    toggle: () => (quickBg.hidden ? open() : close()),
    isOpen: () => !quickBg.hidden,
  };
}
