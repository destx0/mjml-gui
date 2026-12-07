import type { Editor } from 'grapesjs';
import { RequiredPluginOptions } from '..';
import { cmdGetMjmlToHtml } from '.';
import { buildEml, downloadEml, EML_DEFAULTS } from '../eml';
import { toCidImages, inlineParts } from '../exportImages';
import { getExportName } from '../exportFiles';
import { headText } from '../inspector/emailSettings';

export const cmdExportEml = 'mjml-export-eml';

/**
 * Compile the canvas to HTML and download it as a `.eml` file.
 * Returns the EML source (handy for tests / programmatic use).
 * Validation warnings are logged but don't block the download —
 * mjml-browser still emits HTML alongside them.
 */
export default (editor: Editor, opts: RequiredPluginOptions) => {
  const { Commands } = editor;

  /**
   * Returns the EML (a string), or a Promise of it when project images have
   * to be read and embedded first.
   */
  Commands.add(cmdExportEml, (_ed: Editor, _sender: unknown, runOpts: { draft?: boolean } = {}) => {
    const result = Commands.run(cmdGetMjmlToHtml) ?? {};
    (result.errors ?? []).forEach((error: any) => {
      editor.log(error.formattedMessage ?? String(error), {
        ns: cmdExportEml,
        level: 'warning',
        // @ts-ignore
        error,
      });
    });
    const emlOpts = opts.eml ?? {};
    const { html, images } = toCidImages(result.html ?? '');
    const draft = Boolean(runOpts?.draft);
    const headers = {
      // Outlook drafts send from the signed-in account, to whoever is added there.
      from: emlOpts.from ?? (draft ? undefined : EML_DEFAULTS.from),
      to: emlOpts.to ?? (draft ? undefined : EML_DEFAULTS.to),
      subject: emlOpts.subject ?? (headText(editor, 'mj-title') || EML_DEFAULTS.subject),
      draft,
    };
    const filename = draft ? `${getExportName(editor)} (Outlook draft).eml` : emlOpts.filename ?? `${getExportName(editor)}.eml`;
    const finish = (eml: string) => {
      try {
        downloadEml(eml, filename);
      } catch {
        // No download API (jsdom, blocked popup) — caller still gets the EML.
      }
      return eml;
    };
    if (!images.length) return finish(buildEml(html, headers));
    return inlineParts(images, editor).then(({ parts }) => finish(buildEml(html, headers, new Date(), parts)));
  });
};
