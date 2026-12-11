import type { Editor } from 'grapesjs';
import { CommandOptionsMjmlToHtml, RequiredPluginOptions } from '..';
import { setCustomWidth, readStoredCanvasWidth } from '../canvasResize';
import { mjmlConvert } from '../components/utils';
import { FontMode, embedEditorFonts } from '../webFonts';
import { compactHtml, stripEditorComments } from '../compactHtml';
import { darkMetaTags } from '../darkMode';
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
    const {
      mjml,
      fontMode: fonts,
      compact = true,
      editorMeta = false,
      ...rest
    } = (opt || {}) as CommandOptionsMjmlToHtml & { fontMode?: FontMode; compact?: boolean; editorMeta?: boolean };
    const mjmlToParse = mjml || Commands.run(cmdGetMjml);
    const res = await mjmlConvert(opts.mjmlParser, mjmlToParse, opts.fonts, rest, ed);
    if (res && typeof res.html === 'string') {
      // Self-hosted fonts: linked by URL (or embedded, when chosen).
      res.html = await embedEditorFonts(ed, res.html, fonts);
      // No indentation or structural whitespace (Gmail clips at 102 KB).
      if (compact) res.html = compactHtml(res.html);
      // Dark mode settings declare the color schemes in <head>.
      res.html = darkMetaTags(res.html);
      // The editor's own JSON comments (responsive meta) aren't for recipients.
      if (!editorMeta) res.html = stripEditorComments(res.html);
    }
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
