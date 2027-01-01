/**
 * Project images in exports: the source keeps `assets/logo.png`, but a
 * sent email can't reach the project folder. HTML exports reference them
 * as `cid:` parts instead, and the .eml export embeds each image as an
 * inline MIME part with that Content-ID (multipart/related), which is how
 * mail clients show images that travel with the message.
 *
 * Three ways to name them (export settings, per browser):
 * - `clean`: `cid:logo`, the file name without its extension (the default,
 *   what most sending pipelines expect, and what sources write by hand);
 * - `rfc`: `cid:logo.png@mahmail`, an RFC 2392 address;
 * - `keep`: no `cid:` at all, the `assets/…` paths stay (host them yourself).
 */
import type { Editor } from 'grapesjs';
import { assetForCid, assetPath, isAssetRef } from './cidAssets';
import { mapCssUrls } from './core/cssUrl';
import { type DiskRef, diskRef } from './core/daemon';
import { getLibraryContext } from './library/context';

export { assetForCid };

export type CidMode = 'clean' | 'rfc' | 'keep';
export const CID_MODES: CidMode[] = ['clean', 'rfc', 'keep'];
const isCidMode = (value: unknown): value is CidMode => CID_MODES.includes(value as CidMode);

const KEY = 'mahmail-export-images';
let current: CidMode | null = null;

/** How exports name project images (per browser). */
export function cidMode(): CidMode {
  if (current) return current;
  let stored: unknown;
  try {
    stored = globalThis.localStorage?.getItem(KEY);
  } catch {
    // storage unavailable
  }
  current = isCidMode(stored) ? stored : 'clean';
  return current;
}

export function setCidMode(mode: CidMode) {
  current = isCidMode(mode) ? mode : 'clean';
  try {
    globalThis.localStorage?.setItem(KEY, current);
  } catch {
    // in memory only
  }
}

// Images only: a link to `assets/guide.pdf` isn't a MIME part.
const ASSET_RE = /(\s(?:src|background)=["'])(\.?\/?assets\/[^"']+)(["'])/g;
const CID_ATTR_RE = /(\s(?:src|background)=["'])(cid:[^"']+)(["'])/gi;

/**
 * Content-ID for a project image (RFC 2392 `local@domain`): its path without
 * `assets/`, other characters hex-escaped so `a/b.png` and `a-b.png` differ.
 */
export const cidFor = (path: string) =>
  `${assetPath(path)
    .replace(/^assets\//, '')
    .replace(/[^\w.-]/g, (c) => `=${c.charCodeAt(0).toString(16).toUpperCase()}`)}@mahmail`;

