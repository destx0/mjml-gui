/**
 * Studio (/studio): lazy command wrapper so Studio's controllers, Svelte page
 * and `@pierre/trees` stay out of the main bundle until first opened.
 */
import type { Editor } from 'grapesjs';
import { cmdStudio, evStudio } from '../core/contracts';
import { lazy } from '../core/lazy';
import { toast } from '../workspace/ui/kit';
import type { Studio, StudioOptions } from './studio';

export { cmdStudio, evStudio };

const loadStudio = lazy(() => import('./studio'));

export default function registerStudio(editor: Editor) {
  let active: { close: () => void; setMode: (m: NonNullable<StudioOptions['mode']>) => void } | null = null;

  editor.Commands.add(cmdStudio, {
    run(_ed: Editor, _sender: unknown, opts: StudioOptions = {}) {
      if (active) {
        opts.mode && active.setMode(opts.mode);
        return active;
      }
      let closed = false;
      let page: Studio | null = null;
      let pendingMode = opts.mode;

      const blank = document.createElement('div');
      blank.className = 'ui page-overlay';
      blank.setAttribute('aria-busy', 'true');
      document.body.append(blank);

      const close = () => {
        if (closed) return;
        closed = true;
        blank.remove();
        if (active === handle) active = null;
        page?.close();
        editor.stopCommand(cmdStudio);
        editor.trigger(evStudio, false);
      };

      const handle = {
        close,
        setMode(m: NonNullable<StudioOptions['mode']>) {
          pendingMode = m;
          page?.setMode(m);
        },
      };
      active = handle;
      editor.trigger(evStudio, true);

      void loadStudio().then(
        ({ openStudio }) => {
          if (closed) return;
          blank.remove();
          page = openStudio(editor, { mode: pendingMode }, close);
        },
        () => {
          if (closed) return;
          close();
          toast('Studio didn’t load. Reload the page and try again.', { kind: 'error' });
        },
      );
      return handle;
    },
    stop() {
      active?.close();
    },
  });
  editor.on('destroy', () => active?.close());
}
