/**
 * Rich text for emails: extra text-toolbar actions (bulleted / numbered
 * lists, superscript, subscript, text color) and a link popover that writes
 * email-safe inline styles on `<a>` (URL, color, bold, underline, new tab).
 *
 * Inline styles inside `mj-text` print inline on export (see
 * `inlineHtmlAttributes` in components/index.ts), so what's set here is
 * what every inbox shows.
 *
 * The email's default link style lives in `<mj-style inline="inline">`
 * (MJML inlines it into every `<a>`; a link's own style still wins), with
 * a JSON meta comment so the settings read back exactly.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon, UiIconName } from './icons';
import { getLibraryContext } from './library/context';

// ---------------------------------------------------------------------------
// Email default link style
// ---------------------------------------------------------------------------

export const LINK_STYLE_MARKER = 'mahmail:links';

export interface LinkStyle {
  color?: string;
  bold?: boolean;
  underline?: boolean;
}

const cssColor = (v: unknown) => (/^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%]+\))$/i.test(String(v || '').trim()) ? String(v).trim() : '');

/** CSS + meta for a link style ('' when nothing is set). */
export function linkStyleCss(style: LinkStyle): string {
  const color = cssColor(style.color);
  const decls = [color && `color: ${color};`, style.bold && 'font-weight: bold;', style.underline !== undefined && `text-decoration: ${style.underline ? 'underline' : 'none'};`].filter(Boolean);
  if (!decls.length) return '';
  const meta = JSON.stringify({ color: color || undefined, bold: style.bold || undefined, underline: style.underline });
  return `/* ${LINK_STYLE_MARKER} ${meta} */\na { ${decls.join(' ')} }`;
}

/** Read a link style back from `<mj-style>` text (null if it isn't one). */
export function parseLinkStyle(css: string): LinkStyle | null {
  const m = new RegExp(`${LINK_STYLE_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(\\{[^}]*\\})`).exec(css || '');
  if (!m) return null;
  try {
    const raw = JSON.parse(m[1]);
    const out: LinkStyle = {};
    if (cssColor(raw.color)) out.color = cssColor(raw.color);
    if (raw.bold) out.bold = true;
    if (typeof raw.underline === 'boolean') out.underline = raw.underline;
    return out;
  } catch {
    return null;
  }
}

const headOf = (editor: Editor, create: boolean): Component | undefined => {
  const mjml = editor.getWrapper()?.findType('mjml')[0];
  if (!mjml) return undefined;
  let head = mjml.components().find((c: Component) => c.get('type') === 'mj-head');
  if (!head && create) head = mjml.components().add({ type: 'mj-head', tagName: 'mj-head' }, { at: 0 }) as unknown as Component;
  return head;
};

const styleText = (cmp: Component): string => String(cmp.get('content') || '') + cmp.components().map((c: Component) => String(c.get('content') || '')).join('');

const linkStyleCmp = (editor: Editor) =>
  headOf(editor, false)
    ?.components()
    .find((c: Component) => c.get('type') === 'mj-style' && parseLinkStyle(styleText(c)) !== null);

/** The email's default link style. */
export function getLinkStyle(editor: Editor): LinkStyle {
  const cmp = linkStyleCmp(editor);
  return (cmp && parseLinkStyle(styleText(cmp))) || {};
}

/** Set (or clear, with `{}`) the email's default link style. */
export function setLinkStyle(editor: Editor, style: LinkStyle) {
  const css = linkStyleCss(style);
  let cmp = linkStyleCmp(editor);
  if (!css) {
    cmp?.remove();
    syncCanvasLinkStyle(editor);
    return;
  }
  if (!cmp) cmp = headOf(editor, true)!.components().add({ type: 'mj-style', tagName: 'mj-style', attributes: { inline: 'inline' } }) as unknown as Component;
  cmp.addAttributes({ inline: 'inline' });
  cmp.components().reset();
  cmp.set('content', css);
  syncCanvasLinkStyle(editor);
}

const CANVAS_STYLE_ID = 'mahmail-link-style';

