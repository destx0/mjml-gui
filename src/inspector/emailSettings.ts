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
import { DarkSettings, getDarkSettings, setDarkSettings } from '../darkMode';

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

/** Dark mode settings as a binding: `dark-scheme`, `dark-background`, `dark-surface`, `dark-text`, `dark-link`. */
function darkBinding(editor: Editor): Binding {
  const read = (attr: string): string => {
    const s = getDarkSettings(editor);
    if (attr === 'dark-scheme') return s?.scheme || '';
    return String((s as any)?.[attr.replace(/^dark-/, '')] || '');
  };
  const write = (attrs: Record<string, string>) => {
    const next: DarkSettings = { ...(getDarkSettings(editor) || {}) };
    Object.keys(attrs).forEach((attr) => {
      const v = attrs[attr] || undefined;
      if (attr === 'dark-scheme') next.scheme = v as DarkSettings['scheme'];
      else (next as any)[attr.replace(/^dark-/, '')] = v;
    });
    setDarkSettings(editor, next);
  };
  const value = (attr: string) => ({ value: read(attr), inherited: false, overridden: false, baseOnly: true });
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

/** Dark mode fields: declared color schemes, and colors for clients that follow them. */
function darkFields(editor: Editor) {
  const dark = darkBinding(editor);
  const scheme = segmentedField(dark, {
    attr: 'dark-scheme',
    full: true,
    title: 'Dark mode',
    segments: [
      { value: '', label: 'Auto', title: 'Nothing declared: each app decides (most darken the email themselves)' },
      { value: 'light', label: 'Light', title: 'Light only (color-scheme: light only): asks apps not to darken the email' },
      { value: 'light dark', label: 'Both', title: 'Light and dark: apps that support it (Apple Mail, Outlook.com) use the dark colors below' },
    ],
  });
  const darkColors = (
    [
      ['dark-background', 'Page', 'Dark page background (the body)'],
      ['dark-surface', 'Surfaces', 'Dark background of sections, columns and boxes that have a background'],
      ['dark-text', 'Text', 'Dark mode text color (text and tables)'],
      ['dark-link', 'Links', 'Dark mode link color'],
    ] as const
  ).map(([attr, label, title]) => {
    const field = colorField(dark, { attr, title, placeholder: 'Unchanged' });
    return { field, row: row(label, field.el) };
  });

  return { scheme, darkColors };
}

/** Dark mode on its own (the .mah Design panel, nothing selected). */
export function darkModeSection(editor: Editor) {
  const sec = h('section', { class: `${CLS}-sec` });
  sec.innerHTML = `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title">${uiIcon('moon')}Dark mode</span></div>`;
  const body = h('div', { class: `${CLS}-sec-body` });
  const { scheme, darkColors } = darkFields(editor);
  body.append(row('Scheme', scheme.el), ...darkColors.map((c) => c.row));
  sec.appendChild(body);
  const update = () => {
    [scheme, ...darkColors.map((c) => c.field)].forEach((f) => f.update());
    const both = getDarkSettings(editor)?.scheme === 'light dark';
    darkColors.forEach((c) => (c.row.hidden = !both));
  };
  update();
  return { el: sec, update };
}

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
    [linkColor, linkBold, linkUnderline, mode, scheme, ...darkColors.map((c) => c.field)].forEach((f) => f.update());
    const both = getDarkSettings(editor)?.scheme === 'light dark';
    darkColors.forEach((c) => (c.row.hidden = !both));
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

  const { scheme, darkColors } = darkFields(editor);

  body.append(
    row('Title', subjectBox),
    row('Preview text', previewBox),
    row('Font', fontBox),
    row('Links', linkBox),
    row('Base', mode.el),
    row('Dark mode', scheme.el),
    ...darkColors.map((c) => c.row),
  );
  sec.appendChild(body);
  update();
  return { el: sec, update };
}

/* ------------------------------------------------------------------------ */
/* Element defaults (<mj-attributes>), language / direction, <mj-font>      */
/* ------------------------------------------------------------------------ */

/** Tags whose defaults the panel edits, with their attributes. */
export const ELEMENT_DEFAULTS: { tag: string; label: string; attrs: string[] }[] = [
  { tag: 'mj-section', label: 'Section', attrs: ['padding', 'background-color'] },
  { tag: 'mj-text', label: 'Text', attrs: ['padding', 'color', 'font-size', 'line-height'] },
  { tag: 'mj-image', label: 'Image', attrs: ['padding'] },
  { tag: 'mj-button', label: 'Button', attrs: ['background-color', 'color', 'border', 'border-radius', 'inner-padding', 'padding', 'font-size', 'font-weight'] },
];

