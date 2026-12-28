/**
 * Rich text for emails: extra text-toolbar actions (bulleted / numbered
 * lists, superscript, subscript, text color, highlight, alignment) and a link popover that writes
 * email-safe inline styles on `<a>` (URL, color, bold, underline, new tab),
 * and clean pastes (pasteClean.ts: bold, italic, links and breaks kept,
 * typography fixed, Word / Docs styling gone).
 * Inline styles print inline on export, so what's set here is what every
 * inbox shows.
 */
import type { Editor } from 'grapesjs';
import { uiIcon, UiIconName } from './icons';
import { isUnsafeLink } from './core/safeUrl';
import { webAddress } from './core/webAddress';
import { recentColors, rememberColor } from './inspector/recentColors';
import { readAttr, setAttrs } from './mah/editor/attrs';
import { isMahActive } from './mah/editor/state';
import { mahTokens } from './mah/editor/tokens';
import { lazy } from './core/lazy';
import { spaced } from './ui/spacing/scale';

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

/** Neutral palette for emails without color tokens. */
export const TEXT_SWATCHES = ['#1f2328', '#57606a', '#8c959f', '#0969da', '#cf222e', '#1a7f37', '#ffffff', '#000000'];

/** Palette offered in the color and link popovers: the email's color tokens, else neutrals. */
export function textSwatches(editor?: Editor): string[] {
  const brand = (editor && isMahActive(editor) ? mahTokens(editor).colors.map((t) => t.value) : []).filter((c) => /^#[0-9a-f]{3,8}$/i.test(c));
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

/** Under its button; above it when there is no room below. Always all of it in the window. */
export function popoverPlace(anchor: { left: number; top: number; bottom: number }, size: { width: number; height: number }, win: { width: number; height: number }): { left: number; top: number } {
  const below = anchor.bottom + 6;
  const last = win.height - size.height - 8;
  const top = below <= last ? below : anchor.top - size.height - 6;
  return { left: Math.max(8, Math.min(anchor.left, win.width - size.width - 8)), top: Math.max(8, Math.min(top, last)) };
}

/** A small floating panel at the toolbar; closes on Escape (back to the text, as it was selected) / outside click. */
function popover(rte: any, anchor: HTMLElement | undefined, build: (panel: HTMLElement, close: () => void) => void) {
  document.querySelector('.mahrt-pop')?.remove();
  const range = saveRange(rte);
  const panel = document.createElement('div');
  panel.className = 'mahrt-pop';
  // The caret stays in the canvas: Escape and presses there count too.
  const frame = document.querySelector<HTMLIFrameElement>('iframe.gjs-frame')?.contentDocument;
  const docs = [document, ...(frame ? [frame] : [])];
  const close = () => {
    panel.remove();
    docs.forEach((d) => {
      d.removeEventListener('pointerdown', onDown, true);
      d.removeEventListener('keydown', onKey, true);
    });
  };
  const onDown = (e: Event) => !panel.contains(e.target as Node) && !anchor?.contains(e.target as Node) && close();
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), e.stopPropagation(), close(), restoreRange(rte, range));
  // A press outside the canvas ends text editing: not in here.
  panel.addEventListener('mousedown', (e) => e.stopPropagation());
  build(panel, close);
  document.body.appendChild(panel);
  const at = popoverPlace(anchor?.getBoundingClientRect() ?? { left: 8, top: 48, bottom: 48 }, { width: panel.offsetWidth, height: panel.offsetHeight }, { width: innerWidth, height: innerHeight });
  panel.style.top = `${at.top}px`;
  panel.style.left = `${at.left}px`;
  setTimeout(() => {
    if (!panel.isConnected) return;
    docs.forEach((d) => {
      d.addEventListener('pointerdown', onDown, true);
      d.addEventListener('keydown', onKey, true);
    });
  });
  return close;
}

