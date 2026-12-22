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
const MAX_RULES = 400;

const cssString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"`;

export function attachLineLens(monaco: any, codeEditor: any, opts: LineLensOptions = {}): { dispose: () => void } {
  const id = ++seq;
  const Sev = monaco.MarkerSeverity;
  // Inline messages are CSS ::after content: they never wrap or shift the code.
  const sheet = document.createElement('style');
  sheet.setAttribute('data-mjml-lens', String(id));
  document.head.appendChild(sheet);
  let decorations: string[] = [];
  /** One CSS rule per message, kept: a render only adds the new ones. */
  const classOf = new Map<string, string>();
  const messageClass = (text: string) => {
    let cls = classOf.get(text);
    if (!cls) {
      cls = `mjml-lens-m${id}-${++messages}`;
      classOf.set(text, cls);
      sheet.append(`.${cls}::after { content: ${cssString(text)}; }\n`);
    }
    return cls;
  };
  let messages = 0;
  /** What is on screen, at which version of the text. */
  let shown = '';
  let disposed = false;

  const render = () => {
    const model = codeEditor.getModel?.();
    if (disposed || !model) return;
    const all = monaco.editor.getModelMarkers({ resource: model.uri }).filter((m: any) => m.severity >= (Sev.Info ?? Sev.Warning) && (opts.keep?.(m) ?? true));
    const byLine = new Map<number, any[]>();
    all.forEach((m: any) => {
      const list = byLine.get(m.startLineNumber) || [];
      list.push(m);
      byLine.set(m.startLineNumber, list);
    });
    if (classOf.size > MAX_RULES) {
      classOf.clear();
      sheet.textContent = '';
    }
    let key = String(model.getVersionId?.());
    const decos: any[] = [];
    byLine.forEach((markers, line) => {
      if (line > model.getLineCount()) return;
      const top = summarizeLine(markers)!;
      const kind = top.severity >= Sev.Error ? 'error' : top.severity >= Sev.Warning ? 'warning' : 'info';
      // No source label: the tint, the squiggle and the hover say which check it is.
      let text = top.message;
      if (text.length > MAX_MSG) text = `${text.slice(0, MAX_MSG - 1)}…`;
      if (top.count > 1) text += `  (+${top.count - 1})`;
      const cls = messageClass(text);
      const end = model.getLineMaxColumn(line);
      key += `|${line}:${kind}:${cls}`;
      decos.push({
        range: new monaco.Range(line, 1, line, end),
        options: {
          isWholeLine: true,
          className: `mjml-lens-line mjml-lens-line--${kind}`,
          stickiness: 1,
        },
      });
      // Icon on the first row only (a whole-line range repeats it on wrapped rows).
      if (opts.glyphs !== false && kind !== 'info') {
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
    if (key !== shown) {
      shown = key;
      decorations = codeEditor.deltaDecorations(decorations, decos);
    }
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
      shown = '';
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
