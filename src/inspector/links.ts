/**
 * One link editor for buttons, linked images, text links and menu items:
 * a web address, an email (address, subject, body), a phone number, a
 * text message, a place in this email (`#id`), or one of the project's
 * saved links (Unsubscribe, View in browser…). "New tab" sets
 * `target="_blank"` with `rel="noopener"`.
 *
 * Saved links live in the project's `project.json` (`links`).
 */
import type { Editor } from 'grapesjs';
import { webAddress } from '../core/webAddress';
import { type UiIconName, uiIcon } from '../icons';
import { getLibraryActions } from '../library/context';
import type { Binding } from './binding';
import { CLS, type Field, escapeHtml, h, resetValue } from './fields';
import { openVariableMenu } from '../templating/tokens';

export interface SavedLink {
  name: string;
  url: string;
}

/** What a new project offers (edit them to suit). */
export const DEFAULT_LINKS: SavedLink[] = [
  { name: 'Unsubscribe', url: '$unsubscribeLink' },
  { name: 'View in browser', url: '$viewInBrowserLink' },
];

const saved = new WeakMap<object, SavedLink[]>();

export function normalizeLinks(raw: unknown): SavedLink[] {
  if (!Array.isArray(raw)) return DEFAULT_LINKS.map((l) => ({ ...l }));
  return raw
    .filter((l): l is Record<string, unknown> => !!l && typeof l === 'object')
    .map((l) => ({ name: String(l.name || '').trim(), url: String(l.url || '').trim() }))
    .filter((l) => l.name && l.url);
}

export const savedLinks = (editor: Editor): SavedLink[] => saved.get(editor) || DEFAULT_LINKS;

export function setSavedLinks(editor: Editor, raw: unknown): void {
  saved.set(editor, normalizeLinks(raw));
}

export async function saveLinks(editor: Editor, list: SavedLink[]): Promise<void> {
  saved.set(editor, list);
  await getLibraryActions(editor)?.saveProjectSettings?.({ links: list });
}

export type LinkKind = 'url' | 'email' | 'phone' | 'sms' | 'anchor' | 'saved';

export interface ParsedLink {
  kind: LinkKind;
  /** url: the address; email/phone/sms: the address or number; anchor: the id; saved: the saved link's name. */
  value: string;
  subject?: string;
  body?: string;
}

/** A mailto/tel/sms address part (a `+` stays a plus: only query strings use it for spaces). */
const dec = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const enc = (s: string) => encodeURIComponent(s).replace(/%24/g, '$').replace(/%7B/g, '{').replace(/%7D/g, '}');

