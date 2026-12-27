/**
 * Fields for a component's typed props (`{{accent:color|#333}}`): on the use
 * itself, and on each `<item>` of the lists it repeats (`<each>`).
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon, UiIconName } from '../../icons';
import type { Binding } from '../../inspector/binding';
import { CLS, Field, colorField, escapeHtml, h, numberField, selectField, textField, toggleField } from '../../inspector/fields';
import { variableButton } from '../../inspector/links';
import { MahElement, MahNode, cloneNode, el as mkEl, getAttr, isBlankText, text as mkText } from '../ast';
import { parsePlaceholderUrl } from '../../placeholderSync';
import type { ComponentListSpec, ComponentPropSpec } from '../include';
import { readableValue } from '../attrText';
import { withValues } from './attrs';
import { createMahBinding } from './binding';

/**
 * What the source writes for a picture of the asset manager: the project file
 * (`assets/logo.png`, never the `blob:` address this tab shows it by). The
 * app's own placeholders are only served here: `cid:placeholder-600x300`,
 * which the canvas draws and Export asks a file for.
 */
export function pickedSrc(asset: any): string {
  const path = asset?.get?.('mjwsPath');
  if (path) return String(path);
  const src = String(asset?.getSrc?.() ?? asset?.get?.('src') ?? (typeof asset === 'string' ? asset : ''));
  const own = parsePlaceholderUrl(src);
  return own ? `cid:placeholder-${own.width}x${own.height}` : src;
}

/** Open the project asset manager to pick an image into a callback. */
export function pickAssetInto(editor: Editor, onPick: (src: string) => void): void {
  editor.runCommand('core:open-assets', {
    types: ['image'],
    accept: 'image/*',
    select(asset: any, complete: boolean) {
      const src = pickedSrc(asset);
      if (src) onPick(src);
      complete && editor.Modal.close();
    },
  });
}

/** A text field with the variables-and-tokens button beside it. */
export function withToken(editor: Editor, field: Field): Field {
  const input = field.el.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
  if (!input) return field;
  const wrap = h('div', { class: 'mah-field-wrap' });
  wrap.append(field.el, variableButton(editor, input));
  return { el: wrap, update: () => field.update() };
}

