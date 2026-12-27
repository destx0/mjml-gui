/**
 * The right-click menu of the whole app: one listener here, and one in every
 * frame of ours (the canvas, previews). In order: writing, code, a feature's
 * own source, the element's (`setContext`), then the page's main commands.
 * Shift + right-click opens the browser's own menu.
 */
import { type MenuAt, type MenuItem, SEP, appMenuMounted, contextOf, pointOf, providedMenu, tidy, titled } from '../core/contextMenu';
import { rememberFocus } from '../core/focusBack';
import { isPaletteOpen } from '../core/palette';
import { menu } from '../workspace/ui/kit';
import { contentItems, editItems, editableAt, fieldName } from './text';

/** Over the page: only what is in them can be acted on. */
const OVER = '[data-palette], .mjws-backdrop:not([data-leaving]), .mjtp-backdrop:not([data-leaving]), [aria-modal="true"]';
/** Not ours to add to: DevTools' own page. */
const FOREIGN = /\/vendor\/chii\//;

export interface ContextMenuParts {
  code?: (at: MenuAt) => MenuItem[] | null;
  /** After Cut, Copy, Paste in a field: what else its value can do. */
  field?: (at: MenuAt) => MenuItem[];
  /** Where nothing smaller has something to offer. */
  page?: (at: MenuAt) => MenuItem[];
}

const isElement = (n: unknown): n is Element => !!n && (n as Node).nodeType === 1;

function whereIs(e: MouseEvent): MenuAt | null {
  const path = e.composedPath().filter(isElement);
  const target = path[0];
  if (!target) return null;
  const frame = (e.view && e.view !== window ? e.view.frameElement : null) as HTMLIFrameElement | null;
  const keyboard = e.button !== 2 && !e.ctrlKey && (e as PointerEvent).pointerType !== 'touch';
  let [x, y] = [e.clientX, e.clientY];
  if (keyboard && !x && !y) {
    const r = target.getBoundingClientRect();
    [x, y] = [r.left + Math.min(12, r.width / 2), Math.min(r.bottom, target.ownerDocument.documentElement.clientHeight - 20)];
  }
  if (frame) {
    const r = frame.getBoundingClientRect();
    const scale = frame.offsetWidth ? r.width / frame.offsetWidth : 1;
    // Drawn with a border or not, the page inside starts after it.
    x = r.left + (x + frame.clientLeft) * scale;
    y = r.top + (y + frame.clientTop) * scale;
  }
  return { target, path, frame, keyboard, x, y };
}

export function itemsAt(at: MenuAt, parts: ContextMenuParts = {}): MenuItem[] {
  const field = editableAt(at);
  // The canvas's own text has more to it than a field: its source answers below.
  if (field && !at.frame) {
    const more = parts.field?.(at) || [];
    // What it belongs to knows its name better.
    const title = more[0]?.title ? more[0] : fieldName(field) ? titled(fieldName(field), 'tText') : null;
    return tidy([title, ...editItems(field), SEP, ...more.filter((i) => !i.title)]);
  }
  if (at.path.some((e) => e.matches(OVER)) || isPaletteOpen()) return tidy(contentItems(at));
  const code = !at.frame && parts.code?.(at);
  if (code) return code;
  const given = providedMenu(at);
  if (given.length) return given;
  if (field) return editItems(field);
  const content = contentItems(at);
  const outer = at.frame ? contextOf({ ...at, path: pathOf(at.frame) }) : [];
  const own = contextOf(at);
  const here = own.length ? own : outer;
  if (here.length) return tidy([...content, SEP, ...here]);
  return tidy([...content, SEP, ...(parts.page?.(at.frame ? { ...at, path: at.path.concat(pathOf(at.frame)) } : at) || [])]);
}

/** From an element outwards, through shadow roots. */
function pathOf(el: Element): Element[] {
  const out: Element[] = [];
  for (let n: Element | null = el; n; n = n.parentElement || ((n.getRootNode() as ShadowRoot).host ?? null)) out.push(n);
  return out;
}

export function mountContextMenu(parts: ContextMenuParts = {}): () => void {
  /** Shift + right-click is left to the browser (spelling, inspect): nothing here hears of it. */
  const onFirst = (e: MouseEvent) => e.shiftKey && e.button === 2 && e.stopImmediatePropagation();

  /** The code editor would take Shift+F10 for a menu of its own: the browser's event follows instead. */
  const onKey = (e: KeyboardEvent) => e.key === 'F10' && e.shiftKey && isElement(e.target) && !!e.target.closest('.monaco-editor') && e.stopImmediatePropagation();

  function onContext(e: MouseEvent) {
    if (e.defaultPrevented) return;
    const at = whereIs(e);
    if (!at) return;
    e.preventDefault();
    const restore = rememberFocus();
    const items = itemsAt(at, parts);
    if (items.length) menu(pointOf(at.x, at.y), items, { restore: restore || undefined });
  }

  /* ---------------- frames ---------------- */
  function listenIn(frame: EventTarget | null) {
    if (!isElement(frame) || frame.tagName !== 'IFRAME' || FOREIGN.test((frame as HTMLIFrameElement).src)) return;
    try {
      // Again and again is fine: the same listener is only added once.
      const win = (frame as HTMLIFrameElement).contentDocument?.defaultView;
      win?.addEventListener('contextmenu', onFirst, true);
      win?.addEventListener('contextmenu', onContext);
    } catch {
      // another origin: the browser's menu stays there
    }
  }
  // A frame written anew loses its listeners: again whenever the pointer comes to it.
  const onFrame = (e: Event) => listenIn(e.composedPath()[0]);
  const onFocus = () => setTimeout(() => listenIn(document.activeElement));

  window.addEventListener('contextmenu', onFirst, true);
  window.addEventListener('contextmenu', onContext);
  window.addEventListener('keydown', onKey, true);
  document.addEventListener('load', onFrame, true);
  document.addEventListener('pointerover', onFrame, true);
  window.addEventListener('blur', onFocus);
  document.querySelectorAll('iframe').forEach(listenIn);
  const gone = appMenuMounted();
  return () => {
    gone();
    window.removeEventListener('contextmenu', onFirst, true);
    window.removeEventListener('contextmenu', onContext);
    window.removeEventListener('keydown', onKey, true);
    document.removeEventListener('load', onFrame, true);
    document.removeEventListener('pointerover', onFrame, true);
    window.removeEventListener('blur', onFocus);
  };
}
