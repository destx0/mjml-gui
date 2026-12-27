/**
 * localStorage was written from outside the parts that keep it (a settings
 * file, a reset, Clear): each reads it again and shows it, so nothing on the
 * page keeps the old value or later writes it back.
 */
import { reloadEmulators } from '../clientPreview/emulators';
import { reloadWorkerOptions } from '../clientPreview/workerHost';
import { reloadPrefStores } from '../core/storage';
import { cidMode, setCidMode } from '../exportImages';
import { applyIconPack, readIconPack } from '../icons';
import { reloadLayoutsStore } from '../layouts/store';
import { mountCanvasDesk } from '../ui/canvasDesk';
import { applyLook, readLook } from '../ui/looks';
import { applyTheme, readThemeMode } from '../ui/theme';
import { applyUiPrefs } from '../ui/uiPrefs';
import { reloadFontMode } from '../webFonts';
import { reloadViewsPrefs } from '../workspace/views/prefs';
import { reloadViewsStores } from '../workspace/views/store';
import { touchSettings } from './schema/events';

/** exportImages keeps what it read, and only lets go of it by being given another. */
function reloadCidMode() {
  const KEY = 'mahmail-export-images';
  try {
    const kept = localStorage.getItem(KEY);
    if (cidMode() === (kept ?? 'clean')) return;
    setCidMode((kept ?? 'clean') as ReturnType<typeof cidMode>);
    if (kept === null) localStorage.removeItem(KEY);
  } catch {
    // storage unavailable
  }
}

export function reloadSettings(): void {
  // The preferences first: the theme and the interface follow them.
  reloadPrefStores();
  applyTheme(readThemeMode('dark'));
  applyLook(readLook());
  applyIconPack(readIconPack());
  applyUiPrefs();
  mountCanvasDesk();
  reloadLayoutsStore();
  reloadViewsPrefs();
  reloadViewsStores();
  reloadEmulators();
  reloadWorkerOptions();
  reloadFontMode();
  reloadCidMode();
  touchSettings();
}
