/** The PNG fixer's canvas settings, remembered in this browser. */
import { FixSettings, readSettings } from './geometry';

export const STORE_KEY = 'mah-png-fixer';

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