/** The canvas shows the default link style like the inlined export does (own styles still win). */
export function syncCanvasLinkStyle(editor: Editor) {
  const doc = editor.Canvas?.getDocument?.();
  if (!doc?.head) return;
  let el = doc.getElementById(CANVAS_STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = CANVAS_STYLE_ID;
    doc.head.appendChild(el);
  }
  // Plain `a` rule: a link's own inline style wins, as in the inlined export.
  const css = linkStyleCss(getLinkStyle(editor)).replace(/\/\*[\s\S]*?\*\//, '').trim();
  if (el.textContent !== css) el.textContent = css;
}

// ---------------------------------------------------------------------------
// Toolbar actions
// ---------------------------------------------------------------------------

/** Element ancestor (or self) of the selection's anchor matching `tag`, inside the editable. */
function closestInSelection(rte: any, tag: string): HTMLElement | null {
  const sel: Selection | null = rte.doc?.getSelection?.();
  let node: Node | null = sel?.anchorNode || null;
  while (node && node !== rte.el) {
    if (node.nodeType === 1 && (node as HTMLElement).tagName === tag) return node as HTMLElement;
    node = node.parentNode;
  }
  return null;
}

const state = (rte: any, cmd: string) => {
  try {
    return rte?.doc?.queryCommandState?.(cmd) ? 1 : 0;
  } catch {
    return 0;
  }
};

/** Email-safe list markup: the browser's list, with predictable spacing. */
const LIST_STYLE = 'margin:0;padding:0 0 0 24px;';

function toggleList(rte: any, cmd: 'insertUnorderedList' | 'insertOrderedList', tag: 'UL' | 'OL') {
  rte.exec(cmd);
  const list = closestInSelection(rte, tag);
  if (list && !list.getAttribute('style')) list.setAttribute('style', LIST_STYLE);
  changed(rte);
}

/** Tell GrapesJS the editable's content changed. */
const changed = (rte: any) => {
  rte.el?.dispatchEvent?.(new Event('input', { bubbles: true }));
  rte.updateActiveActions?.();
};

const saveRange = (rte: any): Range | null => {
  const sel: Selection | null = rte.doc?.getSelection?.();
  return sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
};

const restoreRange = (rte: any, range: Range | null) => {
  rte.el?.focus?.();
  const sel: Selection | null = rte.doc?.getSelection?.();
  if (range && sel) {
    sel.removeAllRanges();
    sel.addRange(range);
  }
};

/** Wrap the selection in an element (returned), or null when nothing is selected. */
function wrapSelection(rte: any, range: Range | null, tag: string): HTMLElement | null {
  if (!range || range.collapsed) return null;
  const el = (rte.doc as Document).createElement(tag);
  el.appendChild(range.extractContents());
  range.insertNode(el);
  const sel: Selection | null = rte.doc.getSelection();
  if (sel) {
    const r = rte.doc.createRange();
    r.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(r);
  }
  return el;
}

/** Neutral palette for projects without brand colors. */
export const TEXT_SWATCHES = ['#1f2328', '#57606a', '#8c959f', '#0969da', '#cf222e', '#1a7f37', '#ffffff', '#000000'];

/** Palette offered in the color and link popovers: the project's brand colors, else neutrals. */
export function textSwatches(editor?: Editor): string[] {
  const brand = (getLibraryContext(editor).brandColors || []).filter((c) => /^#[0-9a-f]{3,8}$/i.test(c));
  if (!brand.length) return TEXT_SWATCHES;
  const seen = new Set<string>();
  return [...brand, '#ffffff', '#000000'].filter((c) => !seen.has(c.toLowerCase()) && seen.add(c.toLowerCase()));
}

/** List item spacing choices (px between items). */
export const LIST_GAPS = [0, 8, 16];

/** Space between a list's items: `margin-bottom` on each `<li>`, none on the last. */
export function setListGap(list: HTMLElement, gap: number) {
  const items = Array.from(list.children).filter((c) => c.tagName === 'LI') as HTMLElement[];
  items.forEach((li, i) => {
    if (gap) li.style.marginBottom = i < items.length - 1 ? `${gap}px` : '0';
    else li.style.removeProperty('margin-bottom');
    if (!li.getAttribute('style')) li.removeAttribute('style');
  });
}

/** Current item spacing of a list (px). */
export const listGapOf = (list: HTMLElement) => {
  const first = Array.from(list.children).find((c) => c.tagName === 'LI') as HTMLElement | undefined;
  return parseFloat(first?.style.marginBottom || '0') || 0;
};

/** Inline formatting tags "Clear formatting" removes (links and lists stay). */
const FORMAT_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'SUP', 'SUB', 'FONT', 'SPAN', 'SMALL', 'BIG', 'MARK']);

