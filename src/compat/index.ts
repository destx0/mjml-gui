/**
 * Email client compatibility (caniemail data): code-view diagnostics and
 * hovers, the Compatibility page, Design-panel and export checks.
 */
import type { Editor } from 'grapesjs';
import { cmdCompatGuide } from '../core/contracts';
import { whenIdle } from '../core/idle';
import { lazy } from '../core/lazy';
import { evMahState, isMahActive } from '../mah/editor/state';
import { toast } from '../workspace/ui/kit';
import { loadCompat } from './data';
import { GuideOptions, openGuide } from './guideState';

export { cmdCompatGuide };

const loadGuide = lazy(() => import('./guide'));
const isTest = () => typeof process !== 'undefined' && !!process.env?.VITEST;

export default (editor: Editor) => {
  editor.Commands.add(cmdCompatGuide, async (_ed: Editor, _sender: unknown, opts: GuideOptions = {}) => {
    const current = openGuide();
    if (current) {
      current.go(opts || {});
      return current.close;
    }
    const blank = document.createElement('div');
    blank.className = 'ui page-overlay';
    blank.setAttribute('aria-busy', 'true');
    document.body.append(blank);
    try {
      const { openCompatGuide } = await loadGuide();
      blank.remove();
      return openCompatGuide(editor, opts || {});
    } catch {
      blank.remove();
      toast('Compatibility guide didn’t load. Reload the page and try again.', { kind: 'error' });
      return undefined;
    }
  });
  // Once an email is open its panel and export checks want the data: in the
  // background. The other pages never load it (the Compatibility page asks itself).
  if (isTest()) return;
  let off: (() => void) | undefined;
  const preload = () => {
    if (off || !isMahActive(editor)) return;
    editor.off(evMahState, preload);
    off = whenIdle(() => void loadCompat().catch(() => undefined), 5000);
  };
  editor.on(evMahState, preload);
  editor.on('destroy', () => off?.());
  preload();
};
