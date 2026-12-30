/**
 * Project library context: what an email may reference besides itself.
 *
 * - Assets: project-relative image paths (`assets/logo.png`) and `cid:`
 *   references resolve to browser URLs on the canvas.
 * - Web fonts: the project's self-hosted fonts (`fonts.json`).
 *
 * The workspace sets this when a project opens; the plugin works without it.
 */
import type { Editor } from 'grapesjs';
import { assetForCid, assetPath, isAssetRef } from '../cidAssets';
import { mapCssUrls } from '../core/cssUrl';
import type { WebFont } from '../webFonts';
import { cidPlaceholder, placeholderImage } from '../placeholder';

export interface LibraryContext {
  /** Resolve a project-relative asset path to a URL the canvas can load. */
  assetUrl?: (path: string) => string | undefined;
  /** Every image of the project (`assets/…`). */
  assets?: () => string[];
  /** The project's self-hosted web fonts (`fonts.json`): font pickers, canvas and exports. */
  webFonts?: WebFont[];
}

interface EditorLibraryState {
  context?: LibraryContext;
  listeners: Set<(ctx: LibraryContext) => void>;
  actions?: LibraryActions | null;
}

const defaultState: Required<EditorLibraryState> = {
  context: {},
  listeners: new Set(),
  actions: null,
};

const editorStates = new WeakMap<Editor, EditorLibraryState>();
const stateOf = (editor: Editor): EditorLibraryState => {
  let st = editorStates.get(editor);
  if (!st) {
    st = { listeners: new Set() };
    editorStates.set(editor, st);
  }
  return st;
};

export const getLibraryContext = (editor?: Editor): LibraryContext => {
  if (editor) {
    const st = editorStates.get(editor);
    if (st?.context !== undefined) return st.context;
  }
  return defaultState.context;
};

export function setLibraryContext(next: LibraryContext, editor?: Editor) {
  const copy = { ...next };
  if (editor) {
    const st = stateOf(editor);
    st.context = copy;
    st.listeners.forEach((fn) => fn(copy));
    return;
  }
  defaultState.context = copy;
  defaultState.listeners.forEach((fn) => fn(copy));
}

export function onLibraryContext(fn: (ctx: LibraryContext) => void, editor?: Editor) {
  if (!editor) {
    defaultState.listeners.add(fn);
    return () => defaultState.listeners.delete(fn);
  }
  const st = stateOf(editor);
  st.listeners.add(fn);
  // If this editor hasn't set an isolated context yet, also follow default updates.
  const onDefault = (ctx: LibraryContext) => {
    if (st.context === undefined) fn(ctx);
  };
  defaultState.listeners.add(onDefault);
  const off = () => {
    st.listeners.delete(fn);
    defaultState.listeners.delete(onDefault);
  };
  editor.on?.('destroy', off);
  return off;
}

/** A number from an HTML attribute (`width="120"`), or undefined. */
const attrNumber = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}=["']?(\\d+(?:\\.\\d+)?)(?:px)?["'\\s>]`, 'i').exec(tag);
  return m ? Number(m[1]) : undefined;
};

/**
 * Project-relative image paths → canvas URLs (exports keep the paths).
 *
 * `cid:` references (`cid:logo`, imported emails) show their project image
 * (`assets/logo.png`); until that file exists, a labelled placeholder of
 * the image's size. Canvas and previews only: the source keeps `cid:logo`.
 * `context`: another project's than the open one.
 */
