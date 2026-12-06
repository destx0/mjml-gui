/**
 * Email-level settings shown when nothing is selected: what the inbox shows
 * (subject / title and preview text) and the default font. They live in
 * `<mj-head>` (`mj-title`, `mj-preview`, `mj-attributes > mj-all`), which
 * isn't on the canvas, so this is where you edit them.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { CLS, h, Option } from './fields';

const root = (editor: Editor) => editor.getWrapper()?.findType('mjml')[0] as Component | undefined;

export function findHead(editor: Editor, create = false): Component | undefined {
  const mjml = root(editor);
  if (!mjml) return undefined;
  let head = mjml.components().find((c: Component) => c.get('type') === 'mj-head');
  if (!head && create) head = mjml.components().add({ type: 'mj-head' }, { at: 0 }) as unknown as Component;
  return head;
}

const child = (parent: Component | undefined, type: string) => parent?.components().find((c: Component) => c.get('type') === type);

/** Plain text of a head element (`mj-title`, `mj-preview`). */
export function headText(editor: Editor, type: 'mj-title' | 'mj-preview'): string {
  const cmp = child(findHead(editor), type);
  if (!cmp) return '';
  const content = String(cmp.get('content') || '');
  const inner = content || cmp.components().map((c: Component) => (c.get('type') === 'textnode' ? String(c.get('content') || '') : c.toHTML())).join('');
  return inner
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim();
}

export function setHeadText(editor: Editor, type: 'mj-title' | 'mj-preview', text: string) {
  const value = text.trim();
  let cmp = child(findHead(editor, !!value), type);
  if (!value) {
    cmp?.remove();
    return;
  }
  if (!cmp) cmp = findHead(editor, true)!.components().add({ type }) as unknown as Component;
  cmp.set('content', '');
  cmp.components().reset([{ type: 'textnode', content: value }] as any);
}

/** `font-family` of `<mj-all>` (the email's default font). */
export function defaultFont(editor: Editor): string {
  const all = child(child(findHead(editor), 'mj-attributes'), 'mj-all');
  return String(all?.getAttributes()['font-family'] || '');
}

export function setDefaultFont(editor: Editor, font: string) {
  const head = findHead(editor, !!font);
  let attrs = child(head, 'mj-attributes');
  if (!font && !attrs) return;
  if (!attrs) attrs = head!.components().add({ type: 'mj-attributes' }) as unknown as Component;
  let all = child(attrs, 'mj-all');
  if (!all) {
    if (!font) return;
    all = attrs.components().add({ type: 'mj-all' }, { at: 0 }) as unknown as Component;
  }
  const next = { ...all.getAttributes() } as Record<string, string>;
  delete next.style;
  if (font) next['font-family'] = font;
  else delete next['font-family'];
  all.setAttributes(next);
}

const row = (label: string, field: HTMLElement) => {
  const r = h('div', { class: `${CLS}-row` });
  r.append(h('div', { class: `${CLS}-row-lab` }, label), field);
  return r;
};

export function emailSettingsSection(editor: Editor, fonts: Option[]) {
  const sec = h('section', { class: `${CLS}-sec` });
  sec.innerHTML = `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title">${uiIcon('mail')}Inbox</span></div>`;
  const body = h('div', { class: `${CLS}-sec-body` });

  const subjectBox = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full` });
  const subject = h('input', { type: 'text', spellcheck: 'true', placeholder: 'Title / subject', 'aria-label': 'Title (mj-title)' });
  subjectBox.append(subject);

  const previewBox = h('label', { class: `${CLS}-input ${CLS}-area ${CLS}-full` });
  const preview = h('textarea', { rows: '2', spellcheck: 'true', placeholder: 'Shown after the subject in most inboxes', 'aria-label': 'Preview text (preheader)' });
  previewBox.append(preview);
  const count = h('div', { class: `${CLS}-field-hint` });

  const fontBox = h('label', { class: `${CLS}-input ${CLS}-select ${CLS}-full` });
  const font = h('select', { 'aria-label': 'Default font' });
  fontBox.append(font, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));

  const paintCount = () => {
    const n = preview.value.trim().length;
    count.textContent = n ? `${n} characters · inboxes show about 40–130` : 'Without it, inboxes show the first text of the email.';
  };
  const update = () => {
    if (document.activeElement !== subject) subject.value = headText(editor, 'mj-title');
    if (document.activeElement !== preview) preview.value = headText(editor, 'mj-preview');
    if (document.activeElement !== font) {
      const current = defaultFont(editor);
      const options = [{ value: '', label: 'MJML default (Ubuntu)' }, ...fonts.filter((f) => !/^Ubuntu/.test(f.value))];
      if (current && !options.some((o) => o.value === current)) options.push({ value: current, label: current.split(',')[0].replace(/['"]/g, '') });
      font.innerHTML = '';
      options.forEach((o) => font.appendChild(h('option', { value: o.value }, o.label)));
      font.value = current;
    }
    paintCount();
  };

  subject.addEventListener('change', () => setHeadText(editor, 'mj-title', subject.value));
  subject.addEventListener('keydown', (ev) => ev.key === 'Enter' && subject.blur());
  preview.addEventListener('input', paintCount);
  preview.addEventListener('change', () => setHeadText(editor, 'mj-preview', preview.value.replace(/\s*\n\s*/g, ' ')));
  font.addEventListener('change', () => setDefaultFont(editor, font.value));

  body.append(
    row('Title', subjectBox),
    row('Preview text', previewBox),
    (() => {
      const hint = h('div', { class: `${CLS}-row ${CLS}-row-hint` });
      hint.appendChild(count);
      return hint;
    })(),
    row('Font', fontBox),
  );
  sec.appendChild(body);
  update();
  return { el: sec, update };
}
