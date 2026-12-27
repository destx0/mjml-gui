/**
 * Velocity in the code view, as it is (`#if(…)`) or in a comment (`<!--[vm #if(…)]-->`):
 *
 * - a comment that is Velocity gets a faint tint and a mark in the scrollbar;
 * - each block's directives have the colour of its depth, as its bracket beside the email does;
 * - the cursor on #if / #else / #end lights up the whole chain;
 * - a long block's `#end` comment says what it closes (`#if($lead.Tier == "Gold")`);
 * - hover tells what a directive does and where its block ends;
 * - #if…#else…#end and #foreach…#end fold (tags still fold too);
 * - `vm-if`, `vm-foreach`, `vm-set`… snippets.
 *
 * What is wrong with it is `velocityProblems` (vmBlocks.ts), shown by the Error Lens.
 * Token colors live in the Monarch grammar (grammar/velocity.ts).
 */
import { matchTagPairs, parseTagTokens } from './tagColorizer';
import { DEPTHS, depthVar } from '../ui/depthColors';
import { VELOCITY_RULER } from '../ui/monacoTheme';
import { VmScan, blockDepths, blockLabel, blockOf, directiveMarks, endLike, scanVm } from './vmBlocks';

const STYLE_ID = 'mjml-vm-style';
/** Per-editor rules for end-of-block hints (CSS `::after`: works in every Monaco). */
let hintSeq = 0;
/** Blocks this tall (lines) or more say what they close at `#end`. */
const HINT_MIN_LINES = 4;

/** The class of a directive whose block has `depth` blocks around it. */
function depthClass(depth: number) {
  return `mjml-vm-depth-${(depth % DEPTHS) + 1}`;
}

const CSS = `
.mjml-vm-line { background: color-mix(in srgb, var(--mj-override, #d699b6) 8%, transparent); }
.mjml-vm-active { background: color-mix(in srgb, var(--mj-override, #d699b6) 24%, transparent); border-radius: var(--ds-r-in); }
.mjml-vm-hint::after { color: var(--mj-fg-3, #7a8478); font-style: italic; white-space: pre; pointer-events: none; }
${Array.from({ length: DEPTHS }, (_, i) => `.${depthClass(i)} { color: var(${depthVar(i)}) !important; }`).join('\n')}
`;

function ensureStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

const KEYWORD_INFO: Record<string, string> = {
  if: 'Shows what follows only when the condition is true.',
  elseif: 'Another condition, tried when the ones before were false.',
  else: 'Shows what follows when no condition above was true.',
  end: 'Closes the block.',
  foreach: 'Repeats what follows for every item in the list.',
  set: 'Sets a variable here; prints nothing.',
  macro: 'Defines a reusable macro.',
  define: 'Defines a reusable block.',
  parse: 'Includes another template here.',
  include: 'Includes a file here, as is.',
  '##': 'A Velocity note: never in the email.',
  $: 'Prints this value here.',
};

/* ---------------- shared by every editor: hover, folding, snippets ---------------- */

const registered = new WeakSet<object>();