/** What kind of link an href is. */
export function parseLink(href: string, links: SavedLink[] = []): ParsedLink {
  const v = href.trim();
  const named = links.find((l) => l.url === v);
  if (named && v) return { kind: 'saved', value: named.name };
  let m = /^mailto:([^?]*)(?:\?(.*))?$/i.exec(v);
  if (m) {
    const q = new URLSearchParams(m[2] || '');
    return { kind: 'email', value: dec(m[1]), subject: q.get('subject') ?? undefined, body: q.get('body') ?? undefined };
  }
  m = /^tel:(.*)$/i.exec(v);
  if (m) return { kind: 'phone', value: dec(m[1]) };
  m = /^sms:([^?]*)(?:\?(.*))?$/i.exec(v);
  if (m) return { kind: 'sms', value: dec(m[1]), body: new URLSearchParams(m[2] || '').get('body') ?? undefined };
  if (/^#./.test(v)) return { kind: 'anchor', value: v.slice(1) };
  return { kind: 'url', value: v };
}

/** The href for a link. */
export function buildLink(p: ParsedLink, links: SavedLink[] = []): string {
  switch (p.kind) {
    case 'email': {
      const q = [p.subject ? `subject=${enc(p.subject)}` : '', p.body ? `body=${enc(p.body)}` : ''].filter(Boolean).join('&');
      return p.value || q ? `mailto:${p.value.trim()}${q ? `?${q}` : ''}` : '';
    }
    case 'phone':
      return p.value ? `tel:${p.value.replace(/[^\d+*#,;$!{}.\w]/g, '')}` : '';
    case 'sms':
      return p.value || p.body ? `sms:${p.value.replace(/[^\d+$!{}.\w]/g, '')}${p.body ? `?body=${enc(p.body)}` : ''}` : '';
    case 'anchor':
      return p.value ? `#${p.value}` : '';
    case 'saved':
      return links.find((l) => l.name === p.value)?.url || '';
    default:
      return p.value.trim();
  }
}

/** Ids in the open email a link can jump to. */
export function anchorIds(editor: Editor): string[] {
  const out = new Set<string>();
  editor.getWrapper()?.onAll((c) => {
    const id = ((c.get('mahAttrs') as { name: string; value: string | null }[]) || []).find((a) => a.name === 'id')?.value;
    id && out.add(id);
  });
  return Array.from(out);
}

const KINDS: { kind: LinkKind; label: string; title: string }[] = [
  { kind: 'url', label: 'Web', title: 'A web address' },
  { kind: 'email', label: 'Email', title: 'Opens a new email (mailto:)' },
  { kind: 'phone', label: 'Call', title: 'Calls a number (tel:)' },
  { kind: 'sms', label: 'Text', title: 'Opens a text message (sms:)' },
  { kind: 'anchor', label: '#', title: 'A place in this email (an element’s id)' },
  { kind: 'saved', label: 'Saved', title: 'A saved link: Unsubscribe, View in browser…' },
];

/** A `$` button that inserts a variable into `input` at the caret. */
export function variableButton(editor: Editor, input: HTMLInputElement | HTMLTextAreaElement): HTMLButtonElement {
  const btn = h('button', { type: 'button', class: `${CLS}-icon-btn mah-token-btn`, title: 'Add variable', 'aria-label': 'Add variable' }, uiIcon('logic'));
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', () => {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    void openVariableMenu(editor, btn, (name) => {
      input.value = input.value.slice(0, start) + name + input.value.slice(end);
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.focus();
      input.setSelectionRange(start + name.length, start + name.length);
    });
  });
  return btn as HTMLButtonElement;
}

export interface LinkFieldOptions {
  attr?: string;
  /** Show "New tab" (sets target and rel through the binding). */
  newTab?: boolean;
  placeholder?: string;
}