/** Strip inline formatting inside `root` (or the selection's part of it). */
export function clearFormatting(root: HTMLElement, range?: Range | null) {
  const touches = (el: Element) => !range || range.collapsed || range.intersectsNode(el);
  const all = Array.from(root.querySelectorAll('*')).reverse() as HTMLElement[];
  all.forEach((el) => {
    if (!touches(el)) return;
    if (FORMAT_TAGS.has(el.tagName)) return el.replaceWith(...Array.from(el.childNodes));
    if (el.tagName === 'A') {
      // Links keep where they go, not their look.
      el.removeAttribute('style');
      return;
    }
    if (el.tagName !== 'LI' && el.tagName !== 'UL' && el.tagName !== 'OL') el.removeAttribute('style');
  });
  root.normalize();
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A small floating panel under the toolbar; closes on Escape / outside click. */
function popover(anchor: HTMLElement | undefined, build: (panel: HTMLElement, close: () => void) => void) {
  document.querySelector('.mahrt-pop')?.remove();
  const panel = document.createElement('div');
  panel.className = 'mahrt-pop';
  const close = () => {
    panel.remove();
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
  };
  const onDown = (e: Event) => !panel.contains(e.target as Node) && !anchor?.contains(e.target as Node) && close();
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close());
  build(panel, close);
  document.body.appendChild(panel);
  const rect = anchor?.getBoundingClientRect();
  const w = panel.offsetWidth;
  panel.style.top = `${(rect?.bottom ?? 48) + 6}px`;
  panel.style.left = `${Math.max(8, Math.min(rect?.left ?? 8, innerWidth - w - 8))}px`;
  setTimeout(() => {
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
  });
  return close;
}

const swatchRow = (editor: Editor | undefined, current: string, pick: (color: string) => void) => {
  const row = document.createElement('div');
  row.className = 'mahrt-swatches';
  textSwatches(editor).forEach((color) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mahrt-swatch';
    b.title = color.toUpperCase();
    b.style.setProperty('--sw', color);
    b.toggleAttribute('aria-pressed', color.toLowerCase() === current.toLowerCase());
    b.addEventListener('click', () => pick(color));
    row.appendChild(b);
  });
  const custom = document.createElement('input');
  custom.type = 'color';
  custom.className = 'mahrt-custom';
  custom.title = 'Other color';
  custom.value = /^#[0-9a-f]{6}$/i.test(current) ? current : '#303940';
  custom.addEventListener('change', () => pick(custom.value));
  row.appendChild(custom);
  return row;
};

const anchorOf = (rte: any, title: string) =>
  (rte.actionbar?.querySelector(`[title="${title}"], [data-mj-tip="${title}"]`) || rte.actionbar) as HTMLElement | undefined;

const icon = (name: UiIconName) => uiIcon(name);

/** Read a link's inline style into the popover's fields. */
function linkState(a: HTMLAnchorElement | null, defaults: LinkStyle) {
  const style = a?.style;
  const bold = !!a && (/bold|[6-9]00/.test(style?.fontWeight || '') || !!a.querySelector('b, strong'));
  const underline = a ? /underline/.test(style?.textDecoration || '') || !!a.querySelector('u') : defaults.underline !== false;
  return {
    href: a?.getAttribute('href') || '',
    color: a ? toHex(style?.color || '') || '' : '',
    bold: a ? bold : !!defaults.bold,
    underline,
    blank: a?.getAttribute('target') === '_blank',
  };
}

