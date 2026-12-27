/**
 * `.mah` and HTML as Monarch rules, Velocity in any place of them: in text,
 * between attributes, in a value, in `style="…"` and `<style>`, in
 * `<!--[vm … ]-->` and in what only Outlook reads.
 */
import { inlineCssStates } from './css';
import { CODE, COMMENT, States, velocityRules, velocityStates } from './velocity';

type Rule = any;
type Quote = '"' | "'";

/** The value of an attribute, from its opening quote on: text, class names, or CSS. */
function valueStates(quote: Quote, id: string): States {
  const close: Rule = [new RegExp(quote), 'attribute.value', '@pop'];
  const text = new RegExp(`[^${quote}\\\\$#{]+`);
  const velocity = velocityRules(CODE, { notes: false });
  return {
    [`value${id}`]: [close, ...velocity, [text, 'attribute.value'], [/./, 'attribute.value']],
    [`class${id}`]: [close, ...velocity, [/\s+/, 'attribute.value'], [new RegExp(`[^\\s${quote}\\\\$#{]+`), 'attribute.value.class'], [/./, 'attribute.value.class']],
    [`style${id}`]: [close, [/(?=.)/, { token: '', next: `@css${id}Decls` }]],
    ...inlineCssStates(`css${id}`, quote),
  };
}

/** What stands in a tag after its name. */
const attributes = (...close: Rule[]): Rule[] => [
  ...close,
  [/\s+/, ''],
  ...(['"', "'"] as Quote[]).flatMap((q) => {
    const id = q === '"' ? 'Double' : 'Single';
    const named = (name: string, state: string): Rule => [
      new RegExp(`(${name})(\\s*)(=)(\\s*)(${q})`),
      ['attribute.name', '', 'delimiter', '', { token: 'attribute.value', next: `@${state}${id}` }],
    ];
    return [named('style', 'style'), named('class', 'class'), [new RegExp(q), 'attribute.value', `@value${id}`]];
  }),
  ...velocityRules(CODE, { notes: false }),
  [/=\s*(?=[^\s"'>])/, 'delimiter', '@unquoted'],
  [/=/, 'delimiter'],
  [/[^\s"'<>/=$#{\\]+/, 'attribute.name'],
  // The tag was never closed: the next one starts.
  [/(?=<[/!a-zA-Z])/, { token: '', next: '@pop' }],
  [/./, 'delimiter'],
];

/** A tag whose content is another language: `<style>`, `<script>`. */
const embedded = (tag: string, language: string): States => ({
  [`${tag}Tag`]: attributes([/\/>/, 'delimiter', '@pop'], [/>/, { token: 'delimiter', switchTo: `@${tag}Body`, nextEmbedded: language }]),
  [`${tag}Body`]: [[new RegExp(`</${tag}(?=[\\s>])`), { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }], [/[^<]+/, ''], [/</, '']],
});

export const markupGrammar = () => ({
  defaultToken: '',
  ignoreCase: true,
  tokenizer: {
    root: [
      // Velocity between elements that no HTML editor sees: `<!--[vm #if(…)]-->`.
      [/<!--\[vm\b/, 'comment.vm', '@vm'],
      [/<!--(?=\s*\[if)/, 'comment', '@outlook'],
      [/<!--/, 'comment', '@comment'],
      [/<!doctype/, 'metatag', '@doctype'],
      [/<!\[[^\]>]*\]>/, 'comment'],
      [/(<)(style)(?=[\s/>]|$)/, ['delimiter', { token: 'tag', next: '@styleTag' }]],
      [/(<)(script)(?=[\s/>]|$)/, ['delimiter', { token: 'tag', next: '@scriptTag' }]],
      [/(<\/?)([a-zA-Z][\w:-]*)/, ['delimiter', { token: 'tag', next: '@tag' }]],
      ...velocityRules(CODE),
      [/&(?:[a-zA-Z]\w*|#\d+|#x[\da-fA-F]+);/, 'string.escape'],
      [/[^<#${\\&]+/, ''],
      [/./, ''],
    ],
    doctype: [
      [/>/, 'metatag', '@pop'],
      [/[^>]+/, 'metatag.content'],
    ],
    comment: [
      [/-->/, 'comment', '@pop'],
      [/[^-]+/, 'comment'],
      [/./, 'comment'],
    ],
    // Every token in these is a comment to Monaco: `>` and `(` never pair with tags.
    vm: [[/\]-->/, 'comment.vm', '@pop'], ...velocityRules(COMMENT), [/\s+/, 'comment.vm.ident'], [/[^\]#$\\{\s]+/, 'comment.vm.ident'], [/./, 'comment.vm.ident']],
    // Velocity runs there too.
    outlook: [[/-->/, 'comment', '@pop'], ...velocityRules(COMMENT), [/[^\-#$\\{]+/, 'comment'], [/./, 'comment']],
    tag: attributes([/\/?>/, 'delimiter', '@pop']),
    unquoted: [
      [/^(?=.)/, { token: '', next: '@pop' }],
      [/(?=[\s"'>])/, { token: '', next: '@pop' }],
      ...velocityRules(CODE, { notes: false }),
      [/[^\s"'<>$#{\\]+/, 'attribute.value'],
      [/(?=.)/, { token: '', next: '@pop' }],
    ],
    ...embedded('style', 'css'),
    ...embedded('script', 'javascript'),
    ...valueStates('"', 'Double'),
    ...valueStates("'", 'Single'),
    ...velocityStates(CODE),
    ...velocityStates(COMMENT),
  },
});
