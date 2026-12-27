/**
 * /install: how to put mahMail on a Windows PC. Its own small page (not the
 * app bundle), offline like the rest: the same theme, Look, icons and header as the app.
 */
import { DEFAULT_DARK_THEME, applyTheme, readThemeMode } from '../src/ui/theme';
import { applyLook, readLook } from '../src/ui/looks';
import { applyUiPrefs } from '../src/ui/uiPrefs';
import { applyIconPack, readIconPack } from '../src/icons';
import { mountContextMenu } from '../src/contextMenu';
import { mountComponent } from '../src/ui/kit/mount';
import InstallPage from './InstallPage.svelte';

applyTheme(readThemeMode(DEFAULT_DARK_THEME));
applyLook(readLook());
applyIconPack(readIconPack());
applyUiPrefs();
mountComponent(InstallPage, {}, document.getElementById('app')!);
mountContextMenu();
