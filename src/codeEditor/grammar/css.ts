/**
 * CSS as Monarch rules: stylesheets (`.css`, `.scss`), the `<style>` of an
 * email, and `style="…"`, the last three with Velocity in any place of them:
 * `.btn-$size { color: $brand; padding: ${pad}px }`, `#if($wide) … #end`.
 */
import { CODE, States, velocityRules, velocityStates } from './velocity';

type Rule = any;

interface CssIn {
  /** Prefix of its states. */
  at: string;
  /** Sass: `//` notes, `$x` its own variables, `#{…}`. */
  sass?: boolean;
  /** In an attribute with these quotes: it ends there. */
  quote?: '"' | "'";
}

const UNITS = 'px|em|rem|ex|ch|fr|vmin|vmax|vw|vh|cm|mm|in|pt|pc|deg|grad|rad|turn|ms|s|dpi|dppx|dpcm';
/** `color:` of a declaration, not `a:hover`. */
const BEFORE_VALUE = '(?=\\s|\\d|[$#]|[^{;}]*[;}])';

/** The states of a piece of CSS: `<at>Decls` (declarations only), `<at>Rules` (a stylesheet) and those under them. */
export function cssStates({ at, sass = false, quote }: CssIn): States {
  const end: Rule[] = quote ? [[new RegExp(`(?=${quote})`), { token: '', next: '@pop' }]] : [];
  const comments: Rule[] = [[/\/\*/, 'comment.css', `@${at}Comment`], ...(sass ? [[/\/\/.*$/, 'comment.css']] : [])];
  const outside: Rule[] = sass
    ? [
        [/#\{/, 'delimiter.vtl', `@${at}Inter`],
        [/\$[\w-]+/, 'variable.vtl'],
      ]
    : velocityRules(CODE, { css: true, notes: !quote });
  const strings: Rule[] = ['"', "'"].filter((q) => q !== quote).map((q) => [new RegExp(q), 'string.css', `@${at}${q === '"' ? 'Double' : 'Single'}`]);
  const values = (head = false): Rule[] => [
    ...comments,
    ...outside,
    ...strings,
    [/\s+/, ''],
    [/!\s*important/, 'keyword.important'],
    [/![\w-]+/, 'keyword.important'],
    [/(url)(\()/, ['function.css', { token: 'delimiter.parenthesis', next: `@${at}Url` }]],
    [/#[0-9a-fA-F]{3,8}(?![\w-])/, 'number.hex'],
    [new RegExp(`((?:\\d*\\.)?\\d+(?:e[+-]?\\d+)?)((?:%|(?:${UNITS})(?![\\w-]))?)`), ['number.css', 'unit.css']],
    // After a variable: `${pad}px`.
    [new RegExp(`%|(?:${UNITS})(?![\\w-])`), 'unit.css'],
    [/--[\w-]+/, 'property.css'],
    ...(head ? [[/(?:and|or|not|only|from|through|to|in|screen|print|all|if)(?![\w-])/, 'keyword.at']] : []),
    [/-?[a-zA-Z_][\w-]*(?=\()/, 'function.css'],
    [/-?[a-zA-Z_][\w-]*/, 'value.css'],
    [/\(/, 'delimiter.parenthesis', `@${at}Paren`],
    [/[,/*+\-=<>:.&~|%]/, 'delimiter.css'],
  ];
  const declaration: Rule[] = [
    [new RegExp(`([*_]?-{0,2}[a-zA-Z_][\\w-]*)(\\s*)(:)${BEFORE_VALUE}`), ['property.css', '', { token: 'delimiter.css', next: `@${at}Value` }]],
    // Its name is a variable.
    [new RegExp(`:${BEFORE_VALUE}`), 'delimiter.css', `@${at}Value`],
    [/;/, 'delimiter.css'],
  ];
  const selectors: Rule[] = [
    ...comments,
    ...outside,
    ...strings,
    [/\s+/, ''],
    [/@[\w-]+/, 'keyword.at', `@${at}AtHead`],
    ...declaration,
    [/\.-?[_a-zA-Z][\w-]*/, 'selector.class'],
    [/#-?[_a-zA-Z][\w-]*/, 'selector.id'],
    [/%[\w-]+/, 'selector.class'],
    [/::?-?[a-zA-Z][\w-]*/, 'selector.pseudo'],
    [/[\d.]+%/, 'number.css'],
    // The rest of a name that began with a variable: `.btn-${size}-wide`.
    [/-[\w-]+/, 'selector.class'],
    [/[a-zA-Z_][\w-]*|[*&]/, 'selector.tag'],
    [/\[/, 'delimiter.square', `@${at}Attribute`],
    [/\(/, 'delimiter.parenthesis', `@${at}SelectorParen`],
    [/[>+~,.|\-)]/, 'delimiter.css'],
  ];
  return {
    [`${at}Decls`]: [...end, ...comments, ...outside, [/\s+/, ''], ...declaration, [/([a-zA-Z_-][\w-]*)(\s*)(:)/, ['property.css', '', { token: 'delimiter.css', next: `@${at}Value` }]], [/[\w-]+/, 'property.css'], [/./, 'delimiter.css']],
    [`${at}Rules`]: [[/\{/, 'delimiter.curly', `@${at}Block`], [/\}/, 'delimiter.curly'], ...selectors, [/./, '']],
    [`${at}Block`]: [[/\{/, 'delimiter.curly', '@push'], [/\}/, 'delimiter.curly', '@pop'], ...selectors, [/./, '']],
    [`${at}AtHead`]: [[/\{/, 'delimiter.curly', `@switchTo-${at}Block`], [/;/, 'delimiter.css', '@pop'], [/(?=\})/, { token: '', next: '@pop' }], ...values(true), [/./, '']],
    [`${at}Value`]: [...end, [/;/, 'delimiter.css', '@pop'], [/(?=\})/, { token: '', next: '@pop' }], ...(quote ? [] : [[/\{/, 'delimiter.curly', `@switchTo-${at}Block`]]), ...values(), [/./, '']],
    [`${at}Paren`]: [...end, [/\)/, 'delimiter.parenthesis', '@pop'], ...(sass ? [] : [[/(?=[;{}])/, { token: '', next: '@pop' }]]), [/-{0,2}[a-zA-Z_][\w-]*(?=\s*:)/, 'property.css'], ...values(), [/./, '']],
    [`${at}SelectorParen`]: [[/\)/, 'delimiter.parenthesis', '@pop'], [/(?=[;{}])/, { token: '', next: '@pop' }], ...selectors, [/./, '']],
    [`${at}Attribute`]: [[/\]/, 'delimiter.square', '@pop'], [/(?=[;{}])/, { token: '', next: '@pop' }], ...outside, ...strings, [/[\w-]+/, 'selector.attribute'], [/./, 'delimiter.css']],
    [`${at}Url`]: [...end, [/^(?=.)/, { token: '', next: '@pop' }], [/\)/, 'delimiter.parenthesis', '@pop'], ...outside, ...strings, [/[^)"'$#\\]+/, 'string.css'], [/./, 'string.css']],
    [`${at}Inter`]: [[/\}/, 'delimiter.vtl', '@pop'], [/(?=;)/, { token: '', next: '@pop' }], ...values(), [/./, '']],
    [`${at}Comment`]: [...end, [/\*\//, 'comment.css', '@pop'], [/[^*"']+/, 'comment.css'], [/./, 'comment.css']],
    [`${at}Double`]: textStates('"', outside),
    [`${at}Single`]: textStates("'", outside),
  };
}

const textStates = (q: string, outside: Rule[]): Rule[] => [
  [/^(?=.)/, { token: '', next: '@pop' }],
  [new RegExp(q), 'string.css', '@pop'],
  [/\\./, 'string.css'],
  ...outside,
  [new RegExp(`[^${q}\\\\$#{]+`), 'string.css'],
  [/./, 'string.css'],
];

/** `@switchTo-x` as Monarch has it. */
const switches = (states: States): States =>
  Object.fromEntries(
    Object.entries(states).map(([name, rules]) => [
      name,
      rules.map((r) => (Array.isArray(r) && typeof r[2] === 'string' && r[2].startsWith('@switchTo-') ? [r[0], { token: r[1], switchTo: `@${r[2].slice(10)}` }] : r)),
    ]),
  );

export const inlineCssStates = (at: string, quote: '"' | "'"): States => switches(cssStates({ at, quote }));

/** A whole stylesheet as a language of its own. */
export const stylesheetGrammar = ({ sass }: { sass: boolean }) => {
  const { cssRules, ...states } = switches(cssStates({ at: 'css', sass }));
  return { defaultToken: '', tokenizer: { root: cssRules, ...states, ...(sass ? {} : velocityStates(CODE)) } };
};
