/** What works everywhere: pages, themes, every setting, updates. */
import type { Editor } from 'grapesjs';
import { openCount } from '../../review/inbox';
import { cmdFinalTouch, cmdForensics, cmdPngFixer, cmdReleases, cmdReviewPage, cmdReviews, cmdSendPanel, cmdSettings, cmdStudio } from '../../core/contracts';
import { daemon } from '../../core/daemon';
import { PaletteItem, PaletteStep, openPalette, providePlace } from '../../core/palette';
import { isCompatGuideOpen } from '../../compat/guideState';
import { exportSettings, pickSettingsFile, resetEverything } from '../../settings/snapshot';
import { ICON_PACKS, applyIconPack, currentIconPack, getIconPackInfo, readIconPack } from '../../icons';
import { getDockHost } from '../../ui/dock/host';
import { DOCK_SIDES, type DockSide, RAIL_SIDES, type RailSide } from '../../ui/dock/model';
import { DOCK_PRESETS } from '../../ui/dock/presets';
import { LOOKS, applyLook, currentLook, currentLookInfo, readLook } from '../../ui/looks';
import { applyTheme, currentThemeId, currentThemeInfo, listThemes, readThemeMode } from '../../ui/theme';
import { openThemePicker } from '../../ui/themePicker';
import { getActiveViewController } from '../../ui/views/bridge';
import { openPageSwitcher, openWorkspaceSwitcher } from '../../ui/views/SwitcherPanel';
import { canUpdateApp, checkForAppUpdate } from '../../workspace/appUpdate';
import type { Route } from '../../workspace/router';
import type { Session } from '../../workspace/session';
import { LIBRARY_ID } from '../../workspace/workspace';
import { bind, flip } from '../catalog';
import { spaceHeld } from '../keys';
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

export function lookStep(): PaletteStep {
  const was = readLook();
  return {
    title: 'Look',
    placeholder: 'Classic, Studio Glass, Tactile, Swiss, Terminal…',
    items: () =>
      LOOKS.map(
        (l): PaletteItem => ({
          id: `look:${l.id}`,
          title: l.name,
          detail: l.tagline,
          icon: 'look',
          keywords: l.keywords,
          checked: l.id === currentLook(),
          preview: () => void applyLook(l.id, false),
          run: () => void applyLook(l.id, true),
        }),
      ),
    cancel: () => void applyLook(was, false),
  };
}

export function iconPackStep(): PaletteStep {
  const was = readIconPack();
  return {
    title: 'Icon pack',
    placeholder: 'Duotone, Line, Solid, Sharp, Colorful…',
    items: () =>
      ICON_PACKS.map(
        (p): PaletteItem => ({
          id: `iconPack:${p.id}`,
          title: p.name,
          detail: p.tagline,
          icon: 'shapes',
          keywords: p.keywords,
          checked: p.id === currentIconPack(),
          preview: () => void applyIconPack(p.id, false),
          run: () => void applyIconPack(p.id, true),
        }),
      ),
    cancel: () => void applyIconPack(was, false),
  };
}

const reviewCount = () => {
  const n = openCount();
  return n ? `${n} to do` : undefined;
};

export const isPageOpen = (editor: Editor) => isCompatGuideOpen() || [cmdStudio, cmdPngFixer, cmdForensics, cmdFinalTouch, cmdReviewPage, cmdSendPanel, cmdSettings, cmdReleases].some((c) => editor.Commands.isActive(c));

