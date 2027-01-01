/**
 * Settings (/settings): lazy command wrapper so SettingsPage.svelte and its
 * section views stay out of the main bundle until first opened.
 */
import type { Editor } from 'grapesjs';
import { cmdSettings, evSettings } from '../core/contracts';
import { lazy } from '../core/lazy';
import { canWarm } from '../core/warm';
import { coverPage } from '../ui/pageCover';
import { toast } from '../workspace/ui/kit';
import { SettingsSectionId, isSettingsSection } from './sectionMeta';
import type { SettingsHandle, SettingsOptions } from './page';

export { cmdSettings, evSettings };

const loadPage = lazy(() => import('./page'));
canWarm('settings', loadPage);

export default function registerSettingsCommand(editor: Editor) {
  let active: { close: () => void; apply: (opts?: SettingsOptions) => void } | null = null;

  editor.Commands.add(cmdSettings, {
    run(ed, _sender, opts?: SettingsOptions) {
      if (active) {
        active.apply(opts);
        return active;
      }
      let closed = false;
      let page: SettingsHandle | null = null;
      let pending: SettingsOptions = { ...(opts || {}) };
      const initialSection: SettingsSectionId = opts?.section && isSettingsSection(opts.section) ? opts.section : 'general';

      const blank = coverPage('settings', { onClose: () => close() });

      const close = () => {
        if (closed) return;
        closed = true;
        blank.remove();
        if (active === handle) active = null;
        const p = page;
        page = null;
        p?.close();
        ed.stopCommand(cmdSettings);
        ed.trigger(evSettings, null);
      };

      const apply = (next?: SettingsOptions) => {
        if (!next) return;
        if (page) {
          if (next.section) page.select(next.section);
          next.setting && page.reveal(next.setting);
          next.changed && page.showChanged();
          return;
        }
        pending = { ...pending, ...next };
      };

      const handle = { close, apply };
      active = handle;
      ed.trigger(evSettings, initialSection);

      void loadPage().then(
        ({ openSettings }) => {
          if (closed) return;
          blank.remove();
          const sec: SettingsSectionId = pending.section && isSettingsSection(pending.section) ? pending.section : initialSection;
          page = openSettings(
            ed,
            { section: sec },
            close,
            (s) => ed.trigger(evSettings, s),
          );
          pending.setting && page.reveal(pending.setting);
          pending.changed && page.showChanged();
        },
        () => {
          if (closed) return;
          close();
          toast('Settings didn’t load. Reload the page and try again.', { kind: 'error' });
        },
      );
      return handle;
    },
    stop() {
      const h = active;
      active = null;
      h?.close();
    },
  });
  editor.on('destroy', () => active?.close());
}
