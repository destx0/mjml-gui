/**
 * /install: how to put mahMail on a Windows PC. Its own small page (not the
 * app bundle), offline like the rest: the same theme and header as the app.
 */
import { DEFAULT_DARK_THEME, applyTheme, readThemeMode } from '../src/ui/theme';
import { mountContextMenu } from '../src/contextMenu';
import { mountComponent } from '../src/ui/kit/mount';
import InstallPage from './InstallPage.svelte';

applyTheme(readThemeMode(DEFAULT_DARK_THEME));
mountComponent(InstallPage, {}, document.getElementById('app')!);
mountContextMenu();
