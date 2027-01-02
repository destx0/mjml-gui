/**
 * What every page of the app has, with or without an email open: its look,
 * tooltips and keys, and the pages themselves, each a command.
 */
import type { Editor } from 'grapesjs';
import loadCompat from '../compat';
import finalTouch from '../finalTouch/page';
import forensics from '../forensics/page';
import studio from '../htmlTools/page';
import { applyIconPack, readIconPack } from '../icons';
import pngFixer from '../pngFixer/page';
import releases from '../releases/page';
import review from '../review';
import reviewPage from '../reviewPage/page';
import settings from '../settings/command';
import { applyLook, readLook } from '../ui/looks';
import mountPopupKeys from '../ui/popupKeys';
import { applyTheme, readThemeMode, watchSystemTheme } from '../ui/theme';
import mountTooltips from '../ui/tooltip';
import { applyUiPrefs } from '../ui/uiPrefs';

/** Figma-like light/dark theme (tokens on <html>, see ui/theme.ts). */
export function applyAppearance(theme: string = 'dark'): void {
  if (typeof window === 'undefined') return;
  applyTheme(readThemeMode(theme));
  applyLook(readLook());
  applyIconPack(readIconPack());
  watchSystemTheme();
  applyUiPrefs();
}

const loaded = new WeakSet<Editor>();

/** Once for each editor: the app has them before GrapesJS comes. */
export default function loadPages(editor: Editor): void {
  if (loaded.has(editor)) return;
  loaded.add(editor);
  [loadCompat, studio, pngFixer, forensics, finalTouch, review, reviewPage, settings, releases].forEach((load) => load(editor));
  typeof document !== 'undefined' && mountTooltips();
  mountPopupKeys();
}
