/**
 * Project images in exports: the source keeps `assets/logo.png`, but a
 * sent email can't reach the project folder. HTML exports reference them
 * as `cid:` parts instead, and the .eml export embeds each image as an
 * inline MIME part with that Content-ID (multipart/related), which is how
 * mail clients show images that travel with the message.
 */
import type { Editor } from 'grapesjs';
import { getLibraryContext } from './library/context';

// Images only: a link to `assets/guide.pdf` isn't a MIME part.
const ASSET_RE = /(\s(?:src|background)=["'])(\.?\/?assets\/[^"']+)(["'])/g;
const URL_RE = /url\((['"]?)(\.?\/?assets\/[^'")]+)\1\)/g;

const clean = (path: string) => path.replace(/^\.?\//, '');
/**
 * Content-ID for a project image (RFC 2392 `local@domain`): its path without
 * `assets/`, other characters hex-escaped so `a/b.png` and `a-b.png` differ.
 */
export const cidFor = (path: string) =>
  `${clean(path)
    .replace(/^assets\//, '')
    .replace(/[^\w.-]/g, (c) => `=${c.charCodeAt(0).toString(16).toUpperCase()}`)}@mahmail`;

/** Rewrite project image paths to `cid:` references; returns the paths found. */
export function toCidImages(html: string): { html: string; images: string[] } {
  const images = new Set<string>();
  const out = html
    .replace(ASSET_RE, (_m, a, path, z) => {
      images.add(clean(path));
      return `${a}cid:${cidFor(path)}${z}`;
    })
    .replace(URL_RE, (_m, q, path) => {
      images.add(clean(path));
      return `url(${q}cid:${cidFor(path)}${q})`;
    });
  return { html: out, images: Array.from(images) };
}

export interface InlinePart {
  cid: string;
  filename: string;
  contentType: string;
  /** Base64 body. */
  data: string;
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };

async function blobToBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(binary);
}

/** Read project images (through the workspace's asset URLs) as inline parts. */
export async function inlineParts(paths: string[], editor?: Editor): Promise<{ parts: InlinePart[]; missing: string[] }> {
  const { assetUrl } = getLibraryContext(editor);
  const parts: InlinePart[] = [];
  const missing: string[] = [];
  for (const path of paths) {
    const url = assetUrl?.(path);
    try {
      if (!url) throw new Error('no url');
      const blob = await (await fetch(url)).blob();
      const ext = (path.split('.').pop() || '').toLowerCase();
      parts.push({ cid: cidFor(path), filename: path.split('/').pop() || path, contentType: blob.type || MIME[ext] || 'application/octet-stream', data: await blobToBase64(blob) });
    } catch {
      missing.push(path);
    }
  }
  return { parts, missing };
}
