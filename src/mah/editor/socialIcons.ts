/**
 * Social icons that travel with the email: each network's mark (Simple
 * Icons, CC0) drawn into a round PNG in the browser and stored in the
 * project's `assets/` (so it goes out as `cid:social-facebook`). Nothing is
 * loaded from the internet.
 */
import { siBluesky, siFacebook, siInstagram, siPinterest, siThreads, siTiktok, siWhatsapp, siX, siYoutube } from 'simple-icons';

export type IconStyle = 'color' | 'dark' | 'light';

export interface Network {
  id: string;
  label: string;
  /** Brand colour (hex, no #). */
  hex: string;
  /** A 24×24 path, or text drawn in its place. */
  path?: string;
  text?: string;
  /** A URL to start the link with. */
  url: string;
}

const MAIL = 'M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zm2 .9v.3l7 4.7 7-4.7v-.3zm14 2.7-6.4 4.3a1 1 0 0 1-1.2 0L5 10.1V17h14z';
const GLOBE =
  'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 9h-3a15 15 0 0 0-1.4-5.9A8 8 0 0 1 18.9 11zM12 4.1c.9 1.2 1.8 3.6 1.9 6.9h-3.8c.1-3.3 1-5.7 1.9-6.9zM9.5 5.1A15 15 0 0 0 8.1 11h-3a8 8 0 0 1 4.4-5.9zM5.1 13h3a15 15 0 0 0 1.4 5.9A8 8 0 0 1 5.1 13zm6.9 6.9c-.9-1.2-1.8-3.6-1.9-6.9h3.8c-.1 3.3-1 5.7-1.9 6.9zm2.5-1A15 15 0 0 0 15.9 13h3a8 8 0 0 1-4.4 5.9z';

export const NETWORKS: Network[] = [
  { id: 'facebook', label: 'Facebook', hex: siFacebook.hex, path: siFacebook.path, url: 'https://www.facebook.com/' },
  { id: 'instagram', label: 'Instagram', hex: siInstagram.hex, path: siInstagram.path, url: 'https://www.instagram.com/' },
  { id: 'linkedin', label: 'LinkedIn', hex: '0A66C2', text: 'in', url: 'https://www.linkedin.com/company/' },
  { id: 'x', label: 'X', hex: siX.hex, path: siX.path, url: 'https://x.com/' },
  { id: 'youtube', label: 'YouTube', hex: siYoutube.hex, path: siYoutube.path, url: 'https://www.youtube.com/@' },
  { id: 'tiktok', label: 'TikTok', hex: siTiktok.hex, path: siTiktok.path, url: 'https://www.tiktok.com/@' },
  { id: 'whatsapp', label: 'WhatsApp', hex: siWhatsapp.hex, path: siWhatsapp.path, url: 'https://wa.me/' },
  { id: 'pinterest', label: 'Pinterest', hex: siPinterest.hex, path: siPinterest.path, url: 'https://www.pinterest.com/' },
  { id: 'threads', label: 'Threads', hex: siThreads.hex, path: siThreads.path, url: 'https://www.threads.net/@' },
  { id: 'bluesky', label: 'Bluesky', hex: siBluesky.hex, path: siBluesky.path, url: 'https://bsky.app/profile/' },
  { id: 'email', label: 'Email', hex: '555555', path: MAIL, url: 'mailto:' },
  { id: 'website', label: 'Website', hex: '555555', path: GLOBE, url: 'https://' },
];

export const networkById = (id: string) => NETWORKS.find((n) => n.id === id);

/** Which network a link goes to (from its address or its icon's name). */
export function guessNetwork(href: string, icon = ''): Network | undefined {
  const s = `${href} ${icon}`.toLowerCase();
  if (/mailto:/.test(s)) return networkById('email');
  return NETWORKS.find((n) => n.id !== 'website' && n.id !== 'email' && (s.includes(`${n.id}.`) || s.includes(`social-${n.id}`) || s.includes(`cid:${n.id}`))) ||
    (/twitter\./.test(s) ? networkById('x') : /youtu\.be/.test(s) ? networkById('youtube') : undefined);
}

/** File name stem of a network's icon in a style. */
export const iconName = (id: string, style: IconStyle) => `social-${id}${style === 'color' ? '' : `-${style}`}`;

/** The icon as SVG: a circle (brand colour, black or white) with the mark in white or black. */
export function iconSvg(n: Network, style: IconStyle, size = 64): string {
  const fill = style === 'color' ? `#${n.hex}` : style === 'dark' ? '#111111' : '#ffffff';
  const ink = style === 'light' ? '#111111' : '#ffffff';
  const ring = style === 'light' ? '<circle cx="32" cy="32" r="31" fill="none" stroke="#d9d9d9" stroke-width="2"/>' : '';
  const mark = n.path
    ? `<g transform="translate(17 17) scale(1.25)"><path fill="${ink}" d="${n.path}"/></g>`
    : `<text x="32" y="42" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="28" fill="${ink}">${n.text}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="${fill}"/>${ring}${mark}</svg>`;
}

/** The icon as a PNG file (twice the shown size, for sharp phones). */
export async function iconPng(n: Network, style: IconStyle, size = 64): Promise<File> {
  const svg = iconSvg(n, style, size);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not draw the icon'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    canvas.getContext('2d')!.drawImage(img, 0, 0, size, size);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not draw the icon');
    return new File([blob], `${iconName(n.id, style)}.png`, { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
