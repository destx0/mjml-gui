/**
 * Template code inside text (`Hi $lead.FirstName`, `{{my.Token}}`,
 * `#if($x)…#end`) is tinted on the canvas with the CSS Custom Highlight API:
 * no extra elements, so editing the text works as usual.
 */
import type { Editor } from 'grapesjs';
import { getTemplateLanguage } from '.';
import { hasTemplateSyntax } from './transform';

/**
 * Two variants per kind: dark text on a light tint for light backgrounds, light
 * text on a stronger tint for dark ones (a dark hero would otherwise swallow
 * the tokens). Highlights can't depend on context, so each range is filed
 * under the variant that matches the background behind its text.
 */
export const HIGHLIGHT_CANVAS_CSS = `
html.mjml-previewing ::highlight(tpl-ref), html.mjml-previewing ::highlight(tpl-dir), html.mjml-previewing ::highlight(tpl-comment),
html.mjml-previewing ::highlight(tpl-ref-on-dark), html.mjml-previewing ::highlight(tpl-dir-on-dark), html.mjml-previewing ::highlight(tpl-comment-on-dark),
html.mjml-hide-vm ::highlight(tpl-ref), html.mjml-hide-vm ::highlight(tpl-dir), html.mjml-hide-vm ::highlight(tpl-comment),
html.mjml-hide-vm ::highlight(tpl-ref-on-dark), html.mjml-hide-vm ::highlight(tpl-dir-on-dark), html.mjml-hide-vm ::highlight(tpl-comment-on-dark) { background-color: transparent; color: inherit; text-decoration: none; }
::highlight(tpl-ref) { background-color: rgba(127, 187, 179, .3); color: #1d4f49; text-decoration: underline dotted rgba(36, 95, 88, .6); }
::highlight(tpl-dir) { background-color: rgba(214, 153, 182, .26); color: #5c2d48; }
::highlight(tpl-comment) { color: #6f736e; }
::highlight(tpl-ref-on-dark) { background-color: rgba(127, 187, 179, .34); color: #e3fffa; text-decoration: underline dotted rgba(227, 255, 250, .7); }
::highlight(tpl-dir-on-dark) { background-color: rgba(230, 160, 195, .34); color: #ffe6f3; }
::highlight(tpl-comment-on-dark) { color: #c4c8c2; }
`;

type Rgba = [number, number, number, number];
const parseRgb = (value: string): Rgba | null => {
  const m = value.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, a = '1'] = m[1].split(/[\s,/]+/).filter(Boolean);
  return [parseFloat(r), parseFloat(g), parseFloat(b), parseFloat(a)];
};
/** Relative luminance (0 black … 1 white). */
const luminance = ([r, g, b]: Rgba) => {
  const ch = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
};

/**
 * Is the background behind `el` dark? Walks up to the first opaque
 * background (section colors sit on wrapping divs/tds); without one,
 * light text is taken as the sign of a dark background.
 */
export function onDarkBackground(el: Element | null, win: Window): boolean {
  const start = el;
  for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
    const style = win.getComputedStyle(node);
    const bg = parseRgb(style.backgroundColor);
    if (bg && bg[3] >= 0.5) return luminance(bg) < 0.3;
    const attr = (node as HTMLElement).getAttribute?.('bgcolor');
    if (attr && /^#[0-9a-f]{3,6}$/i.test(attr)) {
      let hex = attr.slice(1);
      if (hex.length === 3) hex = hex.replace(/./g, '$&$&');
      const n = parseInt(hex, 16);
      return luminance([(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]) < 0.3;
    }
  }
  const color = start ? parseRgb(win.getComputedStyle(start).color) : null;
  return !!color && luminance(color) > 0.6;
}

export default function mountTemplateHighlights(editor: Editor) {
  const lang = getTemplateLanguage(editor);
  if (!lang) return;
  let observer: MutationObserver | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const paint = () => {
    timer = null;
    let doc: Document | undefined;
    let win: any;
    try {
      doc = editor.Canvas.getDocument?.() as Document | undefined;
      win = editor.Canvas.getWindow?.();
    } catch {
      return;
    }
    const registry = win?.CSS?.highlights;
    const Highlight = win?.Highlight;
    if (!doc || !doc.body || !registry || !Highlight) return;
    const d = doc;
    const groups: Record<string, Range[]> = {};
    const add = (name: string, range: Range) => (groups[name] = groups[name] || []).push(range);
    const darkCache = new Map<Element, boolean>();
    const walker = doc.createTreeWalker(doc.body, 4 /* SHOW_TEXT */, {
      acceptNode: (node: Node) =>
        (node.parentElement?.closest('.mjtpl, style, script') ? 2 /* REJECT */ : hasTemplateSyntax(lang, node.nodeValue || '') ? 1 /* ACCEPT */ : 3) as number,
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue || '';
      const parent = node.parentElement;
      let dark = false;
      if (parent) {
        if (!darkCache.has(parent)) darkCache.set(parent, onDarkBackground(parent, win));
        dark = !!darkCache.get(parent);
      }
      const suffix = dark ? '-on-dark' : '';
      lang.lex(text).forEach((t) => {
        if (t.kind === 'text') return;
        const range = d.createRange();
        range.setStart(node!, t.start);
        range.setEnd(node!, t.end);
        add(`${t.kind === 'reference' || t.kind === 'token' ? 'tpl-ref' : t.kind === 'comment' ? 'tpl-comment' : 'tpl-dir'}${suffix}`, range);
      });
    }
    ['tpl-ref', 'tpl-dir', 'tpl-comment'].forEach((name) => {
      registry.set(name, new Highlight(...(groups[name] || [])));
      registry.set(`${name}-on-dark`, new Highlight(...(groups[`${name}-on-dark`] || [])));
    });
  };
  const schedule = () => {
    if (!timer) timer = setTimeout(paint, 120);
  };

  const watch = () => {
    observer?.disconnect();
    const doc = editor.Canvas.getDocument?.() as Document | undefined;
    if (!doc?.body || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver(schedule);
    observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
    schedule();
  };
  let watchTimer: ReturnType<typeof setTimeout> | undefined;
  const watchSoon = (ms = 0) => {
    clearTimeout(watchTimer);
    watchTimer = setTimeout(watch, ms);
  };
  editor.on('canvas:frame:load', () => watchSoon());
  editor.onReady(() => watchSoon(100));
  editor.on('destroy', () => {
    observer?.disconnect();
    timer && clearTimeout(timer);
    clearTimeout(watchTimer);
  });
}
