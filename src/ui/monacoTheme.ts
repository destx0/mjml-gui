/**
 * A theme's code editor: Monaco's colours and the syntax colours, all of them
 * from the theme's own palette. Every language is coloured by the same words
 * (codeEditor/grammar), so CSS looks the same in a file, a `<style>` and a
 * `style="…"`, and Velocity the same wherever it stands.
 */
import { hexAlpha, mixHex } from './colorMath';
import { DEPTHS, depthVar } from './depthColors';

/** Marks of Velocity comments in the scrollbar: a colour by name follows the theme. */
export const VELOCITY_RULER = 'mah.velocityRuler';

export interface MonacoRule {
  token: string;
  foreground?: string;
  background?: string;
  fontStyle?: string;
}

const strip = (hex: string) => hex.replace(/^#/, '');

/** Which colour each kind of word has: `[token, colour, style]`. */
const SYNTAX: [string, string, string?][] = [
  ['comment', 'fg-3', 'italic'],
  ['invalid', 'danger'],
  // Markup
  ['tag', 'red'],
  ['metatag', 'magenta'],
  ['metatag.content', 'yellow'],
  ['attribute.name', 'yellow'],
  ['attribute.value', 'green'],
  ['delimiter', 'fg-3'],
  // CSS
  ['selector.class', 'yellow'],
  ['selector.id', 'orange'],
  ['selector.tag', 'red'],
  ['selector.pseudo', 'magenta'],
  ['selector.attribute', 'yellow'],
  ['property', 'blue'],
  ['value', 'green'],
  ['function', 'yellow'],
  ['unit', 'red'],
  ['keyword.at', 'magenta'],
  ['keyword.important', 'danger', 'bold'],
  // Less, which has Monaco's own words
  ['attribute.value.number', 'orange'],
  ['attribute.value.unit', 'red'],
  ['attribute.value.hex', 'cyan'],
  ['meta', 'magenta'],
  // Scripts, JSON
  ['string', 'green'],
  ['string.escape', 'cyan'],
  ['string.key', 'yellow'],
  ['keyword', 'magenta'],
  ['keyword.json', 'orange'],
  ['number', 'orange'],
  ['number.hex', 'cyan'],
  ['constant', 'orange'],
  ['regexp', 'cyan'],
  ['type', 'blue'],
  ['variable', 'cyan'],
  ['predefined', 'blue'],
  ['annotation', 'blue'],
  ['operator', 'fg-2'],
  ['key', 'yellow'],
];

/** Velocity, as it is (`.vtl`) and in a comment (`comment.vm`, which must not look like one). */
const VELOCITY: [string, string, string?][] = [
  ['keyword', 'magenta', 'bold'],
  ['set', 'orange', 'bold'],
  ['macro', 'blue', 'bold'],
  ['variable', 'cyan'],
  ['property', 'blue'],
  ['method', 'yellow'],
  ['string', 'green'],
  ['number', 'orange'],
  ['word', 'orange'],
  ['operator', 'fg-2'],
  ['punct', 'fg-2'],
  ['ident', 'fg'],
  ['note', 'fg-3', 'italic'],
];
const PLAIN: Record<string, string> = {
  keyword: 'keyword.vtl', set: 'keyword.vtl.set', macro: 'keyword.vtl.macro', variable: 'variable.vtl', property: 'variable.vtl.property', method: 'variable.vtl.method', string: 'string.vtl',
  number: 'number.vtl', word: 'constant.vtl', operator: 'operator.vtl', punct: 'delimiter.vtl', ident: 'source.vtl', note: 'comment.vtl',
};

export function syntaxRules(vars: Record<string, string>): MonacoRule[] {
  const color = (name: string) => strip(vars[`--mj-${name}`]);
  return [
    { token: '', foreground: color('fg'), background: color('code-bg') },
    { token: 'emphasis', fontStyle: 'italic' },
    { token: 'strong', fontStyle: 'bold' },
    ...SYNTAX.map(([token, name, fontStyle]) => ({ token, foreground: color(name), ...(fontStyle ? { fontStyle } : {}) })),
    ...VELOCITY.map(([word, name, fontStyle = '']) => ({ token: PLAIN[word], foreground: color(name), fontStyle })),
    { token: 'comment.vm', foreground: strip(mixHex(vars['--mj-magenta'], vars['--mj-fg-3'], 0.5)), fontStyle: '' },
    ...VELOCITY.map(([word, name, fontStyle = '']) => ({ token: `comment.vm.${word}`, foreground: color(name), fontStyle })),
  ];
}

/** Monaco's `IStandaloneThemeData` for a theme. */
export function monacoThemeOf(t: { mode: 'dark' | 'light'; vars: Record<string, string> }) {
  const dark = t.mode === 'dark';
  const bg = t.vars['--mj-code-bg'];
  const fg = t.vars['--mj-fg'];
  const fg2 = t.vars['--mj-fg-2'];
  const yellow = t.vars['--mj-yellow'];
  const magenta = t.vars['--mj-magenta'];
  return {
    base: dark ? ('vs-dark' as const) : ('vs' as const),
    // Never inherit: VS Code's own rules are more specific than ours (`attribute.value.html`,
    // `metatag.html`, `attribute.value.number.css`…) and would win over the palette.
    inherit: false,
    rules: syntaxRules(t.vars),
    colors: {
      'editor.background': bg,
      'editor.foreground': fg,
      // Bracket pairs, in the colours the `#if`s around them have at each depth.
      ...Object.fromEntries(Array.from({ length: DEPTHS }, (_, i) => [`editorBracketHighlight.foreground${i + 1}`, t.vars[depthVar(i)]])),
      'editorBracketHighlight.unexpectedBracket.foreground': t.vars['--mj-danger'],
      'editorLink.activeForeground': t.vars['--mj-accent'],
      'editorLineNumber.foreground': dark ? mixHex(bg, fg, 0.3) : mixHex(bg, fg, 0.32),
      'editorLineNumber.activeForeground': fg2,
      'editor.lineHighlightBackground': hexAlpha(t.vars['--mj-bg-2'], 0.5),
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': t.vars['--mj-code-sel'],
      'editor.inactiveSelectionBackground': mixHex(t.vars['--mj-code-sel'], bg, 0.35),
      'editor.selectionHighlightBackground': hexAlpha(t.vars['--mj-code-sel'], 0.45),
      'editor.wordHighlightBackground': hexAlpha(t.vars['--mj-bg-3'], 0.65),
      'editorError.foreground': t.vars['--mj-danger'],
      'editorWarning.foreground': t.vars['--mj-warn'],
      'editorOverviewRuler.errorForeground': t.vars['--mj-danger'],
      [VELOCITY_RULER]: hexAlpha(magenta, 0.55),
      'editorOverviewRuler.warningForeground': t.vars['--mj-warn'],
      'editorCursor.foreground': fg,
      'editorIndentGuide.background1': t.vars['--mj-bg-2'],
      'editorIndentGuide.activeBackground1': t.vars['--mj-bg-3'],
      'editorWhitespace.foreground': t.vars['--mj-bg-3'],
      'editorGutter.background': bg,
      'scrollbarSlider.background': hexAlpha(fg, 0.14),
      'scrollbarSlider.hoverBackground': hexAlpha(fg, 0.22),
      'editorWidget.background': t.vars['--mj-bg-2'],
      'editorWidget.border': t.vars['--mj-bg-3'],
      // Every use of a name (Shift+F12)
      'peekView.border': t.vars['--mj-accent'],
      'peekViewTitle.background': t.vars['--mj-bg-2'],
      'peekViewTitleLabel.foreground': fg,
      'peekViewTitleDescription.foreground': fg2,
      'peekViewEditor.background': t.vars['--mj-bg'],
      'peekViewEditorGutter.background': t.vars['--mj-bg'],
      'peekViewEditor.matchHighlightBackground': hexAlpha(yellow, 0.25),
      'peekViewResult.background': t.vars['--mj-bg-2'],
      'peekViewResult.fileForeground': fg,
      'peekViewResult.lineForeground': fg2,
      'peekViewResult.matchHighlightBackground': hexAlpha(yellow, 0.25),
      'peekViewResult.selectionBackground': hexAlpha(t.vars['--mj-accent'], 0.22),
      'peekViewResult.selectionForeground': fg,
      // Changes between two versions
      'diffEditor.insertedLineBackground': hexAlpha(t.vars['--mj-success'], 0.1),
      'diffEditor.removedLineBackground': hexAlpha(t.vars['--mj-danger'], 0.1),
      'diffEditor.insertedTextBackground': hexAlpha(t.vars['--mj-success'], 0.16),
      'diffEditor.removedTextBackground': hexAlpha(t.vars['--mj-danger'], 0.2),
      'diffEditorGutter.insertedLineBackground': hexAlpha(t.vars['--mj-success'], 0.16),
      'diffEditorGutter.removedLineBackground': hexAlpha(t.vars['--mj-danger'], 0.16),
      'diffEditorOverview.insertedForeground': hexAlpha(t.vars['--mj-success'], 0.7),
      'diffEditorOverview.removedForeground': hexAlpha(t.vars['--mj-danger'], 0.7),
      'diffEditor.diagonalFill': hexAlpha(fg, 0.07),
      'diffEditor.border': mixHex(bg, fg, 0.12),
      'diffEditor.unchangedRegionBackground': t.vars['--mj-bg'],
      'diffEditor.unchangedRegionForeground': fg2,
      'diffEditor.unchangedRegionShadow': '#00000000',
      'diffEditor.unchangedCodeBackground': '#00000000',
    } as Record<string, string>,
  };
}
