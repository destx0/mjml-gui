/**
 * Email client support data (caniemail.com, MIT) and the verdicts built on
 * it: which HTML / CSS works in which inbox, which needs a fallback, which
 * to avoid. The dataset is a separate chunk, loaded on first use.
 *
 * Data: caniemail.com (https://www.caniemail.com) by Rémi Parmentier and
 * contributors, MIT. Rebuild with `node tools/build-compat-data.js`.
 */
import { cssWords } from '../core/cssWords';
import { best } from '../core/fuzzy';

export type SupportCode = 'y' | 'a' | 'n' | 'u';

export interface CompatFeature {
  slug: string;
  title: string;
  category: 'css' | 'html' | 'image' | 'others';
  description?: string;
  keywords?: string[];
  notes?: string;
  notesByNum?: Record<string, string>;
  links?: Record<string, string>;
  tested?: string;
  body?: string;
  /** family → platform → [latest version, "y|a|n|u #notes", first version?, first value?] */
  support: Record<string, Record<string, string[]>>;
}

export interface CompatData {
  source: string;
  built: string;
  families: Record<string, { name: string; order: number; platforms: string[] }>;
  platforms: Record<string, string>;
  features: CompatFeature[];
}

let data: CompatData | null = null;
let loading: Promise<CompatData> | null = null;
let bySlug: Map<string, CompatFeature> | null = null;

/** The dataset, once loaded (`null` before). */
export const compatData = () => data;

/** Load the dataset (one chunk, cached). */
export function loadCompat(): Promise<CompatData> {
  if (data) return Promise.resolve(data);
  if (!loading) {
    loading = import('./caniemail-data.json')
      .then((mod: any) => {
        data = (mod.default || mod) as CompatData;
        bySlug = new Map(data.features.map((f) => [f.slug, f]));
        return data;
      })
      .catch((err) => {
        loading = null;
        throw err;
      });
  }
  return loading;
}

/** For tests and tools: use a dataset directly. */
export function setCompatData(next: CompatData | null) {
  data = next;
  bySlug = next ? new Map(next.features.map((f) => [f.slug, f])) : null;
  loading = next ? Promise.resolve(next) : null;
}

export const featureBySlug = (slug: string) => bySlug?.get(slug);

/* ------------------------------------------------------------------------ */
/* Clients                                                                   */
/* ------------------------------------------------------------------------ */

export type Target = [family: string, platform: string];

/** High-market-share client/platforms: the default audience. */
export const KEY_TARGETS: Target[] = [
  ['apple-mail', 'ios'],
  ['apple-mail', 'macos'],
  ['gmail', 'desktop-webmail'],
  ['gmail', 'ios'],
  ['gmail', 'android'],
  ['outlook', 'windows'],
  ['outlook', 'outlook-com'],
  ['outlook', 'macos'],
  ['outlook', 'ios'],
  ['outlook', 'android'],
  ['yahoo', 'desktop-webmail'],
  ['yahoo', 'ios'],
  ['yahoo', 'android'],
  ['samsung-email', 'android'],
];
export const KEY_FAMILIES = ['apple-mail', 'gmail', 'outlook', 'yahoo', 'samsung-email'];

const CLASSIC_OUTLOOK = new Set(['outlook/windows', 'outlook/windows-mail']);

const SHORT_FAMILY: Record<string, string> = {
  'apple-mail': 'Apple Mail',
  gmail: 'Gmail',
  outlook: 'Outlook',
  yahoo: 'Yahoo',
  'samsung-email': 'Samsung',
  aol: 'AOL',
  thunderbird: 'Thunderbird',
};
const SHORT_PLATFORM: Record<string, string> = {
  'desktop-webmail': 'web',
  'mobile-webmail': 'mobile web',
  ios: 'iOS',
  android: 'Android',
  macos: 'macOS',
  windows: 'Windows',
  'windows-mail': 'Windows Mail',
  'outlook-com': 'Outlook.com',
  'desktop-app': 'desktop',
  webmail: 'web',
};

export const familyName = (fam: string) => SHORT_FAMILY[fam] || data?.families[fam]?.name || fam;
export const platformName = (plat: string) => SHORT_PLATFORM[plat] || data?.platforms[plat] || plat;

