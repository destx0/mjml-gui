import type { Editor } from 'grapesjs';
import { RequiredPluginOptions } from '..';
import { cmdGetMjmlToHtml } from '.';
import { buildEml, downloadEml, EML_DEFAULTS } from '../eml';
import { toCidImages, inlineParts } from '../exportImages';
import { getExportName } from '../exportFiles';
import { headText } from '../inspector/emailSettings';
import { hasTemplates, renderTemplateOutput } from '../templating/renderExport';

export const cmdExportEml = 'mjml-export-eml';

/**
 * Compile the canvas to HTML and download it as a `.eml` file.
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
    const result = (await Commands.run(cmdGetMjmlToHtml)) ?? {};
    (result.errors ?? []).forEach((error: any) => {
      editor.log(error.formattedMessage ?? String(error), {
        ns: cmdExportEml,
        level: 'warning',
        // @ts-ignore
        error,
      });
    });
    const emlOpts = opts.eml ?? {};
    const rawHtml = result.html ?? '';
    const rawSubject = emlOpts.subject ?? (headText(editor, 'mj-title') || EML_DEFAULTS.subject);
    const filename = emlOpts.filename ?? `${getExportName(editor)}.eml`;
    const finish = (eml: string) => {
      try {
        downloadEml(eml, filename);
      } catch {
        // No download API (jsdom, blocked popup) — caller still gets the EML.
      }
      return eml;
    };
    const build = async (renderedHtml: string, subject: string) => {
      const { html, images, cids } = toCidImages(renderedHtml);
      const headers = {
        from: emlOpts.from ?? EML_DEFAULTS.from,
        to: emlOpts.to ?? EML_DEFAULTS.to,
        subject,
      };
      if (!images.length) return finish(buildEml(html, headers));
      const { parts } = await inlineParts(images, editor, cids);
      return finish(buildEml(html, headers, new Date(), parts));
    };
    if (!hasTemplates(editor, rawHtml, rawSubject)) return build(rawHtml, rawSubject);
    const { html, subject } = await renderTemplateOutput(editor, rawHtml, rawSubject);
    return build(html, subject);
  });
};
