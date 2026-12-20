/**
 * The desk behind the email: a grey with a dot pattern. Right-click the
 * empty canvas to pick another pattern or color; both are remembered.
 * The patterns are CSS in theme.ts (`html[data-mj-desk]`); the colors are
 * below (`html[data-mj-desk-color]`), one shade per theme.
 */
import type { Editor } from 'grapesjs';
import type { PopoverItem } from './popover';

type OpenMenu = (at: { x: number; y: number }, items: PopoverItem[]) => unknown;

export const DESK_KEY = 'mjml-canvas-desk';
export const DESK_COLOR_KEY = 'mjml-canvas-desk-color';

export const DESKS = [
  { id: 'dots', label: 'Dots' },
  { id: 'fine', label: 'Fine dots' },
  { id: 'large', label: 'Large dots' },
  { id: 'graph', label: 'Graph paper' },
  { id: 'staggered', label: 'Staggered dots' },
] as const;

/** Desk colors: [dark theme, light theme]. Grey (first) is theme.ts's default. */
export const DESK_COLORS = [
  { id: 'grey', label: 'Grey', dark: '#3a3f42', light: '#d2d4d4' },
  { id: 'charcoal', label: 'Charcoal', dark: '#2b2f32', light: '#bfc2c3' },
  { id: 'light', label: 'Light grey', dark: '#55595c', light: '#e5e6e6' },
  { id: 'warm', label: 'Warm grey', dark: '#433f3a', light: '#d9d4cc' },
  { id: 'blue', label: 'Blue grey', dark: '#353d45', light: '#cdd4db' },
  { id: 'sage', label: 'Sage', dark: '#38403a', light: '#d2d9cc' },
] as const;

export type DeskId = (typeof DESKS)[number]['id'];
export type DeskColorId = (typeof DESK_COLORS)[number]['id'];

const isDesk = (id: unknown): id is DeskId => DESKS.some((d) => d.id === id);
const isColor = (id: unknown): id is DeskColorId => DESK_COLORS.some((c) => c.id === id);
const root = () => globalThis.document?.documentElement;

const COLOR_CSS = DESK_COLORS.slice(1)
  .map(
    (c) =>
      `html[data-mjml-theme][data-mj-desk-color="${c.id}"] { --mj-desk: ${c.light}; }\n` +
      `html[data-mjml-theme="dark"][data-mj-desk-color="${c.id}"] { --mj-desk: ${c.dark}; }`,
  )
  .join('\n');

function ensureColorStyles() {
  const doc = globalThis.document;
  if (!doc || doc.head.querySelector('style[data-mj-desk-colors]')) return;
  const style = doc.createElement('style');
  style.setAttribute('data-mj-desk-colors', '');
  style.textContent = COLOR_CSS;
  doc.head.appendChild(style);
}

export function currentDesk(): DeskId {
  const id = root()?.getAttribute('data-mj-desk');
  return isDesk(id) ? id : 'dots';
}

export function currentDeskColor(): DeskColorId {
  const id = root()?.getAttribute('data-mj-desk-color');
  return isColor(id) ? id : 'grey';
}

/** Set (or, for the default, clear) a desk attribute; remember it if asked. */
function setAttr(attr: string, key: string, value: string, fallback: string, persist: boolean) {
  const el = root();
  if (!el) return;
  value === fallback ? el.removeAttribute(attr) : el.setAttribute(attr, value);
  if (!persist) return;
  try {
    value === fallback ? localStorage.removeItem(key) : localStorage.setItem(key, value);
  } catch {
    // storage unavailable
  }
}

/** Show a desk pattern (Dots is the default: no attribute). */
export const applyDesk = (id: DeskId, persist = false) => setAttr('data-mj-desk', DESK_KEY, id, 'dots', persist);

/** Show a desk color (Grey is the default: no attribute). */
export function applyDeskColor(id: DeskColorId, persist = false) {
  ensureColorStyles();
  setAttr('data-mj-desk-color', DESK_COLOR_KEY, id, 'grey', persist);
}

function stored<T extends string>(key: string, ok: (v: unknown) => v is T, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return ok(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

/** Restore the remembered desk and add the right-click menu (opened with `openMenu`) to the canvas. */
export function mountCanvasDesk(editor: Editor, openMenu: OpenMenu) {
  applyDesk(stored(DESK_KEY, isDesk, 'dots'));
  applyDeskColor(stored(DESK_COLOR_KEY, isColor, 'grey'));
  const canvasEl = editor.Canvas?.getElement?.() as HTMLElement | undefined;
  if (!canvasEl) return;
  canvasEl.addEventListener('contextmenu', (e: MouseEvent) => {
    // Only the empty desk: not the toolbar, badges or grips over it.
    const target = e.target as HTMLElement;
    if (target.closest('.gjs-toolbar, .gjs-badge, .gjs-rte-toolbar, [class*="grip"], button, input')) return;
    e.preventDefault();
    const pattern = currentDesk();
    const color = currentDeskColor();
    const dark = root()?.getAttribute('data-mjml-theme') === 'dark';
    openMenu({ x: e.clientX, y: e.clientY }, [
      { heading: 'Pattern' },
      ...DESKS.map((d) => ({ label: d.label, checked: d.id === pattern, run: () => applyDesk(d.id, true) })),
      'sep',
      { heading: 'Color' },
      ...DESK_COLORS.map((c) => ({ label: c.label, swatch: dark ? c.dark : c.light, checked: c.id === color, run: () => applyDeskColor(c.id, true) })),
    ]);
  });
}
