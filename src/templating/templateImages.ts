/**
 * Image URLs made of template code (`$item.image`, `{{my.Hero Image}}`) only
 * get a value when the email is sent, or in "Preview with data". Anywhere
 * else the browser would request the code as a relative URL (a 404), so the
 * canvas, version previews and panel thumbnails show a placeholder naming
 * the code instead. Exports keep the code.
 */
import type { Editor } from 'grapesjs';
import { getTemplateLanguage } from '.';
import { hasTemplateSyntax } from './transform';
import { displayAssetUrl } from '../library/context';

/** Whether an image URL is (or contains) template code. */
export function isTemplateUrl(url: unknown, editor?: Editor): boolean {
  const lang = getTemplateLanguage(editor);
  return !!lang && typeof url === 'string' && !!url && hasTemplateSyntax(lang, url);
}

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * A 4:3 placeholder (data URI) with an image glyph and the code, tinted
 * like template references on the canvas. Safe inside HTML attributes and
 * CSS `url()` (no quotes or parentheses).
 */
export function templateImagePlaceholder(code: string): string {
  const text = code.trim();
  const label = text.length > 30 ? `${text.slice(0, 29)}…` : text;
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">' +
    '<rect width="400" height="300" fill="#e3efed"/>' +
    '<g fill="none" stroke="#7fbbb3" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="164" y="92" width="72" height="58" rx="8"/><circle cx="184" cy="111" r="6"/><path d="M168 144l22-20 14 12 10-8 18 16"/></g>' +
    `<text x="200" y="196" text-anchor="middle" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="18" fill="#1d4f49">${xml(label)}</text>` +
    '</svg>';
  return `data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29')}`;
}

/**
 * The URL to show for an image source (thumbnails): the placeholder when
 * it's template code; for `cid:logo` the project image of that name, or a
 * labelled placeholder until there is one; project paths as their file.
 */
export const displayImageUrl = (src: string, editor?: Editor, width?: number, height?: number) =>
  isTemplateUrl(src, editor) ? templateImagePlaceholder(src) : displayAssetUrl(src, editor, width, height);

/**
 * Compiled HTML for showing without data: `src` / `srcset` / `background`
 * attributes and CSS `url()` values made of template code get the
 * placeholder. Not for "Preview with data" or exports (they need the code).
 */
export function placeholderTemplateImages(html: string, editor?: Editor): string {
  const lang = getTemplateLanguage(editor);
  if (!lang || typeof html !== 'string' || !hasTemplateSyntax(lang, html)) return html;
  const swap = (url: string) => (hasTemplateSyntax(lang, url) ? templateImagePlaceholder(url) : null);
  return html
    .replace(/(\s(?:src|srcset|background)=)(["'])(.*?)\2/g, (m, attr, q, url) => {
      const next = swap(url);
      return next ? `${attr}${q}${next}${q}` : m;
    })
    .replace(/url\((['"]?)(.*?)\1\)/g, (m, q, url) => {
      const next = swap(url);
      return next ? `url(${next})` : m;
    });
}
