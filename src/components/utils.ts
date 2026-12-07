import type { Editor } from 'grapesjs';
import { MJMLParsingOptions } from "mjml-core";
import { MjmlParser } from "./parser";
import { expandIconCards } from "./iconCardMjml";
import { expandComponents, expandLibrary, injectPresets, LibraryContext } from "../library/context";
import { vmCommentsToMjml } from "../templating/transform";

export const isComponentType = (type: string) => (el: Element) => (el.tagName || '').toLowerCase() === type;

export type MjmlConvertOptions = Partial<MJMLParsingOptions> & {
  /** Override the editor's library context, or `false` to skip expansion. */
  library?: LibraryContext | false;
};

export function mjmlConvert(
  parser: MjmlParser,
  mjml: string,
  fonts: Record<string, string>,
  opts: MjmlConvertOptions = {},
  editor?: Editor,
) {
  const { library, ...rest } = opts;
  const options: MJMLParsingOptions = {
    useMjmlConfigOptions: false,
    mjmlConfigPath: undefined,
    filePath: undefined,
    ...rest,
  };

  // Check that fonts parameter is not empty for add to options
  if (fonts && (Object.keys(fonts).length > 0 && fonts.constructor === Object)) {
    // @ts-ignore
    options.fonts = fonts;
  }

  // Library (linked components, presets), then custom components
  // (e.g. <mj-icon-card>) become standard MJML first.
  let expanded = mjml;
  if (typeof mjml === 'string') {
    if (library === undefined) expanded = expandLibrary(mjml, editor);
    else if (library !== false) expanded = injectPresets(expandComponents(mjml, library.components || {}), library.presets || '');
  }
  // VM comments (`<!--[vm #if(…)]-->`) back to plain directives.
  if (typeof expanded === 'string') expanded = vmCommentsToMjml(expanded);
  const source = typeof expanded === 'string'
    ? expandIconCards(expanded, (src) => parser(src, { ...options, keepComments: true } as MJMLParsingOptions))
    : expanded;

  return parser(source, options);
}

export const componentsToQuery = (cmps: string | string[]): string => {
  const cmpsArr = Array.isArray(cmps) ? cmps : [cmps];
  return cmpsArr.map(cmp => `[data-gjs-type="${cmp}"]`).join(', ');
};

export const getName = (editor: Editor, name: string): string => {
  return editor.I18n.t(`grapesjs-mjml.components.names.${name}`);
};

export function debounce<T extends (...params: any) => any>(clb: T, wait: number) {
  let timeout: NodeJS.Timeout;
  return function(this: any, ...args: IArguments[]) {
    clearTimeout(timeout);
    timeout = setTimeout(() => {
      clearTimeout(timeout);
      clb.apply(this, args);
    }, wait);
  } as T;
}
const frameCss = new WeakMap<Document, Set<string>>();
const pendingCss = new WeakMap<Editor, Set<string>>();
const writeCss = (doc: Document, css: string) => {
  let seen = frameCss.get(doc);
  if (!seen) frameCss.set(doc, (seen = new Set()));
  if (seen.has(css)) return;
  seen.add(css);
  const style = doc.createElement('style');
  style.setAttribute('data-mjml-frame-css', '');
  style.textContent = css;
  doc.head.appendChild(style);
};
/**
 * Compiled helper CSS (column widths, navbar hamburger) for the canvas
 * frame: one <style> per distinct rule set — not CSS rules added to the
 * editor (and its undo history) on every render.
 */
export function addFrameCss(editor: Editor, css: string) {
  if (!css.trim()) return;
  const doc = editor.Canvas.getDocument?.();
  if (doc?.head) return writeCss(doc, css);
  // Frame not loaded yet: write once it is.
  let pending = pendingCss.get(editor);
  if (!pending) {
    pendingCss.set(editor, (pending = new Set()));
    editor.on('canvas:frame:load', ({ window: win }: { window?: Window } = {}) => {
      const d = win?.document;
      d?.head && pending!.forEach((c) => writeCss(d, c));
    });
  }
  pending.add(css);
}
