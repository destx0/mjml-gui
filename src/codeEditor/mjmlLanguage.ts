/**
 * Monaco `mjml` language: Monarch highlighting, indentation rules,
 * tag completions and a document formatter.
 *
 * P0 used Monaco's `html` mode, which mis-indents MJML (void tags like
 * `<mj-image>` were treated as unclosed containers). This registers a
 * dedicated language so highlighting + Enter-indentation + Format are
 * MJML-aware.
 */

import { registerVmLanguageFeatures } from './vmHighlight';

export interface MjmlTag {
  name: string;
  doc: string;
}

export const MJML_TAGS: MjmlTag[] = [
  { name: 'mjml', doc: 'MJML root element' },
  { name: 'mj-head', doc: 'Email head (fonts, styles, attributes)' },
  { name: 'mj-title', doc: 'Email title' },
  { name: 'mj-preview', doc: 'Inbox preview text' },
  { name: 'mj-breakpoint', doc: 'Responsive mobile breakpoint' },
  { name: 'mj-font', doc: 'Custom font import' },
  { name: 'mj-style', doc: 'Custom CSS styles' },
  { name: 'mj-attributes', doc: 'Default attributes for components' },
  { name: 'mj-all', doc: 'Default attributes for all components' },
  { name: 'mj-class', doc: 'Reusable attribute set (mj-class)' },
  { name: 'mj-body', doc: 'Email body' },
  { name: 'mj-section', doc: 'Layout section (row)' },
  { name: 'mj-column', doc: 'Layout column' },
  { name: 'mj-group', doc: 'Group of columns' },
  { name: 'mah-row', doc: 'Non-stacking multi-column row (supports gap, hug/fill, nesting)' },
  { name: 'mj-text', doc: 'Text block' },
  { name: 'mj-image', doc: 'Image (void element)' },
  { name: 'mj-button', doc: 'Button' },
  { name: 'mj-icon-card', doc: 'Icon card with fixed icon and fluid content' },
  { name: 'mj-table', doc: 'HTML table' },
  { name: 'mj-accordion', doc: 'Interactive accordion' },
  { name: 'mj-accordion-element', doc: 'Accordion item' },
  { name: 'mj-accordion-title', doc: 'Accordion heading' },
  { name: 'mj-accordion-text', doc: 'Accordion body' },
  { name: 'mj-carousel', doc: 'Image carousel' },
  { name: 'mj-carousel-image', doc: 'Carousel slide image' },
  { name: 'mj-divider', doc: 'Horizontal divider (void element)' },
  { name: 'mj-spacer', doc: 'Vertical spacing (void element)' },
  { name: 'mj-social', doc: 'Social icons group' },
  { name: 'mj-social-element', doc: 'Single social icon' },
  { name: 'mj-navbar', doc: 'Navigation bar' },
  { name: 'mj-navbar-link', doc: 'Navigation link' },
  { name: 'mj-hero', doc: 'Hero section with background' },
  { name: 'mj-wrapper', doc: 'Full-width wrapper' },
  { name: 'mj-raw', doc: 'Raw HTML passthrough' },
];