/** The `<mj-attributes>` child for a tag (`<mj-text padding=…/>`). */
export function elementDefaultsOf(editor: Editor, tag: string, create = false): Component | undefined {
  const head = findHead(editor, create);
  let attrs = child(head, 'mj-attributes');
  if (!attrs) {
    if (!create) return undefined;
    attrs = head!.components().add({ type: 'mj-attributes', tagName: 'mj-attributes' }) as unknown as Component;
  }
  let el = attrs.components().find((c: Component) => c.get('tagName') === tag || c.get('type') === tag);
  if (!el && create) el = attrs.components().add({ type: tag, tagName: tag, components: [] } as any) as unknown as Component;
  return el;
}

const plainAttrs = (cmp?: Component) => {
  const { style, id, ...rest } = (cmp?.getAttributes() || {}) as Record<string, string>;
  return rest;
};

/** Read / write one tag's defaults: a binding the regular fields can edit. */
export function elementDefaultsBinding(editor: Editor, tag: string): Binding {
  const read = (attr: string) => String(plainAttrs(elementDefaultsOf(editor, tag))[attr] ?? '');
  const write = (attrs: Record<string, string>) => {
    const has = Object.values(attrs).some((v) => v !== '' && v != null);
    const el = elementDefaultsOf(editor, tag, has);
    if (!el) return;
    const next = { ...plainAttrs(el) };
    Object.keys(attrs).forEach((k) => (attrs[k] === '' || attrs[k] == null ? delete next[k] : (next[k] = attrs[k])));
    if (!Object.keys(next).length) return void el.remove();
    el.setAttributes(next);
  };
  const value = (attr: string) => ({ value: read(attr), inherited: false, overridden: false, baseOnly: true });
  return {
    editor,
    cmp: undefined as unknown as Component,
    tier: 'mobile',
    type: tag,
    get: value,
    base: read,
    set: (attrs) => write(attrs),
    reset: (attrs) => write(Object.fromEntries(attrs.map((a) => [a, '']))),
    isOverrideTier: () => false,
    canOverride: () => false,
    commit: (attrs) => write(attrs),
  };
}

/** `<mjml lang>` / `<mjml dir>`. */
export const documentAttr = (editor: Editor, name: 'lang' | 'dir') => String(root(editor)?.getAttributes()[name] || '');
export function setDocumentAttr(editor: Editor, name: 'lang' | 'dir', value: string) {
  const mjml = root(editor);
  if (!mjml) return;
  const next = { ...plainAttrs(mjml) };
  value.trim() ? (next[name] = value.trim()) : delete next[name];
  mjml.setAttributes(next);
}

/** The email's `<mj-font name href>` list. */
export function listMjFonts(editor: Editor): { name: string; href: string }[] {
  return (findHead(editor)?.components().filter((c: Component) => c.get('type') === 'mj-font') || []).map((c: Component) => ({
    name: String(c.getAttributes().name || ''),
    href: String(c.getAttributes().href || ''),
  }));
}

