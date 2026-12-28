/** The PNG fixer's canvas settings and resizable rail widths, remembered in this browser. */
import { FixSettings, readSettings } from './geometry';

export const STORE_KEY = 'mah-png-fixer';
export const RAILS_STORE_KEY = 'mah-png-fixer-rails';

export interface PngRails {
  left: number;
  right: number;
}

export const PNG_RAILS_DEFAULT: Readonly<PngRails> = { left: 240, right: 288 };
export const PNG_RAIL_MIN: Readonly<PngRails> = { left: 180, right: 240 };
export const PNG_RAIL_MAX = 480;
/** Minimum width reserved for the middle Konva stage. */
export const PNG_STAGE_MIN = 240;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(lo, hi), Math.max(lo, n));

const validWidth = (v: unknown, side: keyof PngRails): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(clamp(v, PNG_RAIL_MIN[side], PNG_RAIL_MAX)) : PNG_RAILS_DEFAULT[side];

export function loadPngSettings(): FixSettings {
  try {
    return readSettings(JSON.parse(localStorage.getItem(STORE_KEY) || 'null'));
  } catch {
    return readSettings(null);
  }
}

export function savePngSettings(s: FixSettings) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(readSettings(s)));
  } catch {
    /* private mode: settings just aren't remembered */
  }
}

export function loadPngRails(): PngRails {
  try {
    const raw = JSON.parse(localStorage.getItem(RAILS_STORE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return { left: validWidth(raw.left, 'left'), right: validWidth(raw.right, 'right') };
    }
  } catch {
    /* private mode or bad JSON */
  }
  return { ...PNG_RAILS_DEFAULT };
}

export function savePngRails(rails: PngRails) {
  try {
    localStorage.setItem(
      RAILS_STORE_KEY,
      JSON.stringify({ left: validWidth(rails.left, 'left'), right: validWidth(rails.right, 'right') }),
    );
  } catch {
    /* private mode: widths just aren't remembered */
  }
}

/** Clamp both rails so they stay within bounds and leave >= PNG_STAGE_MIN for the middle stage. */
export function clampPngRails(rails: PngRails, viewportWidth: number): PngRails {
  let left = validWidth(rails.left, 'left');
  let right = validWidth(rails.right, 'right');
  const room = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth - PNG_STAGE_MIN : Infinity;
  const over = left + right - room;
  if (over > 0) {
    const spareL = left - PNG_RAIL_MIN.left;
    const spareR = right - PNG_RAIL_MIN.right;
    const spare = spareL + spareR;
    if (spare > 0) {
      const ratio = Math.min(1, over / spare);
      left = Math.max(PNG_RAIL_MIN.left, Math.round(left - spareL * ratio));
      right = Math.max(PNG_RAIL_MIN.right, Math.round(right - spareR * ratio));
    }
  }
  return { left, right };
}

/** Allowed [min, max] width for dragging one side rail given the opposite rail's current width. */
export function pngRailRange(side: keyof PngRails, otherWidth: number, viewportWidth: number): [min: number, max: number] {
  const min = PNG_RAIL_MIN[side];
  const byRoom = Number.isFinite(viewportWidth) && viewportWidth > 0 ? Math.floor(viewportWidth - otherWidth - PNG_STAGE_MIN) : PNG_RAIL_MAX;
  return [min, Math.max(min, Math.min(PNG_RAIL_MAX, byRoom))];
}
