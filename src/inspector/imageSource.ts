/**
 * Image source field: the `src` as text, next to Replace…, so a designer
 * names an image by its Content-ID (`cid:logo`), renames it, or picks a
 * project image (`assets/logo.png`, offered as `cid:logo`). A bare name
 * becomes `cid:<name>`. SVG sources get a warning: Gmail and Outlook
 * desktop don't show SVG images.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { cidName } from '../placeholder';
import { assetForCid } from '../cidAssets';
import { getLibraryContext } from '../library/context';
import { CLS, Field, h } from './fields';

/** SVG image sources (a `.svg` file or an SVG data URI). */
export const isSvgSource = (src: unknown) => /^\s*data:image\/svg\+xml|\.svg(?:[?#].*)?\s*$/i.test(String(src ?? ''));

export const SVG_WARNING = 'SVG images don’t show in Gmail or Outlook desktop. Use PNG or JPG.';

/** What a typed source means: a bare name (`logo`) is a Content-ID. */
export function normalizeImageSource(value: string): string {
  const v = value.trim();
  if (!v) return '';
  if (/^[\w.-]+$/.test(v) && !/\.(png|jpe?g|gif|webp|svg)$/i.test(v)) return `cid:${v}`;
  return v;
}

/** Project image files (`assets/…`) known to the asset manager. */
function projectImages(editor: Editor): string[] {
  const am = editor.AssetManager as any;
  const out: string[] = [];
  (am?.getAll?.() || []).forEach?.((a: any) => {
    const path = a.get?.('mjwsPath');
    path && out.push(String(path));
  });
  return out;
}

/** `assets/img/Logo.png` → `cid:Logo`. */
const cidForPath = (path: string) => `cid:${(path.split('/').pop() || path).replace(/\.[^.]+$/, '')}`;

let listSeq = 0;

/** The cid (or URL) of an asset picked in the asset manager. */
export function assetSource(asset: any): string {
  const path = asset?.get?.('mjwsPath');
  if (path) return cidForPath(String(path));
  return String(asset?.getSrc?.() ?? asset?.get?.('src') ?? asset ?? '');
}

/** Pick an image from the asset manager into `attr` of `cmp` (project images as `cid:`). */
export function pickImageInto(editor: Editor, cmp: Component, attr: string, done?: () => void) {
  editor.runCommand('core:open-assets', {
    target: cmp,
    types: ['image'],
    accept: 'image/*',
    select(asset: any, complete: boolean) {
      const src = assetSource(asset);
      if (src) cmp.addAttributes({ [attr]: src });
      done?.();
      complete && editor.Modal.close();
    },
  });
}

export function imageSourceField(editor: Editor, cmp: Component, onChange?: () => void, attr = 'src'): Field {
  const el = h('div', { class: `${CLS}-src` });
  const label = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full`, 'data-attr': attr });
  const listId = `${CLS}-src-list-${++listSeq}`;
  const input = h('input', {
    type: 'text',
    spellcheck: 'false',
    placeholder: 'cid:logo',
    list: listId,
    'aria-label': 'Image source',
    title: 'Content-ID (cid:logo) or URL. cid:logo shows assets/logo.png from the project; a bare name becomes cid:name.',
  });
  input.classList.add(`${CLS}-mono`);
  const list = h('datalist', { id: listId });
  label.append(input);
  const note = h('div', { class: `${CLS}-src-note` });
  el.append(label, list, note);

  const read = () => String(cmp.getAttributes()[attr] || (attr === 'src' ? cmp.get('src') : '') || '');
  const fillList = () => {
    list.innerHTML = '';
    projectImages(editor).forEach((path) => {
      const opt = document.createElement('option');
      opt.value = cidForPath(path);
      opt.label = path;
      list.appendChild(opt);
    });
  };
  const paintNote = (src: string) => {
    note.innerHTML = '';
    note.removeAttribute('data-level');
    if (isSvgSource(src)) {
      note.dataset.level = 'warn';
      note.title = SVG_WARNING;
      note.innerHTML = `${uiIcon('alert')}<span>SVG: not shown in Gmail or Outlook</span>`;
      return;
    }
    const name = cidName(src);
    const { assetUrl } = getLibraryContext(editor);
    if (name && assetUrl && !assetForCid(src, (p) => !!assetUrl(p))) {
      note.dataset.level = 'info';
      note.title = `Add assets/${name}.png (or .jpg, .gif) to the project and it shows here and goes out with the email.`;
      note.innerHTML = `${uiIcon('info')}<span>No file for ${name} in assets/ yet</span>`;
    }
  };
  const update = () => {
    const src = read();
    if (typeof document === 'undefined' || document.activeElement !== input) input.value = src;
    paintNote(src);
  };
  input.addEventListener('focus', fillList);
  input.addEventListener('change', () => {
    const next = normalizeImageSource(input.value);
    if (next === read()) return update();
    if (attr === 'src') cmp.set('src', next);
    next ? cmp.addAttributes({ [attr]: next }) : cmp.removeAttributes([attr]);
    update();
    onChange?.();
  });
  input.addEventListener('keydown', (ev) => ev.key === 'Enter' && input.blur());
  update();
  return { el, update };
}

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
