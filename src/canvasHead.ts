/**
 * Keeps the canvas faithful to the email's `<mj-head>`:
 *
 * - `<mj-attributes>` (mj-all, mj-class, tag defaults) apply to every
 *   element compile (see `setDocumentAttributes`); when they change, the
 *   body re-renders.
 * - Web fonts the email uses (MJML's defaults like Ubuntu, `<mj-font>`, the
 *   plugin's `fonts` option) are linked into the canvas, so the canvas shows
 *   the same font as the preview and the inbox instead of a fallback.
 */
import type { Component, Editor } from 'grapesjs';
import { getDocumentAttributes, getLibraryContext, setDocumentAttributes } from './library/context';

/** Fonts MJML links by itself when an email uses them (mjml-core defaults). */
export const MJML_DEFAULT_FONTS: Record<string, string> = {
  'Open Sans': 'https://fonts.googleapis.com/css?family=Open+Sans:300,400,500,700',
  'Droid Sans': 'https://fonts.googleapis.com/css?family=Droid+Sans:300,400,500,700',
  Lato: 'https://fonts.googleapis.com/css?family=Lato:300,400,500,700',
  Roboto: 'https://fonts.googleapis.com/css?family=Roboto:300,400,500,700',
  Ubuntu: 'https://fonts.googleapis.com/css?family=Ubuntu:300,400,500,700',
};

const headOf = (editor: Editor) => {
  const mjml = editor.getWrapper()?.findType('mjml')[0] as Component | undefined;
  return mjml?.components().find((c: Component) => c.get('type') === 'mj-head');
};

/** Inner MJML of the email's `<mj-attributes>` blocks. */
export function readDocumentAttributes(editor: Editor): string {
  const head = headOf(editor);
  if (!head) return '';
  return head
    .components()
    .filter((c: Component) => c.get('type') === 'mj-attributes')
    .map((c: Component) => c.components().map((child: Component) => child.toHTML()).join(''))
    .join('');
}

/** Font name → stylesheet URL for every web font the email mentions. */
export function usedFonts(editor: Editor, extra: Record<string, string> = {}): Record<string, string> {
  const known: Record<string, string> = { ...MJML_DEFAULT_FONTS, ...extra };
  headOf(editor)
    ?.components()
    .forEach((c: Component) => {
      if (c.get('type') !== 'mj-font') return;
      const { name, href } = c.getAttributes();
      if (name && href) known[name] = href;
    });
  // Every font-family value in the email, its attributes and presets.
  const docAttrs = getDocumentAttributes(editor);
  const families: string[] = [docAttrs, getLibraryContext(editor).presets || ''];
  editor.getWrapper()?.onAll((c: Component) => {
    const ff = c.getAttributes?.()['font-family'];
    ff && families.push(String(ff));
  });
  const text = families.join(' ');
  const used: Record<string, string> = {};
  Object.keys(known).forEach((name) => {
    if (new RegExp(`(^|[\\s,'"])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[\\s,'"])`, 'i').test(text)) used[name] = known[name];
  });
  // MJML's text, button… default to Ubuntu unless an mj-all sets a font.
  if (!/font-family/.test(docAttrs)) used.Ubuntu = MJML_DEFAULT_FONTS.Ubuntu;
  return used;
}

export default function mountCanvasHead(editor: Editor, opts: { fonts?: Record<string, string> } = {}) {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const linkFonts = () => {
    let doc: Document | undefined;
    try {
      doc = editor.Canvas.getDocument?.() as Document | undefined;
    } catch {
      return;
    }
    if (!doc?.head) return;
    const fonts = usedFonts(editor, opts.fonts || {});
    Object.keys(fonts).forEach((name) => {
      const href = fonts[name];
      if (doc!.head.querySelector(`link[data-mjml-font][href="${CSS.escape(href)}"]`)) return;
      const link = doc!.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.setAttribute('data-mjml-font', name);
      doc!.head.appendChild(link);
    });
  };

  const rerenderBody = () => {
    editor.getWrapper()?.onAll((c: Component) => {
      const view = c.view as any;
      if (view?.rerender && String(c.get('type')).startsWith('mj-') && !c.closestType('mj-head')) view.rerender();
    });
  };

  let alive = true;
  editor.on('destroy', () => {
    alive = false;
    timer && clearTimeout(timer);
  });

  const sync = () => {
    timer = null;
    if (!alive || !editor.Components) return;
    const next = readDocumentAttributes(editor);
    if (next !== getDocumentAttributes(editor)) {
      setDocumentAttributes(next, editor);
      rerenderBody();
    }
    linkFonts();
  };
  const schedule = () => {
    if (alive && !timer) timer = setTimeout(sync, 150);
  };

  // Follow edits inside <mj-head> (and loads/imports, which add a new tree).
  editor.on('component:add', schedule);
  // A removed component has no parent left to tell where it was: re-read
  // (cheap, debounced; the body only re-renders when the head changed).
  editor.on('component:remove', schedule);
  editor.on('component:update', (cmp: Component) => {
    if (cmp?.closestType?.('mj-head') || cmp?.get?.('type') === 'mj-head') schedule();
    else if (cmp?.getAttributes?.()['font-family']) schedule();
  });
  editor.on('canvas:frame:load', () => setTimeout(linkFonts));
  editor.onReady(sync);
}
