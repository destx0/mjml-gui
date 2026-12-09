import type { Editor } from 'grapesjs';
import { CommandOptionsMjmlToHtml, RequiredPluginOptions } from '..';
import { setCustomWidth, readStoredCanvasWidth } from '../canvasResize';
import { mjmlConvert } from '../components/utils';
import { embedEditorFonts } from '../webFonts';
import { getTemplateLanguage } from '../templating';
import { hoistFileStart, restoreTemplates } from '../templating/transform';
import exportEml from './exportEml';
import exportMenu from './exportMenu';
import sendPanel from '../sendPanel';
import openImportMjml from './openImportMjml';

export const cmdDeviceDesktop = 'set-device-desktop';
export const cmdDeviceTablet = 'set-device-tablet';
export const cmdDeviceMobile = 'set-device-mobile';
export const cmdDeviceCustom = 'set-device-custom';
export const cmdImportMjml = 'mjml-import';
export const cmdExportMjml = 'mjml-export';
export const cmdGetMjml = 'mjml-code';
export const cmdGetMjmlToHtml = 'mjml-code-to-html';

export default (editor: Editor, opts: RequiredPluginOptions) => {
  const { Commands } = editor;
  Commands.add(cmdGetMjml, () => {
    // Template code comes back HTML-escaped from the editor: undo that.
    const lang = getTemplateLanguage(editor);
    const mjml = restoreTemplates(`${opts.preMjml}${editor.getHtml().trim()}${opts.postMjml}`, lang);
    return lang ? hoistFileStart(mjml) : mjml;
  });

  Commands.add(cmdGetMjmlToHtml, async (ed, _, opt) => {
    const { mjml, ...rest } = (opt || {}) as CommandOptionsMjmlToHtml;
    const mjmlToParse = mjml || Commands.run(cmdGetMjml);
    const res = await mjmlConvert(opts.mjmlParser, mjmlToParse, opts.fonts, rest, ed);
    // Self-hosted fonts travel inside the email.
    if (res && typeof res.html === 'string') res.html = embedEditorFonts(ed, res.html);
    return res;
  });

  openImportMjml(editor, opts, cmdImportMjml);
  exportEml(editor, opts);
  exportMenu(editor, opts);
  sendPanel(editor);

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
