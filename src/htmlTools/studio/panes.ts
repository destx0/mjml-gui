/** How wide Studio's panes are in a window: the files, the code, the preview, and the inboxes docked beside it. */
import { PANE_WIDTHS, type Prefs } from './types';

/** What of the page decides it. */
export interface PanesOf {
  prefs: Prefs;
  mode: string;
  drawerOn: boolean;
  empty: boolean;
}
export type PaneId = 'left' | 'drawer' | 'clients';

/** The preview's narrowest. */
export const PREVIEW_MIN = 280;
/** The pop-up card with its inset and a gap: the preview keeps clear of it. */
const CARD_ROOM = PANE_WIDTHS.clients + 16;
export const CLIENTS_WIDTH: readonly [min: number, max: number] = [220, 420];

const codeOn = (p: PanesOf) => p.prefs.left && !p.empty;
/** What the panes on the left can be brought down to. */
const leftLeast = (p: PanesOf) => (codeOn(p) ? (p.drawerOn ? Math.max(360, p.prefs.drawerW + 280) : 360) : p.drawerOn ? p.prefs.drawerW : 0);
const clientsMost = (p: PanesOf, room: number) => Math.min(CLIENTS_WIDTH[1], room - leftLeast(p) - PREVIEW_MIN);

/**
 * How wide the docked inboxes are now; null: they float over the preview (as
 * chosen, or for want of room: what was chosen stays, and holds again in a
 * wider window), or aren't there.
 */
export function clientsDock(p: PanesOf, room: number): number | null {
  const { prefs } = p;
  if (prefs.clientsPlace !== 'right' || !prefs.right || p.empty) return null;
  const most = clientsMost(p, room);
  return most < CLIENTS_WIDTH[0] ? null : Math.min(prefs.clientsW, most);
}

/** What the left panes leave free: the preview at its narrowest and the inboxes, over it or beside it. */
export const previewMin = (p: PanesOf, room: number): number => {
  const docked = clientsDock(p, room);
  return PREVIEW_MIN + (docked ?? (p.prefs.right ? CARD_ROOM : 0));
};

/** The panes on the left, as wide as they were left in a window with room for it. */
export const leftWidth = (p: PanesOf, room: number): number => (!codeOn(p) ? p.prefs.drawerW : Math.min(p.mode === 'split' ? p.prefs.splitW : p.prefs.leftW, Math.max(360, room - previewMin(p, room))));

/** How narrow and how wide a pane goes now. */
export function paneRange(p: PanesOf, what: PaneId, room = window.innerWidth): [min: number, max: number] {
  const { prefs, mode, drawerOn } = p;
  if (what === 'clients') return [CLIENTS_WIDTH[0], Math.max(CLIENTS_WIDTH[0], clientsMost(p, room))];
  if (what === 'left') {
    const min = prefs.left && drawerOn ? Math.max(320, prefs.drawerW + 280) : 320;
    return [min, Math.max(360, room - previewMin(p, room), min)];
  }
  const max = prefs.left ? (mode === 'split' ? prefs.splitW : prefs.leftW) - 280 : room - 480;
  return [160, Math.min(520, Math.max(160, max))];
}
