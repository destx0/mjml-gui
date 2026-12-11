/**
 * Show / hide an element per device. Stored as `mah-hide-<tier>` tokens in
 * the element's `css-class` (valid MJML everywhere, survives Code view and
 * other tools), exported as:
 *
 * - a media query per hidden tier's width range (`display:none`), whatever
 *   the email's mode;
 * - hidden on Desktop also means hidden in Outlook desktop (which shows the
 *   desktop layout and ignores media queries): the element is wrapped in
 *   `<!--[if !mso]><!-->…<!--<![endif]-->` where MJML allows raw markup, and
 *   gets `mso-hide:all` otherwise.
 *
 * The canvas dims elements hidden on the device being edited.
 */
import type { Component, Editor } from 'grapesjs';
import { Breakpoints, TIERS, Tier } from './breakpoints';

export const HIDE_PREFIX = 'mah-hide-';
export const hideClass = (tier: Tier) => `${HIDE_PREFIX}${tier}`;

/** Elements without a show/hide setting (the document, head, a row's cells). */
const NO_VISIBILITY = new Set(['wrapper', 'mjml', 'mj-head', 'mj-body', 'textnode', 'mj-style', 'mj-attributes', 'mj-breakpoint', 'mj-font', 'mj-title', 'mj-preview']);
export const supportsVisibility = (cmp: Component) => {
  const type = String(cmp.get('type') || '');
  if (NO_VISIBILITY.has(type) || type.startsWith('mj-head') || !type) return false;
  return cmp.parent()?.get('type') !== 'mah-row';
};

const tokensOf = (cmp: Component) => String(cmp.getAttributes()['css-class'] || '').split(/\s+/).filter(Boolean);

/** Tiers the element is hidden on. */
export const hiddenTiers = (cmp: Component): Tier[] => {
  const tokens = tokensOf(cmp);
  return TIERS.filter((t) => tokens.includes(hideClass(t)));
};

/** Hide (or show again) an element on one device tier. */
export function setHidden(cmp: Component, tier: Tier, hidden: boolean) {
  const rest = tokensOf(cmp).filter((t) => t !== hideClass(tier));
  const next = hidden ? [...rest, hideClass(tier)] : rest;
  next.length ? cmp.addAttributes({ 'css-class': next.join(' ') }) : cmp.removeAttributes(['css-class']);
}

/** Width range of a tier as a media query (independent of the email's mode). */
export function tierRangeQuery(tier: Tier, bp: Breakpoints): string {
  if (tier === 'mobile') return `only screen and (max-width: ${bp.tablet - 1}px)`;
  if (tier === 'tablet') return `only screen and (min-width: ${bp.tablet}px) and (max-width: ${bp.desktop - 1}px)`;
  return `only screen and (min-width: ${bp.desktop}px)`;
}

const HIDE_RULE = 'display:none !important;max-height:0 !important;overflow:hidden !important;mso-hide:all !important;';

/** Export CSS for the tiers some element hides on (`used`: tiers present in the email). */
export function visibilityCss(used: Iterable<Tier>, bp: Breakpoints): string {
  const set = new Set(used);
  const out: string[] = [];
  TIERS.forEach((tier) => {
    if (!set.has(tier)) return;
    out.push(`@media ${tierRangeQuery(tier, bp)} {\n  .${hideClass(tier)}, .${hideClass(tier)} > table { ${HIDE_RULE} }\n}`);
  });
  // Outlook desktop reads class rules outside media queries.
  if (set.has('desktop')) out.push(`.${hideClass('desktop')} { mso-hide:all; }`);
  return out.join('\n');
}

/** Tiers any element under `root` hides on. */
export function usedHiddenTiers(root: Component | undefined): Set<Tier> {
  const used = new Set<Tier>();
  root?.forEachChild?.((cmp: Component) => hiddenTiers(cmp).forEach((t) => used.add(t)));
  return used;
}

/** First line of the generated show/hide `<mj-style>` (dropped on load, rebuilt on export). */
export const VISIBILITY_MARKER = '/* grapesjs-mjml:visibility (generated) */';

const OPEN_CODE = '<!--[if !mso]><!-->';
const CLOSE_CODE = '<!--<![endif]-->';

/**
 * Undo what export added: the generated show/hide `<mj-style>` and the
 * Outlook wrappers (an open/close raw pair around an element hidden on Desktop).
 */