/** "Outlook Windows (classic)", "Gmail iOS"… */
export function targetLabel(fam: string, plat: string) {
  if (fam === 'outlook' && plat === 'outlook-com') return 'Outlook.com';
  if (fam === 'outlook' && plat === 'windows') return 'Outlook Windows (classic)';
  return `${familyName(fam)} ${platformName(plat)}`;
}

/**
 * Short client list for messages: a whole client by name, otherwise its
 * platforms — "Outlook Windows", "Gmail iOS, Android", "Yahoo".
 */
export function shortClients(entries: { family: string; platform: string }[], targets: Target[] = KEY_TARGETS): string {
  const byFam = new Map<string, string[]>();
  entries.forEach((e) => byFam.set(e.family, [...(byFam.get(e.family) || []), e.platform]));
  const parts: string[] = [];
  byFam.forEach((plats, fam) => {
    const targeted = targets.filter(([f]) => f === fam).map(([, p]) => p);
    if (targeted.length && targeted.every((p) => plats.includes(p))) return parts.push(familyName(fam));
    const rest = plats.filter((p) => !(fam === 'outlook' && p === 'outlook-com'));
    rest.length && parts.push(`${familyName(fam)} ${rest.map(platformName).join(', ')}`);
    rest.length < plats.length && parts.push('Outlook.com');
  });
  return parts.join(', ');
}

/** A support note without the "Partial." lead-in the mark already says. */
export const noteText = (note: string) =>
  note.replace(/^(Partial(ly)?( support(ed)?)?|Not supported|Buggy)\.\s*/i, '').replace(/^./, (c) => c.toUpperCase());

/**
 * Targets for a set of families: the key platforms for key families, every
 * platform for the others. Empty / undefined → the key clients.
 */
export function targetsFor(families?: string[] | null): Target[] {
  if (!families || !families.length) return KEY_TARGETS.slice();
  const out: Target[] = [];
  families.forEach((fam) => {
    const key = KEY_TARGETS.filter(([f]) => f === fam);
    if (key.length) out.push(...key);
    else (data?.families[fam]?.platforms || []).forEach((p) => out.push([fam, p]));
  });
  return out;
}

/* ------------------------------------------------------------------------ */
/* Verdicts                                                                  */
/* ------------------------------------------------------------------------ */

export type Tier = 'safe' | 'partial' | 'outlook' | 'progressive' | 'avoid' | 'unknown';

export const TIERS: { key: Tier; label: string; short: string; description: string }[] = [
  { key: 'safe', label: 'Safe', short: 'Safe', description: 'Supported in every client you target. Use freely.' },
  { key: 'partial', label: 'Use, check notes', short: 'Check notes', description: 'Nothing fails outright, but some client only partly supports it. The notes hold the catch.' },
  { key: 'outlook', label: 'Needs Outlook fallback', short: 'Outlook fallback', description: 'Works everywhere except classic Outlook for Windows (Word engine). Add an Outlook fallback or accept the degraded look there.' },
  { key: 'progressive', label: 'Progressive enhancement', short: 'Progressive', description: 'Most clients you target support it, some don’t. Use it only if the email still works without it.' },
  { key: 'avoid', label: 'Avoid', short: 'Avoid', description: 'Fails in a large part of the clients you target. Use the conventional alternative.' },
  { key: 'unknown', label: 'Unknown', short: 'Unknown', description: 'No test data for the clients you target.' },
];
export const TIER_RANK: Record<Tier, number> = { safe: 0, partial: 1, outlook: 2, progressive: 3, avoid: 4, unknown: -1 };
export const tierInfo = (tier: Tier) => TIERS.find((t) => t.key === tier)!;

export interface SupportEntry {
  family: string;
  platform: string;
  version: string;
  code: SupportCode;
  notes: string[];
  /** Earlier version + code when support changed. */
  was?: { version: string; code: SupportCode };
}

const parseValue = (v: string): { code: SupportCode; notes: string[] } => {
  const parts = String(v || '').trim().split(/\s+/);
  const code = (['y', 'a', 'n', 'u'].includes(parts[0]) ? parts[0] : 'u') as SupportCode;
  return { code, notes: parts.slice(1).filter((p) => p.startsWith('#')).map((p) => p.slice(1)) };
};

