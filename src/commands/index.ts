import type { Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '../types';
import {
  cmdDeviceCustom,
  cmdDeviceDesktop,
  cmdDeviceMobile,
  cmdDeviceTablet,
  cmdGetHtml,
  cmdGetSource,
} from '../core/contracts';
import { setCustomWidth, readStoredCanvasWidth } from '../canvasResize';
import { FontMode, embedEditorFonts } from '../webFonts';
import { darkMetaTags, parseDarkCss } from '../darkMode';
import { compileOpenMahAsync, readMah } from '../mah/editor';
import { isMahActive } from '../mah/editor/state';
import exportEml from './exportEml';
import exportMenu from './exportMenu';
import sendPanel from '../send/page';
import studio from '../htmlTools/page';
import forensics from '../forensics/page';
import review from '../review';
import pngFixer from '../pngFixer/page';
import releases from '../releases/page';
import settings from '../settings/command';

export { cmdDeviceCustom, cmdDeviceDesktop, cmdDeviceMobile, cmdDeviceTablet, cmdGetHtml, cmdGetSource };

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
  studio(editor);
  pngFixer(editor);
  forensics(editor);
  review(editor);
  settings(editor);
  releases(editor);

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
