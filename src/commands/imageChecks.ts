/** Export's checks of the pictures in the compiled email. */
import type { Component, Editor } from 'grapesjs';
import { assetPath, isAssetRef } from '../cidAssets';
import { cssUrls } from '../core/cssUrl';
import { cidMode, resolveCidRefs, toCidImages } from '../exportImages';
import { SVG_WARNING, isSvgSource } from '../inspector/imageSource';
import { getLibraryContext } from '../library/context';
import { blockWithPicture } from '../mah/editor/pictures';
import { cidName } from '../placeholder';

export interface ExportCheck {
  level: 'warn' | 'info';
  text: string;
  /** Why it matters / how to fix (tooltip). */
  detail?: string;
  /** Component to select from the check. */
  target?: Component;
  /** Button instead of "Show". */
  action?: { label: string; run: () => void };
  /** Lint rule id: "Dismiss" turns it off for the project. */
  rule?: string;
  /** A one-click fix (next to "Show"). */
  fix?: { label: string; run: () => void };
}

const pictureBlock = (editor: Editor, test: (src: string) => boolean) => blockWithPicture(editor.getWrapper(), test);

/** Every address the email loads a picture from. */
function imageUrls(html: string): string[] {
  const out = Array.from(html.matchAll(/\s(?:src|background|poster)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi), (m) => (m[1] ?? m[2]).trim());
  return [...out, ...cssUrls(html)];
}

/** `blob:` lives in this tab, `localhost` on this computer. */
export const isLocalSrc = (src: string): boolean => /^\s*(?:blob:|file:|https?:\/\/(?:localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::1\])(?=[:/?#]|\s*$))/i.test(src);

/** The `assets/…` files the email names and the project doesn't have. */
export function missingAssets(html: string, editor: Editor): string[] {
  const { assetUrl } = getLibraryContext(editor);
  return toCidImages(html, 'rfc').images.filter((path) => !assetUrl?.(path));
}

/**
 * Images in the compiled email: SVG (Gmail and Outlook desktop don't show
 * it), addresses only this computer can open, `assets/` files that aren't
 * there, `cid:` references with no file in `assets/` (they'd go out broken
 * in .eml files and test sends), and how many travel as cid: parts.
 */
export function imageChecks(editor: Editor, html: string): ExportCheck[] {
  const checks: ExportCheck[] = [];
  const svgData = (html.match(/data:image\/svg\+xml/gi) || []).length;
  const svgFiles = (html.match(/(?:\s(?:src|background)=["']|url\(['"]?)[^"')]*\.svg(?:[?#][^"')]*)?["')]/gi) || []).length;
  const svg = svgData + svgFiles;
  svg &&
    checks.push({
      level: 'warn',
      text: `${svg} SVG image${svg === 1 ? '' : 's'}`,
      detail: `${SVG_WARNING}${svgData ? '\nInline data:image/svg+xml images are also blocked by many inboxes.' : ''}`,
      target: pictureBlock(editor, isSvgSource),
    });
  // Only this computer, or only this tab, can open these.
  const local = Array.from(new Set(imageUrls(html).filter(isLocalSrc)));
  local.length &&
    checks.push({
      level: 'warn',
      text: `${local.length} image${local.length === 1 ? '' : 's'} only this computer can see`,
      detail: `${local.slice(0, 12).join('\n')}${local.length > 12 ? '\n…' : ''}\nNobody who gets the email can open a blob: or localhost address. Choose the picture from the project instead.`,
      target: pictureBlock(editor, isLocalSrc),
    });
  const gone = missingAssets(html, editor);
  gone.length &&
    checks.push({
      level: 'warn',
      text: `${gone.length} image${gone.length === 1 ? '' : 's'} missing from the project`,
      detail: `${gone.slice(0, 12).join(', ')}${gone.length > 12 ? '…' : ''}\nThere is no such file in assets/: ${gone.length === 1 ? 'it goes' : 'they go'} out broken. Add ${gone.length === 1 ? 'it' : 'them'} to the project, or choose another picture.`,
      target: pictureBlock(editor, (src) => isAssetRef(src) && gone.includes(assetPath(src))),
    });
  const { found, missing } = resolveCidRefs(html, editor);
  missing.length &&
    checks.push({
      level: 'warn',
      text: `${missing.length} cid: image${missing.length === 1 ? '' : 's'} with no file in assets/`,
      detail: `${missing.map((c) => `cid:${c}`).slice(0, 12).join(', ')}${missing.length > 12 ? '…' : ''}\nAdd assets/<name>.png to the project so .eml files and test sends carry ${missing.length === 1 ? 'it' : 'them'}, or upload ${missing.length === 1 ? 'it' : 'them'} to your sending tool under the same Content-ID. Until then a test send and the .eml show a placeholder.`,
      target: pictureBlock(editor, (src) => missing.includes(assetPath(cidName(src)))),
    });
  const count = toCidImages(html, 'rfc').images.length - gone.length + found.length;
  count &&
    cidMode() !== 'keep' &&
    checks.push({
      level: 'info',
      text: `${count} image${count === 1 ? '' : 's'} as cid: links`,
      detail: `Embedded in the email file. For pasted HTML, upload ${count === 1 ? 'it' : 'them'} and replace the cid: links.`,
    });
  return checks;
}
