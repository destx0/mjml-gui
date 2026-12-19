/**
 * Monaco `mah` language: Monarch highlighting, indentation rules,
 * tag completions and a document formatter (`formatMah`).
 */

import { formatMah } from '../mah/format';
import { VOID_TAGS } from '../mah/ast';
import { currentThemeId, DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from '../ui/theme';
import { OMARCHY_THEMES, buildMonacoThemeData } from '../ui/themeTokens';
import { registerVmLanguageFeatures } from './vmHighlight';

/** Monaco language id of the code view. */
export const MAH_LANGUAGE = 'mah';

export interface MahTag {
  name: string;
  doc: string;
}

export const MAH_TAG_DOCS: MahTag[] = [
  { name: 'box', doc: 'Container: background, padding, border' },
  { name: 'row', doc: 'Row of columns' },
  { name: 'col', doc: 'Column inside a row' },
  { name: 'btn', doc: 'Bulletproof button' },
  { name: 'include', doc: 'Include a component file' },
  { name: 'content', doc: 'Slot for a component\'s children' },
  { name: 'img', doc: 'Image (void element)' },
  { name: 'p', doc: 'Paragraph' },
  { name: 'a', doc: 'Link' },
  { name: 'style', doc: 'CSS styles' },
];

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
      increaseIndentPattern: /^.*<([a-zA-Z][\w-]*)(\s[^<>]*)?(?<!\/)>(?!.*<\/\1\s*>).*$/,
      decreaseIndentPattern: /^\s*<\//,
    },
  });

  L.setMonarchTokensProvider(MAH_LANGUAGE, {
    tokenizer: {
      root: [
        // VM comments: Velocity directives between elements, `<!--[vm #if(…)]-->`.
        [/<!--\[vm\b/, 'comment.vm', '@vm'],
        [/<!--/, 'comment', '@comment'],
        ['<', { token: 'delimiter', next: '@openTag' }],
        // Template code (Velocity, Marketo tokens) in text.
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

  L.registerCompletionItemProvider(MAH_LANGUAGE, {
    triggerCharacters: ['<'],
    provideCompletionItems: (model?: any, position?: any) => {
      // Replace the typed name after `<`, plus the auto-closed `>` after the cursor.
      let range: any;
      try {
        const line: string = model.getLineContent(position.lineNumber);
        const before = line.slice(0, position.column - 1);
        const typed = /<([\w-]*)$/.exec(before);
        if (!typed) return { suggestions: [] };
        const startColumn = position.column - typed[1].length;
        const endColumn = position.column + (line[position.column - 1] === '>' ? 1 : 0);
        range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn, endColumn };
      } catch {
        range = undefined;
      }
      return {
        suggestions: MAH_TAG_DOCS.map((t) => ({
          label: t.name,
          kind: L.CompletionItemKind.Snippet,
          documentation: t.doc,
          // Void elements close themselves; the rest get a closing tag.
          insertText: VOID_TAGS.has(t.name) ? `${t.name} $0/>` : `${t.name}>$0</${t.name}>`,
          insertTextRules: L.CompletionItemInsertTextRule.InsertAsSnippet,
          range,
        })),
      };
    },
  });

  registerVmLanguageFeatures(monaco);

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