export function absorbVisibilityMarkup(root: Component, textOf: (cmp: Component) => string) {
  const drop: Component[] = [];
  // A raw's markup (its comment is a child node, not text).
  const markup = (cmp: Component) => String((cmp as any).getInnerHTML?.() ?? textOf(cmp)).trim();
  root.forEachChild?.((cmp: Component) => {
    const type = cmp.get('type');
    if (type === 'mj-style' && textOf(cmp).includes(VISIBILITY_MARKER)) return drop.push(cmp);
    if (type !== 'mj-raw' || markup(cmp) !== OPEN_CODE) return;
    const siblings = cmp.collection;
    const at = siblings?.indexOf(cmp) ?? -1;
    const hidden = siblings?.at(at + 1) as Component | undefined;
    const close = siblings?.at(at + 2) as Component | undefined;
    if (!hidden || !close || !hiddenTiers(hidden).includes('desktop')) return;
    if (close.get('type') !== 'mj-raw' || markup(close) !== CLOSE_CODE) return;
    drop.push(cmp, close);
  });
  drop.forEach((cmp) => cmp.remove());
}

/** Parents whose children may be `<mj-raw>` (where the Outlook wrapper can go). */
const RAW_PARENTS = new Set(['mj-body', 'mj-wrapper', 'mj-column', 'mj-hero']);

const OPEN_WRAP = `<mj-raw>${OPEN_CODE}</mj-raw>`;
const CLOSE_WRAP = `<mj-raw>${CLOSE_CODE}</mj-raw>`;

/** End of the element opening at `start` (after its close tag, or the self-closing tag). */
function elementEnd(src: string, start: number, tag: string): number {
  const open = src.indexOf('>', start);
  if (open < 0) return -1;
  if (src[open - 1] === '/') return open + 1;
  const re = new RegExp(`<(/?)${tag}(?=[\\s/>])[^>]*?(/?)>`, 'g');
  re.lastIndex = open + 1;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[1]) depth--;
    else if (!m[2]) depth++;
    if (!depth) return m.index + m[0].length;
  }
  return -1;
}

/**
 * Wrap elements hidden on Desktop in an Outlook-hiding conditional comment
 * (only where their parent takes raw markup).
 */
export function wrapOutlookHidden(mjml: string): string {
  if (!mjml.includes(hideClass('desktop'))) return mjml;
  const re = new RegExp(`<(mj-[\\w-]+|mah-[\\w-]+)\\b[^>]*\\bcss-class="[^"]*\\b${hideClass('desktop')}\\b[^"]*"[^>]*>`, 'g');
  const hits: { start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(mjml))) {
    const start = m.index;
    if (!RAW_PARENTS.has(parentTag(mjml, start))) continue;
    const end = elementEnd(mjml, start, m[1]);
    if (end < 0) continue;
    // Nested hits inside an already wrapped element add nothing.
    if (hits.some((h) => start >= h.start && start < h.end)) continue;
    hits.push({ start, end });
  }
  let out = mjml;
  hits
    .sort((a, b) => b.start - a.start)
    .forEach(({ start, end }) => (out = out.slice(0, start) + OPEN_WRAP + out.slice(start, end) + CLOSE_WRAP + out.slice(end)));
  return out;
}

/** Tag name of the element enclosing position `at`. */
function parentTag(src: string, at: number): string {
  const re = /<(\/?)([\w-]+)\b[^>]*?(\/?)>/g;
  const stack: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) && m.index < at) {
    if (m[3]) continue;
    if (m[1]) {
      const i = stack.lastIndexOf(m[2]);
      if (i >= 0) stack.length = i;
    } else stack.push(m[2]);
  }
  return stack[stack.length - 1] || '';
}

/* ------------------------------------------------------------------------ */
/* Canvas                                                                    */
/* ------------------------------------------------------------------------ */

const CANVAS_CSS = TIERS.map(
  (t) =>
    `body[data-mah-tier="${t}"] .${hideClass(t)} { opacity: .3; outline: 1px dashed rgba(127,127,127,.7); outline-offset: -1px; background-image: repeating-linear-gradient(135deg, transparent 0 6px, rgba(127,127,127,.12) 6px 7px); }`,
).join('\n');

/** Keep the canvas body's `data-mah-tier` in sync so hidden elements dim. */
export function mountVisibilityCanvas(editor: Editor, getTier: () => Tier) {
  const paint = () => {
    const doc = editor.Canvas?.getDocument?.() as Document | undefined;
    const body = doc?.body;
    if (!body) return;
    body.setAttribute('data-mah-tier', getTier());
    if (!doc!.getElementById('mah-visibility-css')) {
      const style = doc!.createElement('style');
      style.id = 'mah-visibility-css';
      style.textContent = CANVAS_CSS;
      doc!.head.appendChild(style);
    }
  };
  editor.on('canvas:frame:load device:select change:device mjml:responsive:update load', () => setTimeout(paint));
  editor.onReady(() => setTimeout(paint));
}
