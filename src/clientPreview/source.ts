/**
 * The email a client preview draws: the compiled HTML as sent,
 * with Velocity rendered with the data preview's values, and images as the
 * canvas shows them: project files by URL, a `cid:` with no file yet as a
 * labelled placeholder of its size.
 */
import type { Editor } from 'grapesjs';
import { cmdGetHtml } from '../core/contracts';
import { resolveAssets, standInImages } from '../library/context';
import { renderTemplateOutput } from '../templating/renderExport';

/** The whole email (`<html>` to `</html>`), or '' when it doesn't compile. */
export async function previewHtml(editor: Editor): Promise<string> {
  let raw = '';
  try {
    raw = String(((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '');
  } catch {
    return '';
  }
  if (!raw.trim()) return '';
  let html = raw;
  try {
    html = (await renderTemplateOutput(editor, raw)).html;
  } catch {
    // Template errors: show the email with its code as written.
  }
  html = standInImages(resolveAssets(html, editor));
  if (!/<html[\s>]/i.test(html)) html = `<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`;
  return html;
}
