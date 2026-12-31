/** Writing, selected text, links and pictures: the same everywhere, frames and shadow roots included. */
import { type MenuAt, type MenuItem, SEP } from '../core/contextMenu';
import { chordText } from '../palette/keys';
import { toast } from '../workspace/ui/kit';

type Field = HTMLInputElement | HTMLTextAreaElement;
const TYPED = /^(text|search|url|tel|email|password|number|date|time|month|week|datetime-local)$/;

const isField = (el: Element | null | undefined): el is Field => !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TYPED.test((el as HTMLInputElement).type)));

/** What is written in at this place; not the code editor's hidden one. */
export function editableAt(at: MenuAt): HTMLElement | null {
  const field = at.path.find(isField);
  // One in a row that is not being written in: the row's own menu.
  if (field?.hasAttribute('data-row-menu')) return null;
  if (field) return field.closest('.monaco-editor') && field.matches('.inputarea, .ime-text-area') ? null : field;
  const el = at.target as HTMLElement;
  if (!el.isContentEditable || el.closest('.monaco-editor')) return null;
  let host = el;
  while (host.parentElement?.isContentEditable) host = host.parentElement;
  return host;
}

export async function copyText(text: string, said = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    said && toast(said);
  } catch {
    toast('The browser didn’t allow copying', { kind: 'error' });
  }
}

/** Reads the clipboard; the browser asks for permission the first time. */
export async function readClipboard(rich = false): Promise<{ text: string; html: string } | null> {
  const keys = chordText('Mod+V');
  try {
    if (rich && navigator.clipboard.read) {
      const out = { text: '', html: '' };
      for (const item of await navigator.clipboard.read()) {
        if (item.types.includes('text/plain')) out.text ||= await (await item.getType('text/plain')).text();
        if (item.types.includes('text/html')) out.html ||= await (await item.getType('text/html')).text();
      }
      return out;
    }
    return { text: await navigator.clipboard.readText(), html: '' };
  } catch {
    toast(`The browser doesn’t let the page read the clipboard: press ${keys}`, { kind: 'error' });
    return null;
  }
}

/** As if pasted: the page's own paste handling comes first (cleaning, splitting addresses). */
async function pasteInto(el: HTMLElement) {
  const got = await readClipboard(el.isContentEditable);
  if (!got || (!got.text && !got.html)) return;
  const win = el.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  if (!win || !el.isConnected) return;
  const data = new win.DataTransfer();
  data.setData('text/plain', got.text);
  got.html && data.setData('text/html', got.html);
  const inside = el.isContentEditable ? win.getSelection()?.anchorNode : null;
  const to = (inside && el.contains(inside) ? (inside.nodeType === 1 ? inside : inside.parentNode) : el) || el;
  const taken = !to.dispatchEvent(new win.ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  if (!taken) el.ownerDocument.execCommand('insertText', false, got.text);
}

/** What a field calls itself: its label, or what it asks for. */
export function fieldName(el: HTMLElement): string {
  const label = el.getAttribute('aria-label') || (isField(el) && (el.labels?.[0]?.textContent || el.placeholder)) || el.getAttribute('aria-placeholder') || '';
  const name = label.replace(/\s+/g, ' ').replace(/[…:]+$/, '').trim();
  return name.length > 36 ? `${name.slice(0, 35)}…` : name;
}

/** Cut, copy, paste, select all. */
export function editItems(el: HTMLElement): MenuItem[] {
  const doc = el.ownerDocument;
  const field = isField(el) ? el : null;
  const locked = !!field && (field.readOnly || field.disabled);
  const selected = doc.getSelection()?.toString() || '';
  const secret = field?.tagName === 'INPUT' && (field as HTMLInputElement).type === 'password';
  const has = !!selected && !secret;
  const full = field ? !!field.value : !!el.textContent;
  return [
    ...(locked ? [] : [{ label: 'Cut', icon: 'cut' as const, hint: chordText('Mod+X'), disabled: !has, run: () => doc.execCommand('cut') }]),
    { label: 'Copy', icon: 'copy', hint: chordText('Mod+C'), disabled: !has, run: () => (doc.execCommand('copy') ? undefined : copyText(selected, '')) },
    ...(locked ? [] : [{ label: 'Paste', icon: 'paste' as const, hint: chordText('Mod+V'), run: () => pasteInto(el) }]),
    SEP,
    { label: 'Select all', icon: 'target', hint: chordText('Mod+A'), disabled: !full, run: () => (field ? field.select() : void doc.execCommand('selectAll')) },
    ...(field && !locked && full ? [{ label: 'Clear', icon: 'close' as const, run: () => (field.focus(), field.select(), void doc.execCommand('delete')) }] : []),
  ];
}

/** Text selected on the page, when the click is on it. */
export function selectedAt(at: MenuAt): string {
  const sel = at.target.ownerDocument.getSelection();
  const text = sel && !sel.isCollapsed ? sel.toString() : '';
  return text.trim() && sel!.containsNode(at.target, true) ? text : '';
}

const openable = (url: string) => /^(https?|mailto|tel|blob):/i.test(url);

/** Selected text, a link, a picture. */
export function contentItems(at: MenuAt): MenuItem[] {
  const out: MenuItem[] = [];
  const text = selectedAt(at);
  if (text) out.push({ label: 'Copy', icon: 'copy', hint: chordText('Mod+C'), run: () => copyText(text) });
  const link = at.path.find((e) => /^(a|area)$/i.test(e.tagName) && e.hasAttribute('href')) as HTMLAnchorElement | undefined;
  const href = link?.getAttribute('href')?.trim() || '';
  if (link && href && !href.startsWith('#') && !/^javascript:/i.test(href)) {
    const url = String(link.href);
    // A `$link` of a template, a cid: nothing the browser could open.
    if (openable(url) && !/[$#{]/.test(href.slice(0, 2))) out.push({ label: 'Open link in a new tab', icon: 'link', run: () => void window.open(url, '_blank', 'noopener') });
    out.push({ label: 'Copy link', icon: 'copy', run: () => copyText(openable(url) && !link.closest('[data-mah]') && !at.frame ? url : href) });
  }
  const img = at.target.tagName === 'IMG' ? (at.target as HTMLImageElement) : null;
  const src = img?.currentSrc || img?.src || '';
  // The app's own icons and marks are no pictures of anybody's.
  if (/^https?:/i.test(src) && (at.frame || !src.startsWith(`${location.origin}/`))) {
    out.push({ label: 'Open picture in a new tab', icon: 'tImage', run: () => void window.open(src, '_blank', 'noopener') });
    out.push({ label: 'Copy picture address', icon: 'copy', run: () => copyText(src) });
  }
  return out;
}