/** Tags that never have children — no indentation level is opened. */
export const MJML_VOID_TAGS = new Set([
  'mj-image',
  'mj-divider',
  'mj-spacer',
  'mj-font',
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/** Tags whose inner content is kept verbatim (not re-indented). */
const MJML_RAW_TAGS = new Set(['mj-style']);

const registered = new WeakSet<object>();

function tagNameOf(rawTag: string): string {
  return rawTag
    .replace(/[<>/]/g, '')
    .trim()
    .split(/\s+/, 1)[0]
    .toLowerCase();
}

/**
 * Pretty-print MJML: one tag per line, 2-space nesting, short
 * `<tag>text</tag>` runs kept on a single line, `mj-style` CSS kept
 * verbatim. Idempotent — formatting twice yields the same output.
 */
export function formatMjml(src: string, indentUnit = '  '): string {
  const pad = (depth: number) => indentUnit.repeat(Math.max(0, depth));
  const lines: string[] = [];
  // Attribute values may hold `<`/`>` (template code): skip quoted runs.
  const attrs = `(?:[^<>"']|"[^"]*"|'[^']*')*`;
  // Text keeps every character, a stray `<` (`#if($n < 10)`) included.
  const re = new RegExp(`(<!--[\\s\\S]*?-->)|(</[a-zA-Z]${attrs}>)|(<[a-zA-Z]${attrs}/>)|(<[a-zA-Z]${attrs}>)|([^<]+|<)`, 'g');
  let m: RegExpExecArray | null;
  let depth = 0;

  const pushOpen = (raw: string, name: string) => {
    lines.push(`${pad(depth)}${raw}`);
    depth += 1;
    void name;
  };

  /** Text between tags, a stray `<` included, flushed as whole lines. */
  let text = '';
  const flushText = () => {
    // Line breaks stay: template code is line-based (`## comment`).
    text
      .split('\n')
      .map((l) => l.replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean)
      .forEach((l) => lines.push(`${pad(depth)}${l}`));
    text = '';
  };

  while ((m = re.exec(src))) {
    if (!m[5]) flushText();
    if (m[1]) {
      // Comment (may span lines — keep each line, trimmed of trailing space).
      m[1]
        .split('\n')
        .map((l) => l.replace(/\s+$/, ''))
        .filter((l) => l.trim())
        .forEach((l) => lines.push(`${pad(depth)}${l.trim()}`));
    } else if (m[2]) {
      // `<mj-image …></mj-image>`: a void tag never opened a level.
      if (!MJML_VOID_TAGS.has(tagNameOf(m[2]))) depth = Math.max(0, depth - 1);
      lines.push(`${pad(depth)}${m[2].trim()}`);
    } else if (m[3]) {
      lines.push(`${pad(depth)}${m[3].trim()}`);
    } else if (m[4]) {
      const raw = m[4].trim();
      const name = tagNameOf(raw);
      if (MJML_VOID_TAGS.has(name)) {
        lines.push(`${pad(depth)}${raw}`);
      } else if (MJML_RAW_TAGS.has(name)) {
        // Keep inner content verbatim until the matching close tag.
        lines.push(`${pad(depth)}${raw}`);
        depth += 1;
        const closeRe = new RegExp(`</${name}\\s*>`, 'i');
        const rest = src.slice(re.lastIndex);
        const found = closeRe.exec(rest);
        const inner = found ? rest.slice(0, found.index) : rest;
        inner
          .split('\n')
          .map((l) => l.replace(/\s+$/, ''))
          .filter((l) => l.trim())
          .forEach((l) => lines.push(`${pad(depth)}${l.trim()}`));
        if (found) {
          depth = Math.max(0, depth - 1);
          lines.push(`${pad(depth)}${found[0].trim()}`);
          re.lastIndex += found.index + found[0].length;
        }
      } else {
        pushOpen(raw, name);
      }
    } else if (m[5]) {
      text += m[5];
    }
  }
  flushText();

  // Merge short `<tag>text</tag>` (and `<tag></tag>`) runs onto one line.
  const merged: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const open = lines[i].match(/^( *)<([a-zA-Z][\w-]*)(\s[^<>]*)?>$/);
    const next = lines[i + 1];
    const after = lines[i + 2];
    if (open && next !== undefined) {
      const textOnly = next.match(/^ *([^<>]+)$/);
      const closeMatch = (after ?? next).match(/^ *<\/([a-zA-Z][\w-]*)>$/);
      const closeIdx = textOnly && after !== undefined ? i + 2 : i + 1;
      const closeLine = textOnly ? after : next;
      const close = closeLine?.match(/^ *<\/([a-zA-Z][\w-]*)>$/);
      if (close && close[1].toLowerCase() === open[2].toLowerCase()) {
        const inner = textOnly ? textOnly[1] : '';
        merged.push(`${open[1]}<${open[2]}${open[3] ?? ''}>${inner}</${close[1]}>`);
        i = closeIdx;
        continue;
      }
      void closeMatch;
    }
    merged.push(lines[i]);
  }

  return merged.join('\n');
}

/**
 * Register the `mjml` language with a Monaco instance. Safe to call
 * multiple times per instance (subsequent calls are no-ops).
 */
export function registerMjmlLanguage(monaco: any) {
  if (registered.has(monaco)) return;
  const L = monaco.languages;
  const IndentAction = L.IndentAction;

  if (!L.getLanguages().some((l: any) => l.id === 'mjml')) {
    L.register({ id: 'mjml', extensions: ['.mjml'], aliases: ['MJML'] });
  }

  const tagOpen = /<([a-zA-Z][\w-]*)(\s[^<>]*)?(?<!\/)>(?!.*<\/\1\s*>)/;

  L.setLanguageConfiguration('mjml', {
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

  L.setMonarchTokensProvider('mjml', {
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
        // <mj-style> opens CSS mode (attributes still tokenized in mjStyleTagBody).
        // Closing </mj-style> falls through to the generic rule → back to root.
        [/mj-style(?=[\s/>])/, 'tag', '@mjStyleTagBody'],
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
      mjStyleTagBody: [
        [/\s+/, 'white'],
        [/[a-zA-Z_:][\w:.-]*/, 'attribute.name'],
        [/=/, 'delimiter'],
        [/"/, 'attribute.value', '@stringDq'],
        [/'/, 'attribute.value', '@stringSq'],
        [/\/?>/, 'delimiter', '@styleContent'],
      ],
      // CSS inside <mj-style> … </mj-style>.
      styleContent: [
        [/\/\*/, 'comment', '@cssComment'],
        // root → openTag → mjStyleTagBody → here: back to root in one go.
        [/(<\/)(mj-style)(\s*)(>)/, ['delimiter', 'tag', 'white', { token: 'delimiter', next: '@popall' }]],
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

  L.registerCompletionItemProvider('mjml', {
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
        suggestions: MJML_TAGS.map((t) => ({
          label: t.name,
          kind: L.CompletionItemKind.Snippet,
          documentation: t.doc,
          // Void elements close themselves; the rest get a closing tag.
          insertText: MJML_VOID_TAGS.has(t.name) ? `${t.name} $0/>` : `${t.name}>$0</${t.name}>`,
          insertTextRules: L.CompletionItemInsertTextRule.InsertAsSnippet,
          range,
        })),
      };
    },
  });

  registerVmLanguageFeatures(monaco);

  L.registerDocumentFormattingEditProvider('mjml', {
    provideDocumentFormattingEdits: (model: any) => [
      { range: model.getFullModelRange(), text: formatMjml(model.getValue()) },
    ],
  });

  registered.add(monaco);
}

/** Dark code view in the editor's palette (Everforest). */
export function defineMjmlTheme(monaco: any) {
  monaco.editor.defineTheme?.('mjml-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '859289', fontStyle: 'italic' },
      { token: 'tag', foreground: 'e67e80' },
      { token: 'metatag', foreground: 'e67e80' },
      { token: 'attribute.name', foreground: 'dbbc7f' },
      { token: 'attribute.value', foreground: 'a7c080' },
      { token: 'string', foreground: 'a7c080' },
      { token: 'delimiter', foreground: '7a8478' },
      { token: 'keyword.vtl', foreground: 'd699b6', fontStyle: 'bold' },
      { token: 'variable.vtl', foreground: '83c092' },
      { token: 'comment.vtl', foreground: '859289', fontStyle: 'italic' },
      { token: 'comment.vm', foreground: '9a8aa3', fontStyle: '' },
      { token: 'comment.vm.keyword', foreground: 'd699b6', fontStyle: 'bold' },
      { token: 'comment.vm.set', foreground: 'e69875', fontStyle: 'bold' },
      { token: 'comment.vm.variable', foreground: '83c092', fontStyle: '' },
      { token: 'comment.vm.string', foreground: 'dbbc7f', fontStyle: '' },
      { token: 'comment.vm.number', foreground: 'e69875', fontStyle: '' },
      { token: 'comment.vm.operator', foreground: '7fbbb3', fontStyle: '' },
      { token: 'comment.vm.punct', foreground: '9da9a0', fontStyle: '' },
      { token: 'comment.vm.ident', foreground: 'd3c6aa', fontStyle: '' },
      { token: 'comment.vm.note', foreground: '859289', fontStyle: 'italic' },
    ],
    colors: {
      'editor.background': '#1e2326',
      'editor.foreground': '#d3c6aa',
      'editorLineNumber.foreground': '#4f585e',
      'editorLineNumber.activeForeground': '#9da9a0',
      'editor.lineHighlightBackground': '#2d353b80',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#4b6a6e',
      'editor.inactiveSelectionBackground': '#3a4f53',
      'editor.selectionHighlightBackground': '#4b6a6e66',
      'editor.wordHighlightBackground': '#475258aa',
      'editorError.foreground': '#e67e80',
      'editorWarning.foreground': '#dbbc7f',
      'editorOverviewRuler.errorForeground': '#e67e80',
      'editorOverviewRuler.warningForeground': '#dbbc7f',
      'editorCursor.foreground': '#d3c6aa',
      'editorIndentGuide.background1': '#2d353b',
      'editorIndentGuide.activeBackground1': '#475258',
      'editorWhitespace.foreground': '#3d484d',
      'editorGutter.background': '#1e2326',
      'scrollbarSlider.background': '#d3c6aa22',
      'scrollbarSlider.hoverBackground': '#d3c6aa33',
      'editorWidget.background': '#2d353b',
      'editorWidget.border': '#3d484d',
    },
  });
  // Everforest Light, the light theme's counterpart.
  monaco.editor.defineTheme?.('mjml-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '939f91', fontStyle: 'italic' },
      { token: 'tag', foreground: 'd6494b' },
      { token: 'metatag', foreground: 'd6494b' },
      { token: 'attribute.name', foreground: 'a87a00' },
      { token: 'attribute.value', foreground: '6f8a00' },
      { token: 'string', foreground: '6f8a00' },
      { token: 'delimiter', foreground: '939f91' },
      { token: 'keyword.vtl', foreground: 'b8478f', fontStyle: 'bold' },
      { token: 'variable.vtl', foreground: '2a8a64' },
      { token: 'comment.vtl', foreground: '939f91', fontStyle: 'italic' },
      { token: 'comment.vm', foreground: 'a58bab', fontStyle: '' },
      { token: 'comment.vm.keyword', foreground: 'b8478f', fontStyle: 'bold' },
      { token: 'comment.vm.set', foreground: 'c85f1a', fontStyle: 'bold' },
      { token: 'comment.vm.variable', foreground: '2a8a64', fontStyle: '' },
      { token: 'comment.vm.string', foreground: 'a87a00', fontStyle: '' },
      { token: 'comment.vm.number', foreground: 'c85f1a', fontStyle: '' },
      { token: 'comment.vm.operator', foreground: '3a94c5', fontStyle: '' },
      { token: 'comment.vm.punct', foreground: '829181', fontStyle: '' },
      { token: 'comment.vm.ident', foreground: '5c6a72', fontStyle: '' },
      { token: 'comment.vm.note', foreground: '939f91', fontStyle: 'italic' },
    ],
    colors: {
      'editor.background': '#fdf6e3',
      'editor.foreground': '#4f5b62',
      'editorLineNumber.foreground': '#b9bfa9',
      'editorLineNumber.activeForeground': '#66736b',
      'editor.lineHighlightBackground': '#f4f0d980',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#c6dccd',
      'editor.inactiveSelectionBackground': '#dbe6d8',
      'editor.selectionHighlightBackground': '#c6dccd88',
      'editorError.foreground': '#d6494b',
      'editorWarning.foreground': '#b58900',
      'editorCursor.foreground': '#4f5b62',
      'editorIndentGuide.background1': '#efebd4',
      'editorIndentGuide.activeBackground1': '#e0dcc7',
      'editorWhitespace.foreground': '#e0dcc7',
      'editorGutter.background': '#fdf6e3',
      'scrollbarSlider.background': '#5c6a7222',
      'scrollbarSlider.hoverBackground': '#5c6a7233',
      'editorWidget.background': '#f4f0d9',
      'editorWidget.border': '#e0dcc7',
    },
  });
}
