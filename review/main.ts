/**
 * /review and /review/<id>: a person and an agent going through emails
 * together (tools/reviews/). Its own page, as /install is: the same theme,
 * Look, icons and header as the app, without the app.
 */
import { DEFAULT_DARK_THEME, applyTheme, readThemeMode } from '../src/ui/theme';
import { applyLook, readLook } from '../src/ui/looks';
import { applyUiPrefs } from '../src/ui/uiPrefs';
import { applyIconPack, readIconPack } from '../src/icons';
import { mountContextMenu } from '../src/contextMenu';
import mountTooltips from '../src/ui/tooltip';
import { mountComponent } from '../src/ui/kit/mount';
import App from './App.svelte';

applyTheme(readThemeMode(DEFAULT_DARK_THEME));
applyLook(readLook());
applyIconPack(readIconPack());
applyUiPrefs();
mountComponent(App, {}, document.getElementById('app')!);
mountContextMenu();
mountTooltips();