export function registerVmLanguageFeatures(monaco: any) {
  if (registered.has(monaco)) return;
  registered.add(monaco);
  const L = monaco.languages;
  const line = (model: any, offset: number) => model.getPositionAt(offset).lineNumber;

  L.registerHoverProvider?.('mah', {
    provideHover(model: any, position: any) {
      const offset = model.getOffsetAt(position);
      const scan = scanVm(model.getValue());
      const index = scan.directives.findIndex((d) => offset >= d.start && offset <= d.end);
      if (index < 0) return null;
      const d = scan.directives[index];
      // In the brackets, what is said is about the variable there.
      const nameEnd = d.start + (/^#\{?\w+\}?/.exec(d.code)?.[0].length ?? d.code.length);
      if (d.form === 'plain' && offset > nameEnd) return null;
      const block = blockOf(scan, index);
      const parts = [`**Velocity \`${d.keyword === '##' || d.keyword === '$' ? d.keyword : `#${d.keyword}`}\`** — ${KEYWORD_INFO[d.keyword] || 'Runs here.'}`];
      if (block) {
        const open = scan.directives[block.open];
        const from = line(model, open.start);
        if (block.close == null) parts.push(`⚠ Never closed: add \`${endLike(open)}\` after line ${from}.`);
        else {
          const to = line(model, scan.directives[block.close].start);
          parts.push(index === block.open ? `Block: lines ${from}–${to}${block.mids.length ? ` · ${block.mids.map((m) => `#${scan.directives[m].keyword}`).join(', ')}` : ''}` : `Part of \`${blockLabel(open.code)}\` (lines ${from}–${to})`);
        }
      } else if (scan.stray.includes(index)) parts.push(`⚠ No \`#if\`${d.keyword === 'end' ? ' / `#foreach`' : ''} to belong to.`);
      if (d.form === 'comment') parts.push('In the exported HTML this is plain Velocity.');
      const s = model.getPositionAt(d.start);
      const e = model.getPositionAt(d.end);
      return { range: new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column), contents: parts.map((value) => ({ value })) };
    },
  });

  L.registerFoldingRangeProvider?.('mah', {
    provideFoldingRanges(model: any) {
      const text = model.getValue();
      const ranges: { start: number; end: number; kind?: any }[] = [];
      const add = (start: number, end: number, kind?: any) => end > start && ranges.push({ start, end, kind });
      // Tags (a provider replaces indentation folding, so tags fold here too).
      const tokens = parseTagTokens(text);
      matchTagPairs(tokens).forEach((p) => add(line(model, tokens[p.openIndex].startOffset), line(model, tokens[p.closeIndex].startOffset) - 1));
      // Plain multi-line comments.
      text.replace(/<!--(?!\[vm)[\s\S]*?-->/g, (m: string, at: number) => (add(line(model, at), line(model, at + m.length)), m));
      // VM blocks, split at #else / #elseif.
      const scan = scanVm(text);
      scan.blocks.forEach((b) => {
        if (b.close == null) return;
        const stops = [b.open, ...b.mids, b.close].map((i) => line(model, scan.directives[i].start));
        for (let i = 0; i < stops.length - 1; i++) add(stops[i], stops[i + 1] - 1, L.FoldingRangeKind?.Region);
      });
      return ranges;
    },
  });

  const snippets: [string, string, string][] = [
    ['vm-if', '<!--[vm #if(${1:\\$condition})]-->\n$0\n<!--[vm #end]-->', 'Velocity #if … #end around elements'],
    ['vm-ifelse', '<!--[vm #if(${1:\\$condition})]-->\n$2\n<!--[vm #else]-->\n$0\n<!--[vm #end]-->', 'Velocity #if … #else … #end'],
    ['vm-elseif', '<!--[vm #elseif(${1:\\$condition})]-->', 'Velocity #elseif'],
    ['vm-else', '<!--[vm #else]-->', 'Velocity #else'],
    ['vm-foreach', '<!--[vm #foreach(\\$${1:item} in \\$${2:items})]-->\n$0\n<!--[vm #end]-->', 'Velocity #foreach … #end: repeat for every item'],
    ['vm-set', '<!--[vm #set(\\$${1:name} = ${2:"value"})]-->', 'Velocity #set: a variable, prints nothing'],
    ['vm-end', '<!--[vm #end]-->', 'Velocity #end'],
    ['vm-note', '<!--[vm ## ${1:note}]-->', 'Velocity note: never in the email'],
  ];
  L.registerCompletionItemProvider('mah', {
    triggerCharacters: ['['],
    provideCompletionItems(model: any, position: any) {
      const word = model.getWordUntilPosition(position);
      const before = model.getLineContent(position.lineNumber).slice(0, word.startColumn - 1);
      // Typed part of the opener (`<`, `<!--[`, `vm-`…) is replaced too.
      const typed = /(<(?:!(?:-(?:-(?:\[(?:v(?:m)?)?)?)?)?)?|vm-?)$/.exec(before)?.[0] || '';
      // Only when asked for: a `<…` opener or a word starting with `vm`.
      if (!typed && !/^vm/i.test(word.word)) return { suggestions: [] };
      const range = new monaco.Range(position.lineNumber, word.startColumn - typed.length, position.lineNumber, word.endColumn);
      return {
        suggestions: snippets.map(([label, insertText, documentation], i) => ({
          label,
          kind: L.CompletionItemKind.Snippet,
          detail: 'VM comment',
          documentation,
          insertText,
          insertTextRules: L.CompletionItemInsertTextRule.InsertAsSnippet,
          filterText: typed.startsWith('<') ? `${typed}${label}` : label,
          sortText: `0${i}`,
          range,
        })),
      };
    },
  });
}

/* ---------------- per editor: tints, chain, hints ---------------- */

export function enableVmHighlight(monaco: any, sourceEditor: any): () => void {
  const model = sourceEditor?.getModel?.();
  if (!model || typeof sourceEditor.deltaDecorations !== 'function') return () => {};
  ensureStyles();
  let baseIds: string[] = [];
  let activeIds: string[] = [];
  let scan: VmScan = { directives: [], blocks: [], stray: [] };
  let disposed = false;
  let frame = 0;
  const hintPrefix = `mjml-vm-hint-${++hintSeq}-`;
  const hintStyle = typeof document !== 'undefined' ? document.createElement('style') : null;
  hintStyle && document.head.appendChild(hintStyle);
  const cssString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;

  const range = (start: number, end: number) => {
    const s = model.getPositionAt(start);
    const e = model.getPositionAt(end);
    return new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column);
  };
  const lineOf = (offset: number) => model.getPositionAt(offset).lineNumber;

  const paint = () => {
    if (disposed) return;
    try {
      scan = scanVm(model.getValue());
      const ruler = monaco.editor?.OverviewRulerLane?.Right ?? 4;
      const decos: any[] = scan.directives.filter((d) => d.form === 'comment').map((d) => ({
        range: range(d.start, d.end),
        options: { isWholeLine: true, className: 'mjml-vm-line', overviewRuler: { color: { id: VELOCITY_RULER }, position: ruler } },
      }));
      const depths = blockDepths(scan);
      scan.blocks.forEach((b, i) => {
        const options = { inlineClassName: depthClass(depths[i]), stickiness: monaco.editor?.TrackedRangeStickiness?.NeverGrowsWhenTypingAtEdges };
        [b.open, ...b.mids, ...(b.close == null ? [] : [b.close])].forEach((k) => directiveMarks(scan.directives[k]).forEach((m) => decos.push({ range: range(m.start, m.end), options })));
      });
      const hintRules: string[] = [];
      scan.blocks.forEach((b) => {
        if (b.close == null) return;
        const open = scan.directives[b.open];
        const close = scan.directives[b.close];
        if (close.form !== 'comment' || lineOf(close.start) - lineOf(open.start) + 1 < HINT_MIN_LINES) return;
        const cls = `${hintPrefix}${hintRules.length}`;
        hintRules.push(`.${cls}::after { content: ${cssString(`  ${blockLabel(open.code)}`)}; }`);
        decos.push({ range: range(close.start, close.end), options: { afterContentClassName: `mjml-vm-hint ${cls}` } });
      });
      hintStyle && (hintStyle.textContent = hintRules.join('\n'));
      baseIds = sourceEditor.deltaDecorations(baseIds, decos);
    } catch {
      // decorations are best-effort; editing must never break
    }
    paintActive();
  };

  const paintActive = () => {
    if (disposed) return;
    try {
      const pos = sourceEditor.getPosition?.();
      const offset = pos ? model.getOffsetAt(pos) : -1;
      const index = scan.directives.findIndex((d) => offset >= d.start && offset <= d.end);
      const block = index >= 0 ? blockOf(scan, index) : null;
      const chain = block ? [block.open, ...block.mids, ...(block.close != null ? [block.close] : [])] : [];
      activeIds = sourceEditor.deltaDecorations(
        activeIds,
        chain.map((i) => ({ range: range(scan.directives[i].start, scan.directives[i].end), options: { inlineClassName: 'mjml-vm-active' } })),
      );
    } catch {
      // ignore
    }
  };

  const schedule = () => {
    if (frame || disposed) return;
    const run = () => {
      frame = 0;
      paint();
    };
    frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : (setTimeout(run, 0) as any);
  };

  const subs = [sourceEditor.onDidChangeModelContent?.(schedule), sourceEditor.onDidChangeCursorPosition?.(paintActive)];
  paint();

  return () => {
    disposed = true;
    hintStyle?.remove();
    subs.forEach((s) => s?.dispose?.());
    try {
      sourceEditor.deltaDecorations(baseIds, []);
      sourceEditor.deltaDecorations(activeIds, []);
    } catch {
      // editor already gone
    }
  };
}