/** Latest support of a feature in one client/platform (`null` when untested). */
export function supportIn(f: CompatFeature, fam: string, plat: string): SupportEntry | null {
  const e = f.support[fam]?.[plat];
  if (!e) return null;
  const { code, notes } = parseValue(e[1]);
  const entry: SupportEntry = { family: fam, platform: plat, version: e[0], code, notes };
  if (e.length > 2) entry.was = { version: e[2], code: parseValue(e[3]).code };
  return entry;
}

/** Every client/platform the feature was tested in, in display order. */
export function allSupport(f: CompatFeature): SupportEntry[] {
  const order = (fam: string) => data?.families[fam]?.order ?? 99;
  return Object.keys(f.support)
    .sort((a, b) => order(a) - order(b) || a.localeCompare(b))
    .flatMap((fam) => Object.keys(f.support[fam]).map((plat) => supportIn(f, fam, plat)!));
}

export interface Verdict {
  tier: Tier;
  no: SupportEntry[];
  partial: SupportEntry[];
  yes: SupportEntry[];
}

/** Verdict for a feature over the targeted clients. */
export function verdict(f: CompatFeature, targets: Target[] = KEY_TARGETS): Verdict {
  const v: Verdict = { tier: 'unknown', no: [], partial: [], yes: [] };
  targets.forEach(([fam, plat]) => {
    const s = supportIn(f, fam, plat);
    if (!s) return;
    if (s.code === 'n') v.no.push(s);
    else if (s.code === 'a') v.partial.push(s);
    else if (s.code === 'y') v.yes.push(s);
  });
  const known = v.no.length + v.partial.length + v.yes.length;
  if (!known) v.tier = 'unknown';
  else if (!v.no.length && !v.partial.length) v.tier = 'safe';
  else if (!v.no.length) v.tier = 'partial';
  else if (v.no.every((s) => CLASSIC_OUTLOOK.has(`${s.family}/${s.platform}`)) && v.yes.length + v.partial.length > 0) v.tier = 'outlook';
  else v.tier = (v.yes.length + 0.5 * v.partial.length) / known >= 0.6 ? 'progressive' : 'avoid';
  return v;
}

/** caniemail.com's "estimated support": share of all tested client/platforms. */
export function estimatedSupport(f: CompatFeature) {
  const counts = { y: 0, a: 0, n: 0, u: 0 };
  allSupport(f).forEach((s) => counts[s.code]++);
  const total = counts.y + counts.a + counts.n + counts.u || 1;
  const pct = (n: number) => Math.round((n * 1000) / total) / 10;
  return { y: pct(counts.y), a: pct(counts.a), n: pct(counts.n), u: pct(counts.u) };
}

/** "Gmail (all), Outlook Windows (classic) #1" */
export function compressClients(entries: SupportEntry[], targets: Target[] = KEY_TARGETS, withNotes = true): string {
  const byFam = new Map<string, SupportEntry[]>();
  entries.forEach((e) => byFam.set(e.family, [...(byFam.get(e.family) || []), e]));
  const parts: string[] = [];
  byFam.forEach((list, fam) => {
    const targeted = new Set(targets.filter(([f]) => f === fam).map(([, p]) => p));
    const listed = new Set(list.map((e) => e.platform));
    const notes = withNotes ? Array.from(new Set(list.flatMap((e) => e.notes))).sort().map((n) => ` #${n}`).join('') : '';
    if (targeted.size > 1 && Array.from(targeted).every((p) => listed.has(p))) parts.push(`${familyName(fam)} (all)${notes}`);
    else parts.push(list.map((e) => targetLabel(fam, e.platform) + (withNotes ? e.notes.map((n) => ` #${n}`).join('') : '')).join(', '));
  });
  return parts.join(', ');
}

/** Does the feature fail (latest: no) in any targeted platform of `family`? */
export function breaksIn(f: CompatFeature, family: string, targets: Target[] = KEY_TARGETS) {
  const plats = targets.filter(([fam]) => fam === family).map(([, p]) => p);
  const list = plats.length ? plats : Object.keys(f.support[family] || {});
  return list.some((p) => supportIn(f, family, p)?.code === 'n');
}

/* ------------------------------------------------------------------------ */
/* Search                                                                    */
/* ------------------------------------------------------------------------ */

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** What people call it: "round" for border-radius. */
const wordsFor = (f: CompatFeature) => ` ${cssWords(f.slug.replace(/^css-/, ''))}`;

