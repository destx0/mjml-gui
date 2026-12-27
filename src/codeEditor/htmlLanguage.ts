/**
 * Monaco's HTML, made for email templates (registered once, for every HTML
 * model):
 * - Format is ours, the Velocity-safe one (Monaco's js-beautify is off).
 * - The outline (the symbols sticky scroll pins) is the email's sections,
 *   `#if`/`#foreach` and Outlook conditionals (outline.ts), not every tag.
 * - Velocity branches, Outlook conditionals and comment regions fold, on
 *   top of the tags Monaco folds.
 * - Classes link to their CSS: Ctrl+Click a class for its rules (a selector's
 *   class for its elements), Shift+F12 for every use, F2 to rename it in all
 *   of them; hovering a class shows its rules, hovering a selector how many elements it matches.
 */
import { htmlCompletionsAt } from './completions';
import { classAt, classRenameProblem, cssIndex, queryable, rulesOfClass, ruleSource, selectorAt, usesOfClass } from './cssClasses';
import { registerCompletions } from './mahLanguage';
import { OutlineKind, OutlineNode, buildOutline, velocityFolds } from './outline';
import { sourceTags } from './sourceTags';

/** How many elements a selector matches (Studio answers from its preview); null: can't tell. */
export type CssMatcher = (query: string) => { count: number; where: 'preview' | 'source' } | null;
let matcher: CssMatcher | null = null;
/** Studio sets it while it is open: selector hovers then say how many elements match. */
export function setCssMatcher(fn: CssMatcher | null) {
  matcher = fn;
}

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
    // Ours does the tags too: Monaco's own would answer first, and knows no classes.
    rename: false,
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
    component: S.Module ?? 1,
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
  registerCssLinks(L);
  registerCompletions(monaco, 'html', htmlCompletionsAt);
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function registerCssLinks(L: any) {
  const rangeOf = (model: any, a: number, b: number) => {
    const s = model.getPositionAt(a);
    const e = model.getPositionAt(b);
    return { startLineNumber: s.lineNumber, startColumn: s.column, endLineNumber: e.lineNumber, endColumn: e.column };
  };
  const at = (model: any, position: any) => {
    const text: string = model.getValue();
    return { text, index: cssIndex(text), offset: model.getOffsetAt(position) };
  };
  L.registerDefinitionProvider?.('html', {
    provideDefinition(model: any, position: any) {
      const { index, offset } = at(model, position);
      const c = classAt(index, offset);
      if (!c) return null;
      // A class in the markup goes to its rules; a class in a selector to the elements that have it.
      const to = c.where === 'attr' ? index.selectorClasses.filter((s) => s.name === c.name) : index.uses.filter((u) => u.name === c.name);
      return to.map((t) => ({ uri: model.uri, range: rangeOf(model, t.start, t.end) }));
    },
  });
  L.registerReferenceProvider?.('html', {
    provideReferences(model: any, position: any) {
      const { index, offset } = at(model, position);
      const c = classAt(index, offset);
      if (!c) return null;
      return usesOfClass(index, c.name).map((u) => ({ uri: model.uri, range: rangeOf(model, u.start, u.end) }));
    },
  });
  const tagAt = (text: string, offset: number) => sourceTags(text).find((t) => offset >= t.nameFrom && offset <= t.nameTo);
  L.registerRenameProvider?.('html', {
    resolveRenameLocation(model: any, position: any) {
      const { text, index, offset } = at(model, position);
      const c = classAt(index, offset);
      if (c) return { range: rangeOf(model, c.start, c.end), text: c.name };
      const tag = tagAt(text, offset);
      if (tag) return { range: rangeOf(model, tag.nameFrom, tag.nameTo), text: text.slice(tag.nameFrom, tag.nameTo) };
      return { range: rangeOf(model, offset, offset), text: '', rejectReason: 'Rename works on a class or a tag' };
    },
    provideRenameEdits(model: any, position: any, name: string) {
      const { text, index, offset } = at(model, position);
      const c = classAt(index, offset);
      const tag = c ? undefined : tagAt(text, offset);
      if (tag) {
        const tagName = name.trim();
        if (!/^[A-Za-z][\w:-]*$/.test(tagName)) return { edits: [], rejectReason: `“${tagName}” can’t be a tag` };
        const versionId = model.getVersionId?.();
        return { edits: [tag, tag.mate].flatMap((t) => (t ? [{ resource: model.uri, versionId, textEdit: { range: rangeOf(model, t.nameFrom, t.nameTo), text: tagName } }] : [])) };
      }
      const to = name.trim().replace(/^\./, '');
      if (!c || to === c.name) return { edits: [] };
      const why = classRenameProblem(index, c.name, to);
      if (why) return { edits: [], rejectReason: why };
      const versionId = model.getVersionId?.();
      return { edits: usesOfClass(index, c.name).map((u) => ({ resource: model.uri, versionId, textEdit: { range: rangeOf(model, u.start, u.end), text: to } })) };
    },
  });
  L.registerHoverProvider?.('html', {
    provideHover(model: any, position: any) {
      const { text, index, offset } = at(model, position);
      const c = classAt(index, offset);
      if (c?.where === 'attr') {
        const rules = rulesOfClass(index, c.name);
        const users = index.uses.filter((u) => u.name === c.name).length;
        const head = `**.${c.name}** · ${rules.length ? plural(rules.length, 'rule') : 'no rule in this file’s `<style>`'} · used by ${plural(users, 'element')}`;
        const shown = rules.slice(0, 4).map((r) => ruleSource(text, r));
        const more = rules.length > 4 ? `\n/* +${rules.length - 4} more: Ctrl+Click */` : '';
        const contents = [{ value: head }];
        if (shown.length) contents.push({ value: '```css\n' + shown.join('\n') + more + '\n```' });
        contents.push({ value: rules.length ? 'Ctrl+Click: go to the rule · Shift+F12: every use · F2: rename' : 'Shift+F12: every use · F2: rename' });
        return { range: rangeOf(model, c.start, c.end), contents };
      }
      const hit = selectorAt(index, offset);
      if (!hit) return null;
      const { rule, part } = hit;
      const q = queryable(part.text);
      const lines: string[] = [];
      const m = q ? matcher?.(q.query) : null;
      if (!q) lines.push(`\`${part.text}\` matches no element of a static page`);
      else if (m) {
        const where = m.where === 'preview' ? ' in the preview' : ' in the source';
        lines.push(m.count ? `\`${part.text}\` matches **${plural(m.count, 'element')}**${where}${m.where === 'preview' ? ' (outlined)' : ''}` : `No element matches \`${part.text}\``);
        if (q.ignored.length) lines.push(`${q.ignored.map((x) => `\`${x}\``).join(', ')} left out: the elements it styles in that state`);
      }
      if (rule.media.length) lines.push(`Only inside \`${rule.media.join(' › ')}\``);
      if (c) {
        const users = index.uses.filter((u) => u.name === c.name).length;
        lines.push(`.${c.name} is in ${plural(users, 'class attribute')} · Ctrl+Click: go to them · Shift+F12: every use · F2: rename`);
      }
      return lines.length ? { range: rangeOf(model, part.start, part.end), contents: lines.map((value) => ({ value })) } : null;
    },
  });
}
