/**
 * Email client compatibility (caniemail data): code-view diagnostics and
 * hovers, the Email support guide, Design-panel and export checks.
 */
import type { Editor } from 'grapesjs';
import { loadCompat } from './data';
import { GuideOptions, openCompatGuide } from './guide';
import { cmdCompatGuide } from './monaco';

export { cmdCompatGuide };

const isTest = () => typeof process !== 'undefined' && !!process.env?.JEST_WORKER_ID;

export default (editor: Editor) => {
  editor.Commands.add(cmdCompatGuide, (_ed: Editor, _sender: unknown, opts: GuideOptions = {}) => openCompatGuide(editor, opts || {}));
  // Fetch the data in the background so panel and export checks have it.
  editor.onReady(() => typeof window !== 'undefined' && !isTest() && setTimeout(() => loadCompat().catch(() => undefined), 1200));
};
