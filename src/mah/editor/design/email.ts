/** The whole email's settings, with nothing selected: inbox, body, text and text styles. */
import type { Component, Editor } from 'grapesjs';
import type { Binding, SetOptions } from '../../../inspector/binding';
import { type TierValues, evDeviceValues } from '../../../inspector/deviceStrip';
import { CLS, type Field, colorField, fontField, h, numberField, segmentedField, selectField, textField, toggleField } from '../../../inspector/fields';
import { WEIGHTS, fontOptions } from '../../../inspector/fontOptions';
import { rowOf } from '../../../inspector/sections';
import type { Tier } from '../../../responsive';
import { parseDecls } from '../../css';
import { readableValue } from '../../attrText';
import { withValues } from '../attrs';
import { onBoard } from '../boardGuard';
import { virtualBinding } from '../designRows';
import { setBodyAttrs, setHeadValue } from '../emailSettings';
import { headValue } from '../head';
import { sideSpaceBinding } from '../sideSpace';
import { getMahState } from '../state';
import { TEXT_KINDS, type TextKind, followAll, textStyleBinding, textStylesOn, withOwnLook } from '../textStyles';
import type { Built } from './built';
import { EMAIL_DRAWERS, drawer, fileRows, layOut, sheet } from './filing';

/** The kind of text on show in "Text styles": it stays from one look at the panel to the next. */
let textKind: TextKind = 'p';

/** Size, line height, colour and spacing of all texts of a kind, on the device being shown. */
function textStylesSection(editor: Editor, fields: Field[]): HTMLElement {
  const sec = drawer('text', 'Text styles');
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
  return virtualBinding(bb, () => bb.get('text-color').value || bb.get('style:color').value, (v, opts) => bb.set({ 'text-color': v.color, 'style:color': v.color }, opts));
}

/** The Design panel's binding over `<body>`: its attributes, and `style:prop` in its style. */
export function bodyBinding(editor: Editor): Binding {
  const state = () => getMahState(editor);
  const attr = (name: string) => readableValue(String(state()?.body?.find((a) => a.name === name)?.value ?? ''));
  const read = (name: string) => {
    if (!name.startsWith('style:')) return attr(name);
    const prop = name.slice(6);
    return parseDecls(attr('style')).filter((d) => d.prop === prop).pop()?.value || '';
  };
  const write = (values: Record<string, string>, opts?: SetOptions) => {
    const own = Object.entries(values).filter(([k]) => !k.startsWith('style:'));
    const edits = Object.fromEntries(own);
    if (own.length < Object.keys(values).length) {
      const styles = Object.fromEntries(Object.entries(values).filter(([k]) => k.startsWith('style:')));
      edits.style = withValues(state()?.body || [], styles).find((a) => a.name === 'style')?.value || '';
    }
    setBodyAttrs(editor, edits, opts);
  };
  const value = (name: string) => ({ value: read(name), inherited: false, overridden: false, baseOnly: true });
  return {
    editor,
    cmp: editor.getWrapper() as Component,
    tier: 'base',
    type: 'wrapper',
    get: value,
    base: read,
    set: write,
    reset: (attrs) => write(Object.fromEntries(attrs.map((a) => [a, '']))),
    isOverrideTier: () => false,
    canOverride: () => false,
    commit: (values) => write(values),
  };
}

/** Of the whole email: its text styles and side space. */
function emailTiers(editor: Editor): TierValues {
  const side = sideSpaceBinding(editor);
  const on = (tier: Tier) => [
    ...[side.own(tier)].filter(Boolean).map((value) => ({ prop: 'side', value })),
    ...textStylesOn(editor, tier).map(({ kind, prop, value }) => ({ prop, value, of: TEXT_KINDS.find((k) => k.kind === kind)!.label, away: kind !== textKind })),
  ];
  return { desktop: on('desktop'), tablet: on('tablet'), mobile: on('mobile') };
}

/** Side by side there is no email: only the variants, each in its own file. */
function boardNote(): Built {
  const el = h('div', {});
  el.append(...layOut([{ cat: 'content', el: drawer('content', 'Variants', { rows: [h('div', { class: 'mah-slot-hint' }, 'Select a variant to change it. This page itself isn’t an email, so it has no settings.')] }).el }]));
  return { el, update: () => undefined };
}

export function mahEmailSections(editor: Editor): Built {
  if (onBoard(editor)) return boardNote();
  const el = h('div', {});
  const fields: Field[] = [];
  const page = sheet(fields);
  const { add } = page;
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
    add(label, { el: wrap, update });
  };
  input('title', 'Title', 'Title / subject');
  input('preheader', 'Preview text', 'Shown after the subject in most inboxes');

  const state = getMahState(editor);
  if (state?.body) {
    const bb = bodyBinding(editor);
    add('Width', numberField(bb, { attr: 'width', unit: '', min: 1, placeholder: '600', title: 'Content width (px)' }));
    add('Stack below', numberField(bb, { attr: 'stack-at', unit: '', min: 1, placeholder: '600', title: 'Default width below which rows stack' }));
    add('Class', textField(bb, { attr: 'class', mono: true, title: 'Classes on the email root (background, font)' }));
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
          { value: 'hover', label: 'Hover', title: 'Only under the pointer; never in Outlook' },
          { value: 'none', label: 'Never', title: 'Give links a colour that stands out' },
        ],
        fallback: 'always',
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
  }
  const filed = fileRows(page.rows, EMAIL_DRAWERS);
  if (state?.body) filed.push({ cat: 'text', el: textStylesSection(editor, fields) });
  el.append(...layOut(filed));
  return { el, update: () => fields.forEach((f) => f.update()), tiers: () => emailTiers(editor) };
}
