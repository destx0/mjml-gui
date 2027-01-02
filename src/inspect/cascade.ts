/**
 * What an element looks like and why: the rules for it, the strongest first,
 * and for each property who says so and who was overruled.
 */
import { specificity } from '../mah/css';
import { SIDES, sideOf, splitImportant, words } from './edits';
import { readDecls } from './sheets';
import type { IDecl, INode, IRule, InspectDoc } from './types';

/** A rule as it is for the picked element. */
export interface Applied {
  rule: IRule;
  /** Whose rule it is: the element, or what it is in. */
  node: INode;
  inherited: boolean;
  /** `:hover` and the like: not now. */
  state?: string;
  /** Its `@media` is for this width. */
  on: boolean;
  /** It is, but the inbox on screen drops the rule. */
  skipped?: boolean;
  spec: [number, number, number];
  /** How many elements of the email it is for. */
  uses: number;
}

/** A declaration in the running for a property. */
export interface Said {
  decl: IDecl;
  by: Applied;
  /** An attribute of the tag (`bgcolor`): anything else wins over it. */
  attr?: string;
  /** The attribute as written, where it isn't the value. */
  raw?: string;
  /** Nobody in the email: browsers show such a tag so (a link's blue, a heading's weight). */
  browser?: boolean;
  rank: Rank;
}
/** What decides, in this order: how near, `!important`, own style over rules, how specific, which comes last. */
type Rank = [level: number, strong: number, layer: number, spec: number[], order: number, line: number];

/** Why `over` wins from `under`. */
export function reason(over: Said, under: Said): string {
  const [a, b] = [over.rank, under.rank];
  if (over.browser) return `browsers set it for <${over.by.node.tag}>`;
  if (a[0] !== b[0]) return over.by.inherited ? 'set further out' : 'only taken over from around it';
  if (a[1] !== b[1]) return over.decl.important ? 'not !important' : 'a rule in @media wins over it';
  if (a[2] !== b[2]) return b[2] ? 'the element’s own style wins' : 'an attribute gives way to any style';
  if (cmp(a[3], b[3])) return 'less specific';
  return 'comes earlier';
}

export interface Look {
  /** The element's own, then what it takes over from around it. */
  applied: Applied[];
  /** Declarations something stronger replaces in full. */
  beaten: Map<IDecl, Said>;
  /** By property as written: who is in the running, the winner first. */
  props: Map<string, Said[]>;
}

const INHERITED = /^(color|font(-.+)?|line-height|letter-spacing|word-spacing|word-break|word-wrap|overflow-wrap|text-(align|indent|transform|shadow|align-last)|white-space|direction|list-style(-.+)?|border-(collapse|spacing)|visibility|cursor|quotes|hyphens|-webkit-text-size-adjust|mso-line-height-rule|--.+)$/;
export const isInherited = (name: string) => INHERITED.test(name);

const side4 = (name: string) => SIDES.map((s) => `${name}-${s}`);
const BORDER_PARTS = ['width', 'style', 'color'];
const LONG: Record<string, string[]> = {
  margin: side4('margin'),
  padding: side4('padding'),
  border: SIDES.flatMap((s) => BORDER_PARTS.map((p) => `border-${s}-${p}`)),
  ...Object.fromEntries(SIDES.map((s) => [`border-${s}`, BORDER_PARTS.map((p) => `border-${s}-${p}`)])),
  ...Object.fromEntries(BORDER_PARTS.map((p) => [`border-${p}`, SIDES.map((s) => `border-${s}-${p}`)])),
  'border-radius': ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => `border-${c}-radius`),
  background: ['color', 'image', 'position', 'size', 'repeat', 'attachment', 'origin', 'clip'].map((p) => `background-${p}`),
  font: ['font-style', 'font-variant', 'font-weight', 'font-stretch', 'font-size', 'line-height', 'font-family'],
  'list-style': ['type', 'position', 'image'].map((p) => `list-style-${p}`),
  'text-decoration': ['line', 'style', 'color', 'thickness'].map((p) => `text-decoration-${p}`),
  overflow: ['overflow-x', 'overflow-y'],
  outline: ['width', 'style', 'color'].map((p) => `outline-${p}`),
  flex: ['grow', 'shrink', 'basis'].map((p) => `flex-${p}`),
  gap: ['row-gap', 'column-gap'],
};
export const longhands = (name: string): string[] => LONG[name] || [name];

