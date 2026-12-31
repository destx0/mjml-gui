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
  rank: Rank;
}
/** What decides, in this order: how near, `!important`, own style over rules, how specific, which comes last. */
type Rank = [level: number, strong: number, layer: number, spec: number[], order: number, line: number];

/** Why `over` wins from `under`. */
export function reason(over: Said, under: Said): string {
  const [a, b] = [over.rank, under.rank];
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

/** HTML attributes that are a style by another name. */
const HINTS: Record<string, string> = { bgcolor: 'background-color', width: 'width', height: 'height', valign: 'vertical-align', align: 'text-align', color: 'color', background: 'background-image', border: 'border-width' };
const OWN_WIDTH = new Set(['img', 'table', 'td', 'th', 'col', 'row', 'box', 'btn', 'video', 'hr']);

function hints(n: INode): { attr: string; decl: IDecl }[] {
  return n.attrs.flatMap(({ name, value }) => {
    const prop = HINTS[name.toLowerCase()];
    if (!prop || !value || ((prop === 'width' || prop === 'height') && !OWN_WIDTH.has(n.tag)) || (name === 'color' && n.tag !== 'font')) return [];
    // Of these it says where they are, not where their text is.
    if (name === 'align' && /^(img|table|box|btn|row)$/.test(n.tag)) return [];
    if (name === 'border' && n.tag !== 'img' && n.tag !== 'table') return [];
    const v = /^\d+$/.test(value) && /width|height/.test(prop) ? `${value}px` : value;
    return [{ attr: name, decl: { name: prop, value: v, final: v, important: false, off: false } }];
  });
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
  parts: { test: (n: INode) => boolean; spec: [number, number, number]; state?: string }[];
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

function rulesFor(doc: InspectDoc, n: INode, media: Media, inherited: boolean): Applied[] {
  return questions(doc).flatMap((q) => {
    const hits = q.parts.filter((p) => p.test(n));
    if (!hits.length) return [];
    // Without the state it is for always.
    const now = hits.filter((p) => !p.state);
    const best = (now.length ? now : hits).sort((a, b) => cmp(b.spec, a.spec))[0];
    if (inherited && !q.rule.decls.some((d) => isInherited(d.name))) return [];
    q.uses ??= doc.nodes.filter((x) => x.kind === 'element' && q.parts.some((p) => p.test(x))).length;
    const at = q.rule.media.filter((m) => /^@media/i.test(m)).map((m) => media(m.replace(/^@media\s*/i, ''), q.rule));
    return [{ rule: q.rule, node: n, inherited, state: best.state, on: at.every((x) => x === true), skipped: at.includes('skipped') && !at.includes(false), spec: best.spec, uses: q.uses }];
  });
}

/** An element's own style, as a rule. */
export const styleRule = (n: INode, css: string): IRule => ({ key: `style|${n.key}`, selector: '', media: [], decls: readDecls(css).map((d) => (d.off ? d : { ...d, final: d.value })), order: Infinity });

const OK = new Map<string, boolean>();
/** Whether browsers know it; what only Outlook reads, and variables, are never wrong. */
export function valid(name: string, value: string): boolean {
  if (/^(-?mso-|--|-ms-|-moz-|-webkit-)/.test(name) || /[$#]\{|\$!?[a-z]|#(if|set|else|end)\b/i.test(value) || typeof CSS === 'undefined' || !CSS.supports) return true;
  const key = `${name}:${value}`;
  let ok = OK.get(key);
  if (ok === undefined) OK.set(key, (ok = CSS.supports(name, value)));
  return ok;
}

export function lookOf(doc: InspectDoc, node: INode, styleOf: (n: INode) => string, media: Media): Look {
  const applied: Applied[] = [];
  const ranked: Said[] = [];
  let level = 0;
  // A rule for a tag and for what it is in counts once: from nearest by.
  const known = new Set<IRule>();
  for (let n: INode | null = node; n; n = n.parent) {
    if (n.kind !== 'element') continue;
    const inherited = n !== node;
    const css = styleOf(n);
    const own: Applied = { rule: styleRule(n, css), node: n, inherited, on: true, spec: [0, 0, 0], uses: 1 };
    const rules = rulesFor(doc, n, media, inherited).filter((a) => !known.has(a.rule)).sort((a, b) => cmp(b.spec, a.spec) || b.rule.order - a.rule.order);
    if (!inherited || own.rule.decls.some((d) => isInherited(d.name))) applied.push(own);
    // Media rules where they win.
    if (doc.mediaWins) rules.sort((a, b) => Number(b.rule.media.length > 0) - Number(a.rule.media.length > 0));
    applied.push(...rules.filter((a) => a.on), ...rules.filter((a) => !a.on));
    rules.forEach((a) => a.state || known.add(a.rule));
    const said = (decl: IDecl, by: Applied, layer: number, attr?: string) => {
      if (decl.off || decl.final === undefined || (inherited && !isInherited(decl.name)) || !by.on || by.state || !valid(decl.name, decl.final)) return;
      const strong = decl.important || (doc.mediaWins && by.rule.media.length > 0);
      ranked.push({ decl, by, attr, rank: [-level, strong ? 1 : 0, layer, by.spec, by.rule.order, by.rule.decls.indexOf(decl)] });
    };
    rules.forEach((a) => a.rule.decls.forEach((d) => said(d, a, 1)));
    own.rule.decls.forEach((d) => said(d, own, 2));
    hints(n).forEach((h) => said(h.decl, { ...own, rule: { ...own.rule, decls: [h.decl] } }, 0, h.attr));
    level++;
  }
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
    props.set(said.decl.name, ranked.filter((r) => longhands(r.decl.name).some((p) => parts.has(p))));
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