/** The link editor over a binding's `href` (and `target` / `rel`). */
export function linkField(binding: Binding, o: LinkFieldOptions = {}): Field {
  const editor = binding.editor;
  const attr = o.attr || 'href';
  const el = h('div', { class: `${CLS}-full mah-link`, 'data-attr': attr });
  const line = h('div', { class: 'mah-link-line' });
  const kinds = h('label', { class: `${CLS}-input ${CLS}-select`, title: 'What the link does' });
  const kindSelect = h('select', { 'aria-label': 'Link kind' }, KINDS.map((k) => `<option value="${k.kind}" title="${escapeHtml(k.title)}">${escapeHtml(k.label)}</option>`).join(''));
  kinds.append(kindSelect, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));
  const actions = h('span', { class: 'mah-link-actions' });
  line.append(kinds, actions);
  const body = h('div', { class: `mah-link-body ${CLS}-stack` });
  el.append(line, body);
  let kind: LinkKind = 'url';
  let draft: ParsedLink = { kind: 'url', value: '' };

  const current = () => parseLink(binding.get(attr).value || '', savedLinks(editor));
  const write = (p: ParsedLink) => {
    draft = p;
    binding.set({ [attr]: buildLink(p, savedLinks(editor)) });
  };

  kindSelect.addEventListener('change', () => {
    kind = kindSelect.value as LinkKind;
    draft = { kind, value: kind === 'url' ? 'https://' : kind === 'saved' ? savedLinks(editor)[0]?.name || '' : '' };
    // Saved links and web addresses are links already; the others wait for a value.
    if (kind === 'saved' || kind === 'url') write(draft);
    paint();
  });

  const input = (label: string, value: string, placeholder: string, onChange: (v: string) => void, opts: { mono?: boolean; area?: boolean; tokens?: boolean } = {}) => {
    const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full${opts.area ? ` ${CLS}-area` : ''}`, title: label });
    const field = (opts.area ? h('textarea', { rows: '2', placeholder, 'aria-label': label, spellcheck: 'true' }) : h('input', { type: 'text', placeholder, 'aria-label': label, spellcheck: 'false' })) as
      | HTMLInputElement
      | HTMLTextAreaElement;
    if (opts.mono) field.classList.add(`${CLS}-mono`);
    field.value = value;
    field.addEventListener('change', () => onChange(field.value));
    field.addEventListener('keydown', (e) => (e as KeyboardEvent).key === 'Enter' && !opts.area && (field as HTMLInputElement).blur());
    wrap.appendChild(field);
    if (opts.tokens === false) return wrap;
    wrap.appendChild(variableButton(editor, field));
    return wrap;
  };

  const select = (label: string, options: string[], value: string, onChange: (v: string) => void, empty: string) => {
    const wrap = h('label', { class: `${CLS}-input ${CLS}-select ${CLS}-full`, title: label });
    const sel = h('select', { 'aria-label': label });
    sel.innerHTML = [`<option value="">${escapeHtml(empty)}</option>`, ...options.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`)].join('');
    if (value && !options.includes(value)) sel.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`);
    sel.value = value;
    sel.addEventListener('change', () => onChange(sel.value));
    wrap.append(sel, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));
    return wrap;
  };

  const action = (icon: UiIconName, title: string, run: () => void) => {
    const btn = h('button', { type: 'button', class: `${CLS}-icon-btn`, title, 'aria-label': title }, uiIcon(icon));
    btn.addEventListener('click', run);
    actions.appendChild(btn);
    return btn;
  };
  const isTab = () => binding.get('target').value === '_blank';
  const switchTab = () => {
    const on = !isTab();
    const rel = (binding.get('rel').value || '').split(/\s+/).filter((r) => r && r !== 'noopener');
    binding.set({ target: on ? '_blank' : '', rel: (on ? [...rel, 'noopener'] : rel).join(' ') });
    paint();
    actions.querySelector<HTMLElement>('[aria-pressed]')?.focus();
  };
  /** Its name is asked for where the link was. */
  const askName = () => {
    const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full`, title: 'Name for this link' });
    const field = h('input', { type: 'text', placeholder: 'Name (Enter saves)', 'aria-label': 'Name for this link' });
    wrap.appendChild(field);
    body.replaceChildren(wrap);
    field.focus();
    let over = false;
    const commit = () => {
      if (over) return;
      over = true;
      const name = field.value.trim();
      if (name) {
        void saveLinks(editor, [...savedLinks(editor).filter((l) => l.name !== name), { name, url: binding.get(attr).value }]);
        kind = 'saved';
        draft = { kind, value: name };
      }
      paint();
    };
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') commit();
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      over = true;
      paint();
    });
    field.addEventListener('blur', commit);
  };

  const paint = () => {
    kindSelect.value = kind;
    kinds.title = KINDS.find((k) => k.kind === kind)!.title;
    body.innerHTML = actions.innerHTML = '';
    const p = draft.kind === kind ? draft : { kind, value: '' };
    if (kind === 'url') {
      const address = input('Address', p.value, o.placeholder || 'https://', (v) => {
        const url = webAddress(v);
        write({ kind, value: url });
        // As it was saved.
        address.querySelector('input')!.value = url;
      }, { mono: true });
      body.appendChild(address);
    }
    if (kind === 'email') {
      body.appendChild(input('Email address', p.value, 'name@example.com', (v) => write({ ...p, kind, value: v }), { mono: true }));
      body.appendChild(input('Subject', p.subject || '', 'Subject (optional)', (v) => write({ ...p, kind, subject: v })));
      body.appendChild(input('Message', p.body || '', 'Message (optional)', (v) => write({ ...p, kind, body: v }), { area: true }));
    }
    if (kind === 'phone') body.appendChild(input('Phone number', p.value, '+44 20 7946 0000', (v) => write({ kind, value: v }), { mono: true }));
    if (kind === 'sms') {
      body.appendChild(input('Phone number', p.value, '+44 7700 900000', (v) => write({ ...p, kind, value: v }), { mono: true }));
      body.appendChild(input('Message', p.body || '', 'Message (optional)', (v) => write({ ...p, kind, body: v }), { area: true }));
    }
    if (kind === 'anchor') {
      const ids = anchorIds(editor);
      body.appendChild(select('Place in this email', ids, p.value, (v) => write({ kind, value: v }), ids.length ? 'Choose an anchor' : 'Give an element an Anchor first'));
    }
    if (kind === 'saved') {
      const links = savedLinks(editor);
      body.appendChild(select('Saved link', links.map((l) => l.name), p.value, (v) => write({ kind, value: v }), 'Choose a saved link'));
      const url = links.find((l) => l.name === p.value)?.url;
      if (url) (body.lastElementChild as HTMLElement).title = url;
    }
    if (kind === 'saved') action('settings', 'Edit the saved links', () => openSavedLinks(editor, paint));
    else if (binding.get(attr).value) action('star', 'Keep this link to use again (saved with the project)', askName);
    if (o.newTab !== false) action('external', 'Open in a new tab', switchTab).setAttribute('aria-pressed', String(isTab()));
  };

  const update = () => {
    if (el.contains(document.activeElement)) return;
    const p = current();
    // An empty link keeps the kind being filled in.
    if (p.value || binding.get(attr).value) {
      kind = p.kind;
      draft = p;
    }
    paint();
  };
  update();
  return { el, update, reset: () => resetValue(binding, [attr]) };
}