const PARTS = 'tbody|thead|tfoot|tr|td|th';
const on = (tags: string) => new RegExp(`^(${tags})$`);
const SIZED = on('img|table|td|th|col|row|box|btn|video|hr|iframe|canvas');
/** `240`, `240px` and `240/` are all 240. */
const px = (v: string) => v.replace(/^\s*(\d+(?:\.\d+)?)(%?).*$/s, (_, n: string, percent: string) => `${n}${percent || 'px'}`);
const color = (v: string) => (/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? `#${v}` : v);
/** Sizes of `<font>`, 1 to 7. */
const SIZES = ['x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'];
const TYPES: Record<string, string> = { '1': 'decimal', a: 'lower-alpha', A: 'upper-alpha', i: 'lower-roman', I: 'upper-roman' };

/** HTML attributes that are a style by another name: for which tags, and as what. */
const HINTS: Record<string, [tags: RegExp, as: (value: string, tag: string) => Record<string, string>][]> = {
  bgcolor: [[on(`body|table|${PARTS}|box|row|btn`), (v) => ({ 'background-color': color(v) })]],
  background: [[on(`body|table|${PARTS}|box|row`), (v) => ({ 'background-image': `url(${v})` })]],
  width: [[SIZED, (v) => ({ width: px(v) })]],
  height: [[on(`${SIZED.source.slice(2, -2)}|${PARTS}`), (v, tag): Record<string, string> => (tag === 'hr' ? {} : { height: px(v) })]],
  valign: [[on(`${PARTS}|box|row|col`), (v) => ({ 'vertical-align': v.toLowerCase() })]],
  align: [
    [on(`${PARTS}|div|p|h[1-6]|col`), (v) => ({ 'text-align': v.toLowerCase() })],
    [on('table'), (v): Record<string, string> => (/^center$/i.test(v) ? { 'margin-left': 'auto', 'margin-right': 'auto' } : /^(left|right)$/i.test(v) ? { float: v.toLowerCase() } : {})],
    [on('img'), (v): Record<string, string> => (/^(left|right)$/i.test(v) ? { float: v.toLowerCase() } : { 'vertical-align': ({ middle: 'middle', top: 'top', absmiddle: 'middle', bottom: 'baseline' } as Record<string, string>)[v.toLowerCase()] ?? 'baseline' })],
  ],
  color: [[on('font'), (v) => ({ color: color(v) })]],
  face: [[on('font'), (v) => ({ 'font-family': v })]],
  size: [[on('font'), (v): Record<string, string> => (/^[1-7]$/.test(v) ? { 'font-size': SIZES[+v - 1] } : {})]],
  text: [[on('body'), (v) => ({ color: color(v) })]],
  border: [
    [on('img'), (v) => ({ 'border-width': px(v), 'border-style': 'solid' })],
    [on('table'), (v) => ({ 'border-width': px(v || '1') })],
  ],
  cellspacing: [[on('table'), (v) => ({ 'border-spacing': px(v) })]],
  nowrap: [[on('td|th'), () => ({ 'white-space': 'nowrap' })]],
  type: [[on('ul|ol|li'), (v) => ({ 'list-style-type': TYPES[v] ?? v.toLowerCase() })]],
  dir: [[/^[a-z]/, (v): Record<string, string> => (/^(ltr|rtl)$/i.test(v) ? { direction: v.toLowerCase() } : {})]],
};

interface Hint {
  attr: string;
  decl: IDecl;
  raw?: string;
}
function hints(n: INode, up: INode | null): Hint[] {
  const out: Hint[] = n.attrs.flatMap(({ name, value }) =>
    (HINTS[name.toLowerCase()] ?? []).flatMap(([tags, as]) => (!tags.test(n.tag) || (!value && name.toLowerCase() !== 'nowrap') ? [] : Object.entries(as(value ?? '', n.tag)).map(([prop, v]) => ({ attr: name, decl: { name: prop, value: v, final: v, important: false, off: false }, ...(v === value ? {} : { raw: value ?? '' }) })))),
  );
  // The room in the cells is written on their table.
  const pad = up && /^t[dh]$/.test(n.tag) ? up.attrs.find((a) => a.name.toLowerCase() === 'cellpadding')?.value : undefined;
  if (pad) out.push({ attr: 'cellpadding', raw: pad, decl: { name: 'padding', value: px(pad), final: px(pad), important: false, off: false } });
  return out;
}