/** `assets/img/Logo Big.png` → `Logo-Big` (clean Content-ID). */
const cleanName = (path: string) =>
  (assetPath(path).split('/').pop() || 'image')
    .replace(/\.[^.]+$/, '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'image';

/**
 * Content-IDs for project images, in order of appearance: clean names get
 * `-2`, `-3`… when two files share a name.
 */
export function cidsFor(paths: string[], mode: CidMode = cidMode()): Record<string, string> {
  const out: Record<string, string> = {};
  const taken = new Set<string>();
  paths.forEach((raw) => {
    const path = assetPath(raw);
    if (out[path]) return;
    if (mode !== 'clean') return void (out[path] = cidFor(path));
    const base = cleanName(path);
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base}-${n}`;
    taken.add(name.toLowerCase());
    out[path] = name;
  });
  return out;
}

/**
 * The Content-ID a written `cid:` reference goes out with: as it is, unless
 * it has something a Content-ID can't (`cid:big hero` → `big-hero`). A
 * reference made by template code is left alone.
 */
export function cidSent(ref: string): string {
  const raw = ref.trim().replace(/^cid:/i, '').trim();
  if (/[$#{]/.test(raw)) return raw;
  const name = assetPath(raw);
  if (name === raw && !/[^\x21-\x7e]|[<>()"']/.test(raw)) return raw;
  return name.replace(/[^\w.@=+-]+/g, '-').replace(/^-+|-+$/g, '') || 'image';
}

/** Rewrite project image paths to `cid:` references; returns the paths found and their Content-IDs. */
export function toCidImages(html: string, mode: CidMode = cidMode()): { html: string; images: string[]; cids: Record<string, string> } {
  if (mode === 'keep') return { html, images: [], cids: {} };
  const found: string[] = [];
  html.replace(ASSET_RE, (m, _a, path) => (found.push(path), m));
  mapCssUrls(html, (ref) => void (isAssetRef(ref) && found.push(ref)));
  const cids = cidsFor(found, mode);
  const isCid = (ref: string) => /^\s*cid:/i.test(ref);
  const attrs = html
    .replace(CID_ATTR_RE, (_m, a, ref, z) => `${a}cid:${cidSent(ref)}${z}`)
    .replace(ASSET_RE, (_m, a, path, z) => `${a}cid:${cids[assetPath(path)]}${z}`);
  const out = mapCssUrls(attrs, (ref) => (isAssetRef(ref) ? `cid:${cids[assetPath(ref)]}` : isCid(ref) ? `cid:${cidSent(ref)}` : undefined));
  return { html: out, images: Object.keys(cids), cids };
}

/** `cid:` references written in the email (`cid:logo`), unique, in order. */
export function cidRefs(html: string): string[] {
  const out: string[] = [];
  const add = (ref: string) => {
    const m = /^\s*cid:(.*)$/is.exec(ref);
    const name = m && assetPath(m[1]);
    name && !out.includes(name) && out.push(name);
  };
  // In the order they are written, attributes and CSS alike.
  String(html || '').replace(/\s(?:src|background)=["'](cid:[^"']+)|url\([^)]*\)/gi, (m, ref?: string) => {
    ref ? add(ref) : mapCssUrls(m, (src) => void add(src));
    return m;
  });
  return out;
}

/**
 * The project image behind each `cid:` reference (`cid:logo` →
 * `assets/logo.png`), and the references with no file in `assets/` yet.
 */
export function resolveCidRefs(html: string, editor?: Editor): { found: { cid: string; path: string }[]; missing: string[] } {
  const { assetUrl } = getLibraryContext(editor);
  const has = (path: string) => !!assetUrl?.(path);
  const found: { cid: string; path: string }[] = [];
  const missing: string[] = [];
  cidRefs(html).forEach((cid) => {
    const path = assetUrl ? assetForCid(cid, has) : undefined;
    path ? found.push({ cid, path }) : missing.push(cid);
  });
  return { found, missing };
}

/**
 * The email as it's sent: project paths become `cid:` links, and every
 * image travels as an inline part, both those and the `cid:` references
 * the source names directly (`cid:logo` → `assets/logo.png`). `byPath`: those
 * in an opened folder are only named (see `InlinePart.file`).
 */
export async function emailWithImages(rendered: string, editor?: Editor, mode: CidMode = cidMode(), byPath = false): Promise<{ html: string; parts: InlinePart[]; missing: string[] }> {
  const { html, images, cids } = toCidImages(rendered, mode);
  const own = images.length ? await inlineParts(images, editor, cids, byPath) : { parts: [], missing: [] };
  // By what the source calls them: `cid:big hero` is `assets/big hero.png`.
  const named = mode === 'keep' ? { found: [], missing: [] } : resolveCidRefs(rendered, editor);
  const extra = named.found.map(({ cid, path }) => ({ cid: cidSent(cid), path })).filter(({ cid }, i, all) => !own.parts.some((p) => p.cid === cid) && all.findIndex((o) => o.cid === cid) === i);
  const refs = await Promise.all(extra.map(({ cid, path }) => inlineParts([path], editor, { [path]: cid }, byPath)));
  return { html, parts: [...own.parts, ...refs.flatMap((r) => r.parts)], missing: [...own.missing, ...named.missing] };
}

export interface InlinePart {
  cid: string;
  filename: string;
  contentType: string;
  /** Base64 body; empty with `file`. */
  data: string;
  /** In an opened folder: the app's server reads it itself (real renders only). */
  file?: DiskRef;
}

/** An image of an opened folder, as a part that only says where it is. */
export const partOf = (cid: string, file: DiskRef): InlinePart => ({
  cid,
  filename: file.path.split('/').pop() || file.path,
  contentType: MIME[(file.path.split('.').pop() || '').toLowerCase()] || 'application/octet-stream',
  data: '',
  file,
});

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };

async function blobToBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(binary);
}

/** Read project images (through the workspace's asset URLs) as inline parts. */
export async function inlineParts(paths: string[], editor?: Editor, cids: Record<string, string> = {}, byPath = false): Promise<{ parts: InlinePart[]; missing: string[] }> {
  const { assetUrl } = getLibraryContext(editor);
  const parts: InlinePart[] = [];
  const missing: string[] = [];
  for (const path of paths) {
    const url = assetUrl?.(path);
    try {
      if (!url) throw new Error('no url');
      const file = byPath ? diskRef(url) : null;
      if (file) {
        parts.push(partOf(cids[path] || cidFor(path), file));
        continue;
      }
      const blob = await (await fetch(url)).blob();
      const ext = (path.split('.').pop() || '').toLowerCase();
      parts.push({ cid: cids[path] || cidFor(path), filename: path.split('/').pop() || path, contentType: blob.type || MIME[ext] || 'application/octet-stream', data: await blobToBase64(blob) });
    } catch {
      missing.push(path);
    }
  }
  return { parts, missing };
}
