/**
 * What the elements are for, in the words people look for them with. Never
 * shown: the Elements search, `/` in a text and the palette's Insert look in
 * them after the name, so "cta" brings the button.
 */
const BLOCK_WORDS: Record<string, string> = {
  p: 'paragraph copy body text words write type sentence description intro typography content',
  h2: 'title headline heading header h1 h3 h4 subtitle subheading typography big text',
  img: 'picture photo pic image banner hero avatar portrait logo graphic media illustration screenshot thumbnail png jpg gif cid',
  btn: 'cta call to action link button click pill action buy shop order sign up register download primary',
  list: 'ul ol li bullets bullet points numbered steps checklist items',
  quote: 'blockquote testimonial review citation saying pull quote callout highlight',
  table: 'data rows cells columns price prices pricing order invoice receipt spreadsheet compare comparison figures',
  hr: 'line rule separator divider horizontal border break split hairline',
  menu: 'navigation nav links bar navbar header tabs',
  social: 'facebook instagram linkedin twitter x youtube tiktok whatsapp follow share icons networks profiles footer',
  video: 'youtube vimeo movie clip play player poster film mp4 media animation',
  spacer: 'space gap empty blank whitespace white room vertical margin padding height breathing distance',
  box: 'section container card wrapper div panel frame block group border band row full width background surface tile',
  'bg-box': 'hero banner cover header background image overlay picture photo text over image masthead vml',
  grid: 'gallery cards products columns tiles collection catalogue 2 col 3 col side by side multi column',
  'row-icon': 'feature features benefit list media row icon beside text usp point',
  'row-2': 'two 2 col columns split side by side half halves layout row grid multi column',
  'row-3': 'three 3 col columns thirds side by side layout row grid multi column',
  'row-4': 'four 4 col columns quarters side by side layout row grid multi column',
  'row-1-2': 'two 2 col columns split sidebar aside narrow wide third layout row side by side',
  'row-2-1': 'two 2 col columns split sidebar aside narrow wide third layout row side by side',
  if: 'condition conditional if branch logic velocity vtl dynamic show hide visible toggle personalise personalize rule when',
  'if-else': 'condition conditional if else otherwise branch logic velocity vtl dynamic show hide toggle personalise personalize rule either',
  foreach: 'for each loop repeat repeater iterate list array items collection dynamic velocity vtl every',
  set: 'variable assign value define store calculate velocity vtl dynamic let',
  raw: 'code html custom embed snippet markup paste mso outlook comment',
};

/** What a component is likely to be, by the words in its name. */
const NAME_WORDS: [RegExp, string][] = [
  [/hero|masthead|cover/, 'banner header top headline cover intro picture'],
  [/header|logo/, 'top brand logo banner masthead start'],
  [/footer/, 'bottom end legal unsubscribe address contact imprint small print disclaimer'],
  [/note|disclaimer|legal/, 'small print footnote disclaimer legal remark terms'],
  [/sign ?off|signature/, 'signature regards closing goodbye sincerely name sender'],
  [/help|support|contact/, 'support contact phone question faq service callout'],
  [/faq|accordion/, 'questions answers help'],
  [/callout|alert|notice|banner/, 'notice alert warning info highlight tip message important'],
  [/card|tile/, 'box panel tile teaser'],
  [/feature|benefit/, 'benefit usp highlight advantage'],
  [/icon/, 'symbol pictogram image'],
  [/stat|kpi|metric|number/, 'number figure metric kpi percentage amount'],
  [/chart|pie|graph|legend/, 'graph diagram donut statistics data key colours percentage'],
  [/bullet|list|check/, 'ul bullets points items checklist'],
  [/step|timeline|process/, 'timeline process progress order how to'],
  [/product|shop|offer|price|coupon/, 'shop item price buy offer deal ecommerce discount'],
  [/person|profile|avatar|team|author/, 'avatar portrait photo people team author'],
  [/quote|testimonial|review/, 'testimonial review rating stars customer'],
  [/section|content|detail/, 'text block chapter information body'],
  [/button|cta/, 'cta call to action link click'],
  [/social/, 'facebook instagram linkedin follow share'],
];

export const nameWords = (name: string): string => {
  const plain = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').toLowerCase();
  return NAME_WORDS.flatMap(([is, words]) => (is.test(plain) ? words : [])).join(' ');
};

/** What a search looks in besides the name: kind, category, other words, a component's props. */
export function blockWords(block: any): string {
  const [, own, id] = /^mahb-(inc-|lib-|ready-)?(.*)$/.exec(String(block.id)) || [];
  const category = block.get('category');
  const content = [block.get('content')].flat()[0];
  return [
    // "IconCard" is found by "card" too.
    String(block.get('label')).replace(/([a-z])([A-Z])/g, '$1 $2'),
    block.get('label'),
    id,
    category?.get?.('label') ?? category?.label ?? '',
    content?.mahTag ?? '',
    own ? nameWords(id) : (BLOCK_WORDS[id] ?? ''),
    String(block.get('attributes')?.title ?? '').replace(/:? drag onto.*$/, ''),
  ].join(' ');
}
