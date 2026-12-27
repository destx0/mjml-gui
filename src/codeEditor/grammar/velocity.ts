/**
 * Velocity as Monarch rules, for wherever it can be written: in text, in a
 * tag, in an attribute's value, in CSS, and in `<!--[vm … ]-->` and Outlook
 * comments. One set of states each for code and for comments: in a comment
 * every token is a comment to Monaco, so its `>` and `(` pair with nothing.
 */
type Rule = any;
export type States = Record<string, Rule[]>;

interface Names {
  /** Prefix of its states. */
  at: string;
  keyword: string;
  set: string;
  macro: string;
  variable: string;
  property: string;
  method: string;
  string: string;
  number: string;
  word: string;
  operator: string;
  punct: string;
  note: string;
  text: string;
}

export const CODE: Names = {
  at: 'vtl',
  keyword: 'keyword.vtl',
  set: 'keyword.vtl.set',
  macro: 'keyword.vtl.macro',
  variable: 'variable.vtl',
  property: 'variable.vtl.property',
  method: 'variable.vtl.method',
  string: 'string.vtl',
  number: 'number.vtl',
  word: 'constant.vtl',
  operator: 'operator.vtl',
  punct: 'delimiter.vtl',
  note: 'comment.vtl',
  text: 'source.vtl',
};

export const COMMENT: Names = {
  at: 'vm',
  keyword: 'comment.vm.keyword',
  set: 'comment.vm.set',
  macro: 'comment.vm.macro',
  variable: 'comment.vm.variable',
  property: 'comment.vm.property',
  method: 'comment.vm.method',
  string: 'comment.vm.string',
  number: 'comment.vm.number',
  word: 'comment.vm.word',
  operator: 'comment.vm.operator',
  punct: 'comment.vm.punct',
  note: 'comment.vm.note',
  text: 'comment.vm.ident',
};

/** `$name`, `$!{a.b}`, `{{prop}}`: a variable and its path. */
const references = (n: Names): Rule[] => [
  [/(\$!?\{)([a-zA-Z_]\w*)/, [n.punct, { token: n.variable, next: `@${n.at}Braced` }]],
  [/\$!?[a-zA-Z_]\w*(?=\.[a-zA-Z_]|\[)/, n.variable, `@${n.at}Path`],
  [/\$!?[a-zA-Z_]\w*/, n.variable],
  [/\{\{[^}\n]+\}\}/, n.variable],
];

export interface VelocityIn {
  /** `##` starts a note (not in an address: `href="##"`). */
  notes?: boolean;
  /** In CSS `#end { … }` can be a selector. */
  css?: boolean;
}

/** What starts Velocity, to go before the rules of the text around it. */
export function velocityRules(n: Names, { notes = true, css = false }: VelocityIn = {}): Rule[] {
  const args = (names: string, token: string): Rule => [new RegExp(`(#\\{?(?:${names})\\}?)([ \\t]*)(\\()`), [token, n.text, { token: n.punct, next: `@${n.at}Args` }]];
  return [
    [/\\[$#]/, n.text],
    // In a comment, a note ends with it.
    ...(notes ? [[n.at === 'vm' ? /##.*?(?=\]-->|<!\[endif|$)/ : /##.*$/, n.note]] : []),
    [/#\*/, n.note, `@${n.at}Note`],
    [/#\[\[/, n.punct, `@${n.at}Literal`],
    args('if|elseif|foreach|macro|define', n.keyword),
    args('set|parse|include|evaluate', n.set),
    [css ? /#(?:\{(?:else|end|break|stop)\}|(?:else|end|break|stop)(?![\w-]|\s*[{,]))/ : /#(?:\{(?:else|end|break|stop)\}|(?:else|end|break|stop)(?![\w-]))/, n.keyword],
    // Not finished yet.
    ...(css ? [] : [[/#(?:if|elseif|foreach|set)\b/, n.keyword]]),
    [/(#@?[a-zA-Z_]\w*)(\()/, [n.macro, { token: n.punct, next: `@${n.at}Args` }]],
    ...references(n),
  ];
}

export function velocityStates(n: Names): States {
  const { at } = n;
  /** Where it can't go on: a tag begins, or the comment ends. */
  const stop: Rule = [at === 'vm' ? /(?=\]-->|<!\[endif)/ : /(?=<[/!a-zA-Z])/, { token: '', next: '@pop' }];
  /** `^` with a length of 0: the line is over, and a path with it. */
  const newLine: Rule = [/^(?=.)/, { token: '', next: '@pop' }];
  const path: Rule[] = [
    [/(\.)([a-zA-Z_]\w*)(?=\()/, [n.punct, n.method]],
    [/(\.)([a-zA-Z_]\w*)/, [n.punct, n.property]],
    [/\(/, n.punct, `@${at}Args`],
    [/\[/, n.punct, `@${at}Index`],
  ];
  const values: Rule[] = [
    ...references(n),
    [/"(?=(?:[^"\\\n]|\\.)*")/, n.string, `@${at}String`],
    [/'[^'\n]*'/, n.string],
    [/\d+(?:\.\d+)?(?!\w)/, n.number],
    [/(?:true|false|null)(?!\w)/, n.word],
    [/(?:in|and|or|not|eq|ne|lt|gt|le|ge)(?!\w)/, n.operator],
    [/==|!=|<=|>=|&&|\|\||\.\.|[<>!=+\-*/%|?:]/, n.operator],
    [/[{},.]/, n.punct],
    [/[a-zA-Z_]\w*|\s+/, n.text],
  ];
  return {
    [`${at}Note`]: [
      [/\*#/, n.note, '@pop'],
      [/[^*]+/, n.note],
      [/\*/, n.note],
    ],
    [`${at}Literal`]: [
      [/\]\]#/, n.punct, '@pop'],
      [/[^\]]+/, n.text],
      [/\]/, n.text],
    ],
    [`${at}Path`]: [newLine, ...path, [/(?=.)/, { token: '', next: '@pop' }]],
    [`${at}Braced`]: [stop, [/\}/, n.punct, '@pop'], ...path, ...values, [/(?=.)/, { token: '', next: '@pop' }]],
    [`${at}Args`]: [stop, [/\)/, n.punct, '@pop'], [/\(/, n.punct, '@push'], [/\[/, n.punct, `@${at}Index`], ...values, [/./, n.text]],
    [`${at}Index`]: [stop, [/\]/, n.punct, '@pop'], [/\[/, n.punct, '@push'], [/\(/, n.punct, `@${at}Args`], ...values, [/(?=.)/, { token: '', next: '@pop' }]],
    [`${at}String`]: [newLine, [/"/, n.string, '@pop'], [/\\./, n.string], ...references(n), [/[^"\\${]+/, n.string], [/[\\${]/, n.string]],
  };
}
