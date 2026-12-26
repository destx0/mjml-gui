/**
 * Design panel for .mah documents:
 * - Layout settings per tag (`section`, `box`, `row`, `col`, `btn`, `img`, `a`)
 * - Style picker reading classes from `system.scss`, plus inline / `@media`
 *   style fields backed by `tokens.scss` color and spacing tokens
 * - Logic panel (`#if`, `#elseif`, `#else`, `#foreach`, `#set`, `#end`)
 * - Component inspector with typed `{{props}}` fields, "Edit component" and
 *   live `<content>` drop-target areas
 * - Email settings (title, preview text, body width, stack breakpoint, class)
 */
import { keep } from '../../core/fuzzy';
import type { Component, Editor } from 'grapesjs';
import { batch } from 'grapesjs';
import { uiIcon, UiIconName } from '../../icons';
import {
  CLS,
  Field,
  boxField,
  colorField,
  escapeHtml,
  h,
  numberField,
  segmentedField,
  fontField,
  selectField,
  textField,
  toggleField,
  isNumberValue,
} from '../../inspector/fields';
import { linkField } from '../../inspector/links';
import {
  backgroundRows,
  borderRows,
  opacityField,
  cellRows,
  dividerRows,
  imageRows,
  imageSizeRows,
  menuItems,
  rawField,
  socialItems,
  tableRows,
  detachComponent,
  playPosterButton,
  rowLayoutRow,
  tagRow,
  tierSizeBinding,
  typographyRows,
  virtualBinding,
} from './designRows';
import { setPicture } from './drag/files';
import { headValue } from './head';
import { setBodyAttrs, setHeadValue } from './emailSettings';
export { headValue };
import { componentLists, componentPropSpecs } from '../include';
import { isOuter } from './container';
import { listField, pickAssetInto, propField } from './propFields';
import { hasLinks, linkColorBinding, textLookBinding, textSizeBinding } from './colors';
import { readSpacing } from '../../ui/canvasInspector';
import { alignBinding } from './alignment';
import { colsOf, fillRow, shareWidths } from './drag/fit';
import { isSpacer } from './drag/kinds';
import { TEXT_KINDS, TextKind, followAll, textKindOf, textStyleBinding, textStylesOn, useForAll, withOwnLook } from './textStyles';
import { sideSpaceBinding } from './sideSpace';
import { TierValues, evDeviceValues } from '../../inspector/deviceStrip';
import { blockDefaultsField, blockKindLabel, hasBlockDefaults } from './blockDefaults';
import { CONDITIONS_CSS, showWhenField } from './conditions';
import { createMahBinding, getAttrs, readAttr, setAttrs, withValues } from './binding';
import type { Binding } from '../../inspector/binding';
import { opacityBinding } from './opacity';
import { parseDecls } from '../css';
import { WEIGHTS, fontOptions } from '../../inspector/fontOptions';
import { isShowingHidden, setShowHidden } from './canvas';
import { T, includeSlotsOf } from './convert';
import { mahLogicSection } from './logic';
import { componentTargetOf } from './extract';
import { ownerOf, useEverywhere, useInfo, useOriginal } from './componentEdit';
import { evShowField, listAttr, propsOfPart } from './propOfPart';
import { type Family, askNewVariant, chooseVariant, familyOfUse, onBoard, showVariants } from './variants';
import { setStackedOn, stackedOn } from './rowLayout';
import { Tier, hiddenOn, setHiddenOn, toggleHidden } from './visibility';
import { evEditComponent, getMahState } from './state';
import { cmdClasses } from '../../core/contracts';
import { blocksWith, hoverClass, keepClass, keptClass } from '../../ui/classes/light';
import { MahStyleClass, StyleCategory, mahTokens, projectStyleClasses } from './tokens';
import { docStackAt } from './types';

export interface Built {
  el: HTMLElement;
  update(): void;
  /** What Tablet and Mobile have of their own (the whole email's). */
  tiers?(): TierValues;
}

export const section = (title: string, icon?: UiIconName) => {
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

export const collapsible = (sec: ReturnType<typeof section>, onToggle?: (open: boolean) => void) => {
  sec.el.classList.add(`${CLS}-sec-collapsible`);
  const head = sec.el.firstElementChild as HTMLElement;
  head.setAttribute('role', 'button');
  head.tabIndex = 0;
  head.appendChild(h('span', { class: `${CLS}-chev ${CLS}-sec-chev` }, uiIcon('chevron')));
  const toggle = () => {
    const open = sec.el.toggleAttribute('data-open');
    head.setAttribute('aria-expanded', String(open));
    onToggle?.(open);
  };
  head.setAttribute('aria-expanded', 'false');
  head.addEventListener('click', toggle);
  head.addEventListener('keydown', (ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), toggle()));
};

/** Sections whose "More" was opened: it stays so from block to block. */
const moreOpen = new Set<string>();

/**
 * The rows named in `first` lead, in that order; the rest go under "More",
 * which says how many of them are set.
 */
export function arrange(sec: ReturnType<typeof section>, b: Binding, fields: Field[], first: string[], key: string): void {
  const rows = Array.from(sec.content.children).filter((n): n is HTMLElement => n.classList.contains(`${CLS}-row`));
  const labelOf = (r: HTMLElement) => r.firstElementChild?.textContent || '';
  const rank = (r: HTMLElement) => first.indexOf(labelOf(r));
  const lead = rows.filter((r) => rank(r) >= 0).sort((x, y) => rank(x) - rank(y));
  const rest = rows.filter((r) => rank(r) < 0);
  sec.content.prepend(...lead);
  if (!rest.length) return;
  // One left over isn't worth a fold.
  if (rest.length === 1) {
    lead.length ? lead[lead.length - 1].after(rest[0]) : sec.content.prepend(rest[0]);
    return;
  }
  const more = section('More');
  more.el.classList.add(`${CLS}-sec-more`);
  collapsible(more, (open) => (open ? moreOpen.add(key) : moreOpen.delete(key)));
  if (moreOpen.has(key)) {
    more.el.setAttribute('data-open', '');
    more.el.firstElementChild!.setAttribute('aria-expanded', 'true');
  }
  more.content.append(...rest);
  sec.content.appendChild(more.el);
  const count = h('span', { class: `${CLS}-sec-count` });
  more.el.querySelector(`.${CLS}-sec-title`)!.appendChild(count);
  const names = Array.from(new Set(rest.flatMap((r) => [r, ...Array.from(r.querySelectorAll('[data-attr]'))].map((n) => n.getAttribute('data-attr') || '')))).filter((n) => n && !n.startsWith('mah:'));
  const update = () => {
    const set = names.filter((n) => b.get(n).value !== '' || b.get(n).mixed).length;
    count.textContent = set ? String(set) : '';
    count.title = set ? `${set} set` : '';
  };
  update();
  fields.push({ el: count, update });
}

/** "New ones: Look like this" (`blockDefaults.ts`). */
const NEW_ONES = 'New ones';
/** The same for those already there (`textStyles.ts`). */
const ALL_OTHERS = 'All others';

/** Which layout rows lead, by tag; a tag not listed shows all of them. */
const LAYOUT_FIRST: Record<string, string[]> = {
  box: ['Width', 'Align', 'Max width', 'Full bleed'],
  div: ['Width', 'Align'],
  row: ['Layout', '', 'Gap', 'Columns', 'Width', 'Stack on'],
  btn: ['Link', 'Align', 'Width'],
  img: ['Source', 'Size', 'Align', 'Alt text', 'Link'],
  menu: ['', 'Align', 'Layout', 'Link colour'],
};

const TEXT_FIRST = ['Class', 'Text', 'Links', 'Size', 'Line height', 'Weight', 'Align', 'Margin', ALL_OTHERS, NEW_ONES];
const STYLE_FIRST = (type: string, tag: string): string[] =>
  type === T.btn
    ? ['Class', 'Fill', 'Text', 'Padding', 'Margin', 'Corners', NEW_ONES]
    : type === T.box || type === T.col
      ? ['Class', 'Fill', 'Text', 'Padding', 'Margin', 'Align', 'Corners', NEW_ONES]
      : tag === 'img'
        ? ['Class', 'Margin', 'Corners', 'Border']
        : type === T.text
          ? TEXT_FIRST
          : ['Class', 'Fill', 'Text', 'Padding', 'Margin', 'Corners'];