const swatchRow = (editor: Editor | undefined, current: string, use: (color: string) => void, colors?: string[]) => {
  const pick = (color: string) => {
    rememberColor(color);
    use(color);
  };
  const row = document.createElement('div');
  row.className = 'mahrt-swatches';
  const brand = colors || textSwatches(editor);
  const known = new Set(brand.map((c) => c.toLowerCase()));
  // The email's colors, then the last ones picked.
  [...brand, ...recentColors().filter((c) => /^#[0-9a-f]{6}$/.test(c) && !known.has(c)).slice(0, 6)].forEach((color) => {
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

/** Read a link's inline style into the popover's fields (a new link: underlined). */
function linkState(a: HTMLAnchorElement | null, color = '') {
  const style = a?.style;
  const bold = !!a && (/bold|[6-9]00/.test(style?.fontWeight || '') || !!a.querySelector('b, strong'));
  const underline = a ? /underline/.test(style?.textDecoration || '') || !!a.querySelector('u') : true;
  return {
    href: a?.getAttribute('href') || '',
    color: a ? toHex(style?.color || '') || '' : color,
    bold,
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
  // Text with a colour of its own (white, on a dark band): the stylesheet's link colour isn't made for there.
  const st = linkState(existing, toHex((rte.el as HTMLElement | undefined)?.style.color || ''));
  popover(rte, anchorOf(rte, 'Link'), (panel, close) => {
    panel.innerHTML = `
      <label class="mahrt-url">${icon('link')}<input type="url" spellcheck="false" placeholder="https://" aria-label="Link URL" value="${esc(st.href)}"></label>
      <p class="mahrt-error" role="alert" hidden></p>
      <div class="mahrt-row">
        <button type="button" class="mahrt-tog" data-k="bold" title="Bold link"><b>B</b></button>
        <button type="button" class="mahrt-tog" data-k="underline" title="Underlined link"><u>U</u></button>
        <label class="mahrt-check" title="Open the link in a new tab"><input type="checkbox" data-k="blank">New tab</label>
      </div>
      <div class="mahrt-foot"><button type="button" class="mahrt-remove" title="Remove link"${existing ? '' : ' disabled'}>${icon('unlink')}</button><button type="button" class="mahrt-apply">Apply</button></div>`;
    const url = panel.querySelector('input[type="url"]') as HTMLInputElement;
    const error = panel.querySelector('.mahrt-error') as HTMLElement;
    const refuse = (why: string) => {
      error.textContent = why;
      error.hidden = !why;
      url.toggleAttribute('aria-invalid', !!why);
    };
    url.addEventListener('input', () => refuse(''));
    let color = st.color;
    const flags = { bold: st.bold, underline: st.underline };
    const colors = swatchRow(editor, color || '', (c) => {
      color = c;
      colors.querySelectorAll('.mahrt-swatch').forEach((b) => b.toggleAttribute('aria-pressed', (b as HTMLElement).title.toLowerCase() === c.toLowerCase()));
    });
    colors.title = 'Link color';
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
      const href = webAddress(url.value);
      if (!href) return;
      if (isUnsafeLink(href)) {
        refuse('Inboxes block this kind of link. Use a web address, an email or a phone number.');
        return url.focus();
      }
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

/** Marker colors dark text stays readable on. */
export const HIGHLIGHTS = ['#fff3a3', '#d3f2c2', '#cfe8ff', '#ffd9e6', '#ffe0b8', '#e6dcff'];

/** Color (or highlight: `background-color`) of the selected text, as an inline style on a `<span>`. */
function openColorPopover(editor: Editor, rte: any, prop: 'color' | 'backgroundColor' = 'color') {
  const range = saveRange(rte);
  const span = closestInSelection(rte, 'SPAN');
  const highlight = prop === 'backgroundColor';
  popover(rte, anchorOf(rte, highlight ? 'Highlight' : 'Text color'), (panel, close) => {
    const pick = (color: string) => {
      restoreRange(rte, range);
      const target = span && range && span.textContent === range.toString() ? span : wrapSelection(rte, range, 'span');
      if (target) {
        target.style[prop] = color;
        target.removeAttribute('data-selectme');
        changed(rte);
      }
      close();
    };
    panel.appendChild(swatchRow(editor, toHex(span?.style[prop] || ''), pick, highlight ? HIGHLIGHTS : undefined));
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'mahrt-clear';
    clear.textContent = highlight ? 'No highlight' : 'No color';
    clear.disabled = !span?.style[prop];
    clear.addEventListener('click', () => {
      if (span) {
        span.style[prop] = '';
        if (!span.getAttribute('style')) span.replaceWith(...Array.from(span.childNodes));
        changed(rte);
      }
      close();
    });
    panel.appendChild(clear);
  });
}

type Align = 'left' | 'center' | 'right';
const ALIGN_TAGS = new Set(['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TD', 'BLOCKQUOTE']);

/** The paragraphs, list items… inside the edited text that the selection touches; none = the text is one paragraph. */
function selectedBlocks(rte: any): HTMLElement[] {
  const range = saveRange(rte);
  if (!range || !rte.el) return [];
  const all = (Array.from(rte.el.querySelectorAll('*')) as HTMLElement[]).filter((el) => ALIGN_TAGS.has(el.tagName) && range.intersectsNode(el));
  return all.filter((el) => !all.some((other) => other !== el && el.contains(other)));
}

const alignOf = (editor: Editor, rte: any): string => {
  const block = selectedBlocks(rte)[0];
  if (block) return block.style.textAlign;
  const cmp = editor.getEditing?.() || editor.getSelected();
  return cmp ? String(readAttr(cmp, 'style:text-align') || '') : '';
};

/** Align the selected paragraphs (the same button again: back to how the text was). */
export function alignSelection(editor: Editor, rte: any, align: Align) {
  const next = alignOf(editor, rte) === align ? '' : align;
  const blocks = selectedBlocks(rte);
  blocks.forEach((el) => {
    el.style.textAlign = next;
    if (!el.getAttribute('style')) el.removeAttribute('style');
  });
  const cmp = editor.getEditing?.() || editor.getSelected();
  if (!blocks.length && cmp) setAttrs(cmp, { 'style:text-align': next });
  changed(rte);
}

function openListGapPopover(rte: any) {
  const list = closestInSelection(rte, 'UL') || closestInSelection(rte, 'OL');
  popover(rte, anchorOf(rte, 'List item spacing'), (panel, close) => {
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
  font: 12px/16px var(--mj-font-ui);
}
.mahrt-url { display: flex; align-items: center; gap: 6px; height: var(--ds-ctl); padding: 0 8px; }
.mahrt-url svg { width: 14px; height: 14px; flex: none; color: var(--mj-fg-3); }
.mahrt-url input { flex: 1; min-width: 0; color: inherit; font: inherit; }
.mahrt-error { margin: 0; color: var(--mj-danger); }
.mahrt-error[hidden] { display: none; }
.mahrt-swatches { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.mahrt-swatch { width: 20px; height: 20px; padding: 0; border: 0; border-radius: var(--ds-round); background: var(--sw); cursor: pointer; box-shadow: inset 0 0 0 1px var(--mj-line-2); }
.mahrt-swatch[aria-pressed] { box-shadow: 0 0 0 2px var(--mj-bg), 0 0 0 3.5px var(--mj-accent); }
.mahrt-custom { width: 22px; height: 22px; padding: 0; border: 0; background: none; cursor: pointer; }
.mahrt-row { display: flex; align-items: center; gap: 4px; }
.mahrt-tog { width: 28px; height: var(--ds-ctl-sm); padding: 0; cursor: pointer; }
.mahrt-tog[aria-pressed] { background: var(--ds-sheen), var(--ds-seg-on); color: var(--ds-seg-on-ink); box-shadow: var(--ds-seg-on-shadow); }
.mahrt-gap { width: auto; min-width: 36px; padding: 0 8px; font-variant-numeric: tabular-nums; }
.mahrt-check { display: flex; align-items: center; gap: 4px; margin-left: auto; color: var(--mj-fg-2, #555); cursor: pointer; }
.mahrt-foot { display: flex; justify-content: space-between; }
.mahrt-foot button, .mahrt-clear { height: var(--ds-ctl-sm); padding: 0 10px; font: inherit; cursor: pointer; }
.mahrt-foot svg { width: 14px; height: 14px; }
.mahrt-foot .mahrt-apply { font-weight: 600; }
.mahrt-foot button:disabled, .mahrt-clear:disabled { opacity: .45; cursor: default; }
.mjf-link-style { display: flex; align-items: center; gap: 4px; min-width: 0; }
.mjf-link-style > .mjf-color { flex: 1; min-width: 0; }
.mjf-link-style > .mjf-seg { flex: none; }
`;

/** The extra toolbar actions, in toolbar order. */
export function richTextActions(editor: Editor) {
  return [
    { name: 'mah-color', icon: icon('text-color'), attributes: { title: 'Text color' }, result: (rte: any) => openColorPopover(editor, rte) },
    { name: 'mah-highlight', icon: icon('highlight'), attributes: { title: 'Highlight' }, result: (rte: any) => openColorPopover(editor, rte, 'backgroundColor'), state: (rte: any) => (closestInSelection(rte, 'SPAN')?.style.backgroundColor ? 1 : 0) },
    {
      name: 'link',
      icon: icon('link'),
      attributes: { title: 'Link' },
      result: (rte: any) => openLinkPopover(editor, rte),
      state: (rte: any) => (closestInSelection(rte, 'A') ? 1 : 0),
    },
    { name: 'mah-sup', icon: icon('superscript'), attributes: { title: 'Superscript' }, result: (rte: any) => (rte.exec('superscript'), changed(rte)), state: (rte: any) => state(rte, 'superscript') },
    { name: 'mah-sub', icon: icon('subscript'), attributes: { title: 'Subscript' }, result: (rte: any) => (rte.exec('subscript'), changed(rte)), state: (rte: any) => state(rte, 'subscript') },
    ...(['left', 'center', 'right'] as const).map((align) => ({
      name: `mah-align-${align}`,
      icon: icon(({ left: 'textLeft', center: 'textCenter', right: 'textRight' } as const)[align]),
      attributes: { title: `Align ${align}` },
      result: (rte: any) => alignSelection(editor, rte, align),
      state: (rte: any) => (alignOf(editor, rte) === align ? 1 : 0),
    })),
    { name: 'mah-ul', icon: icon('list-bullet'), attributes: { title: 'Bulleted list' }, result: (rte: any) => toggleList(rte, 'insertUnorderedList', 'UL'), state: (rte: any) => state(rte, 'insertUnorderedList') },
    { name: 'mah-ol', icon: icon('list-number'), attributes: { title: 'Numbered list' }, result: (rte: any) => toggleList(rte, 'insertOrderedList', 'OL'), state: (rte: any) => state(rte, 'insertOrderedList') },
    { name: 'mah-list-gap', icon: icon('list-gap'), attributes: { title: 'List item spacing' }, result: (rte: any) => openListGapPopover(rte) },
    { name: 'mah-clear', icon: icon('clear-format'), attributes: { title: 'Clear formatting' }, result: (rte: any) => clearSelectionFormatting(rte) },
  ];
}

const pasteDocs = new WeakSet<Document>();

/** pasteClean.ts: loaded when a text is first edited, so it is there by the time something is pasted. */
let paste: typeof import('./pasteClean') | null = null;
const loadPaste = lazy(() => import('./pasteClean').then((mod) => (paste = mod)));

/**
 * Pastes into a text being edited on the canvas go in cleaned. Capture
 * phase on the frame's document: runs before (and replaces) the core
 * editor's plain-text paste.
 */
export function listenForPaste(editor: Editor, doc: Document | null | undefined = editor.Canvas.getDocument?.()) {
  if (!doc || pasteDocs.has(doc)) return;
  pasteDocs.add(doc);
  loadPaste().catch(() => undefined);
  doc.addEventListener(
    'paste',
    (ev: ClipboardEvent) => {
      const target = ev.target as Node | null;
      const el = (target && (target.nodeType === 1 ? (target as HTMLElement) : target.parentElement)) || null;
      const editable = el && (el.isContentEditable || !!el.closest('[contenteditable]:not([contenteditable="false"])'));
      if (!editable || !ev.clipboardData) return;
      const input = { html: ev.clipboardData.getData('text/html'), text: ev.clipboardData.getData('text/plain') };
      ev.preventDefault();
      ev.stopImmediatePropagation();
      const insert = ({ cleanPaste }: typeof import('./pasteClean')) => {
        const html = cleanPaste(input);
        if (html) doc.execCommand('insertHTML', false, html);
      };
      if (paste) insert(paste);
      else loadPaste().then(insert, () => doc.execCommand('insertText', false, input.text));
    },
    true,
  );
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
  editor.on('rte:enable', () => listenForPaste(editor));

  if (typeof document !== 'undefined' && !document.getElementById('mahrt-css')) {
    const style = document.createElement('style');
    style.id = 'mahrt-css';
    style.textContent = spaced(RICH_TEXT_CSS);
    document.head.appendChild(style);
  }
}