export function provideApp({ editor, session, go, isHome }: AppPlaces): () => void {
  const reveal = revealSetting(editor);
  const on = (cmd: string) => editor.Commands.isActive(cmd);
  const commands = (): PaletteItem[] => {
    const { project, file, workspace } = session.state;
    const covered = isPageOpen(editor);
    const inEmail = !!project && !isHome();
    const dockHost = getDockHost(editor);
    const moveStep = (target: DockSide): PaletteStep => ({
      title: `Move panel to ${target[0].toUpperCase()}${target.slice(1)}`,
      placeholder: 'Design, Elements, History, Files, Changes, Classes…',
      items: () => {
        if (!dockHost) return [];
        const all = dockHost.getPanels();
        // Active panels first so Enter moves the current active panel in one keystroke.
        return all
          .slice()
          .sort((a, b) => Number(dockHost.isPanelVisible(b.id)) - Number(dockHost.isPanelVisible(a.id)))
          .map((p): PaletteItem => {
            const cur = dockHost.getPanelSide(p.id);
            return {
              id: `dock:move:${target}:${p.id}`,
              title: p.label,
              detail: cur ? `Currently on ${cur}` : undefined,
              icon: p.icon,
              checked: cur === target,
              run: () => dockHost.movePanel(p.id, target),
            };
          });
      },
    });
    const presetStep = (): PaletteStep => ({
      title: 'Dock preset',
      placeholder: 'Default, Code focus, Design focus, Review, Blender, Focus…',
      items: () =>
        DOCK_PRESETS.map(
          (p): PaletteItem => ({
            id: `dock:preset:${p.id}`,
            title: p.label,
            detail: p.title,
            icon: p.icon,
            run: () => dockHost?.applyPreset(p.id),
          }),
        ),
    });
    const railCmds = dockHost
      ? Object.fromEntries(
          DOCK_SIDES.flatMap((side) =>
            RAIL_SIDES.map((edge: RailSide) => [
              `dock.rail.${side}.${edge}`,
              flip(dockHost.getRailSide(side) === edge, () => dockHost.setRailSide(side, edge)),
            ]),
          ),
        )
      : {};
    const main = bind({
      'view.bottom': !!dockHost && flip(dockHost.isSideOpen('bottom'), () => dockHost.setSideOpen('bottom', !dockHost.isSideOpen('bottom'))),
      'dock.move.left': !!dockHost && { step: () => moveStep('left') },
      'dock.move.right': !!dockHost && { step: () => moveStep('right') },
      'dock.move.bottom': !!dockHost && { step: () => moveStep('bottom') },
      ...railCmds,
      'dock.preset': !!dockHost && { step: presetStep },
      'dock.preset.default': !!dockHost && (() => dockHost.applyPreset('default')),
      'dock.preset.code': !!dockHost && (() => dockHost.applyPreset('code')),
      'dock.preset.design': !!dockHost && (() => dockHost.applyPreset('design')),
      'dock.preset.review': !!dockHost && (() => dockHost.applyPreset('review')),
      'dock.preset.blender': !!dockHost && (() => dockHost.applyPreset('blender')),
      'dock.preset.zen': !!dockHost && (() => dockHost.applyPreset('zen')),
      'dock.reset': !!dockHost && (() => dockHost.resetLayout()),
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
      'review.open': { detail: reviewCount(), run: () => editor.runCommand(cmdReviews) },
      'review.import': () => editor.runCommand(cmdReviews, { pick: true }),
      'go.forensics': !on(cmdForensics) && (() => go({ view: 'forensics' })),
      'go.final': !on(cmdFinalTouch) && (() => go({ view: 'final' })),
      'go.review': !!daemon() && !on(cmdReviewPage) && (() => go({ view: 'review' })),
      'go.compat': !isCompatGuideOpen() && (() => go({ view: 'guide', slug: '', tab: 'features', query: '' })),
      'go.settings': !on(cmdSettings) && (() => go({ view: 'settings' })),
      'go.releases': !on(cmdReleases) && { detail: 'All releases and what’s new', run: () => go({ view: 'releases' }) },
      'go.shortcuts': () => reveal('shortcuts'),
      'go.library': !!workspace && project?.id !== LIBRARY_ID && (() => go({ view: 'project', project: LIBRARY_ID })),
      'go.install': () => void window.open('/install', '_blank', 'noopener'),
      'app.theme': { value: currentThemeInfo().name, deep: true, step: themeStep },
      'app.themeWindow': () => void openThemePicker(),
      'app.look': { value: currentLookInfo().name, step: lookStep },
      'app.look.classic': { checked: currentLook() === 'classic', run: () => void applyLook('classic', true) },
      'app.look.glass': { checked: currentLook() === 'glass', run: () => void applyLook('glass', true) },
      'app.look.tactile': { checked: currentLook() === 'tactile', run: () => void applyLook('tactile', true) },
      'app.look.swiss': { checked: currentLook() === 'swiss', run: () => void applyLook('swiss', true) },
      'app.look.terminal': { checked: currentLook() === 'terminal', run: () => void applyLook('terminal', true) },
      'app.look.blender': { checked: currentLook() === 'blender', run: () => void applyLook('blender', true) },
      'app.look.linear': { checked: currentLook() === 'linear', run: () => void applyLook('linear', true) },
      'app.look.paper': { checked: currentLook() === 'paper', run: () => void applyLook('paper', true) },
      'app.iconPack': { value: getIconPackInfo(currentIconPack()).name, step: iconPackStep },
      'app.iconPack.duotone': { checked: currentIconPack() === 'duotone', run: () => void applyIconPack('duotone', true) },
      'app.iconPack.line': { checked: currentIconPack() === 'line', run: () => void applyIconPack('line', true) },
      'app.iconPack.solid': { checked: currentIconPack() === 'solid', run: () => void applyIconPack('solid', true) },
      'app.iconPack.sharp': { checked: currentIconPack() === 'sharp', run: () => void applyIconPack('sharp', true) },
      'app.iconPack.colorful': { checked: currentIconPack() === 'colorful', run: () => void applyIconPack('colorful', true) },
      'app.iconPack.pastel': { checked: currentIconPack() === 'pastel', run: () => void applyIconPack('pastel', true) },
      'app.iconPack.warm': { checked: currentIconPack() === 'warm', run: () => void applyIconPack('warm', true) },
      'app.iconPack.squircle': { checked: currentIconPack() === 'squircle', run: () => void applyIconPack('squircle', true) },
      'app.iconPack.jewel': { checked: currentIconPack() === 'jewel', run: () => void applyIconPack('jewel', true) },
      'app.iconPack.cute': { checked: currentIconPack() === 'cute', run: () => void applyIconPack('cute', true) },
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
      // Last of all places: the email and Studio have modes of their own to switch.
      'code.full': !!getActiveViewController() && {
        title: 'Switch to another tab',
        icon: 'layers',
        run: () => (spaceHeld() ? openPageSwitcher(() => go({ view: 'home' }), !isHome() && !on(cmdSettings), isHome() && !covered) : openWorkspaceSwitcher()),
      },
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