const FONT = ['font-style', 'font-variant', 'font-weight', 'font-size', 'line-height', 'font-family'];
/** What browsers set by themselves for a tag, of the things that are taken over from around: that is stronger than what is around. */
const BROWSER: [tags: RegExp, names: string[]][] = [
  [on('h[1-6]'), ['font-size', 'font-weight']],
  [on('b|strong|th'), ['font-weight']],
  [on('center'), ['text-align']],
  [on('i|em|cite|var|dfn|address'), ['font-style']],
  [on('small|big|sub|sup'), ['font-size']],
  [on('code|kbd|samp|tt|pre'), ['font-family', 'font-size']],
  [on('pre|nobr'), ['white-space']],
  [on('ul|ol|menu|dir'), ['list-style-type']],
  [on('mark|hr'), ['color']],
  [on('button|input|select|textarea'), ['color', ...FONT, 'letter-spacing', 'word-spacing', 'text-align', 'text-transform', 'text-indent', 'cursor']],
  [on('table'), ['text-indent', 'border-spacing', 'border-collapse']],
];
function byBrowser(n: INode): string[] {
  const out = BROWSER.flatMap(([tags, names]) => (tags.test(n.tag) ? names : []));
  if (n.tag === 'a' && n.attrs.some((a) => a.name.toLowerCase() === 'href')) out.push('color', 'cursor');
  return out;
}

const STATE = /:(hover|focus|active|visited|focus-within|focus-visible|target|checked)(?![\w-])/gi;
/** `a:hover` → `a` and `:hover`. A link that wasn't visited is what an email shows. */
export function splitState(selector: string): { plain: string; state?: string } {
  const states = selector.match(STATE);
  const plain = selector.replace(STATE, '').replace(/:(any-)?link(?![\w-])/gi, '');
  return { plain: /(^|[\s>+~])$/.test(plain) || !plain ? `${plain}*` : plain, state: states?.join('') };
}

export function splitSelectors(selector: string): string[] {
  const out: string[] = [];
  let [depth, from] = [0, 0];
  for (let i = 0; i < selector.length; i++) {
    if (selector[i] === '(' || selector[i] === '[') depth++;
    else if (selector[i] === ')' || selector[i] === ']') depth--;
    else if (selector[i] === ',' && !depth) {
      out.push(selector.slice(from, i).trim());
      from = i + 1;
    }
  }
  return [...out, selector.slice(from).trim()].filter(Boolean);
}

