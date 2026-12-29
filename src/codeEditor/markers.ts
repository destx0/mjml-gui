/**
 * Section markers: a pair of comments around a part of an email, with its name.
 *
 *   <!--@@SEC:HEADER_LOGO:START@@-->
 *   …
 *   <!--@@SEC:HEADER_LOGO:END@@-->
 *
 * Mark as a section (Ctrl+Alt+R) writes them, Layers lists them, and
 * Studio's output keeps them unless its Remove section markers is on.
 * `<!-- #region x -->` … `<!-- #endregion x -->`, what older emails have,
 * is read as a section too.
 *
 * Pure: no Monaco.
 */

const SEC = '<!--[ \\t]*@@SEC:[^@<>\\r\\n]+:(?:START|END)@@[ \\t]*-->';
const REGION = '<!--[ \\t]*#(?:end)?region\\b(?:(?!-->)[^\\r\\n])*-->';
const ONE_SEC = new RegExp(`^${SEC}$`, 'i');

/** Is this comment (from `<!--` to `-->`) a section marker? */
export const isMarker = (comment: string) => ONE_SEC.test(comment);

/** What a marker's text (without `<!--` and `-->`) says; null: not a marker. */
export function readMarker(text: string): { name: string; end: boolean } | null {
  const m = /^@@SEC:([^@<>]+):(START|END)@@$/i.exec(text.trim());
  return m ? { name: m[1].trim(), end: m[2].toUpperCase() === 'END' } : null;
}

/** "Header logo" as markers write it: HEADER_LOGO. */
export const markerName = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase() || 'SECTION';

/** What stands before and after the name in each marker. */
export const MARKER = { before: '<!--@@SEC:', start: ':START@@-->', end: ':END@@-->' } as const;

/** The email without its section markers (and without the line, when one has it to itself). */
export const dropMarkers = (html: string): string =>
  /@@SEC:|region\b/i.test(html) ? html.replace(new RegExp(`^[ \\t]*(?:${SEC}|${REGION})[ \\t]*\\r?\\n|${SEC}|${REGION}`, 'gim'), '') : html;