/** Features matching words (title, slug, keywords, description, other names), best first. */
export function searchFeatures(query: string, features: CompatFeature[] = data?.features || []): CompatFeature[] {
  const q = norm(query);
  if (!q) return features.slice();
  const words = q.split(/[\s,]+/).filter(Boolean);
  const scored: [number, CompatFeature][] = [];
  features.forEach((f) => {
    const title = norm(f.title);
    const bare = title.replace(/^<|>.*$/g, '');
    const hay = [f.slug, title, ...(f.keywords || []), (f.description || '').toLowerCase()].join(' ');
    let s = 0;
    if (q === f.slug || q === title || q === bare || q === title.replace(/ (property|element|attribute|unit|shorthand)$/, '')) s += 100;
    if (title.startsWith(q)) s += 40;
    else if (title.includes(q) || f.slug.includes(q)) s += 25;
    let all = true;
    words.forEach((w) => {
      if (title.includes(w) || f.slug.includes(w)) s += 10;
      else if (hay.includes(w)) s += 3;
      else if (wordsFor(f).includes(` ${w}`)) s += 2;
      else all = false;
    });
    if (s && all) scored.push([s, f]);
  });
  // A slip or letters left out: "border-raduis", "brdr".
  if (!scored.length) return best(features, q, (f) => ({ title: f.title, detail: f.slug, keywords: `${(f.keywords || []).join(' ')}${wordsFor(f)}` }));
  return scored.sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title)).map(([, f]) => f);
}

/* ------------------------------------------------------------------------ */
/* What to use instead                                                       */
/* ------------------------------------------------------------------------ */

/** Conventional email-safe replacements, by slug prefix (first match wins). */
const ALTERNATIVES: [RegExp, string][] = [
  [/^css-(display-flex|display-grid|flex|gap|grid|justify|align-|float|order)/, 'Nested tables (in .mah: rows, columns and boxes) with padding and align. Columns already stack on mobile.'],
  [/^css-(position|left-right|z-index|inset)/, 'Table layout. For text over an image, use a box with a background image.'],
  [/^css-margin/, 'Padding on the element or its column; spacers between blocks. Outlook only pads table cells.'],
  [/^css-(background-image|linear-gradient|radial-gradient|conic-gradient|background-size|background-position|background-repeat)/, 'A background color as the base, the image as enhancement.'],
  [/^css-border-radius/, 'Accept square corners in classic Outlook, or use a VML roundrect inside an Outlook-only <!--[if mso]> block.'],
  [/^css-at-font-face|^css-at-import|^html-link/, 'Keep a robust fallback stack after the web font (e.g. Mulish, Arial, sans-serif). Gmail, Outlook and Yahoo show the fallback.'],
  [/^css-(variables|unit-calc|function-)/, 'Literal values (compute them before sending).'],
  [/^css-unit-(rem|vh|vw|vmin|vmax|ch|ex)/, 'px (and % for widths).'],
  [/^(html-svg|html-picture|html-srcset|image-(svg|webp|avif|heif))/, 'An <img> with PNG, JPG or GIF and an explicit width. Use a 2× image scaled down by width.'],
  [/^html-(video|audio)/, 'An animated GIF, or a poster image linking to the video.'],
  [/^html-(form|input|button|select|textarea)/, 'A button linking to a web page.'],
  [/^css-at-media-prefers-color-scheme|^html-meta-color-scheme|^css-color-scheme/, 'Design that survives forced dark mode (logos with an outline, no pure-black-on-white assumptions); the media query only as enhancement.'],
  [/^css-pseudo-|^css-selector-(adjacent|general|has)/, 'Real markup in the HTML. Treat hover effects as nice-to-have.'],
  [/^html-style/, 'Critical styles inline (the compiler inlines stylesheet rules); <style> only for media queries and extras.'],
  [/^css-box-shadow|^css-text-shadow/, 'Borders or a shadow baked into an image.'],
  [/^html-target/, 'Leave it: links open in a new tab or the browser in most clients anyway.'],
  [/^css-(animation|transition|transform)/, 'An animated GIF, or a static design that works without motion.'],
];

export const alternativeFor = (slug: string) => ALTERNATIVES.find(([re]) => re.test(slug))?.[1];

export const caniemailUrl = (slug: string) => `https://www.caniemail.com/features/${slug}/`;
