import type { Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '../types';
import { cmdExportEml, cmdGetHtml } from '../core/contracts';
import { buildEml, downloadEml, EML_DEFAULTS } from '../eml';
import { emailWithImages } from '../exportImages';
import { downloadName } from '../exportFiles';
import { appPreferences } from '../settings/preferences';
import { headText } from '../inspector/emailSettings';
import { hasTemplates, renderTemplateOutput } from '../templating/renderExport';
import { loadProduction } from '../loadProduction';

export { cmdExportEml };

/**
 * Compile the canvas to HTML and download it as a `.eml` file: the HTML as
 * it goes out (production.ts) plus a plain-text part made from it.
 * Template syntax (e.g. Velocity / Marketo tokens) is rendered using the
 * email's active sample data or placeholder/default values so the `.eml`
 * previews cleanly in mail clients.
 * Returns the EML source (or a Promise when template rendering or image
 * embedding is async).
 */
export default (editor: Editor, opts: RequiredPluginOptions) => {
  const { Commands } = editor;

  /**
   * Returns the EML (a string), or a Promise of it when template data or
   * project images have to be read first.
   */
  Commands.add(cmdExportEml, async () => {
    const result = (await Commands.run(cmdGetHtml)) ?? {};
    (result.errors ?? []).forEach((error: any) => {
      editor.log(error.formattedMessage ?? String(error), {
        ns: cmdExportEml,
        level: 'warning',
        // @ts-ignore
        error,
      });
    });
    const emlOpts = opts.eml ?? {};
    const prefs = appPreferences.get();
    const rawHtml = result.html ?? '';
    const rawSubject = emlOpts.subject ?? (headText(editor, 'title') || prefs.exportDefaultSubject || EML_DEFAULTS.subject);
    const filename = emlOpts.filename ?? `${downloadName(editor)}.eml`;
    const finish = (eml: string) => {
      try {
        downloadEml(eml, filename);
      } catch {
        // No download API (jsdom, blocked popup) — caller still gets the EML.
      }
      return eml;
    };
    const build = async (renderedHtml: string, subject: string) => {
      const { plainText, productionHtml } = await loadProduction();
      const { html, parts } = await emailWithImages(productionHtml(renderedHtml), editor);
      const headers = {
        from: emlOpts.from ?? (prefs.exportDefaultFrom || EML_DEFAULTS.from),
        to: emlOpts.to ?? (prefs.exportDefaultTo || EML_DEFAULTS.to),
        subject,
        text: prefs.exportTextPart ? plainText(html) : undefined,
        draft: prefs.exportDraft,
      };
      if (!parts.length) return finish(buildEml(html, headers));
      return finish(buildEml(html, headers, new Date(), parts));
    };
    if (!hasTemplates(editor, rawHtml, rawSubject)) return build(rawHtml, rawSubject);
    const { html, subject } = await renderTemplateOutput(editor, rawHtml, rawSubject);
    return build(html, subject);
  });
};
