/**
 * The inline part of Error Lens, for any Monaco editor: each line with
 * problems (Monaco markers, whoever set them) is tinted, with a gutter icon
 * and the worst message after its code. Follows the editor's model.
 */
import { summarizeLine } from './diagnostics';

export interface LineLensOptions {
  /** Icons in the glyph margin (default on). */
  glyphs?: boolean;
  /** Markers to leave out. */
  keep?: (marker: any) => boolean;
  /** The markers just drawn. */
  onRender?: (markers: any[]) => void;
}

let seq = 0;
const MAX_MSG = 160;

const cssString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"`;

export function attachLineLens(monaco: any, codeEditor: any, opts: LineLensOptions = {}): { dispose: () => void } {
  const id = ++seq;
  const Sev = monaco.MarkerSeverity;
  // Inline messages are CSS ::after content: they never wrap or shift the code.
  const sheet = document.createElement('style');
  sheet.setAttribute('data-mjml-lens', String(id));
  document.head.appendChild(sheet);
  let decorations: string[] = [];
  let disposed = false;

  const render = () => {
    const model = codeEditor.getModel?.();
    if (disposed || !model) return;
    const all = monaco.editor.getModelMarkers({ resource: model.uri }).filter((m: any) => m.severity >= Sev.Warning && (opts.keep?.(m) ?? true));
    const byLine = new Map<number, any[]>();
    all.forEach((m: any) => {
      const list = byLine.get(m.startLineNumber) || [];
      list.push(m);
      byLine.set(m.startLineNumber, list);
    });
    const rules: string[] = [];
    const decos: any[] = [];
    let n = 0;
    byLine.forEach((markers, line) => {
      if (line > model.getLineCount()) return;
      const top = summarizeLine(markers)!;
      const kind = top.severity >= Sev.Error ? 'error' : 'warning';
      // No source label: the tint, the squiggle and the hover say which check it is.
      let text = top.message;
      if (text.length > MAX_MSG) text = `${text.slice(0, MAX_MSG - 1)}…`;
      if (top.count > 1) text += `  (+${top.count - 1})`;
      const cls = `mjml-lens-m${id}-${n++}`;
      rules.push(`.${cls}::after { content: ${cssString(text)}; }`);
      const end = model.getLineMaxColumn(line);
      decos.push({
        range: new monaco.Range(line, 1, line, end),
        options: {
          isWholeLine: true,
          className: `mjml-lens-line mjml-lens-line--${kind}`,
          stickiness: 1,
        },
      });
      // Icon on the first row only (a whole-line range repeats it on wrapped rows).
      if (opts.glyphs !== false) {
        decos.push({
          range: new monaco.Range(line, 1, line, 1),
          options: {
            glyphMarginClassName: `mjml-lens-glyph mjml-lens-glyph--${kind}`,
            glyphMarginHoverMessage: { value: markers.map((m: any) => m.message).join('\n\n') },
          },
        });
      }
      decos.push({
        range: new monaco.Range(line, end, line, end),
        options: { afterContentClassName: `mjml-lens-msg mjml-lens-msg--${kind} ${cls}`, showIfCollapsed: true },
      });
    });
    sheet.textContent = rules.join('\n');
    decorations = codeEditor.deltaDecorations(decorations, decos);
    opts.onRender?.(all);
  };

  const subs = [
    monaco.editor.onDidChangeMarkers((uris: any[]) => {
      const uri = String(codeEditor.getModel?.()?.uri);
      uris.some((u) => String(u) === uri) && render();
    }),
    // Monaco drops an editor's decorations with the model it leaves.
    codeEditor.onDidChangeModel?.(() => {
      decorations = [];
      render();
    }),
  ];
  render();

  return {
    dispose: () => {
      disposed = true;
      subs.forEach((s) => s?.dispose?.());
      try {
        codeEditor.deltaDecorations(decorations, []);
      } catch {
        // editor already gone
      }
      sheet.remove();
    },
  };
}
