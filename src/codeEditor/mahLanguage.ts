/**
 * Monaco `mah` language: Monarch highlighting, indentation rules,
 * completions (completions.ts) and a document formatter (`formatMah`).
 */

import { formatMah } from '../mah/format';
import { CompletionKind, completionsAt, mayComplete } from './completions';
import { contextOf, setCompletionContext } from './projectContext';
import { registerTagHelp } from './tagHover';
import { currentThemeId, DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from '../ui/theme';
import { OMARCHY_THEMES, buildMonacoThemeData } from '../ui/themeTokens';
import { registerVmLanguageFeatures } from './vmHighlight';

/** Monaco language id of the code view. */
export const MAH_LANGUAGE = 'mah';

export { setCompletionContext };

/** Monaco's icon for each kind of completion. */
const COMPLETION_ICONS: Record<CompletionKind, string> = {
  tag: 'Property', component: 'Module', attribute: 'Field', value: 'EnumMember', class: 'Class', color: 'Color', property: 'Property', variable: 'Variable', image: 'File', link: 'Reference', directive: 'Keyword',
};

/** Completions for the models of `language`, from the project (or file) each was given. */
export function registerCompletions(monaco: any, language: string, complete: typeof completionsAt) {
  const L = monaco.languages;
  L.registerCompletionItemProvider(language, {
    // Digits: `16` offers `16px` (Monaco itself never completes a number).
    triggerCharacters: ['<', '/', ' ', '"', "'", ':', ';', '$', '{', '.', '#', '(', ...'0123456789'],
    provideCompletionItems: async (model: any, position: any) => {
      const src: string = model.getValue();
      const offset: number = model.getOffsetAt(position);
      // Most of what's typed is text: don't read the project for it.
      if (!mayComplete(src, offset)) return { suggestions: [] };
      const found = complete(src, offset, await contextOf(model));
      if (!found || model.isDisposed?.()) return { suggestions: [] };
      const from = model.getPositionAt(found.from);
      const to = model.getPositionAt(found.to);
      const range = { startLineNumber: from.lineNumber, startColumn: from.column, endLineNumber: to.lineNumber, endColumn: to.column };
      const K = L.CompletionItemKind;
      return {
        suggestions: found.items.map((it, i) => ({
          label: it.detail ? { label: it.label, description: it.detail } : it.label,
          kind: K[it.color ? 'Color' : COMPLETION_ICONS[it.kind]] ?? K.Snippet,
          // A colour's icon is a swatch of its documentation.
          documentation: it.color ?? (it.doc && { value: it.doc }),
          insertText: it.insert,
          ...(it.snippet ? { insertTextRules: L.CompletionItemInsertTextRule.InsertAsSnippet } : {}),
          filterText: it.kind === 'color' ? `${it.label} ${it.insert}` : it.label,
          // Attributes and values: as listed, the most useful first.
          sortText: `${it.rank ?? 5}${/^(attribute|value|directive)$/.test(it.kind) ? String(i).padStart(3, '0') : it.label}`,
          ...(it.more ? { command: { id: 'editor.action.triggerSuggest', title: 'Suggest' } } : it.skip ? { command: { id: 'jumpToNextSnippetPlaceholder', title: 'Go on' } } : {}),
          ...(it.outdent ? { additionalTextEdits: [{ range: { startLineNumber: from.lineNumber, startColumn: 1, endLineNumber: from.lineNumber, endColumn: 1 + it.outdent }, text: '' }] } : {}),
          range,
        })),
      };
    },
  });
}

const registered = new WeakSet<object>();

/**
 * Register the `mah` language with a Monaco instance. Safe to call
 * multiple times per instance (subsequent calls are no-ops).
 */
export function registerMahLanguage(monaco: any) {
  if (registered.has(monaco)) return;
  const L = monaco.languages;
  const IndentAction = L.IndentAction;

  if (!L.getLanguages().some((l: any) => l.id === MAH_LANGUAGE)) {
    L.register({ id: MAH_LANGUAGE, extensions: ['.mah'], aliases: ['mah'] });
  }

  const tagOpen = /<([a-zA-Z][\w-]*)(\s[^<>]*)?(?<!\/)>(?!.*<\/\1\s*>)/;

  L.setLanguageConfiguration(MAH_LANGUAGE, {
    comments: { blockComment: ['<!--', '-->'] },
    brackets: [
      ['<!--', '-->'],
      ['<', '>'],
    ],
    autoClosingPairs: [
      { open: '<!--', close: '-->' },
      { open: '<', close: '>' },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
    ],
    surroundingPairs: [
      { open: '<!--', close: '-->' },
      { open: '<', close: '>' },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
    ],
    onEnterRules: [
      {
        beforeText: tagOpen,
        afterText: /^\s*<\/\w/,
        action: { indentAction: IndentAction.IndentOutdent },
      },
      { beforeText: tagOpen, action: { indentAction: IndentAction.Indent } },
    ],
    indentationRules: {
      // A tag left open, or a Velocity block (as Format has it).
      increaseIndentPattern: /^.*<([a-zA-Z][\w-]*)(\s[^<>]*)?(?<!\/)>(?!.*<\/\1\s*>).*$|^\s*#(?:\{?(?:if|elseif|else|foreach|macro|define)\b|@)(?!.*#\{?end\b).*$/,
      decreaseIndentPattern: /^\s*(?:<\/|#\{?(?:end|else|elseif)\b)/,
    },
  });

  L.setMonarchTokensProvider(MAH_LANGUAGE, {
    tokenizer: {
      root: [
        // VM comments: Velocity directives between elements, `<!--[vm #if(…)]-->`.
        [/<!--\[vm\b/, 'comment.vm', '@vm'],
        [/<!--/, 'comment', '@comment'],
        ['<', { token: 'delimiter', next: '@openTag' }],
        // Template code (Velocity) in text.
        [/##.*$/, 'comment.vtl'],
        [/#\*/, 'comment.vtl', '@vtlComment'],
        [/#\{?(?:if|elseif|else|end|foreach|set|macro|parse|include|evaluate|define|stop|break)\b\}?/, 'keyword.vtl'],
        [/\$!?\{[^}\n]*\}/, 'variable.vtl'],
        [/\$!?[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*(?:\([^)\n]*\))?)*/, 'variable.vtl'],
        [/\{\{[^}\n]+\}\}/, 'variable.vtl'],
        [/[^<#${]+/, ''],
        [/[#${]/, ''],
      ],
      vtlComment: [[/\*#/, 'comment.vtl', '@pop'], [/[^*]+/, 'comment.vtl'], [/\*/, 'comment.vtl']],
      // Every token here is a comment to Monaco: `>` / `(` in conditions never pair with tags.
      vm: [
        [/\]-->/, 'comment.vm', '@pop'],
        [/##.*?(?=\]-->|$)/, 'comment.vm.note'],
        [/#\{?(?:if|elseif|else|end|foreach|macro|define)\b\}?/, 'comment.vm.keyword'],
        [/#\{?(?:set|parse|include|evaluate|stop|break)\b\}?/, 'comment.vm.set'],
        [/#@?[a-zA-Z_]\w*/, 'comment.vm.set'],
        [/\$!?\{[^}\n]*\}/, 'comment.vm.variable'],
        [/\$!?[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)*/, 'comment.vm.variable'],
        [/\{\{[^}\n]+\}\}/, 'comment.vm.variable'],
        [/"(?:[^"\\]|\\.)*"/, 'comment.vm.string'],
        [/'(?:[^'\\]|\\.)*'/, 'comment.vm.string'],
        [/\b\d+(?:\.\d+)?\b/, 'comment.vm.number'],
        [/\b(?:in|true|false|null|and|or|not|eq|ne|lt|gt|le|ge)\b/, 'comment.vm.operator'],
        [/==|!=|<=|>=|&&|\|\||[<>!=+\-*/%]/, 'comment.vm.operator'],
        [/[()[\]{},.]/, 'comment.vm.punct'],
        [/\s+/, 'comment.vm.ident'],
        [/[a-zA-Z_]\w*/, 'comment.vm.ident'],
        [/./, 'comment.vm.ident'],
      ],
      comment: [[/-->/, 'comment', '@pop'], [/-+(?!>)/, 'comment'], [/[^\\-]+/, 'comment']],
      openTag: [
        [/\s+/, 'white'],
        // <style> opens CSS mode (attributes still tokenized in styleTagBody).
        // Closing </style> falls through to the generic rule → back to root.
        [/style(?=[\s/>])/, 'tag', '@styleTagBody'],
        // `next` must sit on the last group's action — a third array item is ignored.
        // switchTo: tagBody's closing `>` then pops straight back to root.
        [/(\/?)([a-zA-Z][\w-]*)/, ['delimiter', { token: 'tag', switchTo: '@tagBody' }]],
        [/./, 'delimiter', '@pop'],
      ],
      tagBody: [
        [/\s+/, 'white'],
        [/[a-zA-Z_:][\w:.-]*/, 'attribute.name'],
        [/=/, 'delimiter'],
        [/"/, 'attribute.value', '@stringDq'],
        [/'/, 'attribute.value', '@stringSq'],
        [/\/?>/, 'delimiter', '@pop'],
      ],
      stringDq: [
        [/\$!?\{[^}"]*\}|\$!?[a-zA-Z_][\w.]*|\{\{[^}"]+\}\}/, 'variable.vtl'],
        [/#\{?(?:if|elseif|else|end|foreach|set)\b\}?/, 'keyword.vtl'],
        [/[^"$#{]+/, 'attribute.value'],
        [/[$#{]/, 'attribute.value'],
        [/"/, 'attribute.value', '@pop'],
      ],
      stringSq: [
        [/\$!?\{[^}']*\}|\$!?[a-zA-Z_][\w.]*|\{\{[^}']+\}\}/, 'variable.vtl'],
        [/#\{?(?:if|elseif|else|end|foreach|set)\b\}?/, 'keyword.vtl'],
        [/[^'$#{]+/, 'attribute.value'],
        [/[$#{]/, 'attribute.value'],
        [/'/, 'attribute.value', '@pop'],
      ],
      // Same as tagBody, but the closing `>` enters CSS mode instead of root.
      styleTagBody: [
        [/\s+/, 'white'],
        [/[a-zA-Z_:][\w:.-]*/, 'attribute.name'],
        [/=/, 'delimiter'],
        [/"/, 'attribute.value', '@stringDq'],
        [/'/, 'attribute.value', '@stringSq'],
        [/\/?>/, 'delimiter', '@styleContent'],
      ],
      // CSS inside <style> … </style>.
      styleContent: [
        [/\/\*/, 'comment', '@cssComment'],
        // root → openTag → styleTagBody → here: back to root in one go.
        [/(<\/)(style)(\s*)(>)/, ['delimiter', 'tag', 'white', { token: 'delimiter', next: '@popall' }]],
        [/\s+/, 'white'],
        [/@[\w-]+/, 'keyword'],
        [/[{}]/, 'delimiter.bracket'],
        [/[()]/, 'delimiter.parenthesis'],
        [/[;:,]/, 'delimiter'],
        [/#[0-9a-fA-F]+/, 'number.hex'],
        [/(?<![\w#.-])[0-9]+(\.[0-9]+)?(px|em|rem|%|pt|vh|vw)?/, 'number'],
        [/[.#][\w-]+/, 'tag'],
        [/[a-zA-Z-]+(?=\s*:)/, 'attribute.name'],
        [/[a-zA-Z-]+/, 'attribute.value'],
        // Safety hatch: CSS never contains `<` — bail to root on malformed input.
        [/</, 'delimiter', '@popall'],
      ],
      cssComment: [[/\*\//, 'comment', '@pop'], [/[^*]+/, 'comment'], [/\*/, 'comment']],
    },
  });

  registerCompletions(monaco, MAH_LANGUAGE, completionsAt);
  registerVmLanguageFeatures(monaco);
  registerTagHelp(monaco, MAH_LANGUAGE);

  L.registerDocumentFormattingEditProvider(MAH_LANGUAGE, {
    provideDocumentFormattingEdits: (model: any) => [
      { range: model.getFullModelRange(), text: formatMah(model.getValue()) },
    ],
  });

  registered.add(monaco);
}

/** Monaco theme id matching the currently active Omarchy palette. */
export function monacoThemeName(id: string = currentThemeId()): string {
  return `mah-${id}`;
}

/** Register Monaco themes for every bundled Omarchy palette (plus `mah-dark` / `mah-light` aliases). */
export function defineMahTheme(monaco: any) {
  if (!monaco?.editor?.defineTheme) return;
  for (const t of OMARCHY_THEMES) {
    monaco.editor.defineTheme(`mah-${t.id}`, buildMonacoThemeData(t.id));
  }
  // Backward-compatible aliases.
  monaco.editor.defineTheme('mah-dark', buildMonacoThemeData(DEFAULT_DARK_THEME));
  monaco.editor.defineTheme('mah-light', buildMonacoThemeData(DEFAULT_LIGHT_THEME));
}