/** `rgb(…)` → `#rrggbb`, hex stays. */
function toHex(color: string): string {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color);
  if (m) return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
  return /^#[0-9a-f]{3,8}$/i.test(color) ? color : '';
}

/** Write the popover's fields onto `<a>` as inline styles (email-safe). */
export function applyLink(a: HTMLAnchorElement, o: { href: string; color?: string; bold?: boolean; underline?: boolean; blank?: boolean }) {
  a.setAttribute('href', o.href);
  if (o.blank) a.setAttribute('target', '_blank');
  else a.removeAttribute('target');
  a.style.color = o.color || '';
  a.style.fontWeight = o.bold ? 'bold' : '';
  a.style.textDecoration = o.underline === undefined ? '' : o.underline ? 'underline' : 'none';
  // Inner <b>/<u> would fight the toggles: the link's own style decides.
  a.querySelectorAll('b, strong, u').forEach((el) => el.replaceWith(...Array.from(el.childNodes)));
  if (!a.getAttribute('style')) a.removeAttribute('style');
  a.removeAttribute('data-selectme');
}

function openLinkPopover(editor: Editor, rte: any) {
  const range = saveRange(rte);
  const existing = closestInSelection(rte, 'A') as HTMLAnchorElement | null;
  const defaults = getLinkStyle(editor);
  const st = linkState(existing, defaults);
  popover(anchorOf(rte, 'Link'), (panel, close) => {
    panel.innerHTML = `
      <label class="mahrt-url">${icon('link')}<input type="url" spellcheck="false" placeholder="https://" aria-label="Link URL" value="${esc(st.href)}"></label>
      <div class="mahrt-row">
        <button type="button" class="mahrt-tog" data-k="bold" title="Bold link"><b>B</b></button>
        <button type="button" class="mahrt-tog" data-k="underline" title="Underlined link"><u>U</u></button>
        <label class="mahrt-check" title="Open the link in a new tab"><input type="checkbox" data-k="blank">New tab</label>
      </div>
      <div class="mahrt-foot"><button type="button" class="mahrt-remove" title="Remove link"${existing ? '' : ' disabled'}>${icon('unlink')}</button><button type="button" class="mahrt-apply">Apply</button></div>`;
    const url = panel.querySelector('input[type="url"]') as HTMLInputElement;
    let color = st.color;
    const flags = { bold: st.bold, underline: st.underline };
    const colors = swatchRow(editor, color || defaults.color || '', (c) => {
      color = c;
      colors.querySelectorAll('.mahrt-swatch').forEach((b) => b.toggleAttribute('aria-pressed', (b as HTMLElement).title.toLowerCase() === c.toLowerCase()));
    });
    colors.title = defaults.color ? `Link color (email default ${defaults.color.toUpperCase()})` : 'Link color';
    panel.insertBefore(colors, panel.querySelector('.mahrt-row'));
    panel.querySelectorAll<HTMLButtonElement>('.mahrt-tog').forEach((b) => {
      const k = b.dataset.k as 'bold' | 'underline';
      b.toggleAttribute('aria-pressed', flags[k]);
      b.addEventListener('click', () => {
        flags[k] = !flags[k];
        b.toggleAttribute('aria-pressed', flags[k]);
      });
    });
    const blank = panel.querySelector('input[data-k="blank"]') as HTMLInputElement;
    blank.checked = st.blank;
    const apply = () => {
      const href = url.value.trim();
      if (!href) return;
      restoreRange(rte, range);
      const a = existing || (wrapSelection(rte, range, 'a') as HTMLAnchorElement | null);
      if (!a) return close();
      applyLink(a, { href, color, bold: flags.bold, underline: flags.underline, blank: blank.checked });
      changed(rte);
      close();
    };
    url.addEventListener('keydown', (e) => {
      e.stopPropagation();
      e.key === 'Enter' && apply();
    });
    panel.querySelector('.mahrt-apply')!.addEventListener('click', apply);
    panel.querySelector('.mahrt-remove')!.addEventListener('click', () => {
      if (existing) {
        existing.replaceWith(...Array.from(existing.childNodes));
        changed(rte);
      }
      close();
    });
    setTimeout(() => url.focus());
  });
}