/** A small editor for the saved links (name + address rows). */
export function openSavedLinks(editor: Editor, onDone?: () => void): void {
  const list = savedLinks(editor).map((l) => ({ ...l }));
  const wrap = h('div', { class: 'mah-saved-links' });
  const rows = h('div', { class: 'mah-saved-rows' });
  const paint = () => {
    rows.innerHTML = '';
    list.forEach((l, i) => {
      const r = h('div', { class: 'mah-saved-row' });
      const name = h('input', { type: 'text', value: l.name, placeholder: 'Name', 'aria-label': 'Name' }) as HTMLInputElement;
      const url = h('input', { type: 'text', value: l.url, placeholder: 'https://… or a $variable', 'aria-label': 'Address', class: `${CLS}-mono` }) as HTMLInputElement;
      name.addEventListener('input', () => (l.name = name.value));
      url.addEventListener('input', () => (l.url = url.value));
      const del = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: `Remove ${l.name}`, 'aria-label': 'Remove' }, uiIcon('close'));
      del.addEventListener('click', () => (list.splice(i, 1), paint()));
      r.append(name, url, del);
      rows.appendChild(r);
    });
  };
  const add = h('button', { type: 'button', class: `${CLS}-btn` }, `${uiIcon('plus')}<span>Link</span>`);
  add.addEventListener('click', () => (list.push({ name: '', url: '' }), paint()));
  const done = h('button', { type: 'button', class: `${CLS}-btn mah-primary` }, 'Save');
  done.addEventListener('click', async () => {
    await saveLinks(editor, list.map((l) => ({ name: l.name.trim(), url: webAddress(l.url) })).filter((l) => l.name && l.url));
    editor.Modal.close();
    onDone?.();
  });
  const foot = h('div', { class: 'mah-saved-foot' });
  foot.append(add, done);
  wrap.append(rows, foot);
  paint();
  editor.Modal.open({ title: 'Saved links', content: wrap });
}

export const LINK_CSS = `
.mah-link { display: grid; gap: 2px; min-width: 0; }
.mah-link-line { display: flex; gap: 2px; min-width: 0; }
.mah-link-line > .${CLS}-select { flex: 1; min-width: 0; }
.mah-link-actions { display: flex; flex: none; }
.mah-link-actions .${CLS}-icon-btn { width: 24px; height: var(--mjf-field, 26px); }
.mah-link-actions .${CLS}-icon-btn[aria-pressed="true"] { background: none; color: var(--mj-accent); }
.mah-link .mah-token-btn { width: 22px; height: 24px; }
.mah-saved-links { display: grid; gap: 10px; min-width: 420px; font: 12px var(--mj-font-ui, sans-serif); }
.mah-saved-rows { display: grid; gap: 6px; }
.mah-saved-row { display: grid; grid-template-columns: 140px 1fr 24px; gap: 6px; align-items: center; }
.mah-saved-row input { height: var(--ds-ctl); padding: 0 8px; border: 0; border-radius: var(--ds-r-ctl); background: var(--ds-field); box-shadow: var(--ds-field-shadow); color: var(--mj-fg); font: inherit; min-width: 0; }
.mah-saved-foot { display: flex; justify-content: space-between; }
.mah-primary { background: var(--ds-sheen), var(--ds-main) !important; color: var(--mj-accent-fg) !important; box-shadow: var(--ds-main-shadow) !important; }
`;