/** A multi-line prop (`{{note:textarea}}`). */
function propTextarea(editor: Editor, b: Binding, attr: string, placeholder: string): Field {
  const area = h('textarea', { class: `${CLS}-mono`, rows: '3', placeholder, 'aria-label': attr });
  const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full ${CLS}-area` });
  wrap.appendChild(area);
  const update = () => {
    if (document.activeElement === area) return;
    const v = b.get(attr);
    area.value = String(v.value ?? '');
    area.placeholder = v.mixed ? 'Mixed' : placeholder;
  };
  area.addEventListener('change', () => b.set({ [attr]: area.value }));
  area.addEventListener('keydown', (e) => e.stopPropagation());
  update();
  return withToken(editor, { el: wrap, update });
}

/** The field for one prop, read and written through `b`. */
export function propField(editor: Editor, b: Binding, p: ComponentPropSpec): Field {
  const own = p.default === undefined ? undefined : readableValue(p.default);
  const placeholder = own ?? 'required';
  if (p.kind === 'color') return colorField(b, { attr: p.name, title: p.name, placeholder });
  if (p.kind === 'image') {
    const tf = textField(b, { attr: p.name, title: p.name, placeholder: own ?? 'assets/… or cid:…', mono: true });
    const wrap = h('div', { class: 'mah-field-wrap' });
    const pick = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: `Choose image for ${p.name}`, 'aria-label': `Choose image for ${p.name}` }, uiIcon('upload'));
    pick.addEventListener('click', () =>
      pickAssetInto(editor, (val) => {
        b.set({ [p.name]: val });
        tf.update();
      }),
    );
    wrap.append(tf.el, pick);
    return { el: wrap, update: () => tf.update() };
  }
  if (p.kind === 'url') return withToken(editor, textField(b, { attr: p.name, title: p.name, placeholder: own ?? 'https://', mono: true }));
  if (p.kind === 'boolean') {
    const on = (v: string) => /^(true|yes|1|on)$/i.test(v.trim());
    return toggleField(b, { attr: p.name, label: p.name, read: (of) => on(of.get(p.name).value || p.default || ''), write: (v) => b.set({ [p.name]: v ? 'true' : 'false' }) });
  }
  if (p.kind === 'number') return numberField(b, { attr: p.name, unit: '', placeholder, title: p.name, full: true });
  if (p.kind === 'select') {
    return selectField(b, {
      attr: p.name,
      options: (p.options || []).map((o) => ({ value: o, label: o })),
      allowEmpty: p.default !== undefined ? `Default (${p.default})` : undefined,
      title: p.name,
      full: true,
    });
  }
  if (p.kind === 'textarea') return propTextarea(editor, b, p.name, placeholder);
  return withToken(editor, textField(b, { attr: p.name, title: p.name, placeholder }));
}

export const isItem = (n: MahNode): n is MahElement => n.type === 'element' && n.name === 'item';
const listOf = (n: MahElement) => getAttr(n, 'into') || '';

/** Items a freshly inserted component starts with: three of each list, their required props filled in. */
export function starterItems(lists: ComponentListSpec[]): MahNode[] {
  return lists.flatMap((l) =>
    [1, 2, 3].flatMap((n): MahNode[] => [
      mkText('\n'),
      {
        ...mkEl('item', [
          ...(l.name ? [{ name: 'into', value: l.name }] : []),
          ...l.props.filter((p) => p.default === undefined).map((p) => ({ name: p.name, value: p.kind === 'url' ? 'https://' : p.kind === 'image' || p.kind === 'color' ? '' : `${p.name} ${n}` })),
        ]),
        selfClosing: true,
      },
    ]),
  );
}

/** One list of a component use: its items' props, added, moved and removed here. */
export function listField(editor: Editor, cmp: Component, list: ComponentListSpec): Field {
  const el = h('div', { class: 'mah-items', 'data-attr': `mah:list-${list.name}` });
  let fields: Field[] = [];
  let count = -1;
  const inner = () => ((cmp.get('mahInner') as MahNode[]) || []).map(cloneNode);
  const items = () => inner().filter(isItem).filter((n) => listOf(n) === list.name);
  const commit = (next: MahElement[]) => {
    const rest = inner().filter((n) => !(isItem(n) && listOf(n) === list.name));
    // The component's view follows (types.ts).
    cmp.set('mahInner', [...next.flatMap((n) => [mkText('\n'), n]), ...rest.filter((n, i) => i > 0 || !isBlankText(n))]);
    editor.trigger('update');
  };
  const base = createMahBinding(editor, cmp);
  const bindingFor = (i: number): Binding => {
    const read = (attr: string) => readableValue(getAttr(items()[i] || mkEl('item'), attr) || '');
    const write = (values: Record<string, string>) => {
      const next = items();
      if (!next[i]) return;
      next[i].attrs = withValues(next[i].attrs, values);
      commit(next);
    };
    return {
      ...base,
      tier: 'base',
      get: (attr) => ({ value: read(attr), inherited: false, overridden: false, baseOnly: true }),
      base: read,
      set: (values, opts) => !opts?.transient && write(values),
      reset() {},
      isOverrideTier: () => false,
      canOverride: () => false,
      commit: (values) => write(values),
    };
  };
  const paint = () => {
    const now = items();
    count = now.length;
    fields = [];
    el.innerHTML = '';
    now.forEach((_item, i) => {
      const row = h('div', { class: 'mah-items-row' });
      const head = h('div', { class: 'mah-items-head' });
      head.appendChild(h('span', { class: 'mah-items-n' }, String(i + 1)));
      const act = (icon: UiIconName, title: string, change: (list: MahElement[]) => void, disabled = false) => {
        const btn = h('button', { type: 'button', class: `${CLS}-icon-btn`, title, 'aria-label': title }, uiIcon(icon));
        btn.disabled = disabled;
        btn.addEventListener('click', () => {
          const next = items();
          change(next);
          commit(next);
          paint();
        });
        head.appendChild(btn);
      };
      act('chevron', 'Move up', (l) => l.splice(i - 1, 0, l.splice(i, 1)[0]), i === 0);
      act('copy', 'Duplicate', (l) => l.splice(i + 1, 0, cloneNode(l[i])));
      act('close', 'Remove', (l) => l.splice(i, 1));
      row.appendChild(head);
      const b = bindingFor(i);
      list.props.forEach((p) => {
        const f = propField(editor, b, p);
        fields.push(f);
        const line = h('div', { class: `${CLS}-row` });
        line.append(h('div', { class: `${CLS}-row-lab`, title: p.name }, p.kind === 'boolean' ? '' : escapeHtml(p.default === undefined ? `${p.name} *` : p.name)), f.el);
        row.appendChild(line);
      });
      el.appendChild(row);
    });
    const add = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-icon` }, `${uiIcon('plus')}<span>Item</span>`);
    add.addEventListener('click', () => {
      commit([...items(), starterItems([list]).find(isItem)!]);
      paint();
    });
    el.appendChild(add);
  };
  paint();
  return { el, update: () => (items().length === count ? fields.forEach((f) => f.update()) : paint()) };
}