const BODY_FIRST = ['Width', 'Side space', 'Background', 'Text', 'Links', 'Font'];

/** Padding or margin as the canvas draws it. */
export const drawnSpacing = (cmp: Component, kind: 'padding' | 'margin') => {
  const el = cmp.getEl?.() as HTMLElement | undefined;
  if (!el?.isConnected) return undefined;
  const { top, right, bottom, left } = readSpacing(el, kind);
  return { top: `${top}px`, right: `${right}px`, bottom: `${bottom}px`, left: `${left}px` };
};
/** The size of its text on the canvas. */
export const drawnSize = (cmp: Component): string => {
  const el = cmp.getEl?.() as HTMLElement | undefined;
  return el?.isConnected ? el.ownerDocument.defaultView?.getComputedStyle(el).fontSize || '' : '';
};
/** Where a button without an `align` stands: at the left, unless the block around it says otherwise. */
const placeOf = (cmp: Component): string => {
  const around = cmp.parent()?.getEl?.() as HTMLElement | undefined;
  const align = around?.isConnected ? around.ownerDocument.defaultView?.getComputedStyle(around).textAlign : '';
  return /^-(?:webkit|moz)-(center|right)$/.exec(align || '')?.[1] ?? 'left';
};

export function rowOf(label: string, fields: Field[], ...items: (Field | HTMLElement)[]): HTMLElement {
  const r = h('div', { class: `${CLS}-row` });
  const lab = r.appendChild(h('div', { class: `${CLS}-row-lab` }, escapeHtml(label)));
  // One number: its name drags it too, not only the small sign in the field.
  const [scrub, ...others] = items.flatMap((item) => (item as Field).scrubBy || []);
  if (scrub && !others.length && label) {
    lab.classList.add(`${CLS}-row-drag`);
    scrub(lab);
  }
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
export const TEXT_ALIGN = [
  { value: 'left', icon: 'textLeft' as UiIconName, title: 'Left' },
  { value: 'center', icon: 'textCenter' as UiIconName, title: 'Center' },
  { value: 'right', icon: 'textRight' as UiIconName, title: 'Right' },
];

const STYLE_ORDER: StyleCategory[] = ['Type', 'Buttons', 'Boxes', 'Utilities', 'Other'];

/** Class names the project stylesheet defines (simple `.name` selectors). */
export function projectClasses(editor: Editor): string[] {
  return projectStyleClasses(editor).map((c) => c.name);
}

/** Position a fixed popover near `anchor`, staying inside the viewport. */
function placePopover(pop: HTMLElement, anchor: HTMLElement, width: number): void {
  const r = anchor.getBoundingClientRect();
  const top = Math.min(Math.round(r.bottom + 4), Math.max(8, window.innerHeight - 280));
  const left = Math.max(8, Math.min(Math.round(r.right - width), window.innerWidth - width - 8));
  pop.style.top = `${top}px`;
  pop.style.left = `${left}px`;
}

/** Popover listing classes from `system.scss` grouped by kind, with visual previews. */
export function openStylePicker(
  editor: Editor,
  anchor: HTMLElement,
  getCurrent: () => string[],
  toggle: (name: string) => void,
): HTMLElement {
  document.querySelector('.mah-style-pop')?.remove();
  const doc = anchor.ownerDocument || document;
  const pop = h('div', { class: 'mah-style-pop', role: 'dialog', 'aria-label': 'Stylesheet classes' });
  const search = h('input', {
    type: 'text',
    class: 'mah-style-search',
    placeholder: 'Filter classes…',
    spellcheck: 'false',
    'aria-label': 'Filter stylesheet classes',
  }) as HTMLInputElement;
  const list = h('div', { class: 'mah-style-list' });
  pop.append(search, list);

  const classes = projectStyleClasses(editor);

  const close = () => {
    pop.remove();
    doc.removeEventListener('mousedown', outside, true);
    doc.removeEventListener('keydown', esc, true);
  };
  const outside = (ev: Event) => !pop.contains(ev.target as Node) && ev.target !== anchor && close();
  const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && close();

  const paint = () => {
    list.innerHTML = '';
    const active = new Set(getCurrent());
    const filtered = keep(classes, search.value, (c) => `${c.name} ${c.summary}`);

    if (!filtered.length) {
      list.appendChild(h('div', { class: 'mah-style-empty' }, classes.length ? 'No matching classes' : 'No classes in stylesheet'));
      return;
    }

    const byCat = new Map<StyleCategory, MahStyleClass[]>();
    filtered.forEach((c) => {
      const arr = byCat.get(c.category) || (byCat.set(c.category, []), byCat.get(c.category)!);
      arr.push(c);
    });

    STYLE_ORDER.forEach((cat) => {
      const items = byCat.get(cat);
      if (!items?.length) return;
      list.appendChild(h('div', { class: 'mah-style-group' }, escapeHtml(cat)));
      items.forEach((cls) => {
        const on = active.has(cls.name);
        const swatch = cls.background || cls.color;
        const btn = h(
          'button',
          {
            type: 'button',
            class: 'mah-style-item',
            'aria-pressed': String(on),
            title: Object.entries(cls.decls)
              .map(([k, v]) => `${k}: ${v}`)
              .join('; '),
          },
          `<span class="mah-style-check">${on ? '✓' : ''}</span>` +
            (swatch ? `<span class="mah-tok-sw" style="--sw:${escapeHtml(swatch)}"></span>` : '') +
            `<span class="mah-style-name">.${escapeHtml(cls.name)}</span>` +
            (cls.summary ? `<span class="mah-style-meta">${escapeHtml(cls.summary)}</span>` : ''),
        );
        btn.addEventListener('click', () => {
          toggle(cls.name);
          paint();
        });
        list.appendChild(btn);
      });
    });
  };

  search.addEventListener('input', paint);
  paint();
  placePopover(pop, anchor, 250);
  doc.body.appendChild(pop);
  doc.addEventListener('mousedown', outside, true);
  doc.addEventListener('keydown', esc, true);
  search.focus();
  return pop;
}

/** Popover listing spacing tokens from `tokens.scss`. */
export function openSpacingTokens(
  editor: Editor,
  anchor: HTMLElement,
  current: string,
  pick: (value: string) => void,
): HTMLElement {
  document.querySelector('.mah-space-pop')?.remove();
  const doc = anchor.ownerDocument || document;
  const pop = h('div', { class: `${CLS}-brand-pop mah-token-pop mah-space-pop`, role: 'dialog', 'aria-label': 'Spacing tokens' });
  const tokens = mahTokens(editor).spacing;
  const close = () => {
    pop.remove();
    doc.removeEventListener('mousedown', outside, true);
    doc.removeEventListener('keydown', esc, true);
  };
  const outside = (ev: Event) => !pop.contains(ev.target as Node) && ev.target !== anchor && close();
  const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && close();

  const items = [{ name: '0', value: '0px' }, ...tokens];
  items.forEach((tok) => {
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'mah-tok-item',
        title: `${tok.name}: ${tok.value}`,
        'aria-pressed': String(tok.value === current.trim()),
      },
      `<span class="mah-tok-name">${escapeHtml(tok.name)}</span><span class="mah-tok-val">${escapeHtml(tok.value)}</span>`,
    );
    btn.addEventListener('click', () => {
      pick(tok.value);
      close();
    });
    pop.appendChild(btn);
  });

  placePopover(pop, anchor, 190);
  doc.body.appendChild(pop);
  (pop.querySelector<HTMLElement>('[aria-pressed="true"]') || pop.querySelector('button'))?.focus();
  doc.addEventListener('mousedown', outside, true);
  doc.addEventListener('keydown', esc, true);
  return pop;
}

