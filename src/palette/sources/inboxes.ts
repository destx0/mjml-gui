/** Emulators and the Classic Outlook worker, from anywhere (their page: Settings → Emulators). */
import type { Editor } from 'grapesjs';
import { clientIcon } from '../../clientPreview/clientIcons';
import { emulatorGroups, emulatorsChanged, isEmulatorHidden, resetEmulators, setEmulatorsHidden } from '../../clientPreview/emulators';
import { WorkerAction, lastWorkerHost, runWorker, stopWorkerDirectly, workerHost } from '../../clientPreview/workerHost';
import { PaletteItem, providePlace } from '../../core/palette';
import { VARIANTS } from '../../htmlTools/studio/types';
import { toast } from '../../workspace/ui/kit';
import { bind } from '../catalog';
import { revealSetting } from './settings';

const STATE: Record<string, string> = { off: 'Stopped', starting: 'Starting', running: 'Running', external: 'Running on its own', failed: 'Didn’t start' };

export function provideInboxes(editor: Editor): () => void {
  const reveal = revealSetting(editor);
  const act = (action: WorkerAction, said: string) => async () => {
    try {
      const h = await runWorker(action);
      toast(h?.state === 'failed' ? 'The worker didn’t start: Settings → Emulators says why' : said, h?.state === 'failed' ? { kind: 'error' } : {});
      if (h?.state === 'failed') reveal('emulators', 'outlookWorker');
    } catch (err: any) {
      toast(err?.message || String(err), { kind: 'error' });
    }
  };
  // Known for the next time the palette opens.
  void workerHost();
  const commands = () => {
    const h = lastWorkerHost();
    const up = h?.state === 'running' || h?.state === 'external';
    return bind({
      'emu.shown': {
        step: () => ({
          title: 'Show or hide inboxes',
          placeholder: 'Gmail, Outlook…',
          items: () =>
            emulatorGroups(VARIANTS).reduce<PaletteItem[]>(
              (all, g) =>
                all.concat(
                  g.items.map((v) => {
                    const on = !isEmulatorHidden(v.id);
                    return { id: `emu:${v.id}`, title: v.name, detail: `${v.width} px`, iconHtml: clientIcon(v), group: g.group, checked: on, value: on ? 'Shown' : 'Hidden', keep: true, run: () => void setEmulatorsHidden(VARIANTS, [v.id], on) };
                  }),
                ),
              [],
            ),
        }),
      },
      'emu.order': () => reveal('emulators'),
      'emu.reset': emulatorsChanged() && (() => resetEmulators()),
      'emu.worker': { value: h ? STATE[h.state] : undefined, run: () => reveal('emulators', 'outlookWorker') },
      'emu.workerStart': !!h && !up && act('start', 'The Outlook worker is starting'),
      'emu.workerStop': !!h && up && (() => (h.state === 'external' ? stopWorkerDirectly().then((ok) => toast(ok ? 'The Outlook worker stopped' : 'It didn’t stop: close its window', ok ? {} : { kind: 'error' })) : act('stop', 'The Outlook worker stopped')())),
      'emu.workerRestart': !!h && up && act('restart', 'The Outlook worker is starting again'),
      'emu.workerWindow': !!h && !up && act('window', 'The Outlook worker opened in its own window'),
    });
  };
  return providePlace({ id: 'inboxes', priority: 2, active: () => true, commands });
}
