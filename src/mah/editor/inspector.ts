/**
 * Design panel for .mah documents. The same field widgets as MJML, bound to
 * the element's attributes (`createMahBinding`): layout settings per tag,
 * classes from the project stylesheet, one-off inline styles, include props,
 * Velocity code, and every attribute under Attributes. With nothing
 * selected: the email's title, preview text, width and stack breakpoint.
 */
import type { Component, Editor } from 'grapesjs';
import {
  CLS,
  Field,
  boxField,
  colorField,
  escapeHtml,
  h,
  numberField,
  segmentedField,
  textField,
  toggleField,
} from '../../inspector/fields';
import { uiIcon, UiIconName } from '../../icons';
import { MahElement, MahNode, el as mkEl, getAttr, text } from '../ast';
import { componentProps } from '../include';
import { resolvePath } from '../include';
import { createMahBinding, getAttrs, readAttr, setAttrs } from './binding';
import { documentCss, applyCanvasCss } from './canvas';
import { T, refreshInclude } from './convert';
import { getMahState } from './state';
import { docStackAt } from './types';

export interface Built {
  el: HTMLElement;
  update(): void;
}

const section = (title: string, icon?: UiIconName) => {
  const el = h('section', { class: `${CLS}-sec` });
  el.appendChild(
    h(
      'div',
      { class: `${CLS}-sec-head` },
      `<span class="${CLS}-sec-title">${icon ? uiIcon(icon) : ''}${escapeHtml(title)}</span>`,
    ),
  );
  const content = h('div', { class: `${CLS}-sec-body` });
  el.appendChild(content);
  return { el, content };
};

const collapsible = (sec: ReturnType<typeof section>) => {
  sec.el.classList.add(`${CLS}-sec-collapsible`);
  const head = sec.el.firstElementChild as HTMLElement;
  head.setAttribute('role', 'button');
  head.tabIndex = 0;
  head.appendChild(h('span', { class: `${CLS}-chev ${CLS}-sec-chev` }, uiIcon('chevron')));
  const toggle = () => sec.el.toggleAttribute('data-open', !sec.el.hasAttribute('data-open'));
  head.addEventListener('click', toggle);
  head.addEventListener('keydown', (ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), toggle()));
};

function rowOf(label: string, fields: Field[], ...items: (Field | HTMLElement)[]): HTMLElement {
  const r = h('div', { class: `${CLS}-row` });
  r.appendChild(h('div', { class: `${CLS}-row-lab` }, escapeHtml(label)));
  const holder = items.length > 1 ? h('div', { class: `${CLS}-row2` }) : r;
  items.forEach((item) => {
    const node = (item as Field).el || (item as HTMLElement);
    (item as Field).update && fields.push(item as Field);
    holder.appendChild(node);
  });
  holder !== r && r.appendChild(holder);
  return r;
}

const ALIGN = [
  { value: 'left', icon: 'alignLeft' as UiIconName, title: 'Left' },
  { value: 'center', icon: 'alignCenter' as UiIconName, title: 'Center' },
  { value: 'right', icon: 'alignRight' as UiIconName, title: 'Right' },
];
const VALIGN = [
  { value: 'top', icon: 'vTop' as UiIconName, title: 'Top' },
  { value: 'middle', icon: 'vMiddle' as UiIconName, title: 'Middle' },
  { value: 'bottom', icon: 'vBottom' as UiIconName, title: 'Bottom' },
];
const TEXT_ALIGN = [
  { value: 'left', icon: 'textLeft' as UiIconName, title: 'Left' },
  { value: 'center', icon: 'textCenter' as UiIconName, title: 'Center' },
  { value: 'right', icon: 'textRight' as UiIconName, title: 'Right' },
];

