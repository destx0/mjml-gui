/**
 * The desk behind the email: grey with a dot pattern. Right-click the
 * empty canvas to pick another pattern; the choice is remembered.
 * The patterns themselves are CSS in theme.ts (`html[data-mj-desk]`).
 */
import type { Editor } from 'grapesjs';
import type { PopoverItem } from '../panels';

type OpenMenu = (at: { x: number; y: number }, items: PopoverItem[]) => unknown;

export const DESK_KEY = 'mjml-canvas-desk';

export const DESKS = [
  { id: 'dots', label: 'Dots' },
  { id: 'fine', label: 'Fine dots' },
  { id: 'large', label: 'Large dots' },
  { id: 'graph', label: 'Graph paper' },
  { id: 'staggered', label: 'Staggered dots' },
] as const;

export type DeskId = (typeof DESKS)[number]['id'];

const isDesk = (id: unknown): id is DeskId => DESKS.some((d) => d.id === id);

export function currentDesk(): DeskId {
  const id = globalThis.document?.documentElement.getAttribute('data-mj-desk');
  return isDesk(id) ? id : 'dots';
}

/** Show a desk pattern (Dots is the default: no attribute). */
export function applyDesk(id: DeskId, persist = false) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  id === 'dots' ? root.removeAttribute('data-mj-desk') : root.setAttribute('data-mj-desk', id);
  if (!persist) return;
  try {
    id === 'dots' ? localStorage.removeItem(DESK_KEY) : localStorage.setItem(DESK_KEY, id);
  } catch {
    // storage unavailable
  }
}

function storedDesk(): DeskId {
  try {
    const id = localStorage.getItem(DESK_KEY);
    return isDesk(id) ? id : 'dots';
  } catch {
    return 'dots';
  }
}

/** Restore the remembered desk and add the right-click menu (opened with `openMenu`) to the canvas. */
export function mountCanvasDesk(editor: Editor, openMenu: OpenMenu) {
  applyDesk(storedDesk());
  const canvasEl = editor.Canvas?.getElement?.() as HTMLElement | undefined;
  if (!canvasEl) return;
  canvasEl.addEventListener('contextmenu', (e: MouseEvent) => {
    // Only the empty desk: not the toolbar, badges or grips over it.
    const target = e.target as HTMLElement;
    if (target.closest('.gjs-toolbar, .gjs-badge, .gjs-rte-toolbar, [class*="grip"], button, input')) return;
    e.preventDefault();
    const now = currentDesk();
    openMenu({ x: e.clientX, y: e.clientY }, [
      { heading: 'Canvas background' },
      ...DESKS.map((d) => ({ label: d.label, checked: d.id === now, run: () => applyDesk(d.id, true) })),
    ]);
  });
}
