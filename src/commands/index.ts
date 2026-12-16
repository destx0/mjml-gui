import type { Editor } from 'grapesjs';
import { RequiredPluginOptions } from '..';
import { setCustomWidth, readStoredCanvasWidth } from '../canvasResize';
import { FontMode, embedEditorFonts } from '../webFonts';
import { darkMetaTags, parseDarkCss } from '../darkMode';
import { compileOpenMahAsync, readMah } from '../mah/editor';
import { isMahActive } from '../mah/editor/state';
import exportEml from './exportEml';
import exportMenu from './exportMenu';
import sendPanel from '../sendPanel';
import htmlWorkspace from '../htmlTools/workspace';

export const cmdDeviceDesktop = 'set-device-desktop';
export const cmdDeviceTablet = 'set-device-tablet';
export const cmdDeviceMobile = 'set-device-mobile';
export const cmdDeviceCustom = 'set-device-custom';
/** The open file's `.mah` source (canonically formatted). */
export const cmdGetSource = 'mah-source';
/** Compile the open file (or `{ source }`) to email HTML: `{ html, errors, warnings, stats }`. */
export const cmdGetHtml = 'mah-html';

export interface GetHtmlOptions {
  /** Source to compile instead of the canvas (the code view's draft). */
  source?: string;
  /** Self-hosted fonts linked by URL (default) or embedded. */
  fontMode?: FontMode;
}

export default (editor: Editor, opts: RequiredPluginOptions) => {
  const { Commands } = editor;
  Commands.add(cmdGetSource, (ed: Editor) => (isMahActive(ed) ? readMah(ed) : ''));

  Commands.add(cmdGetHtml, async (ed: Editor, _sender: any, opt: GetHtmlOptions = {}) => {
    if (!isMahActive(ed)) return { html: '', errors: [], warnings: [] };
    const res = await compileOpenMahAsync(ed, opt.source);
    // Self-hosted fonts linked (or embedded); dark-mode meta from the source's settings.
    let html = await embedEditorFonts(ed, res.html, opt.fontMode);
    html = darkMetaTags(html, parseDarkCss(opt.source ?? readMah(ed)));
    return { html, errors: res.errors, warnings: res.warnings, stats: res.stats };
  });

  exportEml(editor, opts);
  exportMenu(editor, opts);
  sendPanel(editor);
  // The Email checker (/check) and Minify (/minify) are one page: the HTML workspace.
  htmlWorkspace(editor);

  // Device commands
  Commands.add(cmdDeviceDesktop, {
    run: (ed) => ed.setDevice('Desktop'),
    stop: () => {},
  });
  Commands.add(cmdDeviceTablet, {
    run: (ed) => ed.setDevice('Tablet'),
    stop: () => {},
  });
  Commands.add(cmdDeviceMobile, {
    run: (ed) => ed.setDevice('Mobile portrait'),
    stop: () => {},
  });
  Commands.add(cmdDeviceCustom, {
    run: (ed, _, opt) => {
      const raw = (opt as any)?.width;
      const parsed = typeof raw === 'number' ? raw : parseInt(raw, 10);
      setCustomWidth(ed, Number.isFinite(parsed) ? parsed : (readStoredCanvasWidth() ?? 600));
    },
    stop: () => {},
  });
};