/** Attach a spacing token picker button next to a spacing field when `tokens.scss` has spacing tokens. */
export function withSpacingTokens(editor: Editor, field: Field, readCurrent: () => string, apply: (value: string) => void): Field {
  if (!mahTokens(editor).spacing.length) return field;
  const wrap = h('div', { class: 'mah-field-wrap' });
  const btn = h(
    'button',
    {
      type: 'button',
      class: `${CLS}-icon-btn mah-tok-btn`,
      title: 'Spacing tokens (tokens.scss)',
      'aria-label': 'Spacing tokens',
      'aria-haspopup': 'dialog',
    },
    uiIcon('ruler'),
  );
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openSpacingTokens(editor, btn, readCurrent(), (val) => {
      apply(val);
      field.update();
    });
  });
  wrap.append(field.el, btn);
  return { ...field, el: wrap, update: () => field.update() };
}

/** Classes as chips (× removes), a quick input, and a visual Style picker from `system.scss`. Of several blocks: one that only some have is given to all by clicking it. */
export function classField(editor: Editor, list: Component[]): Field {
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
  }) as HTMLInputElement;
  const datalist = h('datalist', { id: listId });
  projectClasses(editor).forEach((name) => datalist.appendChild(h('option', { value: name })));
  const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full` });
  wrap.append(input);
  const pickerBtn = h(
    'button',
    {
      type: 'button',
      class: `${CLS}-icon-btn mah-style-trigger`,
      title: 'Pick styles from stylesheet',
      'aria-label': 'Pick styles from stylesheet',
      'aria-haspopup': 'dialog',
    },
    uiIcon('palette'),
  );
  const bar = h('div', { class: 'mah-field-wrap' });
  bar.append(wrap, pickerBtn);
  el.append(chips, bar, datalist);

  const classesOf = (cmp: Component) =>
    String(readAttr(cmp, 'class') || '')
      .split(/\s+/)
      .filter(Boolean);
  const have = (name: string) => list.filter((c) => classesOf(c).includes(name)).length;
  const current = () => Array.from(new Set(list.flatMap(classesOf)));
  /** What all of them have. */
  const shared = () => current().filter((name) => have(name) === list.length);
  const change = (make: (own: string[]) => string[]) =>
    batch(
      () =>
        void editor.UndoManager.group(() =>
          list.forEach((c) => {
            const own = classesOf(c);
            const next = make(own).join(' ');
            next === own.join(' ') || setAttrs(c, { class: next });
          }),
        ),
    );
  const give = (names: string[]) => change((own) => [...own, ...names.filter((n) => !own.includes(n))]);
  const take = (name: string) => change((own) => own.filter((c) => c !== name));
  const toggle = (name: string) => {
    have(name) === list.length ? take(name) : give([name]);
    update();
  };
  const update = () => {
    chips.innerHTML = '';
    current().forEach((name) => {
      const n = have(name);
      const some = n < list.length;
      const chip = h('span', { class: 'mah-chip', ...(some ? { 'data-some': '' } : {}), title: some ? `${name}: on ${n} of ${list.length}` : name });
      const label = h('button', { type: 'button', class: 'mah-chip-give', title: some ? `${name}: on ${n} of ${list.length}\nClick to give it to all` : `${name}: show it in Classes` }, escapeHtml(name));
      some && label.addEventListener('click', () => (give([name]), update()));
      // Where else it is: pointed at, those blocks light up; clicked, they stay lit.
      some || label.addEventListener('click', () => void editor.runCommand(cmdClasses, { name, force: true }));
      chip.appendChild(label);
      const all = blocksWith(editor, name).length;
      const count = h('button', { type: 'button', class: 'mah-chip-n', 'aria-pressed': String(keptClass(editor) === name), title: `${all === 1 ? 'Only this block has' : `${all} blocks of this email have`} ${name}: click to keep them lit up (Esc: off)`, 'aria-label': `${all} with ${name}: light them up` }, String(all));
      count.addEventListener('pointerenter', () => hoverClass(editor, name));
      count.addEventListener('pointerleave', () => hoverClass(editor, null));
      count.addEventListener('click', () => (keepClass(editor, keptClass(editor) === name ? null : name), update()));
      chip.appendChild(count);
      const x = h('button', { type: 'button', 'aria-label': `Remove ${name}`, title: `Remove ${name}` }, '×');
      x.addEventListener('click', () => (take(name), update()));
      chip.appendChild(x);
      chips.appendChild(chip);
    });
  };
  const add = () => {
    const names = input.value.trim().split(/\s+/).filter(Boolean);
    input.value = '';
    if (!names.length) return;
    give(names);
    update();
  };
  pickerBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openStylePicker(editor, pickerBtn, shared, toggle);
  });
  input.addEventListener('change', add);
  input.addEventListener('keydown', (ev) => ev.key === 'Enter' && (ev.preventDefault(), add()));
  update();
  return { el, update };
}

/** A code textarea bound to a model property (notes). */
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
      }) as HTMLInputElement;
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
    }) as HTMLInputElement;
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

/** `height` and where the content sits in it, for every client (Outlook draws its picture at that height too). */
function heightRows(b: Binding, add: (label: string, ...items: Field[]) => unknown): void {
  add(
    'Height',
    numberField(b, { attr: 'height', label: 'H', title: 'At least this tall (px, padding included), in Outlook too', placeholder: 'content', unit: '' }),
    segmentedField(b, { attr: 'valign', segments: VALIGN, toggle: true, fallback: b.get('height').value ? 'middle' : undefined, title: 'Where the content sits when a height is set' }),
  );
}

/** What only a box right in the email can be: wider than it. What says nothing now isn't shown. */
function bandRows(cmp: Component, b: Binding, add: (label: string, ...items: Field[]) => HTMLElement, rows: HTMLElement): void {
  const rowOfAttr = (attr: string) => rows.querySelector<HTMLElement>(`[data-attr="${attr}"]`)?.closest<HTMLElement>(`.${CLS}-row`);
  const place = () => {
    const bleed = readAttr(cmp, 'full-bleed') !== undefined;
    const wide = bleed || !!readAttr(cmp, 'max-width');
    ([['width', wide], ['align', wide], ['max-width', bleed]] as const).forEach(([attr, off]) => {
      const row = rowOfAttr(attr);
      if (row) row.hidden = off;
    });
  };
  add('Max width', numberField(b, { attr: 'max-width', label: 'W', title: 'Wider than the email (px)', placeholder: 'email' }));
  const bleed = toggleField(b, {
    attr: 'full-bleed',
    label: 'Background across the window',
    read: () => readAttr(cmp, 'full-bleed') !== undefined,
    write: (on) => setAttrs(cmp, { 'full-bleed': on ? null : '' }),
  });
  add('Full bleed', { ...bleed, update: () => (bleed.update(), place()) });
  place();
}

/** Layout settings of the tag (the attributes the compiler reads). */
function layoutSection(editor: Editor, cmp: Component, fields: Field[]): HTMLElement | null {
  const b = createMahBinding(editor, cmp);
  const type = cmp.get('type');
  const tag = cmp.get('mahTag');
  const sec =
    type === T.btn || tag === 'a' ? section('Link', 'link') : tag === 'img' ? section('Image', 'tImage') : type === T.text ? section('Text', 'tText') : section('Layout', 'layout');
  const add = (label: string, ...items: Field[]) => sec.content.appendChild(rowOf(label, fields, ...items));
  if (type === T.prim && tag === 'grid') {
    add('Columns', numberField(b, { attr: 'cols', label: '#', title: 'Cells a row', placeholder: '2' }));
    add(
      'Gap',
      numberField(b, { attr: 'gap', label: 'G', title: 'Space between cells (px)', placeholder: '0' }),
      numberField(b, { attr: 'row-gap', label: 'R', title: 'Space between rows (px; default: the gap)', placeholder: 'gap' }),
    );
    add('Cells', segmentedField(b, { attr: 'valign', segments: VALIGN, fallback: 'top', title: 'Vertical alignment of the cells' }));
  } else if (type === T.prim && tag === 'menu') {
    sec.content.appendChild(rowOf('', fields, menuItems(editor, cmp)));
    add('Separator', textField(b, { attr: 'separator', placeholder: 'none', title: 'Between the links on desktop ("|", "·")' }));
    add('Separator colour', colorField(b, { attr: 'separator-color', placeholder: 'Text' }));
    add('Link colour', colorField(b, { attr: 'link-color', placeholder: 'Stylesheet' }));
    add('Link padding', textField(b, { attr: 'item-padding', placeholder: '5px 15px', mono: true }));
    add('Align', segmentedField(b, { attr: 'align', segments: ALIGN, fallback: 'center', title: 'Where the links sit' }));
    add(
      'Layout',
      segmentedField(b, {
        attr: 'layout',
        segments: [
          { value: 'horizontal', label: 'Line', title: 'On a line, wrapping' },
          { value: 'vertical', label: 'Column', title: 'One link a row' },
        ],
        fallback: 'horizontal',
      }),
    );
  } else if (type === T.prim && tag === 'social') {
    sec.content.appendChild(rowOf('', fields, socialItems(editor, cmp)));
    add(
      'Icons',
      numberField(b, { attr: 'size', label: 'px', title: 'Icon width and height', placeholder: '32' }),
      numberField(b, { attr: 'gap', label: 'G', title: 'Space between icons (px)', placeholder: '8' }),
    );
    add('Align', segmentedField(b, { attr: 'align', segments: ALIGN, fallback: 'center', title: 'Where the icons sit' }));
  } else if (type === T.prim && tag === 'video') {
    add('Video', textField(b, { attr: 'src', placeholder: 'https://youtu.be/…', title: 'The page the poster links to', mono: true }));
    add('Poster', textField(b, { attr: 'poster', placeholder: 'YouTube’s own thumbnail', mono: true }));
    add('Alt text', textField(b, { attr: 'alt', placeholder: 'Play video' }));
    add('Width', numberField(b, { attr: 'width', label: 'W', placeholder: 'email' }));
    add('', playPosterButton(editor, cmp));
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
      segmentedField(b, { attr: 'align', segments: ALIGN, toggle: true, title: 'Where a box with a width stands' }),
    );
    if (tag === 'box') {
      heightRows(b, add);
      isOuter(cmp) && bandRows(cmp, b, add, sec.content);
    }
  } else if (type === T.row) {
    rowLayoutRow(cmp, b, add);
    const gap = numberField(b, { attr: 'gap', label: 'G', title: 'Space between columns (px)', placeholder: '0' });
    add('Gap', withSpacingTokens(editor, gap, () => b.get('gap').value, (v) => b.set({ gap: v })));
    add(
      'Columns',
      segmentedField(b, {
        attr: 'valign',
        segments: VALIGN,
        fallback: 'top',
        title: 'Vertical alignment of the columns',
      }),
    );
    const place = segmentedField(b, { attr: 'align', segments: ALIGN, fallback: 'left', title: 'Where the row stands' });
    // Only a row that leaves some of its line empty has a place on it.
    const placed: Field = { el: place.el, update: () => ((place.el.hidden = readAttr(cmp, 'width') !== 'auto'), place.update()) };
    placed.update();
    add(
      'Width',
      segmentedField(b, {
        attr: 'width',
        segments: [
          { value: '', label: 'Full', title: 'Across the whole line' },
          { value: 'auto', label: 'Content', title: 'Columns close together, as wide as what’s in them (icons on a line)' },
        ],
        read: () => ({ value: String(readAttr(cmp, 'width') ?? ''), inherited: false, overridden: false, baseOnly: true }),
        write: (value) =>
          editor.UndoManager.group(() => {
            // A share of the row means nothing when the row is as wide as its columns.
            if (value) colsOf(cmp).forEach((c) => /%\s*$/.test(String(readAttr(c, 'width') || '')) && setAttrs(c, { width: '' }));
            setAttrs(cmp, { width: value, ...(value ? {} : { align: '' }) });
          }),
        title: 'How wide the row is',
      }),
      placed,
    );
    add(
      'Stack on',
      stackOnField(editor, cmp),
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
      'Fluid',
      toggleField(b, {
        attr: 'fluid',
        label: 'In Gmail apps too',
        title: 'Columns stack without media queries',
        read: () => readAttr(cmp, 'fluid') !== undefined,
        write: (on) => setAttrs(cmp, { fluid: on ? null : '' }),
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
          components: [],
        } as any);
      shareWidths(cmp, [col as unknown as Component]);
      editor.select(col as any);
    });
    actions.appendChild(addCol);
    sec.content.appendChild(rowOf('', fields, actions));
  } else if (type === T.col) {
    const row = cmp.parent();
    if (row?.get('type') === T.row) add('Gap', numberField(createMahBinding(editor, row), { attr: 'gap', label: 'G', title: 'Space between the columns of its row (px)', placeholder: '0' }));
    // The other columns fill what's left of the row, in the same undo step.
    const size = tierSizeBinding(b);
    const wide = { ...size, set: (values: Record<string, string>) => (b.isOverrideTier() ? size.set(values) : editor.UndoManager.group(() => (b.set(values), fillRow(cmp)))) } as Binding;
    add(
      'Width',
      textField(wide, { attr: 'width', placeholder: 'auto', title: 'px or %; the other columns fill the rest', mono: true }),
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
    add('Link', linkField(b, { newTab: true }));
    add(
      'Width',
      numberField(b, {
        attr: 'width',
        label: 'W',
        title: 'Fixed width (px): also draws the Outlook button',
        placeholder: 'fit',
      }),
    );
    add('Align', segmentedField(b, { attr: 'align', segments: ALIGN, fallback: placeOf(cmp), title: 'Button alignment' }));
    add(
      'Full below',
      numberField(b, { attr: 'full-at', label: 'px', title: 'Full width below this screen width', placeholder: '—' }),
    );
    add('Hover fill', colorField(b, { attr: 'hover-bg', title: 'Fill under the pointer (Apple Mail, Gmail web, Outlook.com)', placeholder: 'None' }));
    add('Hover text', colorField(b, { attr: 'hover-color', title: 'Label colour under the pointer', placeholder: 'None' }));
  } else if (tag === 'img') {
    // Its size comes with it, in the same step.
    let coming: string | undefined;
    const srcBinding = virtualBinding(
      b,
      (attr) => coming ?? b.get(attr).value,
      ({ src }, opts) => {
        coming = undefined;
        if (!src || opts?.transient || b.isOverrideTier()) return b.set({ src }, opts);
        coming = src;
        void setPicture(editor, cmp, src, (values) => {
          coming = undefined;
          b.set(values, opts);
        });
      },
    );
    const srcField = textField(srcBinding, { attr: 'src', placeholder: 'assets/… or cid:…', mono: true });
    const wrap = h('div', { class: 'mah-field-wrap' });
    const pick = h(
      'button',
      { type: 'button', class: `${CLS}-icon-btn`, title: 'Choose image from project', 'aria-label': 'Choose image' },
      uiIcon('upload'),
    );
    pick.addEventListener('click', () =>
      pickAssetInto(editor, (src) => {
        srcBinding.set({ src });
        srcField.update();
      }),
    );
    wrap.append(srcField.el, pick);
    add('Source', { el: wrap, update: () => srcField.update() });
    add('Alt text', textField(b, { attr: 'alt', placeholder: 'Describe the image (empty if decorative)' }));
    imageSizeRows(editor, cmp, b, add);
    imageRows(editor, cmp, b, add);
  } else if (tag === 'a') {
    add('Link', linkField(b, { newTab: true }));
  } else if (tag === 'hr') {
    dividerRows(b, add);
  } else if (tag === 'table') {
    tableRows(editor, cmp, b, add);
  } else if (tag === 'td' || tag === 'th') {
    cellRows(editor, cmp, add);
  } else if (tag === 'raw') {
    sec.content.appendChild(rowOf('', fields, rawField(editor, cmp)));
  } else if (isSpacer(cmp)) {
    const height = numberField(b, {
      attr: 'style:height',
      label: 'H',
      title: 'How much space (px)',
      min: 1,
      write: (value, opts) => b.set({ 'style:height': value, 'style:line-height': value }, opts),
      commit: (value, before) => b.commit({ 'style:height': value, 'style:line-height': value }, { 'style:height': before, 'style:line-height': before }),
    });
    add('Height', height);
  } else if (type === T.text) {
    tagRow(editor, cmp, b, add);
    add('Anchor', textField(b, { attr: 'id', placeholder: 'none', title: 'Links to #name jump here', mono: true }));
  } else return null;
  if (type === T.box) add('Anchor', textField(b, { attr: 'id', placeholder: 'none', title: 'Links to #name jump here', mono: true }));
  const first = LAYOUT_FIRST[String(tag || '')];
  first && arrange(sec, b, fields, first, 'layout');
  return sec.el;
}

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
const stackOnField = (editor: Editor, row: Component): Field =>
  deviceField('stack-on', 'Stack on', { mobile: 'One under the other on phones', tablet: 'One under the other on tablets', desktop: 'One under the other on desktop and in Outlook' }, () => stackedOn(editor, row), (tier) => {
    const on = stackedOn(editor, row);
    setStackedOn(editor, row, on.includes(tier) ? on.filter((t) => t !== tier) : [...on, tier]);
  });

/** Hidden on phones or on desktop (`hide-on`); desktop-hidden content never reaches classic Outlook. */
function visibilitySection(editor: Editor, cmp: Component, fields: Field[], own: boolean): HTMLElement {
  const b = createMahBinding(editor, cmp);
  const sec = section('Visibility', 'eye');
  own || sec.content.appendChild(rowOf('#if', fields, showWhenField(editor, cmp)));
  sec.content.appendChild(
    rowOf(
      'Hide on',
      fields,
      hideOnField(editor, [cmp]),
    ),
  );
  sec.content.appendChild(
    rowOf(
      '',
      fields,
      toggleField(b, {
        attr: 'mah:show-hidden',
        label: 'Show hidden blocks dimmed',
        read: () => isShowingHidden(editor),
        write: (on) => setShowHidden(editor, on),
      }),
    ),
  );
  return sec.el;
}

/** Styles: classes from `system.scss`, plus inline (Desktop) or `@media` (Tablet/Mobile) properties. */
function styleSection(editor: Editor, cmp: Component, fields: Field[]): HTMLElement {
  const b = createMahBinding(editor, cmp);
  const sec = section('Style', 'palette');
  const type = cmp.get('type');
  const tag = String(cmp.get('mahTag') || '');
  sec.content.appendChild(rowOf('Class', fields, classField(editor, [cmp])));
  const add = (label: string, ...items: Field[]) => sec.content.appendChild(rowOf(label, fields, ...items));
  add('Fill', colorField(b, { attr: 'style:background-color', title: 'Background colour' }));
  add('Text', colorField(textLookBinding(editor, cmp, b, 'color'), { attr: 'style:color', title: type === T.box || type === T.col ? 'Text colour of everything in it' : 'Text colour' }));
  if (type !== T.btn && hasLinks(cmp)) add('Links', colorField(linkColorBinding(editor, cmp, b), { attr: 'mah:links', title: 'Colour of the links in it', placeholder: 'Stylesheet' }));
  // The space inside a row is its columns' and the box's around it: a table's own padding does nothing.
  const pads = type !== T.row || !!b.get('style:padding').value;
  const pad = boxField(b, { attr: 'style:padding', title: 'Inner spacing', longhands: true, drawn: ({ cmp }) => drawnSpacing(cmp, 'padding') });
  pads && add('Padding', withSpacingTokens(editor, pad, () => b.get('style:padding').value, (v) => b.set({ 'style:padding': v })));
  // Columns have none.
  if (type !== T.col) {
    const margin = boxField(b, { attr: 'style:margin', title: 'Space around it', longhands: true, sides: true, drawn: ({ cmp }) => drawnSpacing(cmp, 'margin') });
    add('Margin', withSpacingTokens(editor, margin, () => b.get('style:margin').value, (v) => b.set({ 'style:margin': v, ...Object.fromEntries(['top', 'right', 'bottom', 'left'].map((s) => [`style:margin-${s}`, ''])) })));
  }
  const texty = type === T.text || type === T.btn || type === T.box || type === T.col;
  if (texty) {
    add(
      'Size',
      numberField(textSizeBinding(editor, cmp, b), { attr: 'style:font-size', label: 'Aa', title: 'Font size', placeholder: 'class', drawn: ({ cmp }) => drawnSize(cmp) }),
    );
    add(
      'Align',
      segmentedField(type === T.box || type === T.col ? alignBinding(editor, cmp) : b, {
        attr: 'style:text-align',
        segments: TEXT_ALIGN,
        toggle: true,
        title: type === T.box || type === T.col ? 'Everything in it: texts, buttons, narrower boxes and rows' : 'Text alignment',
      }),
    );
    typographyRows(editor, b, add, textLookBinding(editor, cmp, b, 'line-height'));
  }
  if (type === T.btn || type === T.box || type === T.col || type === T.row || tag === 'img' || tag === 'table') borderRows(b, add);
  type !== T.include && add('Opacity', opacityField(opacityBinding(b)));
  if (type === T.box || type === T.col) {
    const bg = section('Background image', 'tImage');
    collapsible(bg);
    const addBg = (label: string, ...items: Field[]) => bg.content.appendChild(rowOf(label, fields, ...items));
    backgroundRows(editor, b, addBg, (onPick) => pickAssetInto(editor, onPick));
    // Open when the block has one.
    readAttr(cmp, 'style:background-image') && bg.el.setAttribute('data-open', '');
    sec.content.appendChild(bg.el);
  }
  const kind = TEXT_KINDS.find((k) => k.kind === textKindOf(cmp));
  if (kind) {
    const all = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-icon`, title: `All ${kind.many} in this email take this one’s size, colour, weight and space above and below, on every device. One with a look of its own keeps it. Later: click beside the email, Text styles` }, `${uiIcon('check')}<span>Make like this</span>`);
    all.addEventListener('click', () => useForAll(editor, cmp));
    sec.content.appendChild(rowOf(ALL_OTHERS, fields, all));
  }
  if (hasBlockDefaults(cmp)) {
    const row = rowOf(NEW_ONES, fields, blockDefaultsField(editor, cmp));
    row.title = `How new ${blockKindLabel(cmp)} from Elements look`;
    sec.content.appendChild(row);
  }
  arrange(sec, b, fields, STYLE_FIRST(String(type), tag), 'style');
  return sec.el;
}