/** A Google Fonts stylesheet for a family name (`Open Sans` → css2 URL, 400 and 700). */
export const googleFontHref = (family: string) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family.trim()).replace(/%20/g, '+')}:wght@400;700&display=swap`;

export function addMjFont(editor: Editor, name: string, href?: string) {
  const family = name.trim();
  if (!family) return;
  const url = (href || '').trim() || googleFontHref(family);
  const head = findHead(editor, true)!;
  const existing = head.components().find((c: Component) => c.get('type') === 'mj-font' && c.getAttributes().name === family);
  if (existing) return void existing.addAttributes({ href: url });
  // After <mj-title>/<mj-preview>, before attributes and styles.
  const at = head.components().filter((c: Component) => ['mj-title', 'mj-preview', 'mj-breakpoint', 'mj-font'].includes(String(c.get('type')))).length;
  head.components().add({ type: 'mj-font', tagName: 'mj-font', attributes: { name: family, href: url } } as any, { at });
}

export function removeMjFont(editor: Editor, name: string) {
  findHead(editor)
    ?.components()
    .filter((c: Component) => c.get('type') === 'mj-font' && c.getAttributes().name === name)
    .forEach((c: Component) => c.remove());
}

/**
 * "Document" settings: language and direction, element defaults
 * (`<mj-attributes>`), and web fonts (`<mj-font>`). Collapsed by default.
 */
export function documentSettingsSection(editor: Editor, fieldsFor: (binding: Binding, attr: string) => { el: HTMLElement; update(): void } | null) {
  const sec = h('section', { class: `${CLS}-sec ${CLS}-sec-collapsible ${CLS}-sec-document` });
  const head = h('div', { class: `${CLS}-sec-head`, role: 'button', tabindex: '0' });
  head.innerHTML = `<span class="${CLS}-sec-title" title="Language, direction, defaults every element starts from (mj-attributes) and web fonts (mj-font)">${uiIcon('settings')}Document</span><span class="${CLS}-chev ${CLS}-sec-chev">${uiIcon('chevron')}</span>`;
  const toggle = () => sec.toggleAttribute('data-open', !sec.hasAttribute('data-open'));
  head.addEventListener('click', toggle);
  head.addEventListener('keydown', (ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), toggle()));
  const body = h('div', { class: `${CLS}-sec-body` });
  sec.append(head, body);
  const updates: (() => void)[] = [];

  // Language and direction.
  const langBox = h('label', { class: `${CLS}-input ${CLS}-text`, title: 'Language of the email (lang), e.g. en, en-GB, de' });
  const lang = h('input', { type: 'text', spellcheck: 'false', placeholder: 'en', 'aria-label': 'Language (lang)' });
  langBox.append(lang);
  lang.addEventListener('change', () => setDocumentAttr(editor, 'lang', lang.value));
  lang.addEventListener('keydown', (ev) => ev.key === 'Enter' && lang.blur());
  const dirBinding: Binding = {
    ...elementDefaultsBinding(editor, 'mjml'),
    get: () => ({ value: documentAttr(editor, 'dir') || 'ltr', inherited: false, overridden: false, baseOnly: true }),
    set: (attrs) => setDocumentAttr(editor, 'dir', attrs.dir === 'ltr' ? '' : attrs.dir || ''),
  };
  const dir = segmentedField(dirBinding, {
    attr: 'dir',
    title: 'Text direction',
    segments: [
      { value: 'ltr', label: 'LTR', title: 'Left to right' },
      { value: 'rtl', label: 'RTL', title: 'Right to left (Arabic, Hebrew…)' },
    ],
  });
  const langRow = h('div', { class: `${CLS}-row2` });
  langRow.append(langBox, dir.el);
  body.appendChild(row('Language', langRow));
  updates.push(() => {
    if (document.activeElement !== lang) lang.value = documentAttr(editor, 'lang');
    dir.update();
  });

  // Element defaults, per tag.
  ELEMENT_DEFAULTS.forEach(({ tag, label, attrs }) => {
    const binding = elementDefaultsBinding(editor, tag);
    const group = h('div', { class: `${CLS}-defaults`, 'data-tag': tag });
    group.appendChild(h('div', { class: `${CLS}-defaults-title`, title: `Every ${label.toLowerCase()} starts from these (mj-attributes > ${tag}); an element’s own value wins` }, `${label} defaults`));
    attrs.forEach((attr) => {
      const field = fieldsFor(binding, attr);
      if (!field) return;
      const r = h('div', { class: `${CLS}-row` });
      r.append(h('div', { class: `${CLS}-row-lab` }, attr.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())), field.el);
      group.appendChild(r);
      updates.push(field.update);
    });
    body.appendChild(group);
  });

  // Web fonts (<mj-font>).
  const fontsGroup = h('div', { class: `${CLS}-defaults ${CLS}-mjfonts` });
  fontsGroup.appendChild(h('div', { class: `${CLS}-defaults-title`, title: 'Web fonts linked in the email (mj-font). Gmail and Outlook show the fallback stack.' }, 'Web fonts'));
  const list = h('div', { class: `${CLS}-mjfont-list` });
  const addRow = h('div', { class: `${CLS}-row2` });
  const nameBox = h('label', { class: `${CLS}-input ${CLS}-text` });
  const name = h('input', { type: 'text', placeholder: 'Family, e.g. Open Sans', 'aria-label': 'Font family' });
  nameBox.append(name);
  const hrefBox = h('label', { class: `${CLS}-input ${CLS}-text`, title: 'Stylesheet URL (empty: Google Fonts)' });
  const href = h('input', { type: 'text', spellcheck: 'false', placeholder: 'CSS URL (optional)', 'aria-label': 'Font stylesheet URL' });
  hrefBox.append(href);
  const add = h('button', { type: 'button', class: `${CLS}-btn`, title: 'Add the font (Google Fonts when no URL is given)' }, 'Add');
  add.addEventListener('click', () => {
    addMjFont(editor, name.value, href.value);
    name.value = '';
    href.value = '';
    paintFonts();
  });
  addRow.append(nameBox, hrefBox, add);
  const paintFonts = () => {
    list.innerHTML = '';
    listMjFonts(editor).forEach((f) => {
      const item = h('div', { class: `${CLS}-mjfont`, title: f.href });
      item.appendChild(h('span', {}, ''));
      (item.firstChild as HTMLElement).textContent = f.name;
      const rm = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: `Remove ${f.name}`, 'aria-label': `Remove ${f.name}` }, uiIcon('trash'));
      rm.addEventListener('click', () => (removeMjFont(editor, f.name), paintFonts()));
      item.appendChild(rm);
      list.appendChild(item);
    });
  };
  fontsGroup.append(list, addRow);
  body.appendChild(fontsGroup);
  updates.push(paintFonts);

  const update = () => updates.forEach((u) => u());
  update();
  return { el: sec, update };
}
