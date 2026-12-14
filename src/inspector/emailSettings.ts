/**
 * Email-level settings shown when nothing is selected: dark mode. (Title and
 * preview text live in the .mah `<head>`, see `mah/editor/inspector.ts`.)
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { CLS, colorField, h, segmentedField } from './fields';
import type { Binding } from './binding';
import { DarkSettings, getDarkSettings, setDarkSettings } from '../darkMode';
import { headValue } from '../mah/editor/inspector';
import { isMahActive } from '../mah/editor/state';

/** The open email's title (subject) or preview text. */
export const headText = (editor: Editor, kind: 'title' | 'preheader'): string => (isMahActive(editor) ? headValue(editor, kind) : '');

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
    type: 'dark-mode',
    get: value,
    base: read,
    set: (attrs) => write(attrs),
    reset: (attrs) => write(Object.fromEntries(attrs.map((a) => [a, '']))),
    isOverrideTier: () => false,
    canOverride: () => false,
    commit: (attrs) => write(attrs),
  };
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
