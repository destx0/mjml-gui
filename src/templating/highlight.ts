/**
 * Template code inside text (`Hi $lead.FirstName`, `{{my.Token}}`,
 * `#if($x)…#end`) is tinted on the canvas with the CSS Custom Highlight API:
 * no extra elements, so editing the text works as usual.
 */
import type { Editor } from 'grapesjs';
import { getTemplateLanguage } from '.';

export const HIGHLIGHT_CANVAS_CSS = `
::highlight(tpl-ref) { background-color: rgba(127, 187, 179, .3); color: #245f58; }
::highlight(tpl-dir) { background-color: rgba(214, 153, 182, .26); color: #6d3a58; }
::highlight(tpl-comment) { color: #7d817c; }
`;

export default function mountTemplateHighlights(editor: Editor) {
  const lang = getTemplateLanguage();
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
    const refs: Range[] = [];
    const dirs: Range[] = [];
    const comments: Range[] = [];
    const walker = doc.createTreeWalker(doc.body, 4 /* SHOW_TEXT */, {
      acceptNode: (node: Node) =>
        (node.parentElement?.closest('.mjtpl, style, script') ? 2 /* REJECT */ : /[#$]|\{\{/.test(node.nodeValue || '') ? 1 /* ACCEPT */ : 3) as number,
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue || '';
      lang.lex(text).forEach((t) => {
        if (t.kind === 'text') return;
        const range = d.createRange();
        range.setStart(node!, t.start);
        range.setEnd(node!, t.end);
        (t.kind === 'reference' || t.kind === 'token' ? refs : t.kind === 'comment' ? comments : dirs).push(range);
      });
    }
    registry.set('tpl-ref', new Highlight(...refs));
    registry.set('tpl-dir', new Highlight(...dirs));
    registry.set('tpl-comment', new Highlight(...comments));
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
  editor.on('canvas:frame:load', () => setTimeout(watch));
  editor.onReady(() => setTimeout(watch, 100));
  editor.on('destroy', () => {
    observer?.disconnect();
    timer && clearTimeout(timer);
  });
}
