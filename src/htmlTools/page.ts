/**
 * Studio (/studio): lazy command wrapper backed by the multi-instance Studio
 * pool (`studioPool.ts`) so multiple Studio views stay live (hidden + inert
 * when inactive) while keeping `@pierre/trees` and Studio controllers out of
 * the main bundle until first opened.
 */
import type { Editor } from 'grapesjs';
import { cmdStudio, evStudio } from '../core/contracts';
import { getStudioPool } from '../workspace/views/studioPool';
import type { StudioOptions } from './studio';

export { cmdStudio, evStudio };

export default function registerStudio(editor: Editor) {
  let shown = false;

  const pool = getStudioPool(editor, () => {
    if (!shown) return;
    shown = false;
    editor.stopCommand(cmdStudio);
    editor.trigger(evStudio, false);
  });

  editor.Commands.add(cmdStudio, {
    run(_ed: Editor, _sender: unknown, opts: StudioOptions & { parkOnly?: boolean } = {}) {
      const id = opts.viewId || pool.activeId() || 'default';
      const wasShown = shown;
      shown = true;
      const ready = pool.open(id, opts);
      if (!wasShown) editor.trigger(evStudio, true);
      return {
        /** The page itself, once it is here (null: closed before that, or it didn’t load). */
        ready,
        close: () => {
          pool.closeInstance(id);
        },
        setMode: (m: NonNullable<StudioOptions['mode']>) => {
          void pool.open(id, { ...opts, mode: m });
        },
      };
    },
    stop(_ed: Editor, _sender: unknown, opts: { park?: boolean } = {}) {
      if (!shown) return;
      shown = false;
      if (opts?.park) {
        pool.parkAll();
      } else {
        const id = pool.activeId();
        if (id) pool.closeInstance(id);
        else pool.parkAll();
      }
      editor.trigger(evStudio, false);
    },
  });

  editor.on('destroy', () => pool.closeAll());
}
