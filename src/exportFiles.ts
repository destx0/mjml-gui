import type { Editor } from 'grapesjs';
import { pref } from './settings/preferences';

/**
 * Trigger a same-origin file download via a Blob URL.
 * Throws where the download API is unavailable (jsdom, blocked popups) —
 * callers that must not fail (tests, headless) should try/catch.
 */
export function downloadFile(content: string | Blob, filename: string, mime: string) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let defaultExportName = 'template';
const exportNames = new WeakMap<Editor, string>();

/** The open email's name (a download's default name). */
export const getExportName = (editor?: Editor) => (editor ? exportNames.get(editor) ?? defaultExportName : defaultExportName);

export function setExportName(name: string | null | undefined, editor?: Editor) {
  const clean = safeFileName(String(name || 'template')) || 'template';
  if (editor) exportNames.set(editor, clean);
  else defaultExportName = clean;
}

/** Text that may be a file's name on every system. */
export const safeFileName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim();
const two = (n: number) => String(n).padStart(2, '0');

/** A download's name, without its extension: Settings' pattern (`{name}`, `{project}`, `{date}`, `{time}`) filled in. */
export function downloadName(editor?: Editor, now = new Date()) {
  const name = getExportName(editor);
  const project = (editor as any)?.workspace?.state?.projectName || '';
  const filled = pref('exportFileName')
    .replace(/\{name\}/g, name)
    .replace(/\{project\}/g, project)
    .replace(/\{date\}/g, `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`)
    .replace(/\{time\}/g, `${two(now.getHours())}${two(now.getMinutes())}`);
  return safeFileName(filled) || name;
}

/** Text as it is saved: line breaks as Settings says. */
export const fileText = (text: string) => (pref('exportEol') === 'crlf' ? text.replace(/\r?\n/g, '\r\n') : text);
