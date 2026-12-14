/**
 * SVG image sources: Gmail and Outlook desktop don't show them, so the
 * export checks flag them and uploads convert them to PNG.
 */

/** SVG image sources (a `.svg` file or an SVG data URI). */
export const isSvgSource = (src: unknown) => /^\s*data:image\/svg\+xml|\.svg(?:[?#].*)?\s*$/i.test(String(src ?? ''));

export const SVG_WARNING = 'SVG images don’t show in Gmail or Outlook desktop. Use PNG or JPG.';

/**
 * An SVG file as a PNG (2× its size), for inboxes that don't show SVG.
 * Browser only (draws the SVG on a canvas).
 */
export async function svgFileToPng(file: File, scale = 2): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Couldn’t read the SVG'));
      img.src = url;
    });
    const w = Math.max(1, Math.round((img.naturalWidth || 300) * scale));
    const hgt = Math.max(1, Math.round((img.naturalHeight || 150) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = hgt;
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, hgt);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Couldn’t convert the SVG');
    return new File([blob], file.name.replace(/\.svg$/i, '') + '.png', { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
