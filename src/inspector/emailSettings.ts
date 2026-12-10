/**
 * Email-level settings shown when nothing is selected: what the inbox shows
 * (subject / title and preview text) and the default font. They live in
 * `<mj-head>` (`mj-title`, `mj-preview`, `mj-attributes > mj-all`), which
 * isn't on the canvas, so this is where you edit them.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { CLS, colorField, h, Option, segmentedField } from './fields';
import type { Binding } from './binding';
import { getLinkStyle, LinkStyle, setLinkStyle } from '../richText';
import { getResponsive, ResponsiveMode } from '../responsive';

/**
 * The email's default link style as a Design-panel binding (`link-color`,
 * `link-bold`, `link-underline`), so the regular fields edit it.
 */
function linkBinding(editor: Editor): Binding {
  const read = (attr: string): string => {
    const s = getLinkStyle(editor);
    if (attr === 'link-color') return s.color || '';
    if (attr === 'link-bold') return s.bold ? 'bold' : '';
    return s.underline ? 'underline' : '';
  };
  const write = (attrs: Record<string, string>) => {
    const next: LinkStyle = { ...getLinkStyle(editor) };
    Object.keys(attrs).forEach((attr) => {
      const v = attrs[attr];
      if (attr === 'link-color') next.color = v || undefined;
      else if (attr === 'link-bold') next.bold = !!v || undefined;
      else if (attr === 'link-underline') next.underline = v ? true : undefined;
    });
    setLinkStyle(editor, next);
  };
  const value = (attr: string) => ({ value: read(attr), inherited: false, overridden: false, baseOnly: false });
  return {
    editor,
    cmp: undefined as unknown as Component,
    tier: 'mobile',
    type: 'mj-style',
    get: value,
    base: read,
    set: (attrs) => write(attrs),
    reset: (attrs) => write(Object.fromEntries(attrs.map((a) => [a, '']))),
    isOverrideTier: () => false,
    canOverride: () => false,
    commit: (attrs) => write(attrs),
  };
}

const root = (editor: Editor) => editor.getWrapper()?.findType('mjml')[0] as Component | undefined;

export function findHead(editor: Editor, create = false): Component | undefined {
  const mjml = root(editor);
  if (!mjml) return undefined;
  let head = mjml.components().find((c: Component) => c.get('type') === 'mj-head');
  if (!head && create) head = mjml.components().add({ type: 'mj-head', tagName: 'mj-head' }, { at: 0 }) as unknown as Component;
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
  const count = h('span', { class: `${CLS}-count`, title: 'Most inboxes show 40–130 characters' });
  previewBox.append(preview, count);

  const fontBox = h('label', { class: `${CLS}-input ${CLS}-select ${CLS}-full` });
  const font = h('select', { 'aria-label': 'Default font' });
  fontBox.append(font, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));

  const paintCount = () => {
    const n = preview.value.trim().length;
    count.textContent = n ? `${n} / 130` : '';
    count.toggleAttribute?.('data-over', n > 130);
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
    [linkColor, linkBold, linkUnderline, mode].forEach((f) => f.update());
  };

  subject.addEventListener('change', () => setHeadText(editor, 'mj-title', subject.value));
  subject.addEventListener('keydown', (ev) => ev.key === 'Enter' && subject.blur());
  preview.addEventListener('input', paintCount);
  preview.addEventListener('change', () => setHeadText(editor, 'mj-preview', preview.value.replace(/\s*\n\s*/g, ' ')));
  font.addEventListener('change', () => setDefaultFont(editor, font.value));

  // Default link style: inlined into every link (a link's own style wins).
  const links = linkBinding(editor);
  const linkColor = colorField(links, { attr: 'link-color', title: 'Default link color', placeholder: 'Inherit' });
  const linkBold = segmentedField(links, { attr: 'link-bold', title: 'Bold links', toggle: true, segments: [{ value: 'bold', label: 'B', title: 'Bold links' }] });
  const linkUnderline = segmentedField(links, { attr: 'link-underline', title: 'Underlined links', toggle: true, segments: [{ value: 'underline', label: 'U', title: 'Underlined links' }] });
  const linkBox = h('div', { class: `${CLS}-link-style`, title: 'Default style of every link in this email; a link’s own style wins' });
  linkBox.append(linkColor.el, linkBold.el, linkUnderline.el);

  // Which tier is the inlined base: what Outlook desktop shows.
  const ctrl = getResponsive(editor);
  const mode = segmentedField(links, {
    attr: 'responsive-mode',
    full: true,
    title: 'Responsive mode',
    read: () => ({ value: ctrl.getMode(), inherited: false, overridden: false, baseOnly: false }),
    write: (value) => value && ctrl.setMode(value as ResponsiveMode),
    segments: [
      { value: 'desktop-first', icon: 'desktop', title: 'Desktop first: Desktop styles are inlined (Outlook desktop shows them); Tablet and Mobile override them' },
      { value: 'mobile-first', icon: 'mobile', title: 'Mobile first: Mobile styles are inlined (Outlook desktop shows them); Tablet and Desktop override them' },
    ],
  });

  body.append(
    row('Title', subjectBox),
    row('Preview text', previewBox),
    row('Font', fontBox),
    row('Links', linkBox),
    row('Base', mode.el),
  );
  sec.appendChild(body);
  update();
  return { el: sec, update };
}