function openColorPopover(editor: Editor, rte: any) {
  const range = saveRange(rte);
  const span = closestInSelection(rte, 'SPAN');
  popover(anchorOf(rte, 'Text color'), (panel, close) => {
    const pick = (color: string) => {
      restoreRange(rte, range);
      const target = span && range && span.textContent === range.toString() ? span : wrapSelection(rte, range, 'span');
      if (target) {
        target.style.color = color;
        target.removeAttribute('data-selectme');
        changed(rte);
      }
      close();
    };
    panel.appendChild(swatchRow(editor, toHex(span?.style.color || ''), pick));
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'mahrt-clear';
    clear.textContent = 'No color';
    clear.disabled = !span?.style.color;
    clear.addEventListener('click', () => {
      if (span) {
        span.style.color = '';
        if (!span.getAttribute('style')) span.replaceWith(...Array.from(span.childNodes));
        changed(rte);
      }
      close();
    });
    panel.appendChild(clear);
  });
}

function openListGapPopover(rte: any) {
  const list = closestInSelection(rte, 'UL') || closestInSelection(rte, 'OL');
  popover(anchorOf(rte, 'List item spacing'), (panel, close) => {
    if (!list) {
      panel.textContent = 'Put the cursor in a list first.';
      return;
    }
    const row = document.createElement('div');
    row.className = 'mahrt-row';
    const cur = listGapOf(list);
    LIST_GAPS.forEach((gap) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mahrt-tog mahrt-gap';
      b.dataset.gap = String(gap);
      b.textContent = `${gap}`;
      b.title = gap ? `${gap}px between items` : 'No space between items';
      b.toggleAttribute('aria-pressed', gap === cur);
      b.addEventListener('click', () => {
        setListGap(list, gap);
        changed(rte);
        close();
      });
      row.appendChild(b);
    });
    panel.appendChild(row);
  });
}

function clearSelectionFormatting(rte: any) {
  const sel: Selection | null = rte.doc?.getSelection?.();
  const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
  try {
    range && !range.collapsed && rte.exec('removeFormat');
  } catch {
    // not supported
  }
  if (rte.el) clearFormatting(rte.el, range && !range.collapsed ? range : null);
  changed(rte);
}

export const RICH_TEXT_CSS = `
.mahrt-pop {
  position: fixed; z-index: 100000; display: flex; flex-direction: column; gap: 8px; width: 240px; padding: 8px;
  background: var(--mj-bg, #fff); color: var(--mj-fg, #222); border-radius: 8px; box-shadow: var(--mj-shadow, 0 6px 24px rgba(0,0,0,.2));
  font: 12px/16px ui-sans-serif, system-ui, sans-serif;
}
.mahrt-url { display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border-radius: 5px; background: var(--mj-input, #f3f3f3); }
.mahrt-url svg { width: 14px; height: 14px; flex: none; opacity: .7; }
.mahrt-url input { flex: 1; min-width: 0; border: 0; background: none; color: inherit; font: inherit; outline: none; }
.mahrt-swatches { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.mahrt-swatch { width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%; background: var(--sw); cursor: pointer; box-shadow: inset 0 0 0 1px rgba(127,127,127,.35); }
.mahrt-swatch[aria-pressed] { box-shadow: 0 0 0 2px var(--mj-bg, #fff), 0 0 0 3.5px var(--mj-accent, #0d99ff); }
.mahrt-custom { width: 22px; height: 22px; padding: 0; border: 0; background: none; cursor: pointer; }
.mahrt-row { display: flex; align-items: center; gap: 4px; }
.mahrt-tog { width: 28px; height: 26px; border: 0; border-radius: 5px; background: var(--mj-bg-3, #eee); color: inherit; cursor: pointer; }
.mahrt-tog[aria-pressed] { background: var(--mj-accent-soft, #dbeeff); color: var(--mj-accent, #0d99ff); }
.mahrt-gap { width: auto; min-width: 36px; padding: 0 8px; font-variant-numeric: tabular-nums; }
.mahrt-check { display: flex; align-items: center; gap: 4px; margin-left: auto; color: var(--mj-fg-2, #555); cursor: pointer; }
.mahrt-foot { display: flex; justify-content: space-between; }
.mahrt-foot button, .mahrt-clear { height: 26px; padding: 0 10px; border: 0; border-radius: 5px; background: var(--mj-bg-3, #eee); color: inherit; font: inherit; cursor: pointer; }
.mahrt-foot svg { width: 14px; height: 14px; }
.mahrt-apply { background: var(--mj-accent, #0d99ff) !important; color: #fff !important; font-weight: 600 !important; }
.mahrt-foot button:disabled, .mahrt-clear:disabled { opacity: .45; cursor: default; }
.mjf-link-style { display: flex; align-items: center; gap: 4px; min-width: 0; }
.mjf-link-style > .mjf-color { flex: 1; min-width: 0; }
.mjf-link-style > .mjf-seg { flex: none; }
`;