export function resolveAssets(html: string, editor?: Editor, { assetUrl }: LibraryContext = getLibraryContext(editor)): string {
  const has = (path: string) => !!assetUrl?.(path);
  const cidUrl = (ref: string) => {
    const path = assetUrl && assetForCid(ref, has);
    return (path && assetUrl!(path)) || undefined;
  };
  if (/cid:/i.test(html)) {
    html = html
      // Images: the placeholder takes the <img>'s own size.
      .replace(/<img\b[^>]*>/gi, (tag) =>
        tag.replace(/(\ssrc=)(["'])(cid:[^"']+)\2/i, (_m, a, q, ref) => `${a}${q}${cidUrl(ref) || cidPlaceholder(ref, attrNumber(tag, 'width'), attrNumber(tag, 'height'))}${q}`),
      )
      .replace(/(\s(?:src|background)=["'])(cid:[^"']+)(["'])/gi, (_m, a, ref, z) => `${a}${cidUrl(ref) || cidPlaceholder(ref)}${z}`);
    html = mapCssUrls(html, (ref) => (/^\s*cid:/i.test(ref) ? cidUrl(ref) || cidPlaceholder(ref) : undefined));
  }
  if (!assetUrl) return html;
  html = html.replace(/(\s(?:src|background|href)=["'])(\.?\/?assets\/[^"']+)(["'])/g, (m, a, path, z) => {
    const url = assetUrl(assetPath(path));
    return url ? `${a}${url}${z}` : m;
  });
  return mapCssUrls(html, (ref) => (isAssetRef(ref) ? assetUrl(assetPath(ref)) : undefined));
}

/** Can a page load it: an address, not a name, a missing project file or template code (the canvas's rule too, `canvasSrc`). */
const isLoadable = (src: string) => /^\s*(data:|blob:)/i.test(src) || (/^\s*https?:/i.test(src) && !/\$!?\{?[a-z_]|#(if|set|foreach)\b|\{\{/i.test(src));

/**
 * Pictures with nothing to load yet (a new image, a file that isn't there, a
 * variable without a value) as the canvas shows them: a stand-in of their
 * size. An `<img src="">` has no height, so the email would look empty. Run
 * after `resolveAssets`, for showing only.
 */
export function standInImages(html: string): string {
  return html.replace(/<img\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi, (tag) => {
    const m = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const src = m ? m[1] ?? m[2] : '';
    if (isLoadable(src)) return tag;
    const width = attrNumber(tag, 'width');
    const url = placeholderImage(width ?? 120, attrNumber(tag, 'height') ?? width ?? 80, { seed: src });
    return m ? tag.replace(m[0], () => ` src="${url}"`) : tag.replace(/^<img/i, (t) => `${t} src="${url}"`);
  });
}

/** The URL a thumbnail shows for an image source (`cid:` → project image or placeholder). */
export function displayAssetUrl(src: string, editor?: Editor, width?: number, height?: number): string {
  if (!/^\s*cid:/i.test(src)) {
    const { assetUrl } = getLibraryContext(editor);
    return (isAssetRef(src) && assetUrl?.(assetPath(src))) || src;
  }
  const { assetUrl } = getLibraryContext(editor);
  const path = assetUrl && assetForCid(src, (p) => !!assetUrl(p));
  return (path && assetUrl!(path)) || cidPlaceholder(src, width, height);
}

/** What the app can do with the library (set by the workspace). */
export interface LibraryActions {
  /** Make a `.mah` component (`components/<name>.mah`) from source; resolves with its file name. */
  createMahComponent?(name: string, src: string): Promise<string>;
  /** Write one of the project's files (`components/Card.mah`, `library/styles/a.scss`), or delete it (undefined). */
  saveFile?(path: string, src: string | undefined): void;
  /** Is it the shared library's, which other projects use too? */
  isShared?(path: string): boolean;
  /** Store an image in the project's `assets/`; resolves with its path (`assets/name.png`). */
  addAsset?(file: File): Promise<string>;
  /** A new email of the open project, from `.mah` source, opened; resolves with its name. */
  importEmail?(name: string, src: string): Promise<string>;
  /** Merge settings into the project's `project.json` (lint rules, saved links…). */
  saveProjectSettings?(patch: Record<string, unknown>): Promise<void>;
}

export const getLibraryActions = (editor?: Editor): LibraryActions | null => {
  if (editor) {
    const st = editorStates.get(editor);
    if (st && st.actions !== undefined) return st.actions;
  }
  return defaultState.actions;
};
export function setLibraryActions(next: LibraryActions | null, editor?: Editor) {
  if (editor) stateOf(editor).actions = next;
  else defaultState.actions = next;
}