/** Class names the project stylesheet defines (simple `.name` selectors). */
export function projectClasses(editor: Editor): string[] {
  const state = getMahState(editor);
  if (!state) return [];
  const names = new Set<string>();
  const re = /\.([a-zA-Z_][\w-]*)/g;
  documentCss(state)
    .split('\n')
    .forEach((line) => {
      const sel = line.split('{')[0];
      if (!sel || sel.trim().startsWith('@')) return;
      let m: RegExpExecArray | null;
      while ((m = re.exec(sel))) !m[1].startsWith('mah-') && names.add(m[1]);
    });
  return Array.from(names).sort();
}

/** Classes as chips (× removes) and an input with the stylesheet's names. */
function classField(editor: Editor, cmp: Component): Field {
  const el = h('div', { class: `${CLS}-full mah-classes` });
  const chips = h('div', { class: 'mah-chips' });
  const listId = `mah-classes-${Math.random().toString(36).slice(2, 8)}`;
  const input = h('input', {
    type: 'text',
    class: `${CLS}-mono`,
    spellcheck: 'false',
    placeholder: 'Add class',
    list: listId,
    'aria-label': 'Add class',
  });
  const datalist = h('datalist', { id: listId });
  projectClasses(editor).forEach((name) => datalist.appendChild(h('option', { value: name })));
  const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full` });
  wrap.append(input);
  el.append(chips, wrap, datalist);
  const current = () =>
    String(readAttr(cmp, 'class') || '')
      .split(/\s+/)
      .filter(Boolean);
  const write = (list: string[]) => setAttrs(cmp, { class: list.join(' ') });
  const update = () => {
    chips.innerHTML = '';
    current().forEach((name) => {
      const chip = h('span', { class: 'mah-chip', title: name }, `<span>${escapeHtml(name)}</span>`);
      const x = h('button', { type: 'button', 'aria-label': `Remove ${name}`, title: `Remove ${name}` }, '×');
      x.addEventListener('click', () => write(current().filter((c) => c !== name)));
      chip.appendChild(x);
      chips.appendChild(chip);
    });
  };
  const add = () => {
    const names = input.value.trim().split(/\s+/).filter(Boolean);
    input.value = '';
    if (!names.length) return;
    const list = current();
    names.forEach((n) => !list.includes(n) && list.push(n));
    write(list);
  };
  input.addEventListener('change', add);
  input.addEventListener('keydown', (ev) => ev.key === 'Enter' && (ev.preventDefault(), add()));
  update();
  return { el, update };
}

/** A code textarea bound to a model property (Velocity lines, notes). */
function codeArea(cmp: Component, prop: string, onChange?: () => void): Field {
  const area = h('textarea', {
    class: `${CLS}-mono mah-code`,
    spellcheck: 'false',
    rows: '3',
    'aria-label': 'Code',
  }) as HTMLTextAreaElement;
  const update = () => {
    if (document.activeElement !== area) area.value = String(cmp.get(prop) ?? '');
  };
  area.addEventListener('change', () => {
    const value = area.value.replace(/\s+$/, '');
    if (value === cmp.get(prop)) return;
    cmp.set(prop, value);
    onChange?.();
  });
  update();
  return { el: area, update };
}

/** Every attribute as a row (name → value), plus one to add. */
function attributesSection(cmp: Component, fields: Field[]): HTMLElement {
  const sec = section('Attributes', 'code');
  collapsible(sec);
  const body = h('div', { class: 'mah-attrs' });
  const update = () => {
    body.innerHTML = '';
    getAttrs(cmp).forEach((a) => {
      const r = h('div', { class: `${CLS}-row` });
      r.appendChild(h('div', { class: `${CLS}-row-lab ${CLS}-mono`, title: a.name }, escapeHtml(a.name)));
      const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full` });
      const input = h('input', {
        type: 'text',
        class: `${CLS}-mono`,
        spellcheck: 'false',
        value: a.value ?? '',
        placeholder: a.value === null ? '(no value)' : '',
        'aria-label': a.name,
      });
      input.addEventListener('change', () =>
        setAttrs(cmp, { [a.name]: input.value === '' && a.value === null ? null : input.value }),
      );
      wrap.appendChild(input);
      const del = h(
        'button',
        { type: 'button', class: `${CLS}-icon-btn`, title: `Remove ${a.name}`, 'aria-label': `Remove ${a.name}` },
        uiIcon('close'),
      );
      del.addEventListener('click', () => setAttrs(cmp, { [a.name]: '' }));
      r.append(wrap, del);
      body.appendChild(r);
    });
    const add = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full`, title: 'name="value", or a bare name' });
    const input = h('input', {
      type: 'text',
      class: `${CLS}-mono`,
      spellcheck: 'false',
      placeholder: 'name="value"',
      'aria-label': 'Add attribute',
    });
    input.addEventListener('change', () => {
      const m = /^\s*([^\s=]+)\s*(?:=\s*"?([^"]*)"?)?\s*$/.exec(input.value);
      if (m) setAttrs(cmp, { [m[1]]: m[2] === undefined ? null : m[2] });
    });
    add.appendChild(input);
    body.appendChild(add);
  };
  update();
  fields.push({ el: body, update });
  sec.content.appendChild(body);
  return sec.el;
}

/** Layout settings of the tag (the attributes the compiler reads). */
function layoutSection(editor: Editor, cmp: Component, fields: Field[]): HTMLElement | null {
  const b = createMahBinding(editor, cmp);
  const type = cmp.get('type');
  const tag = cmp.get('mahTag');
  const sec = section('Layout', 'layout');
  const add = (label: string, ...items: Field[]) => sec.content.appendChild(rowOf(label, fields, ...items));
  if (type === T.box && tag === 'section') {
    add(
      'Max width',
      numberField(b, {
        attr: 'max-width',
        label: 'W',
        title: 'Wider than the email (full-bleed band); px',
        placeholder: 'email',
      }),
    );
    add('Align', segmentedField(b, { attr: 'align', segments: ALIGN, toggle: true, title: 'Content alignment' }));
  } else if (type === T.box) {
    add(
      'Width',
      numberField(b, {
        attr: 'width',
        label: 'W',
        title: 'Fixed width (px); empty fills the parent',
        placeholder: 'fill',
      }),
    );
    add(
      'Align',
      segmentedField(b, { attr: 'align', segments: ALIGN, toggle: true, title: 'Box alignment (with a width)' }),
    );
  } else if (type === T.row) {
    add('Gap', numberField(b, { attr: 'gap', label: 'G', title: 'Space between columns (px)', placeholder: '0' }));
    add(
      'Columns',
      segmentedField(b, {
        attr: 'valign',
        segments: VALIGN,
        fallback: 'top',
        title: 'Vertical alignment of the columns',
      }),
    );
    add(
      'Stack',
      toggleField(b, {
        attr: 'no-stack',
        label: 'Stack on small screens',
        read: () => readAttr(cmp, 'no-stack') === undefined,
        write: (on) => setAttrs(cmp, { 'no-stack': on ? '' : null }),
      }),
    );
    add(
      'Stack below',
      numberField(b, {
        attr: 'stack-at',
        label: 'px',
        title: 'Columns stack below this width',
        placeholder: String(docStackAt(editor)),
      }),
    );
    add(
      'Order',
      segmentedField(b, {
        attr: 'dir',
        segments: [
          { value: 'ltr', label: 'L→R', title: 'Left to right' },
          { value: 'rtl', label: 'R→L', title: 'Right to left (the last column shows first on desktop)' },
        ],
        fallback: 'ltr',
      }),
    );
    const actions = h('div', { class: `${CLS}-row2` });
    const addCol = h(
      'button',
      { type: 'button', class: `${CLS}-btn`, title: 'Add a column at the end' },
      `${uiIcon('plus')}<span>Column</span>`,
    );
    addCol.addEventListener('click', () => {
      const col = cmp
        .components()
        .add({
          type: T.col,
          tagName: 'td',
          mahTag: 'col',
          mahAttrs: [],
          components: [{ type: T.text, tagName: 'p', mahTag: 'p', mahAttrs: [], content: 'Column' }],
        } as any);
      editor.select(col as any);
    });
    actions.appendChild(addCol);
    sec.content.appendChild(rowOf('', fields, actions));
  } else if (type === T.col) {
    add(
      'Width',
      textField(b, { attr: 'width', placeholder: 'auto', title: 'px or %; empty shares the rest', mono: true }),
    );
    add(
      'Align',
      segmentedField(b, {
        attr: 'valign',
        segments: VALIGN,
        toggle: true,
        title: 'Vertical alignment (default: the row’s)',
      }),
    );
  } else if (type === T.btn) {
    add('Link', textField(b, { attr: 'href', placeholder: 'https://', title: 'Where the button goes', mono: true }));
    add(
      'Width',
      numberField(b, {
        attr: 'width',
        label: 'W',
        title: 'Fixed width (px): also draws the Outlook button',
        placeholder: 'fit',
      }),
    );
    add('Align', segmentedField(b, { attr: 'align', segments: ALIGN, fallback: 'center', title: 'Button alignment' }));
    add(
      'Full below',
      numberField(b, { attr: 'full-at', label: 'px', title: 'Full width below this screen width', placeholder: '—' }),
    );
  } else if (tag === 'img') {
    add('Source', textField(b, { attr: 'src', placeholder: 'assets/… or cid:…', mono: true }));
    add('Alt text', textField(b, { attr: 'alt', placeholder: 'Describe the image (empty if decorative)' }));
    add(
      'Size',
      numberField(b, { attr: 'width', label: 'W', placeholder: 'auto' }),
      numberField(b, { attr: 'height', label: 'H', placeholder: 'auto' }),
    );
  } else if (tag === 'a') {
    add('Link', textField(b, { attr: 'href', placeholder: 'https://', mono: true }));
  } else return null;
  return sec.el;
}

/** One-off styles (inline `style`); reusable ones belong in the stylesheet as classes. */
function styleSection(editor: Editor, cmp: Component, fields: Field[]): HTMLElement {
  const b = createMahBinding(editor, cmp);
  const sec = section('Style', 'palette');
  sec.content.appendChild(rowOf('Class', fields, classField(editor, cmp)));
  const add = (label: string, ...items: Field[]) => sec.content.appendChild(rowOf(label, fields, ...items));
  add('Fill', colorField(b, { attr: 'style:background-color', title: 'Background colour (inline)' }));
  add('Text', colorField(b, { attr: 'style:color', title: 'Text colour (inline)' }));
  add('Padding', boxField(b, { attr: 'style:padding', title: 'Inner spacing (inline)' }));
  if (cmp.get('type') === T.text || cmp.get('type') === T.btn || cmp.get('type') === T.box) {
    add(
      'Size',
      numberField(b, { attr: 'style:font-size', label: 'Aa', title: 'Font size (inline)', placeholder: 'class' }),
    );
    add(
      'Align',
      segmentedField(b, {
        attr: 'style:text-align',
        segments: TEXT_ALIGN,
        toggle: true,
        title: 'Text alignment (inline)',
      }),
    );
  }
  return sec.el;
}

/** The include's props, from the `{{name | default}}` its component reads. */
function includeSection(editor: Editor, cmp: Component, fields: Field[]): HTMLElement {
  const state = getMahState(editor)!;
  const src = String(readAttr(cmp, 'src') || '');
  const path = resolvePath(state.path, src);
  const sec = section('Component', 'component');
  sec.content.appendChild(
    rowOf('File', fields, h('div', { class: `${CLS}-mono mah-path`, title: path }, escapeHtml(path))),
  );
  const source = state.files[path];
  if (source === undefined) {
    sec.content.appendChild(h('div', { class: 'mah-warn' }, 'File not found in the project'));
    return sec.el;
  }
  const b = createMahBinding(editor, cmp);
  const original = b.set.bind(b);
  b.set = (values, opts) => {
    original(values, opts);
    !opts?.transient && refreshInclude(cmp, state);
  };
  componentProps(source).forEach((p) =>
    sec.content.appendChild(
      rowOf(p.name, fields, textField(b, { attr: p.name, placeholder: p.default ?? 'required' })),
    ),
  );
  return sec.el;
}

export function mahSections(editor: Editor, cmp: Component): Built {
  const el = h('div', {});
  const fields: Field[] = [];
  const type = cmp.get('type');
  if (type === T.directive || type === T.comment) {
    const sec = section(type === T.directive ? 'Velocity' : 'Note', type === T.directive ? 'logic' : 'info');
    const field = codeArea(cmp, 'mahValue', () => {
      const v = String(cmp.get('mahValue') || '').trim();
      type === T.directive && cmp.set('name', v.length > 48 ? `${v.slice(0, 47)}…` : v);
      (cmp as any).view?.render();
    });
    fields.push(field);
    sec.content.appendChild(field.el);
    el.appendChild(sec.el);
    return { el, update: () => fields.forEach((f) => f.update()) };
  }
  if (type === T.include) el.appendChild(includeSection(editor, cmp, fields));
  const layout = layoutSection(editor, cmp, fields);
  layout && el.appendChild(layout);
  if (type !== T.include) el.appendChild(styleSection(editor, cmp, fields));
  el.appendChild(attributesSection(cmp, fields));
  return { el, update: () => fields.forEach((f) => f.update()) };
}

/* ---------------- email settings (nothing selected) ---------------- */

const headOf = (prefix: MahNode[]): MahElement | undefined =>
  prefix.find((n): n is MahElement => n.type === 'element' && n.name === 'head');

function headValue(editor: Editor, kind: 'title' | 'preheader'): string {
  const head = headOf(getMahState(editor)?.prefix || []);
  if (!head) return '';
  if (kind === 'title') {
    const t = head.children.find((n): n is MahElement => n.type === 'element' && n.name === 'title');
    return t ? t.children.map((c) => (c.type === 'text' ? c.value : '')).join('') : '';
  }
  const meta = head.children.find(
    (n): n is MahElement => n.type === 'element' && n.name === 'meta' && getAttr(n, 'name') === 'preheader',
  );
  return meta ? String(getAttr(meta, 'content') || '') : '';
}

/** Write the title / preview text into `<head>` (created when missing) and save. */
function setHeadValue(editor: Editor, kind: 'title' | 'preheader', value: string): void {
  const state = getMahState(editor);
  if (!state) return;
  let head = headOf(state.prefix);
  if (!head) {
    head = mkEl('head', [], []);
    state.prefix.push(head, text('\n'));
  }
  const kids = head.children;
  if (kind === 'title') {
    const at = kids.findIndex((n) => n.type === 'element' && n.name === 'title');
    if (!value) at >= 0 && kids.splice(at, 1);
    else if (at >= 0) (kids[at] as MahElement).children = [text(value)];
    else kids.unshift(mkEl('title', [], [text(value)]));
  } else {
    const at = kids.findIndex((n) => n.type === 'element' && n.name === 'meta' && getAttr(n, 'name') === 'preheader');
    const attrs = [
      { name: 'name', value: 'preheader' },
      { name: 'content', value: value.replace(/"/g, '&quot;') },
    ];
    if (!value) at >= 0 && kids.splice(at, 1);
    else if (at >= 0) (kids[at] as MahElement).attrs = attrs;
    else kids.splice(kids.findIndex((n) => n.type === 'element' && n.name === 'title') + 1, 0, mkEl('meta', attrs));
  }
  editor.trigger('update');
}

function setBodyAttr(editor: Editor, name: string, value: string): void {
  const state = getMahState(editor);
  if (!state) return;
  const body = state.body || (state.body = []);
  const at = body.findIndex((a) => a.name === name);
  if (!value) at >= 0 && body.splice(at, 1);
  else if (at >= 0) body[at] = { name, value };
  else body.push({ name, value });
  // Columns, stacking and the content width follow the body settings.
  editor
    .getWrapper()
    ?.find(`[data-gjs-type="${T.col}"]`)
    .forEach((c) => (c as any).view?.renderAttributes());
  applyCanvasCss(editor);
  editor.trigger('update');
}

export function mahEmailSections(editor: Editor): Built {
  const el = h('div', {});
  const fields: Field[] = [];
  const inbox = section('Inbox', 'mail');
  const input = (kind: 'title' | 'preheader', label: string, placeholder: string) => {
    const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full` });
    const field =
      kind === 'title'
        ? h('input', { type: 'text', placeholder, 'aria-label': label })
        : (h('textarea', { rows: '2', placeholder, 'aria-label': label }) as any);
    wrap.appendChild(field);
    const update = () => {
      if (document.activeElement !== field) field.value = headValue(editor, kind);
    };
    field.addEventListener('change', () => setHeadValue(editor, kind, field.value.trim()));
    update();
    inbox.content.appendChild(rowOf(label, fields, { el: wrap, update }));
  };
  input('title', 'Title', 'Title / subject');
  input('preheader', 'Preview text', 'Shown after the subject in most inboxes');
  el.appendChild(inbox.el);

  const state = getMahState(editor);
  if (state?.body) {
    const body = section('Email body', 'tBody');
    const bodyField = (name: string, label: string, placeholder: string, title: string) => {
      const wrap = h('label', { class: `${CLS}-input ${CLS}-num`, title });
      wrap.appendChild(h('span', { class: `${CLS}-lab ${CLS}-lab-static` }, label));
      const field = h('input', { type: 'text', placeholder, 'aria-label': title });
      wrap.appendChild(field);
      const update = () => {
        if (document.activeElement !== field)
          field.value = String(state.body?.find((a) => a.name === name)?.value || '');
      };
      field.addEventListener('change', () => setBodyAttr(editor, name, field.value.trim()));
      update();
      return { el: wrap, update };
    };
    body.content.appendChild(rowOf('Width', fields, bodyField('width', 'W', '600', 'Content width (px)')));
    body.content.appendChild(
      rowOf('Stack below', fields, bodyField('stack-at', 'px', '600', 'Default width below which rows stack')),
    );
    body.content.appendChild(
      rowOf('Class', fields, bodyField('class', '.', '', 'Classes on the email root (background, font)')),
    );
    el.appendChild(body.el);
  }
  return { el, update: () => fields.forEach((f) => f.update()) };
}

export const MAH_PANEL_CSS = `
.mah-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 4px; }
.mah-chips:empty { display: none; }
.mah-chip { display: inline-flex; align-items: center; gap: 2px; font: 500 11px/18px var(--mj-mono, ui-monospace, monospace); padding: 0 2px 0 6px; border-radius: 4px; background: var(--mj-bg-3, rgba(127,127,127,.15)); color: var(--mj-fg); }
.mah-chip button { border: 0; background: none; color: inherit; opacity: .6; cursor: pointer; padding: 0 3px; font-size: 13px; line-height: 1; }
.mah-chip button:hover { opacity: 1; }
.mah-code { width: 100%; box-sizing: border-box; min-height: 56px; resize: vertical; font: 12px/1.5 var(--mj-mono, ui-monospace, monospace); background: var(--mj-bg-2, transparent); color: var(--mj-fg); border: 1px solid var(--mj-border, rgba(127,127,127,.3)); border-radius: 6px; padding: 6px 8px; }
.mah-path { font-size: 11px; color: var(--mj-fg-2, inherit); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mah-warn { font-size: 12px; color: var(--mj-override, #e69875); }
.mah-attrs .${CLS}-row-lab { overflow: hidden; text-overflow: ellipsis; }
`;
