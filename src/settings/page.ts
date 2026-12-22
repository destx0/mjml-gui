/**
 * Full-screen Settings page (`/settings` and `/settings/<section>`), opened from
 * every page's app menu. The page itself is Svelte (view/SettingsPage.svelte).
 */
import type { Editor } from 'grapesjs';
import { cmdSettings, evSettings } from '../core/contracts';
import { mountComponent } from '../ui/kit/mount';
import type { Session } from '../workspace/session';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import { SettingsSectionId, isSettingsSection } from './sections';
import SettingsPage from './view/SettingsPage.svelte';

export { cmdSettings, evSettings };

export interface SettingsOptions {
  section?: SettingsSectionId;
  /** Scrolls to one setting of it, by id. */
  setting?: string;
  /** Only what isn't at its default. */
  changed?: boolean;
}

export interface SettingsHandle {
  el: HTMLElement;
  select: (section: SettingsSectionId) => void;
  reveal: (setting: string) => void;
  showChanged: () => void;
  close: () => void;
}

export function openSettings(
  editor: Editor,
  opts: SettingsOptions = {},
  onClose: () => void = () => undefined,
  onSectionChange: (section: SettingsSectionId) => void = () => undefined,
): SettingsHandle {
  const session = (editor as any).workspace as Session | undefined;
  const section: SettingsSectionId = opts.section && isSettingsSection(opts.section) ? opts.section : 'general';
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    page.destroy();
    onClose();
  };
  const links = appHeaderLinks(editor, close);
  const page = mountComponent(SettingsPage, { ctx: { editor, session, close }, section, onMenu: links.onMenu, onHome: links.onHome, onSectionChange });
  const el = document.body.querySelector<HTMLElement>('[data-page="settings"]')!;
  return { el, select: (s) => page.exports.select(s, true), reveal: (id) => void page.exports.reveal(id), showChanged: () => page.exports.showChanged(), close };
}

export default function registerSettingsCommand(editor: Editor) {
  let active: SettingsHandle | null = null;
  editor.Commands.add(cmdSettings, {
    run(ed, _sender, opts?: SettingsOptions) {
      if (active) {
        if (opts?.section) active.select(opts.section);
        opts?.setting && active.reveal(opts.setting);
        opts?.changed && active.showChanged();
        return active;
      }
      const initialSection = opts?.section && isSettingsSection(opts.section) ? opts.section : 'general';
      active = openSettings(
        ed,
        { section: initialSection },
        () => {
          active = null;
          ed.stopCommand(cmdSettings);
          ed.trigger(evSettings, null);
        },
        (sec) => ed.trigger(evSettings, sec),
      );
      ed.trigger(evSettings, initialSection);
      opts?.setting && active.reveal(opts.setting);
      opts?.changed && active.showChanged();
      return active;
    },
    stop() {
      const h = active;
      active = null;
      h?.close();
    },
  });
}
