/** What works everywhere: pages, themes, every setting, updates. */
import type { Editor } from 'grapesjs';
import { cmdPngFixer, cmdSendPanel, cmdSettings, cmdStudio } from '../../core/contracts';
import { PaletteItem, PaletteStep, openPalette, providePlace } from '../../core/palette';
import { isCompatGuideOpen } from '../../compat/guideState';
import { exportSettings, pickSettingsFile, resetEverything } from '../../settings/snapshot';
import { applyTheme, currentThemeId, currentThemeInfo, listThemes, readThemeMode } from '../../ui/theme';
import { openThemePicker } from '../../ui/themePicker';
import { canUpdateApp, checkForAppUpdate } from '../../workspace/appUpdate';
import type { Route } from '../../workspace/router';
import type { Session } from '../../workspace/session';
import { LIBRARY_ID } from '../../workspace/workspace';
import { bind } from '../catalog';
import { lastSearch } from '../recents';
import { revealSetting, settingCommands, settingPages } from './settings';

export interface AppPlaces {
  editor: Editor;
  session: Session;
  /** Goes to a place of the app, whatever page is open. */
  go: (route: Route) => unknown;
  /** The projects (or welcome) screen shows. */
  isHome: () => boolean;
}

export function themeStep(): PaletteStep {
  const was = readThemeMode('dark');
  return {
    title: 'Theme',
    placeholder: 'Everforest, Nord, light…',
    items: () =>
      listThemes()
        .slice()
        .sort((a, b) => (a.mode === b.mode ? 0 : a.mode === 'dark' ? -1 : 1))
        .map(
          (t): PaletteItem => ({
            id: `theme:${t.id}`,
            title: t.name,
            group: t.mode === 'dark' ? 'Dark' : 'Light',
            keywords: `${t.mode} theme colour color`,
            swatches: [t.swatches[0], t.swatches[3], t.swatches[4]],
            checked: t.id === currentThemeId(),
            preview: () => void applyTheme(t.id, false),
            run: () => void applyTheme(t.id, true),
          }),
        ),
    cancel: () => void applyTheme(was, false),
  };
}

export const isPageOpen = (editor: Editor) => isCompatGuideOpen() || [cmdStudio, cmdPngFixer, cmdSendPanel, cmdSettings].some((c) => editor.Commands.isActive(c));

export function provideApp({ editor, session, go, isHome }: AppPlaces): () => void {
  const reveal = revealSetting(editor);
  const on = (cmd: string) => editor.Commands.isActive(cmd);
  const commands = (): PaletteItem[] => {
    const { project, file, workspace } = session.state;
    const covered = isPageOpen(editor);
    const inEmail = !!project && !isHome();
    const main = bind({
      'palette.files': () => openPalette(''),
      'palette.commands': null,
      'palette.symbols': () => openPalette('@'),
      'palette.line': () => openPalette(':'),
      'palette.classes': () => openPalette('#'),
      'palette.text': () => openPalette('%'),
      'palette.help': () => openPalette('?'),
      'palette.last': !!lastSearch() && { detail: lastSearch(), run: () => openPalette('', lastSearch()) },
      'go.projects': (covered || !isHome()) && (() => go({ view: 'home' })),
      'go.editor': covered && inEmail && { detail: file?.name, run: () => go({ view: 'project', project: project!.id, file: file || undefined }) },
      'go.studio': !on(cmdStudio) && (() => go({ view: 'studio' })),
      'go.send': !on(cmdSendPanel) && inEmail && (() => go({ view: 'send' })),
      'go.png': !on(cmdPngFixer) && (() => go({ view: 'png' })),
      'go.compat': !isCompatGuideOpen() && (() => go({ view: 'guide', slug: '', tab: 'features', query: '' })),
      'go.settings': !on(cmdSettings) && (() => go({ view: 'settings' })),
      'go.shortcuts': () => reveal('shortcuts'),
      'go.library': !!workspace && project?.id !== LIBRARY_ID && (() => go({ view: 'project', project: LIBRARY_ID })),
      'go.install': () => void window.open('/install', '_blank', 'noopener'),
      'app.theme': { value: currentThemeInfo().name, deep: true, step: themeStep },
      'app.themeWindow': () => void openThemePicker(),
      'app.update': canUpdateApp() && (() => checkForAppUpdate()),
      'view.fullscreen': !!document.documentElement.requestFullscreen && {
        checked: !!document.fullscreenElement,
        value: document.fullscreenElement ? 'On' : 'Off',
        run: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()),
      },
      'app.settingsExport': () => exportSettings(),
      'app.settingsImport': () => pickSettingsFile(),
      'app.changed': () => void editor.runCommand(cmdSettings, { changed: true, force: true }),
      'app.settingsReset': { danger: true, run: () => resetEverything() },
      'app.close': on(cmdSettings) && (() => editor.stopCommand(cmdSettings)),
      'app.reload': async () => {
        await session.flush();
        location.reload();
      },
    });
    return main.concat(settingPages(editor, reveal), settingCommands(editor, reveal, on(cmdStudio)));
  };
  /** In Settings, `@` finds a setting and goes to it. */
  const rows = (): PaletteItem[] =>
    settingPages(editor, reveal).concat(settingCommands(editor, reveal, false).map((s): PaletteItem => ({ ...s, value: s.category?.replace(/ settings$/, ''), checked: undefined, keep: false, step: undefined, run: s.actions!()[0].run })));
  const offs = [
    providePlace({ id: 'app', priority: 0, active: () => true, commands }),
    providePlace({ id: 'settings-page', priority: 74, active: () => editor.Commands.isActive(cmdSettings), symbols: rows, symbolsHint: 'Go to a setting: font size, worker, theme…' }),
  ];
  return () => offs.forEach((off) => off());
}

