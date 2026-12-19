/**
 * Monaco's HTML, made for email templates (registered once, for every HTML
 * model):
 * - Format is Studio's Velocity-safe one (Monaco's js-beautify is off).
 * - The outline (the symbols sticky scroll pins) is the email's sections,
 *   `#if`/`#foreach` and Outlook conditionals (outline.ts), not every tag.
 * - Velocity branches, Outlook conditionals and comment regions fold, on
 *   top of the tags Monaco folds.
 */
import { OutlineKind, OutlineNode, buildOutline, velocityFolds } from './outline';

let registered = false;
let last: { text: string; nodes: OutlineNode[] } | null = null;

/** The outline of `text`, the last one kept (sticky scroll, the Outline panel and moves share it). */
export function outlineOf(text: string): OutlineNode[] {
  if (last && last.text === text) return last.nodes;
  const nodes = buildOutline(text);
  last = { text, nodes };
  return nodes;
}

export function registerStudioHtml(monaco: any) {
  if (registered || !monaco?.languages) return;
  registered = true;
  const L = monaco.languages;
  const defaults = L.html?.htmlDefaults;
  defaults?.setModeConfiguration?.({
    ...defaults.modeConfiguration,
    documentFormattingEdits: false,
    documentRangeFormattingEdits: false,
    documentSymbols: false,
  });
  const S = L.SymbolKind || {};
  const kindOf: Record<OutlineKind, number> = {
    section: S.Struct ?? 22,
    head: S.Module ?? 1,
    style: S.Property ?? 6,
    if: S.Boolean ?? 16,
    branch: S.Boolean ?? 16,
    loop: S.Array ?? 17,
    velocity: S.Function ?? 11,
    mso: S.Namespace ?? 2,
    region: S.Namespace ?? 2,
  };
  L.registerDocumentSymbolProvider?.('html', {
    displayName: 'Email sections',
    provideDocumentSymbols(model: any) {
      const text = model.getValue();
      const range = (a: number, b: number) => {
        const s = model.getPositionAt(a);
        const e = model.getPositionAt(b);
        return { startLineNumber: s.lineNumber, startColumn: s.column, endLineNumber: e.lineNumber, endColumn: e.column };
      };
      const toSymbol = (n: OutlineNode): any => ({
        name: n.label || n.detail,
        detail: n.detail,
        kind: kindOf[n.kind],
        tags: [],
        range: range(n.start, Math.max(n.start, n.end - 1)),
        // The line pinned by sticky scroll: the naming comment, else the tag or directive.
        selectionRange: range(n.start, n.start < n.headStart ? n.headStart : n.headEnd),
        children: n.children.map(toSymbol),
      });
      return outlineOf(text).map(toSymbol);
    },
  });
  const FK = L.FoldingRangeKind;
  L.registerFoldingRangeProvider?.('html', {
    provideFoldingRanges(model: any) {
      return velocityFolds(model.getValue()).map((f) => ({
        start: f.start,
        end: f.end,
        kind: f.kind === 'region' ? FK?.Region : f.kind === 'comment' ? FK?.Comment : undefined,
      }));
    },
  });
}
