/** What to offer while a property or a value is typed. */
import { cssWords } from '../core/cssWords';
import { best } from '../core/fuzzy';
import { CSS_PROPS } from '../mah/cssProps';

export interface Offer {
  text: string;
  /** Beside it: `#303940` of `var(--navy)`. */
  detail?: string;
  color?: string;
}

const LIMIT = 12;
const NAMES = Object.keys(CSS_PROPS);

export function nameOffers(typed: string): Offer[] {
  const q = typed.trim().toLowerCase();
  if (!q) return [];
  const starts = NAMES.filter((n) => n.startsWith(q));
  const more = best(NAMES, q, (n) => ({ title: n, keywords: `${CSS_PROPS[n].words || ''} ${cssWords(n)}` }));
  return [...new Set([...starts, ...more])].slice(0, LIMIT).map((text) => ({ text }));
}

export interface Known {
  colors: { name?: string; value: string }[];
  fonts: string[];
}
const takesColor = (name: string) => !!CSS_PROPS[name]?.color || /color$/.test(name);

/** `typed`: what is in the field; undefined as long as it was only opened: everything is offered. */
export function valueOffers(name: string, typed: string | undefined, known: Known): Offer[] {
  const all: Offer[] = [
    ...(name === 'font-family' ? known.fonts.map((text) => ({ text })) : []),
    ...(CSS_PROPS[name]?.values || []).map((text) => ({ text })),
    ...(takesColor(name) || /^(border|background)/.test(name) ? known.colors.map((c) => ({ text: c.name || c.value, detail: c.name ? c.value : undefined, color: c.value })) : []),
  ];
  const each = [...new Map(all.map((o) => [o.text, o])).values()];
  const q = typed?.trim().toLowerCase();
  if (q === undefined) return each.slice(0, 40);
  if (!q) return each.slice(0, LIMIT);
  return each.filter((o) => o.text.toLowerCase() !== q && (o.text.toLowerCase().includes(q) || o.detail?.toLowerCase().startsWith(q))).slice(0, LIMIT);
}
export { takesColor };
