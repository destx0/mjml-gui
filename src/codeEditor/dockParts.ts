/** The code view's width as kept in this browser, and the pieces its bars are built from. */

export const DOCK_WIDTH_DEFAULT = 480;
export const DOCK_WIDTH_MIN = 280;
const DOCK_WIDTH_KEY = 'mjml-code-dock-width';

/** Test seam: persisted dock width. */
export function readStoredWidth(): number | null {
  try {
    const raw = globalThis.localStorage?.getItem(DOCK_WIDTH_KEY);
    const parsed = raw ? parseInt(raw, 10) : NaN;
    return Number.isFinite(parsed) && parsed >= DOCK_WIDTH_MIN ? parsed : null;
  } catch {
    return null;
  }
}

export function storeWidth(width: number | null) {
  try {
    if (width === null) globalThis.localStorage?.removeItem(DOCK_WIDTH_KEY);
    else globalThis.localStorage?.setItem(DOCK_WIDTH_KEY, String(Math.round(width)));
  } catch {
    // storage unavailable (private mode, SSR) — width stays in memory
  }
}

// Material Design icon paths (same family as the top-bar icons).
export const ICONS = {
  files: 'M3,4H9L11,6H21A1,1 0 0,1 22,7V19A1,1 0 0,1 21,20H3A1,1 0 0,1 2,19V5A1,1 0 0,1 3,4M4,8V18H20V8H4Z',
  refresh:
    'M17.65,6.35C16.2,4.9 14.21,4 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20C15.73,20 18.84,17.45 19.73,14H17.65C16.83,16.33 14.61,18 12,18A6,6 0 0,1 6,12A6,6 0 0,1 12,6C13.66,6 15.14,6.69 16.22,7.78L13,11H20V4L17.65,6.35Z',
  format: 'M3,3H21V5H3V3M7,7H17V9H7V7M3,11H21V13H3V11M7,15H17V17H7V15M3,19H21V21H3V19Z',
  colors:
    'M17.5,12A1.5,1.5 0 0,1 16,10.5A1.5,1.5 0 0,1 17.5,9A1.5,1.5 0 0,1 19,10.5A1.5,1.5 0 0,1 17.5,12M14.5,8A1.5,1.5 0 0,1 13,6.5A1.5,1.5 0 0,1 14.5,5A1.5,1.5 0 0,1 16,6.5A1.5,1.5 0 0,1 14.5,8M9.5,8A1.5,1.5 0 0,1 8,6.5A1.5,1.5 0 0,1 9.5,5A1.5,1.5 0 0,1 11,6.5A1.5,1.5 0 0,1 9.5,8M6.5,12A1.5,1.5 0 0,1 5,10.5A1.5,1.5 0 0,1 6.5,9A1.5,1.5 0 0,1 8,10.5A1.5,1.5 0 0,1 6.5,12M12,3A9,9 0 0,0 3,12A9,9 0 0,0 12,21A1.5,1.5 0 0,0 13.5,19.5C13.5,19.11 13.35,18.76 13.11,18.5C12.88,18.23 12.73,17.88 12.73,17.5A1.5,1.5 0 0,1 14.23,16H16A5,5 0 0,0 21,11C21,6.58 16.97,3 12,3Z',
  copy: 'M19,21H8V7H19M19,5H8A2,2 0 0,0 6,7V21A2,2 0 0,0 8,23H19A2,2 0 0,0 21,21V7A2,2 0 0,0 19,5M16,1H4A2,2 0 0,0 2,3V17H4V3H16V1Z',
  fullscreen: 'M7,14H5V19H10V17H7V14M5,10H7V7H10V5H5V10M17,17H14V19H19V14H17V17M14,5V7H17V10H19V5H14Z',
  'fullscreen-exit': 'M14,14H19V16H16V19H14V14M5,14H10V19H8V16H5V14M8,5H10V10H5V8H8V5M19,8V10H14V5H16V8H19Z',
  close:
    'M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z',
};

export function iconButton(icon: keyof typeof ICONS, title: string) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `mjml-dock-icon mjml-dock-${icon}`;
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[icon]}"/></svg>`;
  return btn;
}

export function tabButton(label: string) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mjml-dock-tab';
  btn.textContent = label;
  return btn;
}

export function div(className: string) {
  const el = document.createElement('div');
  el.className = className;
  return el;
}
