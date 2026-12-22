/** Every setting of the app, in one list (see types.ts). */
import type { Editor } from 'grapesjs';
import { appPreferences } from '../preferences';
import type { SettingsSectionId } from '../ui';
import { appearance, canvas, general, palette } from './app';
import { code } from './code';
import { compatibility, exporting, sending } from './delivery';
import { onEvent, touchSettings } from './events';
import { emulators, pngFixer, studio } from './studio';
import { Setting, SettingValue } from './types';
import { onEmulators } from '../../clientPreview/emulators';
import { onWorkerHost } from '../../clientPreview/workerHost';
import { onCompatSettings } from '../../compat/settings';
import { onThemeChange } from '../../ui/theme';

export type { Setting, SettingControl, SettingOption, SettingValue } from './types';
export { valueText } from './types';
export { touchSettings };

export const SETTINGS: Setting[] = [general, appearance, palette, canvas, code, studio, emulators, pngFixer, compatibility, sending, exporting].reduce((all, s) => all.concat(s), []);

export const settingById = (id: string) => SETTINGS.filter((s) => s.id === id)[0];
export const settingsOf = (section: SettingsSectionId, group?: string) => SETTINGS.filter((s) => s.section === section && (group === undefined || s.group === group));

export const isChanged = (s: Setting) => String(s.get()) !== String(s.def);
export const changedSettings = () => SETTINGS.filter(isChanged);

export function setSetting(s: Setting, value: SettingValue, editor?: Editor) {
  s.set(value, editor);
  touchSettings();
}

export const resetSetting = (s: Setting, editor?: Editor) => setSetting(s, s.def, editor);

/** Calls `fn` when any setting changes, wherever it is kept. */
export function onSettings(fn: () => void): () => void {
  const offs = [appPreferences.subscribe(fn), onCompatSettings(fn), onThemeChange(fn), onEmulators(fn), onWorkerHost(fn), onEvent(fn)];
  return () => offs.forEach((off) => off());
}
