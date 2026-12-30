/**
 * SVG image sources: Gmail and Outlook desktop don't show them, so the
 * export checks flag them.
 */

/** SVG image sources (a `.svg` file or an SVG data URI). */
export const isSvgSource = (src: unknown) => /^\s*data:image\/svg\+xml|\.svg(?:[?#].*)?\s*$/i.test(String(src ?? ''));

export const SVG_WARNING = 'SVG images don’t show in Gmail or Outlook desktop. Use PNG or JPG.';