/** Which of its variants it is; a new one; all of them side by side. */
function variantField(editor: Editor, cmp: Component, now: Family): HTMLElement {
  const wrap = h('div', { class: 'mah-field-wrap' });
  const board = onBoard(editor);
  if (!board) {
    const box = h('label', { class: `${CLS}-input ${CLS}-select`, 'data-attr': 'variant' });
    const select = h('select', { 'aria-label': 'Variant' }, now.all.map((v) => `<option value="${escapeHtml(v.tag)}">${escapeHtml(v.label)}</option>`).join('')) as HTMLSelectElement;
    select.value = now.tag;
    select.disabled = now.all.length < 2;
    select.addEventListener('change', () => chooseVariant(editor, cmp, select.value));
    box.append(select, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));
    wrap.appendChild(box);
  } else wrap.appendChild(h('div', { class: `${CLS}-mono mah-path` }, escapeHtml(now.all.find((v) => v.tag === now.tag)?.label || now.tag)));
  const button = (icon: UiIconName, title: string, run: () => void) => {
    const b = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-icon`, title, 'aria-label': title }, uiIcon(icon));
    b.addEventListener('click', run);
    wrap.appendChild(b);
  };
  button('plus', `New variant of ${now.root}`, () => void askNewVariant(editor, cmp));
  board || button('viewPictures', `All variants of ${now.root} side by side`, () => showVariants(editor, now.root));
  return wrap;
}

/** A component use's typed props (from `{{name | default}}`), Edit component action, and content areas. */
function includeSection(editor: Editor, cmp: Component, fields: Field[]): HTMLElement {
  const state = getMahState(editor)!;
  const target = componentTargetOf(cmp, state);
  const path = target.path ?? target.tried[0] ?? '';
  const sec = section('Component', 'component');
  const fileRow = h('div', { class: 'mah-field-wrap' });
  fileRow.appendChild(h('div', { class: `${CLS}-mono mah-path`, title: path }, escapeHtml(path.replace(/^components\//, ''))));
  if (path.startsWith('components/') && state.files[path] !== undefined) {
    const editBtn = h(
      'button',
      { type: 'button', class: `${CLS}-link`, title: `Open ${path} to edit it` },
      'Edit',
    );
    editBtn.addEventListener('click', () => editor.trigger(evEditComponent, { ref: path.slice('components/'.length) }));
    fileRow.appendChild(editBtn);
  }
  if (state.files[path] !== undefined && !onBoard(editor)) {
    const detach = h(
      'button',
      { type: 'button', class: `${CLS}-link`, title: 'Replace this use with the component’s content as ordinary blocks (it no longer follows the component file)' },
      'Detach',
    );
    detach.addEventListener('click', () => detachComponent(editor, cmp));
    fileRow.appendChild(detach);
  }
  sec.content.appendChild(rowOf('File', fields, fileRow));
  const variants = familyOfUse(editor, cmp);
  if (variants) sec.content.appendChild(rowOf('Variant', fields, variantField(editor, cmp, variants)));
  const info = useInfo(editor, cmp);
  if (info) {
    const link = (label: string, title: string, run: () => void) => {
      const b = h('button', { type: 'button', class: `${CLS}-link`, title }, label);
      b.addEventListener('click', run);
      return b;
    };
    const about = info.shared ? 'Click a part of it to change it: this one becomes a variant of its own, the others stay as they are' : 'Click a part of it to change it: the change goes into the component';
    const usedRow = h('div', { class: 'mah-field-wrap', title: about });
    usedRow.appendChild(h('div', { class: `${CLS}-mono mah-path` }, onBoard(editor) ? (info.count ? `in ${info.count} place${info.count === 1 ? '' : 's'}` : 'not yet') : info.count > 1 ? `in ${info.count} places` : 'only here'));
    sec.content.appendChild(rowOf('Used', fields, usedRow));
    if (info.original) {
      const name = info.original.replace(/\.mah$/, '');
      const from = h('div', { class: 'mah-field-wrap' });
      from.appendChild(h('div', { class: `${CLS}-mono mah-path` }, escapeHtml(name)));
      from.appendChild(link('Change all', `${name} takes this look, everywhere it is used`, () => useEverywhere(editor, cmp)));
      from.appendChild(link('Reset', `Back to ${name}`, () => useOriginal(editor, cmp)));
      sec.content.appendChild(rowOf('Version of', fields, from));
    }
  }

  const source = state.files[path];
  if (source === undefined) {
    sec.content.appendChild(h('div', { class: 'mah-warn' }, 'File not found in the project'));
    return sec.el;
  }
  const b = createMahBinding(editor, cmp);
  componentPropSpecs(source).forEach((p) => {
    const field = propField(editor, b, p);
    const label = p.default === undefined ? `${p.name} *` : p.name;
    const row = rowOf(p.kind === 'boolean' ? '' : label, fields, field);
    if (p.default === undefined) row.title = `${p.name} is required: the component has no default for it`;
    sec.content.appendChild(row);
  });
  componentLists(source).forEach((list) => {
    const field = listField(editor, cmp, list);
    field.el.dataset.attr ??= listAttr(list.name);
    sec.content.appendChild(rowOf(list.name || 'Items', fields, field));
  });

  const slots = includeSlotsOf(cmp);
  if (slots.length) {
    const slotList = h('div', { class: 'mah-slot-list' });
    slots.forEach((slot) => {
      const name = String(slot.get('mahSlot') || '');
      const liveCount = slot.components().models.filter((c: Component) => !c.get('mahFrozen')).length;
      const btn = h(
        'button',
        {
          type: 'button',
          class: `${CLS}-btn`,
          title: 'Select this content area (drop blocks from Elements into it)',
        },
        `${uiIcon('layout')}<span>${escapeHtml(name || 'default')} (${liveCount})</span>`,
      );
      btn.addEventListener('click', () => editor.select(slot as any));
      slotList.appendChild(btn);
    });
    sec.content.appendChild(rowOf('Content', fields, slotList));
  }
  return sec.el;
}

/** Inspector for a live `<content>` drop-target area inside an `<include>`. */
function slotSection(editor: Editor, cmp: Component): HTMLElement {
  const name = String(cmp.get('mahSlot') || '');
  const sec = section(name ? `Content: ${name}` : 'Content area', 'layout');
  sec.content.appendChild(
    h(
      'div',
      { class: 'mah-slot-hint' },
      'Drop elements from the Elements panel into this area to fill the component’s content.',
    ),
  );
  const actions = h('div', { class: `${CLS}-row2` });
  const addText = h(
    'button',
    { type: 'button', class: `${CLS}-btn`, title: 'Add a text paragraph into this content area' },
    `${uiIcon('plus')}<span>Text</span>`,
  );
  addText.addEventListener('click', () => {
    const p = cmp.components().add({
      type: T.text,
      tagName: 'p',
      mahTag: 'p',
      mahAttrs: [],
      content: 'Write something here.',
    } as any);
    editor.select(p as any);
  });
  actions.appendChild(addText);
  let owner: Component | undefined = cmp.parent();
  while (owner && owner.get('type') !== T.include) owner = owner.parent();
  if (owner) {
    const parentInclude = owner;
    const selParent = h(
      'button',
      { type: 'button', class: `${CLS}-btn`, title: 'Select the component' },
      `<span>Component</span>`,
    );
    selParent.addEventListener('click', () => editor.select(parentInclude as any));
    actions.appendChild(selParent);
  }
  sec.content.appendChild(actions);
  return sec.el;
}

export function mahSections(editor: Editor, cmp: Component): Built {
  const el = h('div', {});
  const fields: Field[] = [];
  const type = cmp.get('type');
  if (type === T.directive) {
    const logic = mahLogicSection(editor, cmp);
    el.appendChild(logic.el);
    return { el, update: () => logic.update() };
  }
  if (type === T.comment) {
    const sec = section('Note', 'info');
    const field = codeArea(cmp, 'mahValue', () => {
      (cmp as any).view?.render();
    });
    fields.push(field);
    sec.content.appendChild(field.el);
    el.appendChild(sec.el);
    return { el, update: () => fields.forEach((f) => f.update()) };
  }
  const owner = ownerOf(cmp);
  if (owner) {
    const up = h('button', { type: 'button', class: `${CLS}-link mah-part-of`, title: 'Select the whole component' }, `Part of ${escapeHtml(owner.getName())}`);
    up.addEventListener('click', () => editor.select(owner));
    const line = h('div', { class: 'mah-part-line' });
    line.appendChild(up);
    // What it shows is a setting of the component: over to it.
    propsOfPart(cmp, owner).slice(0, 3).forEach((name) => {
      const label = name.replace(/^each:/, '') || 'Items';
      const to = h('button', { type: 'button', class: `${CLS}-link mah-part-prop`, title: `${label}: a setting of ${escapeHtml(owner.getName())}. Go to it` }, escapeHtml(label));
      to.addEventListener('click', () => (editor.select(owner), void editor.trigger(evShowField, name)));
      line.appendChild(to);
    });
    el.appendChild(line);
  }
  if (type === T.slot) {
    el.appendChild(slotSection(editor, cmp));
    return { el, update() {} };
  }
  const layout = type === T.include ? includeSection(editor, cmp, fields) : layoutSection(editor, cmp, fields);
  if (layout) {
    el.appendChild(layout);
    // With the block's own settings, not at the end of the panel: any block can need it.
    const body = layout.querySelector(`:scope > .${CLS}-sec-body`)!;
    body.insertBefore(rowOf('#if', fields, showWhenField(editor, cmp)), body.querySelector(`:scope > .${CLS}-sec-more`));
  }
  if (type !== T.include) el.appendChild(styleSection(editor, cmp, fields));
  if (!layout || type !== T.include) el.appendChild(visibilitySection(editor, cmp, fields, !!layout));
  el.appendChild(attributesSection(cmp, fields));
  return { el, update: () => fields.forEach((f) => f.update()) };
}

/* ---------------- email settings (nothing selected) ---------------- */

/** The kind of text on show in "Text styles": it stays from one look at the panel to the next. */
let textKind: TextKind = 'p';

/** Size, line height, colour and spacing of all texts of a kind, on the device being shown. */
function textStylesSection(editor: Editor, fields: Field[]): HTMLElement {
  const sec = section('Text styles', 'tText');
  const b = textStyleBinding(editor, () => textKind);
  const add = (label: string, ...items: Field[]) => sec.content.appendChild(rowOf(label, fields, ...items));
  const update = () => fields.forEach((f) => f.update());
  const kinds = virtualBinding(b, () => textKind, (v) => {
    textKind = v.kind as TextKind;
    showColor();
    update();
    editor.trigger(evDeviceValues);
  });
  add('For', segmentedField(kinds, { attr: 'kind', segments: TEXT_KINDS.map((k) => ({ value: k.kind, label: k.label, title: k.title })) }));
  add(
    'Size',
    numberField(b, { attr: 'style:font-size', label: 'Aa', title: 'Font size on this device' }),
  );
  add(
    'Line height',
    numberField(b, { attr: 'style:line-height', label: 'LH', unit: '', min: 0, title: 'Line height on this device (24 px, or 1.5 times the size)', write: (v, opts) => b.set({ 'style:line-height': /^\d+(\.\d+)?$/.test(v) && Number(v) > 4 ? `${v}px` : v }, opts) }),
  );
  const color = add('Colour', colorField(b, { attr: 'style:color', title: 'Colour of these headings' }));
  // Texts take the email's text colour ("Text", above): the same one.
  const plain = add('Colour', colorField(textColorBinding(editor), { attr: 'color', title: 'Paragraphs and lists, on every device', placeholder: 'Stylesheet' }));
  const showColor = () => {
    color.hidden = textKind === 'p';
    plain.hidden = textKind !== 'p';
  };
  showColor();
  add('Weight', selectField(b, { attr: 'style:font-weight', options: WEIGHTS, allowEmpty: 'Stylesheet', title: 'Font weight', full: true }));
  add('Space above', numberField(b, { attr: 'style:margin-top', icon: 'padT', title: 'Space above, on this device' }));
  add('Space below', numberField(b, { attr: 'style:margin-bottom', icon: 'padB', title: 'Space below, on this device' }));
  const own = h('div', { class: 'mah-field-wrap' });
  const count = h('span', { class: 'mah-path' });
  const follow = h('button', { type: 'button', class: `${CLS}-link`, title: 'They lose their own size, colour, weight and space above and below, on every device' }, 'Use this style');
  follow.addEventListener('click', () => followAll(editor, textKind));
  own.append(count, follow);
  const ownRow = rowOf('Own look', fields, {
    el: own,
    update: () => {
      const n = withOwnLook(editor, textKind).length;
      ownRow.hidden = !n;
      count.textContent = n === 1 ? '1 text' : `${n} texts`;
    },
  });
  ownRow.title = 'Texts with a size, colour or spacing set on themselves: they keep it';
  sec.content.appendChild(ownRow);
  update();
  return sec.el;
}

/** The colour of the email's paragraphs and lists. */
function textColorBinding(editor: Editor): Binding {
  const bb = bodyBinding(editor);
  return virtualBinding(bb, () => bb.get('text-color').value || bb.get('style:color').value, (v) => bb.set({ 'text-color': v.color, 'style:color': v.color }));
}

/** The Design panel's binding over `<body>`: its attributes, and `style:prop` in its style. */
export function bodyBinding(editor: Editor): Binding {
  const state = () => getMahState(editor);
  const attr = (name: string) => String(state()?.body?.find((a) => a.name === name)?.value ?? '');
  const read = (name: string) => {
    if (!name.startsWith('style:')) return attr(name);
    const prop = name.slice(6);
    return parseDecls(attr('style')).filter((d) => d.prop === prop).pop()?.value || '';
  };
  const write = (values: Record<string, string>) => {
    const own = Object.entries(values).filter(([k]) => !k.startsWith('style:'));
    const edits = Object.fromEntries(own);
    if (own.length < Object.keys(values).length) {
      const styles = Object.fromEntries(Object.entries(values).filter(([k]) => k.startsWith('style:')));
      edits.style = withValues(state()?.body || [], styles).find((a) => a.name === 'style')?.value || '';
    }
    setBodyAttrs(editor, edits);
  };
  const value = (name: string) => ({ value: read(name), inherited: false, overridden: false, baseOnly: true });
  return {
    editor,
    cmp: editor.getWrapper() as Component,
    tier: 'desktop' as any,
    type: 'wrapper',
    get: value,
    base: read,
    set: (values) => write(values),
    reset() {},
    isOverrideTier: () => false,
    canOverride: () => false,
    commit: (values) => write(values),
  };
}

/** Of the whole email: its text styles and side space. */
function emailTiers(editor: Editor): TierValues {
  const side = sideSpaceBinding(editor);
  const on = (tier: 'tablet' | 'mobile') => [
    ...[side.own(tier)].filter(Boolean).map((value) => ({ prop: 'side', value })),
    ...textStylesOn(editor, tier).map(({ kind, prop, value }) => ({ prop, value, of: TEXT_KINDS.find((k) => k.kind === kind)!.label, away: kind !== textKind })),
  ];
  return { tablet: on('tablet'), mobile: on('mobile') };
}

export function mahEmailSections(editor: Editor): Built {
  const el = h('div', {});
  const fields: Field[] = [];
  const inbox = section('Inbox', 'mail');
  const input = (kind: 'title' | 'preheader', label: string, placeholder: string) => {
    const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full${kind === 'title' ? '' : ` ${CLS}-area`}` });
    const field =
      kind === 'title'
        ? h('input', { type: 'text', placeholder, 'aria-label': label })
        : (h('textarea', { rows: '1', placeholder, 'aria-label': label }) as any);
    wrap.appendChild(field);
    // The preview text is one line in the email (it only wraps here): Enter saves.
    kind === 'preheader' &&
      field.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        field.blur();
      });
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
      const field = h('input', { type: 'text', placeholder, 'aria-label': title }) as HTMLInputElement;
      wrap.appendChild(field);
      const update = () => {
        if (document.activeElement !== field)
          field.value = String(state.body?.find((a) => a.name === name)?.value || '');
      };
      field.addEventListener('change', () => {
        const value = field.value.trim();
        const now = String(state.body?.find((a) => a.name === name)?.value || '');
        if (value === now) return;
        // Not a size: back to what it was.
        if (name !== 'class' && !isNumberValue(value)) return void (field.value = now);
        setBodyAttrs(editor, { [name]: value });
      });
      field.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Escape') field.value = String(state.body?.find((a) => a.name === name)?.value || '');
        if (e.key === 'Enter' || e.key === 'Escape') field.blur();
      });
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
    const bb = bodyBinding(editor);
    const add = (label: string, ...items: Field[]) => body.content.appendChild(rowOf(label, fields, ...items));
    add('Background', colorField(bb, { attr: 'style:background-color', title: 'The email’s background', placeholder: 'Class' }));
    add('Side space', numberField(sideSpaceBinding(editor), { attr: 'side', icon: 'padH', min: 0, title: 'Space left and right of everything, on this device' }));
    add('Text', colorField(textColorBinding(editor), { attr: 'color', title: 'Paragraphs and lists; headings keep their own colour', placeholder: 'Stylesheet' }));
    add('Links', colorField(bb, { attr: 'link-color', title: 'Links that don’t set their own colour', placeholder: 'Stylesheet' }));
    add('Link hover', colorField(bb, { attr: 'link-hover', title: 'Text links under the pointer (Apple Mail, Gmail web, Outlook.com)', placeholder: 'None' }));
    add(
      'Underline',
      segmentedField(bb, {
        attr: 'link-underline',
        segments: [
          { value: 'always', label: 'Always', title: 'Text links are underlined' },
          { value: 'hover', label: 'On hover', title: 'Only under the pointer; never in Outlook' },
          { value: 'none', label: 'Never', title: 'Give links a colour that stands out' },
        ],
        read: () => ({ value: bb.get('link-underline').value || 'always', inherited: false, overridden: false, baseOnly: true }),
        write: (v) => bb.set({ 'link-underline': v === 'always' ? '' : v }),
        title: 'Underline text links',
      }),
    );
    add(
      'Phones',
      toggleField(bb, {
        attr: 'phone-text',
        label: 'Text at least 16px',
        read: () => !!state.body?.some((a) => a.name === 'phone-text'),
        write: (on) => bb.set({ 'phone-text': on ? '16' : '' }),
      }),
    );
    add(
      'Last text',
      toggleField(bb, {
        attr: 'trim-end',
        label: 'No space under it',
        title: 'The last text of a box or column ends where the box’s padding begins',
        read: () => !!state.body?.some((a) => a.name === 'trim-end'),
        write: (on) => setBodyAttrs(editor, { 'trim-end': on ? null : '' }),
      }),
    );
    add('Font', fontField(bb, { attr: 'style:font-family', options: fontOptions(editor), allowEmpty: 'Class', full: true, title: 'The email’s font' }));
    add('Language', textField(bb, { attr: 'lang', placeholder: 'en', title: 'Screen readers read the email in this language (en, en-GB, cy…)', mono: true }));
    add(
      'Direction',
      segmentedField(bb, {
        attr: 'dir',
        segments: [
          { value: 'ltr', label: 'L→R', title: 'Left to right' },
          { value: 'rtl', label: 'R→L', title: 'Right to left (Arabic, Hebrew)' },
        ],
        fallback: 'ltr',
      }),
    );
    arrange(body, bb, fields, BODY_FIRST, 'body');
    el.append(body.el, textStylesSection(editor, fields));
  }
  return { el, update: () => fields.forEach((f) => f.update()), tiers: () => emailTiers(editor) };
}