const cmp = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The rules as questions, asked once a reading. */
interface Question {
  rule: IRule;
  parts: { test: (n: INode, at?: Element | null) => boolean; spec: [number, number, number]; state?: string }[];
  uses?: number;
}
const asked = new WeakMap<InspectDoc, Question[]>();
function questions(doc: InspectDoc): Question[] {
  let all = asked.get(doc);
  if (all) return all;
  all = doc.rules.map((rule) => ({
    rule,
    parts: splitSelectors(rule.selector).flatMap((s) => {
      // Not an element of the email.
      if (/::|:(before|after|first-line|first-letter)\b|[$#]\{|\$[a-z]/i.test(s)) return [];
      const { plain, state } = splitState(s);
      let spec: [number, number, number] = [0, 0, 0];
      try {
        spec = specificity(s) as [number, number, number];
      } catch {
        return [];
      }
      return [{ test: doc.test(plain), spec, state }];
    }),
  }));
  asked.set(doc, all);
  return all;
}

/** Every element a rule is for. */
export function nodesOf(doc: InspectDoc, rule: IRule): INode[] {
  const q = questions(doc).find((x) => x.rule === rule);
  return q ? doc.nodes.filter((n) => n.kind === 'element' && q.parts.some((p) => p.test(n))) : [];
}

/** Whether a query is for this width, and whether the inbox on screen kept the rule. */
export type Media = (query: string, rule: IRule) => boolean | 'skipped';

const supported = (query: string) => typeof CSS === 'undefined' || !CSS.supports || CSS.supports(query);

/** An element and what it is in, as the browser has them, or as written when it isn't on the page. */
function chainOf(doc: InspectDoc, node: INode, nth: number): { n: INode; at: Element | null }[] {
  const out: { n: INode; at: Element | null }[] = [];
  const first = doc.page?.of(node, nth);
  if (!doc.page || !first) {
    for (let n: INode | null = node; n; n = n.parent) if (n.kind === 'element') out.push({ n, at: null });
    return out;
  }
  for (let at: Element | null = first; at; at = at.parentElement) {
    // One the browser put there (`<tbody>`), or a value of the data.
    const n = doc.page.nodeOf(at) ?? { key: `made|${node.key}|${out.length}`, kind: 'element', tag: at.localName, attrs: [...at.attributes].map(({ name, value }) => ({ name, value })), text: '', parent: null, children: [], locked: 'The browser makes it: it isn’t in the code', ref: null };
    out.push({ n, at });
  }
  out.forEach(({ n }, i) => n.ref || (n.parent = out[i + 1]?.n ?? null));
  return out;
}

function rulesFor(doc: InspectDoc, n: INode, at: Element | null, media: Media, inherited: boolean): Applied[] {
  return questions(doc).flatMap((q) => {
    const hits = q.parts.filter((p) => p.test(n, at));
    if (!hits.length) return [];
    // Without the state it is for always.
    const now = hits.filter((p) => !p.state);
    const best = (now.length ? now : hits).sort((a, b) => cmp(b.spec, a.spec))[0];
    if (inherited && !q.rule.decls.some((d) => isInherited(d.name))) return [];
    q.uses ??= doc.nodes.filter((x) => x.kind === 'element' && q.parts.some((p) => p.test(x))).length;
    const asks = q.rule.media.flatMap((m) => (/^@media/i.test(m) ? [media(m.replace(/^@media\s*/i, ''), q.rule)] : /^@supports/i.test(m) ? [supported(m.replace(/^@supports\s*/i, ''))] : /^\[if/.test(m) ? [false] : /^#/.test(m) ? [doc.page?.writes(q.rule.selector, q.rule.block ? doc.file(q.rule.block.path).slice(q.rule.block.start, q.rule.block.end) : '') ?? true] : []));
    return [{ rule: q.rule, node: n, inherited, state: best.state, on: asks.every((x) => x === true), skipped: asks.includes('skipped') && !asks.includes(false), spec: best.spec, uses: q.uses }];
  });
}

/** An element's own style, as a rule. */
export const styleRule = (n: INode, css: string): IRule => ({ key: `style|${n.key}`, selector: '', media: [], decls: readDecls(css).map((d) => (d.off ? d : { ...d, final: d.value })), order: Infinity });

const OK = new Map<string, boolean>();
/** Whether browsers know it; what only Outlook reads, and variables, are never wrong. */
export function valid(name: string, value: string): boolean {
  if (/^(-?mso-|--|-ms-|-moz-|-webkit-)/.test(name) || /[$#]!?\{|\$!?[a-z]|#(if|set|else|end)\b/i.test(value) || typeof CSS === 'undefined' || !CSS.supports) return true;
  const key = `${name}:${value}`;
  let ok = OK.get(key);
  if (ok === undefined) OK.set(key, (ok = CSS.supports(name, value)));
  return ok;
}

/** `nth`: which of a loop's rows. */
export function lookOf(doc: InspectDoc, node: INode, styleOf: (n: INode) => string, media: Media, nth = 0): Look {
  const applied: Applied[] = [];
  const ranked: Said[] = [];
  let level = 0;
  // A rule for a tag and for what it is in counts once: from nearest by.
  const known = new Set<IRule>();
  const chain = chainOf(doc, node, nth);
  chain.forEach(({ n, at }, i) => {
    const inherited = i > 0;
    const css = styleOf(n);
    const own: Applied = { rule: styleRule(n, css), node: n, inherited, on: true, spec: [0, 0, 0], uses: 1 };
    const rules = rulesFor(doc, n, at, media, inherited).filter((a) => !known.has(a.rule)).sort((a, b) => cmp(b.spec, a.spec) || b.rule.order - a.rule.order);
    if (!inherited || own.rule.decls.some((d) => isInherited(d.name))) applied.push(own);
    // Media rules where they win.
    if (doc.mediaWins) rules.sort((a, b) => Number(b.rule.media.length > 0) - Number(a.rule.media.length > 0));
    applied.push(...rules.filter((a) => a.on), ...rules.filter((a) => !a.on));
    rules.forEach((a) => a.state || known.add(a.rule));
    const said = (decl: IDecl, by: Applied, layer: number, more: Pick<Said, 'attr' | 'raw' | 'browser'> = {}) => {
      if (decl.off || decl.final === undefined || (inherited && !isInherited(decl.name)) || !by.on || by.state || !valid(decl.name, decl.final)) return;
      const strong = decl.important || (doc.mediaWins && by.rule.media.length > 0);
      ranked.push({ decl, by, ...more, rank: [-level, strong ? 1 : 0, layer, by.spec, by.rule.order, by.rule.decls.indexOf(decl)] });
    };
    rules.forEach((a) => a.rule.decls.forEach((d) => said(d, a, 1)));
    own.rule.decls.forEach((d) => said(d, own, 2));
    const alone = (decl: IDecl): Applied => ({ ...own, rule: { ...own.rule, decls: [decl] } });
    hints(n, chain.slice(i + 1).find((x) => x.n.tag === 'table')?.n ?? null).forEach(({ decl, ...how }) => said(decl, alone(decl), 0, how));
    if (!doc.mediaWins)
      byBrowser(n).forEach((name) => {
        const decl: IDecl = { name, value: `as browsers show <${n.tag}>`, important: false, off: false };
        ranked.push({ decl, by: alone(decl), browser: true, rank: [-level, 0, -1, [0, 0, 0], 0, 0] });
      });
    level++;
  });
  const order = (a: Rank, b: Rank) => {
    for (let i = 0; i < a.length; i++) {
      const [x, y] = [a[i], b[i]];
      const d = Array.isArray(x) ? cmp(x, y as number[]) : x === y ? 0 : x - (y as number);
      if (d) return d;
    }
    return 0;
  };
  ranked.sort((a, b) => order(b.rank, a.rank));

  const winner = new Map<string, Said>();
  const beaten = new Map<IDecl, Said>();
  ranked.forEach((said) => {
    const parts = longhands(said.decl.name);
    const open = parts.filter((p) => !winner.has(p));
    if (!open.length) beaten.set(said.decl, winner.get(parts[0])!);
    open.forEach((p) => winner.set(p, said));
  });
  const props = new Map<string, Said[]>();
  ranked.forEach((said) => {
    if (props.has(said.decl.name)) return;
    const parts = new Set(longhands(said.decl.name));
    const all = ranked.filter((r) => longhands(r.decl.name).some((p) => parts.has(p)));
    // Only worth a word where somebody in the email wanted something else.
    if (all.some((r) => !r.browser)) props.set(said.decl.name, all);
  });
  return { applied, beaten, props };
}

/** Who sets one side of the margin or the padding: its declaration, and what it says there. */
export function sideSaid(look: Look, box: 'margin' | 'padding', side: (typeof SIDES)[number]): { said: Said; value: string } | undefined {
  const long = `${box}-${side}`;
  const said = (look.props.get(long) || look.props.get(box))?.find((s) => longhands(s.decl.name).includes(long));
  if (!said) return undefined;
  return { said, value: said.decl.name === box ? sideOf(said.decl.value, side) || '0' : said.decl.value };
}

/** The colours in a value, as the browser gets them. */
export function colorsIn(value: string): string[] {
  const { value: v } = splitImportant(value);
  return words(v.replace(/,(?![^(]*\))/g, ' ')).filter((w) => /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\(.*\))$/i.test(w) || (/^[a-z]+$/i.test(w) && NAMED.has(w.toLowerCase())));
}
const NAMED = new Set('transparent black white red green blue yellow orange purple pink gray grey navy teal silver maroon olive lime aqua fuchsia indigo coral crimson gold ivory khaki lavender linen magenta mintcream mistyrose moccasin oldlace orchid peru plum salmon sienna skyblue slateblue slategray snow tan thistle tomato turquoise violet wheat whitesmoke gainsboro beige brown cyan darkblue darkgray darkgreen darkred dimgray lightblue lightgray lightgreen lightyellow royalblue steelblue midnightblue'.split(' '));