/** The extra toolbar actions, in toolbar order. */
export function richTextActions(editor: Editor) {
  return [
    { name: 'mah-ul', icon: icon('list-bullet'), attributes: { title: 'Bulleted list' }, result: (rte: any) => toggleList(rte, 'insertUnorderedList', 'UL'), state: (rte: any) => state(rte, 'insertUnorderedList') },
    { name: 'mah-ol', icon: icon('list-number'), attributes: { title: 'Numbered list' }, result: (rte: any) => toggleList(rte, 'insertOrderedList', 'OL'), state: (rte: any) => state(rte, 'insertOrderedList') },
    { name: 'mah-sup', icon: icon('superscript'), attributes: { title: 'Superscript' }, result: (rte: any) => (rte.exec('superscript'), changed(rte)), state: (rte: any) => state(rte, 'superscript') },
    { name: 'mah-sub', icon: icon('subscript'), attributes: { title: 'Subscript' }, result: (rte: any) => (rte.exec('subscript'), changed(rte)), state: (rte: any) => state(rte, 'subscript') },
    { name: 'mah-list-gap', icon: icon('list-gap'), attributes: { title: 'List item spacing' }, result: (rte: any) => openListGapPopover(rte) },
    { name: 'mah-color', icon: icon('text-color'), attributes: { title: 'Text color' }, result: (rte: any) => openColorPopover(editor, rte) },
    { name: 'mah-clear', icon: icon('clear-format'), attributes: { title: 'Clear formatting' }, result: (rte: any) => clearSelectionFormatting(rte) },
    {
      name: 'link',
      icon: icon('link'),
      attributes: { title: 'Link' },
      result: (rte: any) => openLinkPopover(editor, rte),
      state: (rte: any) => (closestInSelection(rte, 'A') ? 1 : 0),
    },
  ];
}

export default function loadRichText(editor: Editor) {
  const rte = editor.RichTextEditor as any;
  if (!rte?.add) return;
  const register = () => {
    if (rte.get?.('mah-ul')) return;
    // Our link popover replaces the default "empty href" link button.
    rte.remove?.('link');
    rte.remove?.('wrap');
    richTextActions(editor).forEach((action) => rte.add(action.name, action));
  };
  editor.onReady(register);
  editor.on('rte:enable', register);

  if (typeof document !== 'undefined' && !document.getElementById('mahrt-css')) {
    const style = document.createElement('style');
    style.id = 'mahrt-css';
    style.textContent = RICH_TEXT_CSS;
    document.head.appendChild(style);
  }
  const sync = () => setTimeout(() => syncCanvasLinkStyle(editor));
  editor.on('canvas:frame:load load component:update:content', sync);
  editor.on('component:add component:remove', (cmp: Component) => cmp?.get?.('type') === 'mj-style' && sync());
}