export const MAH_PANEL_CSS = `
${CONDITIONS_CSS}
.mah-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 4px; }
.mah-chips:empty { display: none; }
.mah-chip { display: inline-flex; align-items: center; gap: 2px; font: 500 12px/18px var(--mj-mono, ui-monospace, monospace); padding: 0 2px 0 6px; border-radius: 4px; background: var(--mj-bg-3, rgba(127,127,127,.15)); color: var(--mj-fg); }
.mah-chip button { border: 0; background: none; color: inherit; opacity: .6; cursor: pointer; padding: 0 3px; font-size: 13px; line-height: 1; }
.mah-chip button:hover { opacity: 1; }
.mah-chip[data-some] { background: none; box-shadow: inset 0 0 0 1px var(--mj-line-2); }
.mah-chip button.mah-chip-give { font: inherit; padding: 0; opacity: 1; }
.mah-chip button.mah-chip-n { min-width: 16px; height: 16px; margin-left: 3px; padding: 0 4px; border-radius: 3px; font: 600 10.5px/16px var(--mj-font); font-variant-numeric: tabular-nums; opacity: 1; color: var(--mj-fg-2); }
.mah-chip button.mah-chip-n:hover, .mah-chip button.mah-chip-n[aria-pressed="true"] { background: var(--mj-magenta, #d699b6); color: var(--mj-bg); }
.mah-code { width: 100%; box-sizing: border-box; min-height: 56px; resize: vertical; font: 12px/1.5 var(--mj-mono, ui-monospace, monospace); background: var(--mj-bg-2, transparent); color: var(--mj-fg); border: 1px solid var(--mj-border, rgba(127,127,127,.3)); border-radius: 6px; padding: 6px 8px; }
.mah-path { flex: 1; min-width: 0; font-size: 12px; color: var(--mj-fg-2, inherit); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mah-warn { font-size: 12px; color: var(--mj-override, #e69875); }
.mah-attrs .${CLS}-row-lab { overflow: hidden; text-overflow: ellipsis; }
.mah-field-wrap { display: flex; align-items: center; gap: 4px; width: 100%; min-width: 0; }
.mah-field-wrap > :first-child { flex: 1; min-width: 0; }
.mah-slot-list { display: flex; flex-wrap: wrap; gap: 4px; }
.mah-slot-hint { font-size: 12px; line-height: 1.45; color: var(--mj-fg-2, inherit); margin-bottom: 8px; }
.mah-token-pop { flex-flow: column nowrap; width: 200px; max-height: 260px; overflow: auto; gap: 2px; padding: 5px; }
.mah-tok-item {
  display: flex; align-items: center; flex: none; gap: 7px; width: 100%; padding: 4px 6px; border: 0; border-radius: 5px;
  background: none; color: var(--mj-fg); cursor: pointer; text-align: left; font: 12px/1.3 var(--mj-font, sans-serif);
}
.mah-tok-item:hover { background: var(--mj-hover, rgba(255,255,255,.08)); }
.mah-tok-item[aria-pressed="true"] { background: var(--mj-accent-soft, rgba(127,187,179,.18)); }
.mah-tok-sw {
  width: 14px; height: 14px; border-radius: 4px; flex: none;
  background: linear-gradient(var(--sw), var(--sw)), repeating-conic-gradient(#d9d9d9 0 25%, #fff 0 50%) 0 0 / 6px 6px;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.2);
}
.mah-tok-name { font-family: var(--mj-mono, ui-monospace, monospace); font-weight: 500; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mah-tok-val { font-family: var(--mj-mono, ui-monospace, monospace); font-size: 11px; color: var(--mj-fg-3, #888); flex: none; }
.mah-style-pop {
  position: fixed; z-index: 1000; width: 250px; max-height: 320px; display: flex; flex-direction: column;
  background: var(--mj-bg-1, var(--mj-bg)); color: var(--mj-fg); border-radius: 9px; padding: 6px; box-sizing: border-box;
  box-shadow: 0 8px 28px rgba(0,0,0,.38), 0 0 0 1px var(--mj-line, rgba(255,255,255,.08));
}
.mah-style-search {
  width: 100%; height: 26px; padding: 0 8px; margin-bottom: 6px; box-sizing: border-box;
  border: 1px solid var(--mj-line-2, rgba(255,255,255,.12)); border-radius: 5px;
  background: var(--mj-input, rgba(0,0,0,.2)); color: var(--mj-fg); font: 12px var(--mj-font, sans-serif); outline: none;
}
.mah-style-search:focus { border-color: var(--mj-accent); }
.mah-style-list { overflow: auto; flex: 1; display: flex; flex-direction: column; gap: 1px; }
.mah-style-group { padding: 6px 6px 2px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: var(--mj-fg-3, #888); }
.mah-style-item {
  display: flex; align-items: center; gap: 6px; width: 100%; padding: 4px 6px; border: 0; border-radius: 5px;
  background: none; color: var(--mj-fg); cursor: pointer; text-align: left; font: 12px/1.3 var(--mj-font, sans-serif);
}
.mah-style-item:hover { background: var(--mj-hover, rgba(255,255,255,.08)); }
.mah-style-item[aria-pressed="true"] { background: var(--mj-accent-soft, rgba(127,187,179,.18)); }
.mah-style-check { width: 12px; text-align: center; color: var(--mj-accent); font-weight: 700; flex: none; }
.mah-style-name { font-family: var(--mj-mono, ui-monospace, monospace); font-weight: 500; flex: none; }
.mah-style-meta { font-size: 11px; color: var(--mj-fg-3, #888); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; text-align: right; }
.mah-style-empty { padding: 12px 6px; text-align: center; color: var(--mj-fg-3, #888); font-size: 12px; }
`;
