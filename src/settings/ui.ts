/**
 * Shared form & layout primitives for `/settings` sections.
 */
import type { Editor } from 'grapesjs';
import type { Scope } from '../core/disposable';
import { el } from '../core/dom';
import { UiIconName, uiIcon } from '../icons';
import type { Session } from '../workspace/session';
import { CLS } from './styles';

export type SettingsSectionId =
  | 'general'
  | 'appearance'
  | 'editor'
  | 'studio'
  | 'compatibility'
  | 'sending'
  | 'export'
  | 'storage';

export interface SectionContext {
  editor: Editor;
  session?: Session;
  scope: Scope;
  close: () => void;
}

export interface SectionSpec {
  id: SettingsSectionId;
  group: 'Workspace' | 'Editing' | 'Delivery' | 'System';
  title: string;
  description: string;
  icon: UiIconName;
  keywords: string;
  render: (ctx: SectionContext) => HTMLElement;
}

export function card(title: string, subtitle?: string, ...rows: (HTMLElement | null | false)[]) {
  const head = el(
    'div',
    { class: `${CLS}-card-head` },
    el(
      'div',
      {},
      el('h3', { class: `${CLS}-card-title` }, title),
      subtitle ? el('p', { class: `${CLS}-card-sub` }, subtitle) : null,
    ),
  );
  const box = el('section', { class: `${CLS}-card` }, head);
  rows.forEach((r) => r && box.append(r));
  return box;
}

export function row(label: string, hint: string, control: HTMLElement, opts: { stack?: boolean; keywords?: string } = {}) {
  return el(
    'div',
    {
      class: `${CLS}-row${opts.stack ? ` ${CLS}-row-stack` : ''}`,
      'data-search': `${label} ${hint} ${opts.keywords || ''}`.toLowerCase(),
    },
    el(
      'div',
      { class: `${CLS}-row-info` },
      el('div', { class: `${CLS}-row-label` }, label),
      hint ? el('div', { class: `${CLS}-row-hint` }, hint) : null,
    ),
    el('div', { class: `${CLS}-row-ctrl` }, control),
  );
}

export function switchControl(checked: boolean, ariaLabel: string, onChange: (next: boolean) => void): HTMLButtonElement {
  let state = checked;
  const btn = el('button', {
    type: 'button',
    class: `${CLS}-switch`,
    role: 'switch',
    'aria-checked': String(state),
    'aria-label': ariaLabel,
  }) as HTMLButtonElement;
  btn.addEventListener('click', () => {
    state = !state;
    btn.setAttribute('aria-checked', String(state));
    onChange(state);
  });
  return btn;
}

export function segmented<T extends string>(
  options: { value: T; label: string; title?: string }[],
  current: T,
  onChange: (value: T) => void,
): HTMLElement {
  const wrap = el('div', { class: `${CLS}-seg`, role: 'group' });
  const btns: HTMLButtonElement[] = [];
  for (const opt of options) {
    const b = el(
      'button',
      { type: 'button', title: opt.title, 'aria-pressed': String(opt.value === current) },
      opt.label,
    ) as HTMLButtonElement;
    b.addEventListener('click', () => {
      btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      onChange(opt.value);
    });
    btns.push(b);
    wrap.append(b);
  }
  return wrap;
}

export const sectionIcon = (name: UiIconName) => {
  const s = el('span', { style: 'display:inline-flex' });
  s.innerHTML = uiIcon(name);
  return s;
};
