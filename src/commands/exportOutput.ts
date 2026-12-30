/** The email as a file: its HTML, `.vm` or `.mah`, and the commands that copy or download each. */
import type { Editor } from 'grapesjs';
import { warnUnapplied } from '../codeEditor/unapplied';
import { cmdGetHtml, cmdGetSource } from '../core/contracts';
import { downloadFile, downloadName, fileText } from '../exportFiles';
import { toCidImages } from '../exportImages';
import { loadProduction } from '../loadProduction';
import { renderTemplateOutput } from '../templating/renderExport';

/** The open file's `.mah` source. */
export const cmdDownloadSource = 'mah-download-source';
export const cmdDownloadHtml = 'mjml-download-html';
/** The compiled email as a Velocity template (`.vm`): what the Java pipeline merges with data. */
export const cmdDownloadVm = 'mjml-download-vm';
export const cmdCopyHtml = 'mjml-copy-html';

export const asExported = async (html: string) => toCidImages((await loadProduction()).productionHtml(html)).html;

/** The compiled HTML as exported: cleaned up and minified (see production.ts), project images as `cid:` references. */
export const exportHtml = async (editor: Editor): Promise<string> =>
  asExported(((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '');

/** Compiled HTML with VM/template syntax rendered using active sample data or placeholder values. */
export async function exportHtmlRendered(editor: Editor, preloadedData?: Record<string, any>): Promise<string> {
  const rawHtml = ((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '';
  const { html } = await renderTemplateOutput(editor, rawHtml, undefined, preloadedData);
  return asExported(html);
}

export function addOutputCommands(editor: Editor): void {
  const { Commands } = editor;

  Commands.add(cmdDownloadSource, () => {
    warnUnapplied(editor);
    const src = Commands.run(cmdGetSource);
    try {
      downloadFile(fileText(src), `${downloadName(editor)}.mah`, 'text/plain');
    } catch {
      // No download API (jsdom, blocked popup) — caller still gets the content.
    }
    return src;
  });

  Commands.add(cmdDownloadHtml, async (_ed, _sender, opts?: { withScript?: boolean; data?: Record<string, any> }) => {
    warnUnapplied(editor);
    const html = opts?.withScript === false ? await exportHtmlRendered(editor, opts.data) : await exportHtml(editor);
    try {
      downloadFile(fileText(html), `${downloadName(editor)}.html`, 'text/html');
    } catch {
      // No download API — caller still gets the content.
    }
    return html;
  });

  // Velocity left in place (no sample data), images as cid: — the template Java renders per recipient.
  Commands.add(cmdDownloadVm, async () => {
    warnUnapplied(editor);
    const vm = await exportHtml(editor);
    try {
      downloadFile(fileText(vm), `${downloadName(editor)}.vm`, 'text/plain');
    } catch {
      // No download API — caller still gets the content.
    }
    return vm;
  });

  Commands.add(cmdCopyHtml, async (_ed, _sender, opts?: { withScript?: boolean; data?: Record<string, any> }) => {
    warnUnapplied(editor);
    const html = opts?.withScript === false ? await exportHtmlRendered(editor, opts.data) : await exportHtml(editor);
    navigator.clipboard?.writeText?.(html);
    return html;
  });
}
