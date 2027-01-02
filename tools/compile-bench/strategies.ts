/**
 * Compile and compaction strategies for `.mah` benchmarking.
 *
 * Strategies are ordered along the compatibility <-> size spectrum:
 *  - S0 baseline:           Raw `compileMah()` output (pretty-printed).
 *  - S1 prod-default:       Current default export pipeline (`removeUnusedCss` + `minifyHtml`).
 *  - S2 prod-opt:           Existing `optimizeHtml` + `compressClassNames` + `minifyHtml`.
 *  - S3 css-compact:        S2 + deep `<style>` / `@media` compaction (merge duplicate
 *                           `@media` blocks, dedup identical rules, collapse equivalent
 *                           generated classes like `mah-m*`/`mah-t*`, group selectors,
 *                           prune redundant media overrides, shorthand & value minify).
 *  - S4 inline-compact:     S3 + tighter Outlook-safe inline style compaction (value minify,
 *                           drop default `font-weight:normal`/`text-decoration:none`,
 *                           recursive cell typography hoisting). 100% inline + Outlook + Gmail IMAP safe.
 *  - S5a combo-class:       Extract exact repeated desktop inline style combos (>= 2 uses)
 *                           into a single class (first in `class=""` for Classic Outlook)
 *                           + drop redundant `!important` in `@media` when safe.
 *  - S5b base-delta:        Extract frequent property bundles (typography / box) into a single
 *                           desktop class (first in `class=""` for Classic Outlook) while keeping
 *                           unique per-element overrides as tiny inline `style=""` deltas +
 *                           drop redundant `!important` in `@media` when safe.
 *  - S6 atomic-floor:       Atomic utility classes in `<style>` for all repeated declarations
 *                           + drop redundant `!important` (modern clients only; shows the
 *                           theoretical size floor).
 */
import { selectAll } from 'css-select';
import { parse as parseSelector } from 'css-what';
import { auditCompiledHtml } from '../../src/compat/htmlAudit';
import { compressClassNames } from '../../src/htmlTools/classNames';
import { compileMah, statsOf } from '../../src/mah';
import type { MahElement, MahNode } from '../../src/mah/ast';
import { getAttr, hasAttr, isElement } from '../../src/mah/ast';
import { CssAtRule, CssItem, CssRule, Decl, longhands, makeAdapter, parseCss, parseDecls, printStyle, specificity } from '../../src/mah/css';
import { DEMO_DATA } from '../../src/mah/editor/demoData';
import type { MahHost } from '../../src/mah/include';
import { parseMah } from '../../src/mah/parse';
import { optimizeHtml } from '../../src/optimizeHtml';
import { minifyHtml, removeEmptyConditionals, removeUnusedCss } from '../../src/production';
import { templateRanges } from '../../src/outputMode';
import { velocity } from '../../src/templating/velocity';

export { auditCompiledHtml, compileMah, DEMO_DATA, statsOf, velocity };

export interface StrategyDef {
  id: string;
  label: string;
  outlookSafe: 'yes' | 'single-class' | 'no';
  gmailImapSafe: boolean;
  run: (compiledHtml: string) => string;
}

/* ========================================================================== */
/* Low-level HTML / <style> utilities                                         */
/* ========================================================================== */

/** Find every `<style>...</style>` block outside `<!--[if mso]...-->` comments. */
function splitStyleBlocks(html: string): {
  parts: Array<{ kind: 'html' | 'style'; raw: string; open?: string; css?: string; close?: string }>;
} {
  const parts: Array<{ kind: 'html' | 'style'; raw: string; open?: string; css?: string; close?: string }> = [];
  let i = 0;
  let last = 0;
  while (i < html.length) {
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    const m = /^<style\b[^>]*>/i.exec(html.slice(i, i + 120));
    if (m) {
      const closeIdx = html.toLowerCase().indexOf('</style', i + m[0].length);
      if (closeIdx >= 0) {
        const closeEnd = html.indexOf('>', closeIdx);
        if (closeEnd >= 0) {
          if (i > last) parts.push({ kind: 'html', raw: html.slice(last, i) });
          const open = m[0];
          const css = html.slice(i + open.length, closeIdx);
          const close = html.slice(closeIdx, closeEnd + 1);
          parts.push({ kind: 'style', raw: html.slice(i, closeEnd + 1), open, css, close });
          i = last = closeEnd + 1;
          continue;
        }
      }
    }
    i++;
  }
  if (last < html.length) parts.push({ kind: 'html', raw: html.slice(last) });
  return { parts };
}

/** Parse HTML into a MahNode tree for selector matching (read-only analysis). */
function parseDom(html: string): { roots: MahNode[]; adapter: ReturnType<typeof makeAdapter> } {
  const parsed = parseMah(html, { file: '<bench>' });
  const roots = parsed.doc.children;
  return { roots, adapter: makeAdapter(roots) };
}

function queryMatches(selector: string, dom: { roots: MahNode[]; adapter: ReturnType<typeof makeAdapter> }): MahElement[] | null {
  try {
    return selectAll(selector, dom.roots as any, { adapter: dom.adapter as any, xmlMode: false }) as unknown as MahElement[];
  } catch {
    return null;
  }
}

/* ========================================================================== */
/* CSS value & declaration compaction                                         */
/* ========================================================================== */

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

function minifyCssValue(prop: string, raw: string): string {
  if (/url\(|["']|data:/i.test(raw)) return raw.trim();
  let v = raw.trim().replace(/\s+/g, ' ');
  // #aabbcc -> #abc
  v = v.replace(/#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3(?![0-9a-f])/gi, '#$1$2$3');
  // 0px -> 0 (avoid inside calc() or fractional numbers like 10px / 0.5px)
  if (!/calc\(/i.test(v)) {
    v = v.replace(/(^|[\s,(])0(?:px|pt|em|rem|%)(?=$|[\s,)])/gi, '$10');
  }
  // font-weight keywords
  if (prop === 'font-weight') {
    if (v.toLowerCase() === 'bold') v = '700';
    else if (v.toLowerCase() === 'normal') v = '400';
  }
  // collapse comma spaces in font-family / shadows
  if (prop === 'font-family') v = v.replace(/\s*,\s*/g, ',');
  return v;
}

function shortBox(box: [string, string, string, string]): string {
  const [t, r, b, l] = box;
  if (r !== l) return `${t} ${r} ${b} ${l}`;
  if (t !== b) return `${t} ${r} ${b}`;
  if (t !== r) return `${t} ${r}`;
  return t;
}

function expandBox(value: string): [string, string, string, string] | null {
  const parts = value.trim().split(/\s+/);
  if (parts.length < 1 || parts.length > 4 || /[()]/.test(value)) return null;
  const t = parts[0];
  const r = parts[1] ?? t;
  const b = parts[2] ?? t;
  const l = parts[3] ?? r;
  return [t, r, b, l];
}

/** Normalize, deduplicate, and shorthand-collapse a declaration list. */
function compactDecls(decls: Decl[]): Decl[] {
  if (decls.some((d) => d.velocity)) return decls;
  // Normalize values
  let list: Decl[] = decls.map((d) => ({ ...d, value: minifyCssValue(d.prop, d.value) }));

  // Keep last declaration per exact property (respecting !important)
  const normal: Decl[] = [];
  const imp: Decl[] = [];
  for (const d of list) (d.important ? imp : normal).push(d);
  const dedup = (arr: Decl[]) => {
    const last = new Map<string, number>();
    arr.forEach((d, idx) => last.set(d.prop, idx));
    return arr.filter((d, idx) => last.get(d.prop) === idx);
  };
  const dedupNormal = dedup(normal);
  const dedupImp = dedup(imp);
  const impProps = new Set(dedupImp.map((d) => d.prop));
  list = [...dedupNormal.filter((d) => !impProps.has(d.prop)), ...dedupImp];

  // Collapse margin-* / padding-* into shorthand when all 4 sides exist with same importance
  for (const prop of ['margin', 'padding'] as const) {
    const related = list.filter((d) => d.prop === prop || SIDES.some((s) => d.prop === `${prop}-${s}`));
    if (related.length < 2) continue;
    const allSameImp = related.every((d) => d.important === related[0].important);
    if (!allSameImp) continue;
    const box: (string | undefined)[] = [undefined, undefined, undefined, undefined];
    let ok = true;
    for (const d of related) {
      if (d.prop === prop) {
        const exp = expandBox(d.value);
        if (!exp) {
          ok = false;
          break;
        }
        box.splice(0, 4, ...exp);
      } else {
        const idx = SIDES.indexOf(d.prop.slice(prop.length + 1) as (typeof SIDES)[number]);
        if (idx >= 0) box[idx] = d.value;
      }
    }
    if (!ok || box.some((x) => x === undefined)) continue;
    const shortVal = shortBox(box as [string, string, string, string]);
    const shortDecl: Decl = { prop, value: shortVal, important: related[0].important };
    // Only replace if shorter
    const oldLen = related.reduce((s, d) => s + d.prop.length + d.value.length + 2, 0);
    const newLen = shortDecl.prop.length + shortDecl.value.length + 2;
    if (newLen <= oldLen) {
      const firstIdx = list.indexOf(related[0]);
      list = list.filter((d) => !related.includes(d));
      list.splice(firstIdx, 0, shortDecl);
    }
  }
  return list;
}

/** Compact CSS printer: zero wasted whitespace, no trailing semicolon. */
function printCssCompact(items: CssItem[]): string {
  const declStr = (d: Decl) => (d.velocity ? d.value : `${d.prop}:${d.value}${d.important ? '!important' : ''}`);
  const out: string[] = [];
  for (const it of items) {
    if (it.type === 'rule') {
      if (!it.decls.length) continue;
      const sel = it.selector
        .replace(/\s*,\s*/g, ',')
        .replace(/\s*([>+~])\s*/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
      out.push(`${sel}{${it.decls.map(declStr).join(';')}}`);
      continue;
    }
    if (it.velocity !== undefined) {
      out.push(it.velocity);
      continue;
    }
    const prelude = it.prelude
      .replace(/\s*:\s*/g, ':')
      .replace(/\(\s+/g, '(')
      .replace(/\s+\)/g, ')')
      .replace(/\s+/g, ' ')
      .trim();
    const head = `@${it.name}${prelude ? (prelude.startsWith('(') ? prelude : ' ' + prelude) : ''}`;
    if (it.rules) {
      const inner = printCssCompact(it.rules);
      if (inner) out.push(`${head}{${inner}}`);
    } else if (it.decls) {
      if (it.decls.length) out.push(`${head}{${it.decls.map(declStr).join(';')}}`);
    } else if (it.raw !== undefined) {
      out.push(`${head}{${it.raw.replace(/\s+/g, ' ').trim()}}`);
    } else {
      out.push(`${head};`);
    }
  }
  return out.join('');
}

/** Property family key (so `margin` conflicts with `margin-bottom`, `border` with `border-color`, etc.). */
function propFamily(prop: string): string {
  if (prop === 'margin' || prop.startsWith('margin-')) return 'margin';
  if (prop === 'padding' || prop.startsWith('padding-')) return 'padding';
  if (prop === 'border' || prop.startsWith('border-')) {
    if (prop === 'border-radius') return 'border-radius';
    if (prop === 'border-collapse') return 'border-collapse';
    return 'border';
  }
  if (prop === 'background' || prop.startsWith('background-')) return 'background';
  if (prop === 'font' || prop.startsWith('font-')) return 'font';
  return prop;
}

function rulePropFamilies(rule: CssRule): Set<string> {
  const s = new Set<string>();
  for (const d of rule.decls) s.add(propFamily(d.prop));
  return s;
}

function itemsPropFamilies(items: CssItem[]): Set<string> {
  const s = new Set<string>();
  for (const it of items) {
    if (it.type === 'rule') for (const f of rulePropFamilies(it)) s.add(f);
    else if (it.rules) for (const f of itemsPropFamilies(it.rules)) s.add(f);
  }
  return s;
}

function setsOverlap<T>(a: Set<T>, b: Set<T>): boolean {
  for (const x of a) if (b.has(x)) return true;
  return false;
}

const normPrelude = (p: string) =>
  p
    .trim()
    .replace(/\s*:\s*/g, ':')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+/g, ' ')
    .toLowerCase();

/** Check whether two lists of CSS rules touch any overlapping DOM element on any overlapping property family. */
function blocksConflict(a: CssItem[], b: CssItem[], dom: { roots: MahNode[]; adapter: ReturnType<typeof makeAdapter> }): boolean {
  const collect = (items: CssItem[]): Array<{ els: Set<MahElement> | null; fams: Set<string> }> => {
    const out: Array<{ els: Set<MahElement> | null; fams: Set<string> }> = [];
    for (const it of items) {
      if (it.type === 'rule') {
        const m = queryMatches(it.selector, dom);
        out.push({ els: m ? new Set(m) : null, fams: rulePropFamilies(it) });
      } else if (it.rules) out.push(...collect(it.rules));
      else return [{ els: null, fams: new Set(['*']) }];
    }
    return out;
  };
  const ra = collect(a);
  const rb = collect(b);
  for (const x of ra) {
    for (const y of rb) {
      if (x.fams.has('*') || y.fams.has('*') || setsOverlap(x.fams, y.fams)) {
        if (!x.els || !y.els) return true;
        if (setsOverlap(x.els, y.els)) return true;
      }
    }
  }
  return false;
}

/**
 * Compact a list of CSS rules inside a single scope (top-level or inside one @media):
 *  - compact declarations
 *  - drop exact duplicate rules (keep last, or keep first if no conflict)
 *  - merge identical selectors when no conflicting rule sits between them
 *  - group identical declaration blocks into comma-separated selectors when safe
 */
function compactRuleList(items: CssItem[], dom: { roots: MahNode[]; adapter: ReturnType<typeof makeAdapter> }): CssItem[] {
  // 1. Compact decls on each rule & recursively compact nested @-rules
  const step1: CssItem[] = [];
  for (const it of items) {
    if (it.type === 'rule') {
      const decls = compactDecls(it.decls);
      if (decls.length) step1.push({ ...it, decls });
    } else if (it.rules) {
      const rules = compactRuleList(it.rules, dom);
      if (rules.length) step1.push({ ...it, rules });
    } else {
      step1.push(it);
    }
  }

  // 2. Merge identical @media blocks (adjacent always, or non-adjacent when no intervening block conflicts)
  const merged: CssItem[] = [];
  for (const it of step1) {
    if (it.type === 'at' && it.name === 'media' && it.rules) {
      const key = normPrelude(it.prelude);
      // Try merging with the most recent matching @media if intervening blocks don't conflict
      let targetIdx = -1;
      for (let j = merged.length - 1; j >= 0; j--) {
        const cand = merged[j];
        if (cand.type === 'at' && cand.name === 'media' && cand.rules && normPrelude(cand.prelude) === key) {
          const between = merged.slice(j + 1);
          if (!between.length || !blocksConflict(between, it.rules, dom)) {
            targetIdx = j;
          }
          break;
        }
      }
      if (targetIdx >= 0) {
        const target = merged[targetIdx] as CssAtRule;
        target.rules = compactRuleList([...(target.rules || []), ...it.rules], dom);
        continue;
      }
    }
    merged.push(it);
  }

  // 3. Deduplicate exact identical rules (e.g. repeated `.mah-z.mah-z.mah-z{margin:0!important}`): keep the LAST copy
  const declKey = (r: CssRule) =>
    r.decls
      .map((d) => (d.velocity ? `V:${d.value}` : `${d.prop}:${d.value}${d.important ? '!' : ''}`))
      .join(';');
  const ruleKey = (r: CssRule) => `${r.selector.trim()}||${declKey(r)}`;
  const lastExact = new Map<string, number>();
  merged.forEach((it, idx) => {
    if (it.type === 'rule') lastExact.set(ruleKey(it), idx);
  });
  const deduped = merged.filter((it, idx) => it.type !== 'rule' || lastExact.get(ruleKey(it)) === idx);

  // 4. Merge repeated same-selector rules when no intervening rule conflicts on overlapping elements/properties
  const bySel: CssItem[] = [];
  for (const it of deduped) {
    if (it.type !== 'rule' || it.decls.some((d) => d.velocity)) {
      bySel.push(it);
      continue;
    }
    let mergedInto = false;
    for (let j = bySel.length - 1; j >= 0; j--) {
      const prev = bySel[j];
      if (prev.type !== 'rule') break;
      if (prev.selector.trim() === it.selector.trim()) {
        const between = bySel.slice(j + 1);
        if (!between.length || !blocksConflict(between, [it], dom)) {
          prev.decls = compactDecls([...prev.decls, ...it.decls]);
          mergedInto = true;
        }
        break;
      }
    }
    if (!mergedInto) bySel.push(it);
  }

  // 5. Group rules with identical declaration sets (`.a,.b{...}`) when safe
  const grouped: CssItem[] = [];
  for (const it of bySel) {
    if (it.type !== 'rule' || it.decls.some((d) => d.velocity)) {
      grouped.push(it);
      continue;
    }
    const dk = declKey(it);
    let combined = false;
    for (let j = grouped.length - 1; j >= 0; j--) {
      const prev = grouped[j];
      if (prev.type !== 'rule') break;
      if (declKey(prev) === dk) {
        const between = grouped.slice(j + 1);
        if (!between.length || !blocksConflict(between, [it], dom)) {
          const existing = new Set(prev.selector.split(',').map((s) => s.trim()));
          const incoming = it.selector
            .split(',')
            .map((s) => s.trim())
            .filter((s) => !existing.has(s));
          if (incoming.length) prev.selector = `${prev.selector},${incoming.join(',')}`;
          combined = true;
          break;
        }
      }
    }
    if (!combined) grouped.push(it);
  }

  return grouped;
}

/**
 * Collapse equivalent single-purpose classes (especially generated `mah-mN`, `mah-tN`, `mah-ownN`
 * or custom classes that share identical CSS rules across the entire stylesheet and aren't
 * referenced by Velocity or attribute selectors).
 */
function collapseEquivalentClasses(html: string): string {
  if (templateRanges(html).length > 0 && /class\s*=\s*["'][^"']*[$#{]/.test(html)) return html;
  const { parts } = splitStyleBlocks(html);
  const styleParts = parts.filter((p) => p.kind === 'style');
  if (!styleParts.length) return html;
  if (styleParts.some((p) => templateRanges(p.css || '').length > 0)) return html;

  // Parse all non-MSO stylesheets
  const parsedSheets = styleParts.map((p) => parseCss(p.css || ''));
  // Track every single-class `.foo` rule occurrence and any complex reference
  const complexRefs = new Set<string>();
  const signatures = new Map<string, string[]>(); // className -> list of "mediaKey|decls"

  const scan = (items: CssItem[], mediaKey: string) => {
    for (const it of items) {
      if (it.type === 'at') {
        if (it.rules) scan(it.rules, `${mediaKey}@${it.name}:${normPrelude(it.prelude)}`);
        continue;
      }
      const sels = it.selector.split(',').map((s) => s.trim());
      const dk = compactDecls(it.decls)
        .map((d) => `${d.prop}:${d.value}${d.important ? '!' : ''}`)
        .join(';');
      for (const s of sels) {
        const simple = /^\.([A-Za-z_-][\w-]*)$/.exec(s);
        if (simple) {
          const name = simple[1];
          if (!signatures.has(name)) signatures.set(name, []);
          signatures.get(name)!.push(`${mediaKey}|${dk}`);
        } else {
          for (const m of s.matchAll(/\.([A-Za-z_-][\w-]*)/g)) complexRefs.add(m[1]);
        }
      }
    }
  };
  parsedSheets.forEach((items) => scan(items, ''));

  // Also protect classes mentioned in MSO conditional styles
  for (const m of html.matchAll(/<!--\[if[\s\S]*?<style[\s\S]*?<\/style>[\s\S]*?<!\[endif\]-->/gi)) {
    for (const c of m[0].matchAll(/\.([A-Za-z_-][\w-]*)/g)) complexRefs.add(c[1]);
  }
  // Protect attribute selectors `[class*=...]`
  if (/\[\s*class\b/i.test(styleParts.map((p) => p.css).join('\n'))) return html;

  // Group classes that have the EXACT same rule signature (and are ONLY used as simple `.cls` selectors)
  const bySig = new Map<string, string[]>();
  for (const [name, list] of signatures.entries()) {
    if (complexRefs.has(name)) continue;
    // Never merge classes with different numbers of occurrences unless identical
    const sig = list.join('||');
    if (!bySig.has(sig)) bySig.set(sig, []);
    bySig.get(sig)!.push(name);
  }

  const rename = new Map<string, string>();
  for (const names of bySig.values()) {
    if (names.length < 2) continue;
    const canon = names[0];
    for (let k = 1; k < names.length; k++) rename.set(names[k], canon);
  }
  if (!rename.size) return html;

  // Rewrite class names in CSS selectors & HTML `class="..."` attributes
  const rewriteItems = (items: CssItem[]): CssItem[] =>
    items.map((it) => {
      if (it.type === 'at') return it.rules ? { ...it, rules: rewriteItems(it.rules) } : it;
      const sels = it.selector.split(',').map((s) => {
        const simple = /^\.([A-Za-z_-][\w-]*)$/.exec(s.trim());
        return simple && rename.has(simple[1]) ? `.${rename.get(simple[1])}` : s.trim();
      });
      const uniq = Array.from(new Set(sels));
      return { ...it, selector: uniq.join(',') };
    });

  let styleIdx = 0;
  const out = parts
    .map((p) => {
      if (p.kind === 'style') {
        const items = rewriteItems(parsedSheets[styleIdx++]);
        return `${p.open}${printCssCompact(items)}${p.close}`;
      }
      // Replace class tokens inside `class="..."` attributes (skipping comments)
      return p.raw.replace(/<!--[\s\S]*?-->|(\sclass\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, (whole, pre?: string, dq?: string, sq?: string) => {
        if (!pre) return whole;
        const val = dq ?? sq ?? '';
        const q = sq !== undefined ? "'" : '"';
        const toks = val
          .split(/\s+/)
          .filter(Boolean)
          .map((t) => rename.get(t) ?? t);
        const uniq = Array.from(new Set(toks));
        return `${pre}${q}${uniq.join(' ')}${q}`;
      });
    })
    .join('');

  return out;
}

/**
 * Prune redundant declarations inside `@media (max-width: W)` blocks when EVERY
 * matched element already has the exact same value active at width W (from inline
 * style or an active wider `@media` rule), with zero intervening overrides.
 */
function pruneRedundantMediaDecls(items: CssItem[], dom: { roots: MahNode[]; adapter: ReturnType<typeof makeAdapter> }): CssItem[] {
  // Build baseline inline longhand values per element
  const inlineVal = new Map<MahElement, Map<string, string>>();
  const walkEl = (nodes: MahNode[]) => {
    for (const n of nodes) {
      if (!isElement(n)) continue;
      const st = getAttr(n, 'style');
      if (st) {
        const map = new Map<string, string>();
        for (const d of longhands(parseDecls(st))) {
          if (!d.velocity) map.set(d.prop, minifyCssValue(d.prop, d.value));
        }
        inlineVal.set(n, map);
      }
      walkEl(n.children);
    }
  };
  walkEl(dom.roots);

  // Check if any non-media base rule touches elements (if so, be conservative on those properties)
  const baseTouched = new Set<string>();
  for (const it of items) {
    if (it.type === 'rule') {
      for (const d of longhands(it.decls)) baseTouched.add(d.prop);
    }
  }

  // Track active `@media (max-width: W)` rules seen so far in descending order
  interface PriorMedia {
    maxW: number;
    rule: CssRule;
    els: Set<MahElement>;
    vals: Map<string, string>;
  }
  const priors: PriorMedia[] = [];

  const maxWidthOf = (prelude: string): number | null => {
    const m = /^\s*(?:only\s+)?(?:screen\s+and\s+)?\(\s*max-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)\s*$/i.exec(prelude);
    return m ? Number(m[1]) : null;
  };

  return items.map((it) => {
    if (it.type !== 'at' || it.name !== 'media' || !it.rules) return it;
    const w = maxWidthOf(it.prelude);
    if (w === null) return it;

    const newRules: CssItem[] = [];
    for (const r of it.rules) {
      if (r.type !== 'rule' || r.decls.some((d) => d.velocity)) {
        newRules.push(r);
        continue;
      }
      const matched = queryMatches(r.selector, dom);
      if (!matched || !matched.length) {
        newRules.push(r);
        continue;
      }
      const elSet = new Set(matched);
      // For each declaration in this rule, check if EVERY matched element already has the exact same active value at width w
      const keptDecls: Decl[] = [];
      for (const d of r.decls) {
        const exp = longhands([d]).map((x) => ({ ...x, value: minifyCssValue(x.prop, x.value) }));
        const redundant =
          !exp.some((x) => baseTouched.has(x.prop)) &&
          exp.every((x) =>
            matched.every((el) => {
              // Find current active value at width w from inline + any active prior media (maxW >= w)
              let cur = inlineVal.get(el)?.get(x.prop);
              for (const p of priors) {
                if (p.maxW >= w && p.els.has(el) && p.vals.has(x.prop)) {
                  cur = p.vals.get(x.prop);
                }
              }
              return cur === x.value;
            }),
          );
        if (!redundant) keptDecls.push(d);
      }
      if (keptDecls.length) {
        const vals = new Map<string, string>();
        for (const x of longhands(keptDecls)) vals.set(x.prop, minifyCssValue(x.prop, x.value));
        const keptRule: CssRule = { ...r, decls: keptDecls };
        newRules.push(keptRule);
        priors.push({ maxW: w, rule: keptRule, els: elSet, vals });
      }
    }
    return { ...it, rules: newRules };
  });
}

/** Run deep CSS compaction on all non-MSO `<style>` blocks in `html`. */
function compactStylesheets(html: string): string {
  const stepA = collapseEquivalentClasses(html);
  const { parts } = splitStyleBlocks(stepA);
  const dom = parseDom(stepA);
  let changed = false;

  const out = parts
    .map((p) => {
      if (p.kind !== 'style') return p.raw;
      if (templateRanges(p.css || '').length > 0) return p.raw;
      const items = parseCss(p.css || '');
      const compacted1 = compactRuleList(items, dom);
      const pruned = pruneRedundantMediaDecls(compacted1, dom);
      const compacted2 = compactRuleList(pruned, dom);
      const text = printCssCompact(compacted2);
      changed = true;
      return `${p.open}${text}${p.close}`;
    })
    .join('');

  return changed ? out : stepA;
}

/* ========================================================================== */
/* S4: Smarter Outlook-safe inline style compaction                           */
/* ========================================================================== */

interface TagEl {
  kind: 'el';
  name: string;
  attrs: Array<{ name: string; value: string | null; quote: string }>;
  raw?: string;
  close: string;
  children: TagNode[];
  parent: TagEl | null;
  code: boolean;
}
interface TagLeaf {
  kind: 'text' | 'note' | 'code';
  raw: string;
}
type TagNode = TagEl | TagLeaf;

const VOID_TAGS = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
const RAW_TAGS = /^(style|script|title|textarea|xmp|pre)$/;
const isTagEl = (n: TagNode): n is TagEl => n.kind === 'el';

function parseTree(html: string): TagEl | null {
  const code = templateRanges(html);
  let next = 0;
  const root: TagEl = { kind: 'el', name: '', attrs: [], raw: '', close: '', children: [], parent: null, code: true };
  let at = root;
  let i = 0;
  let textFrom = 0;
  const flush = (to: number) => {
    if (to > textFrom) at.children.push({ kind: 'text', raw: html.slice(textFrom, to) });
  };
  const codeAt = (k: number) => {
    while (next < code.length && code[next][1] <= k) next++;
    return next < code.length && code[next][0] <= k ? code[next][1] : 0;
  };
  while (i < html.length) {
    const end = codeAt(i);
    if (end) {
      flush(i);
      at.children.push({ kind: 'code', raw: html.slice(i, end) });
      i = textFrom = end;
      continue;
    }
    if (html[i] !== '<') {
      i++;
      continue;
    }
    if (html.startsWith('<!--', i)) {
      const stop = html.indexOf('-->', i + 4);
      if (stop < 0) return null;
      flush(i);
      at.children.push({ kind: 'note', raw: html.slice(i, stop + 3) });
      i = textFrom = stop + 3;
      continue;
    }
    if (html[i + 1] === '!' || html[i + 1] === '?') {
      const stop = html.indexOf('>', i);
      if (stop < 0) return null;
      flush(i);
      at.children.push({ kind: 'note', raw: html.slice(i, stop + 1) });
      i = textFrom = stop + 1;
      continue;
    }
    const closing = /^<\/([a-zA-Z][\w:-]*)\s*>/.exec(html.slice(i, i + 60));
    if (closing) {
      if (at === root || at.name !== closing[1].toLowerCase()) return null;
      flush(i);
      at.close = closing[0];
      at = at.parent!;
      i = textFrom = i + closing[0].length;
      continue;
    }
    const opening = /^<([a-zA-Z][\w:-]*)/.exec(html.slice(i, i + 60));
    if (!opening) {
      i++;
      continue;
    }
    let k = i + opening[0].length;
    let quote = '';
    let hasCode = false;
    for (; k < html.length; k++) {
      const stop = codeAt(k);
      if (stop) {
        hasCode = true;
        k = stop - 1;
        continue;
      }
      const c = html[k];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '>') break;
    }
    if (k >= html.length) return null;
    flush(i);
    const raw = html.slice(i, k + 1);
    const name = opening[1].toLowerCase();
    const attrs: TagEl['attrs'] = [];
    if (!hasCode) {
      for (const m of raw.slice(opening[0].length, -1).matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g)) {
        attrs.push({ name: m[1].toLowerCase(), value: m[2] ?? m[3] ?? m[4] ?? null, quote: m[3] !== undefined ? "'" : '"' });
      }
    }
    const node: TagEl = { kind: 'el', name, attrs, raw, close: '', children: [], parent: at, code: hasCode };
    at.children.push(node);
    i = textFrom = k + 1;
    if (VOID_TAGS.test(name) || /\/>$/.test(raw)) continue;
    if (RAW_TAGS.test(name)) {
      const rest = new RegExp(`</${name}\\s*>`, 'i').exec(html.slice(i));
      if (!rest) return null;
      node.children.push({ kind: 'note', raw: html.slice(i, i + rest.index) });
      node.close = rest[0];
      i = textFrom = i + rest.index + rest[0].length;
      continue;
    }
    at = node;
  }
  flush(html.length);
  return at === root ? root : null;
}

function writeTree(n: TagNode, out: string[]): void {
  if (!isTagEl(n)) {
    out.push(n.raw);
    return;
  }
  out.push(n.raw ?? `<${n.name}${n.attrs.map((a) => (a.value === null ? ` ${a.name}` : ` ${a.name}=${a.quote}${a.value}${a.quote}`)).join('')}>`);
  for (const c of n.children) writeTree(c, out);
  out.push(n.close);
}

const tAttr = (el: TagEl, name: string) => el.attrs.find((a) => a.name === name)?.value ?? undefined;
function setTAttr(el: TagEl, name: string, value: string | null): void {
  const existing = el.attrs.find((a) => a.name === name);
  if (value === null) {
    if (!existing) return;
    el.attrs = el.attrs.filter((a) => a.name !== name);
  } else if (existing) {
    if (existing.value === value) return;
    existing.value = value;
  } else {
    el.attrs.push({ name, value, quote: value.includes('"') ? "'" : '"' });
  }
  el.raw = undefined;
}

function tDecls(el: TagEl): Decl[] {
  const s = tAttr(el, 'style');
  return s ? parseDecls(s) : [];
}

function setTStyle(el: TagEl, decls: Decl[]): void {
  if (!decls.length) setTAttr(el, 'style', null);
  else setTAttr(el, 'style', printStyle(decls));
}

function walkTree(el: TagEl, fn: (e: TagEl) => void): void {
  for (const c of el.children) {
    if (!isTagEl(c)) continue;
    fn(c);
    walkTree(c, fn);
  }
}

/** Collect all CSS properties set by any rule in `<style>` (so we don't drop inline props that fight non-important rules). */
function styleTouchedProps(root: TagEl): Set<string> {
  const props = new Set<string>();
  walkTree(root, (el) => {
    if (el.name !== 'style') return;
    const css = el.children.map((c) => (isTagEl(c) ? '' : c.raw)).join('');
    if (templateRanges(css).length) return;
    const walk = (items: CssItem[]) => {
      for (const it of items) {
        if (it.type === 'rule') for (const d of it.decls) props.add(d.prop);
        else if (it.rules) walk(it.rules);
      }
    };
    walk(parseCss(css));
  });
  return props;
}

/** S4 pass: tighter Outlook-safe inline style compaction. */
function compactInlineSafe(html: string): string {
  const root = parseTree(html);
  if (!root) return html;
  const touched = styleTouchedProps(root);

  const BOLD_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'b', 'strong', 'th']);
  const UNDERLINE_TAGS = new Set(['a', 'u', 'ins', 's', 'del']);

  const visit = (el: TagEl, inhBold: boolean, inhUnderline: boolean) => {
    let bold = inhBold || BOLD_TAGS.has(el.name);
    let underline = inhUnderline || UNDERLINE_TAGS.has(el.name);

    if (!el.code && tAttr(el, 'style')) {
      let decls = compactDecls(tDecls(el));
      // Check own weight/decoration before stripping
      const fw = decls.filter((d) => d.prop === 'font-weight').pop();
      if (fw) {
        const isNormal = fw.value === '400' || fw.value === 'normal';
        if (isNormal && !inhBold && !BOLD_TAGS.has(el.name) && !touched.has('font-weight')) {
          decls = decls.filter((d) => d.prop !== 'font-weight');
        } else {
          bold = !isNormal;
        }
      }
      const td = decls.filter((d) => d.prop === 'text-decoration').pop();
      if (td) {
        const isNone = td.value === 'none';
        if (isNone && !inhUnderline && !UNDERLINE_TAGS.has(el.name) && !touched.has('text-decoration')) {
          decls = decls.filter((d) => d.prop !== 'text-decoration');
        } else {
          underline = !isNone;
        }
      }
      // On <img>, if HTML `border="0"` is already present and `img{border:0}` is in <style>, inline `border:0` is redundant
      if (el.name === 'img' && tAttr(el, 'border') === '0') {
        decls = decls.filter((d) => !(d.prop === 'border' && d.value === '0'));
      }
      // Drop `vertical-align:top` only? No — browser default for td is `middle`, so keep vertical-align unless `valign` matches!
      if ((el.name === 'td' || el.name === 'th') && tAttr(el, 'valign')) {
        const va = tAttr(el, 'valign');
        decls = decls.filter((d) => !(d.prop === 'vertical-align' && d.value === va && !touched.has('vertical-align')));
      }
      setTStyle(el, decls);
    }

    for (const c of el.children) if (isTagEl(c)) visit(c, bold, underline);
  };
  visit(root, false, false);

  const out: string[] = [];
  writeTree(root, out);
  return out.join('');
}

/* ========================================================================== */
/* S5a / S5b / S6: Class-extraction strategies + safe `!important` pruning    */
/* ========================================================================== */

/**
 * Strip `!important` from `@media` declarations when NO matched element still has
 * that property family in its inline `style=""` AND the `@media` rule's specificity
 * is >= the highest specificity of any base `<style>` rule setting that property
 * family on any matched element (and no earlier `!important` rule sets it).
 */
function stripRedundantImportant(html: string): string {
  const { parts } = splitStyleBlocks(html);
  const styleParts = parts.filter((p) => p.kind === 'style');
  if (!styleParts.length) return html;
  if (styleParts.some((p) => templateRanges(p.css || '').length > 0)) return html;

  const dom = parseDom(html);
  const allSheets = styleParts.map((p) => parseCss(p.css || ''));

  // Map each element -> inline property families
  const inlineFams = new Map<MahElement, Set<string>>();
  const collectInline = (nodes: MahNode[]) => {
    for (const n of nodes) {
      if (!isElement(n)) continue;
      const st = getAttr(n, 'style');
      if (st) {
        const fams = new Set<string>();
        for (const d of parseDecls(st)) fams.add(propFamily(d.prop));
        inlineFams.set(n, fams);
      }
      collectInline(n.children);
    }
  };
  collectInline(dom.roots);

  type Spec = [number, number, number];
  const cmpSpec = (a: Spec, b: Spec) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

  // Collect every top-level base rule's matched elements, specificity, and property families
  interface BaseInfo {
    els: Set<MahElement>;
    spec: Spec;
    fams: Set<string>;
    hasImp: boolean;
  }
  const baseRules: BaseInfo[] = [];
  for (const sheet of allSheets) {
    for (const it of sheet) {
      if (it.type !== 'rule') continue;
      const m = queryMatches(it.selector, dom);
      if (!m || !m.length) continue;
      baseRules.push({
        els: new Set(m),
        spec: specificity(it.selector),
        fams: rulePropFamilies(it),
        hasImp: it.decls.some((d) => d.important),
      });
    }
  }

  // Collect all @media declaration entries and compute exact fixpoint for `mustKeep`:
  // A media decl can drop `!important` iff:
  //  1) No matched element has `fam` in inline `style=""`
  //  2) No base `<style>` rule matching any of those elements on `fam` has `!important` or higher specificity
  //  3) No OTHER `@media` rule matching an overlapping element on `fam` keeps `!important`
  //     (because an `!important` media rule would otherwise beat a non-important higher-specificity one).
  interface MediaDeclEntry {
    sheetIdx: number;
    itemIdx: number;
    ruleIdx: number;
    declIdx: number;
    els: Set<MahElement>;
    fam: string;
    mustKeep: boolean;
  }
  const entries: MediaDeclEntry[] = [];
  allSheets.forEach((items, sheetIdx) => {
    items.forEach((it, itemIdx) => {
      if (it.type !== 'at' || it.name !== 'media' || !it.rules) return;
      it.rules.forEach((r, ruleIdx) => {
        if (r.type !== 'rule' || r.decls.some((d) => d.velocity)) return;
        const matched = queryMatches(r.selector, dom);
        if (!matched || !matched.length) return;
        const els = new Set(matched);
        const minSpec = r.selector
          .split(',')
          .map((s) => specificity(s.trim()))
          .sort(cmpSpec)[0];

        r.decls.forEach((d, declIdx) => {
          if (!d.important) return;
          const fam = propFamily(d.prop);
          const mustKeep = matched.some((el) => {
            if (inlineFams.get(el)?.has(fam)) return true;
            for (const b of baseRules) {
              if (b.els.has(el) && b.fams.has(fam) && (b.hasImp || cmpSpec(b.spec, minSpec) > 0)) return true;
            }
            return false;
          });
          entries.push({ sheetIdx, itemIdx, ruleIdx, declIdx, els, fam, mustKeep });
        });
      });
    });
  });

  // Fixpoint propagation across overlapping @media rules on the same (element, family)
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      if (!a.mustKeep) continue;
      for (let j = 0; j < entries.length; j++) {
        const b = entries[j];
        if (b.mustKeep || a.fam !== b.fam) continue;
        if (setsOverlap(a.els, b.els)) {
          b.mustKeep = true;
          changed = true;
        }
      }
    }
  }

  // Apply stripped flags
  const canStrip = new Set<string>();
  for (const e of entries) {
    if (!e.mustKeep) canStrip.add(`${e.sheetIdx}:${e.itemIdx}:${e.ruleIdx}:${e.declIdx}`);
  }

  let styleIdx = 0;
  return parts
    .map((p) => {
      if (p.kind !== 'style') return p.raw;
      const sIdx = styleIdx++;
      const items = allSheets[sIdx];
      const nextItems = items.map((it, itemIdx) => {
        if (it.type !== 'at' || it.name !== 'media' || !it.rules) return it;
        const nextRules = it.rules.map((r, ruleIdx) => {
          if (r.type !== 'rule') return r;
          const newDecls = r.decls.map((d, declIdx) => (canStrip.has(`${sIdx}:${itemIdx}:${ruleIdx}:${declIdx}`) ? { ...d, important: false } : d));
          return { ...r, decls: newDecls };
        });
        return { ...it, rules: nextRules };
      });
      return `${p.open}${printCssCompact(nextItems)}${p.close}`;
    })
    .join('');
}

/** Insert base CSS rules right BEFORE the first `@media` block in the first non-MSO `<style>` (or prepend to it). */
function injectBaseRules(html: string, baseCssRules: string[]): string {
  if (!baseCssRules.length) return html;
  const injected = baseCssRules.join('');
  const { parts } = splitStyleBlocks(html);
  let done = false;
  return parts
    .map((p) => {
      if (done || p.kind !== 'style') return p.raw;
      done = true;
      const css = p.css || '';
      const atIdx = css.search(/@media\b/i);
      const nextCss = atIdx >= 0 ? css.slice(0, atIdx) + injected + css.slice(atIdx) : css + injected;
      return `${p.open}${nextCss}${p.close}`;
    })
    .join('');
}

/** Does an element have an Outlook-only `mah-o*` class or special preheader/body role we shouldn't touch? */
function skipExtraction(el: TagEl): boolean {
  if (el.code) return true;
  if (el.name === 'body' || el.name === 'html' || el.name === 'head') return true;
  if (tAttr(el, 'aria-hidden') === 'true' && /display\s*:\s*none/i.test(tAttr(el, 'style') || '')) return true;
  // Don't strip styles off elements carrying Velocity in class
  const cls = tAttr(el, 'class') || '';
  if (templateRanges(cls).length > 0) return true;
  // Don't displace `mah-o*` (Word only reads the first class!)
  if (/\bmah-o\d+\b/.test(cls)) return true;
  return false;
}

/** Prepend class name(s) FIRST in `class="..."` so Classic Outlook reads the desktop class first. */
function prependClasses(el: TagEl, names: string[]): void {
  const cur = (tAttr(el, 'class') || '').split(/\s+/).filter(Boolean);
  const next = [...names, ...cur.filter((c) => !names.includes(c))];
  setTAttr(el, 'class', next.join(' '));
}

/**
 * S5a: Exact desktop style-signature extraction (single class per element, Classic Outlook friendly).
 * Any exact inline style string used >= 2 times (and profitable in bytes) moves to `<style>` as `.mcN{...}`.
 */
function extractExactCombos(html: string): string {
  const root = parseTree(html);
  if (!root) return html;
  const counts = new Map<string, { decls: Decl[]; els: TagEl[] }>();

  walkTree(root, (el) => {
    if (skipExtraction(el)) return;
    const raw = tAttr(el, 'style');
    if (!raw) return;
    const decls = compactDecls(parseDecls(raw));
    if (!decls.length || decls.some((d) => d.velocity)) return;
    const key = printStyle(decls);
    let entry = counts.get(key);
    if (!entry) counts.set(key, (entry = { decls, els: [] }));
    entry.els.push(el);
  });

  const rules: string[] = [];
  let idx = 0;
  // Sort by byte savings descending
  const sorted = Array.from(counts.entries()).sort((a, b) => b[1].els.length * b[0].length - a[1].els.length * a[0].length);
  for (const [styleStr, { els }] of sorted) {
    if (els.length < 2) continue;
    // Estimate savings after class-name compression (~2 bytes per class ref vs style="..." overhead)
    const savings = els.length * (styleStr.length + 6) - (styleStr.length + 6 + els.length * 3);
    if (savings <= 0) continue;
    const cls = `mah-c${idx++}`;
    rules.push(`.${cls}{${styleStr}}`);
    for (const el of els) {
      prependClasses(el, [cls]);
      setTAttr(el, 'style', null);
    }
  }

  const out: string[] = [];
  writeTree(root, out);
  return injectBaseRules(out.join(''), rules);
}

/**
 * S5b: Base bundle + inline delta extraction (single class per element, Classic Outlook friendly!).
 *
 * When elements share a core design-system style (e.g. typography or card chrome)
 * PLUS per-element inline overrides (different color, margin, padding, etc.), exact-combo
 * misses them. Here we mine frequent subsets (typography bundle, box bundle, and exact combos)
 * so EVERY element gets at most ONE desktop class (placed first for Classic Outlook)
 * and keeps only its unique per-element override delta inline!
 */
function extractBasePlusDelta(html: string): string {
  const root = parseTree(html);
  if (!root) return html;

  const elements: Array<{ el: TagEl; decls: Decl[] }> = [];
  walkTree(root, (el) => {
    if (skipExtraction(el)) return;
    const raw = tAttr(el, 'style');
    if (!raw) return;
    const decls = compactDecls(parseDecls(raw));
    if (!decls.length || decls.some((d) => d.velocity)) return;
    elements.push({ el, decls });
  });

  // Candidate bundles for each element:
  //  1) Full declaration set (exact combo)
  //  2) Subset without `margin*` / `padding*` (same text/box style, different spacing!)
  //  3) Subset of core typography props (`font-family`, `font-size`, `line-height`, `font-weight`, `color`, `letter-spacing`, `text-transform`)
  //  4) Subset of typography without `color` (same font scale, custom color override!)
  //  5) Subset of box props (`background-color`, `border`, `border-radius`, `padding`)
  const TYPO = new Set(['font-family', 'font-size', 'line-height', 'font-weight', 'color', 'letter-spacing', 'text-transform']);
  const TYPO_NO_COLOR = new Set(['font-family', 'font-size', 'line-height', 'font-weight', 'letter-spacing', 'text-transform']);
  const BOX = new Set(['background-color', 'border', 'border-radius', 'padding', 'border-collapse']);

  const candKey = (list: Decl[]) =>
    list
      .slice()
      .sort((a, b) => a.prop.localeCompare(b.prop))
      .map((d) => `${d.prop}:${d.value}${d.important ? '!important' : ''}`)
      .join(';');

  // Greedy set cover: pick the bundle saving the most bytes until no profitable bundle remains.
  // Each element receives AT MOST ONE desktop class (so Classic Outlook reads it cleanly!).
  const unassigned = new Set(elements);
  const rules: string[] = [];
  let idx = 0;

  for (;;) {
    const candidates = new Map<string, { decls: Decl[]; members: Array<{ el: TagEl; decls: Decl[]; rest: Decl[] }>; score: number }>();

    const offer = (item: { el: TagEl; decls: Decl[] }, subset: Decl[]) => {
      if (!subset.length) return;
      // Ensure no shorthand/longhand conflict between subset and rest
      const subProps = new Set(subset.map((d) => d.prop));
      const rest = item.decls.filter((d) => !subProps.has(d.prop));
      const subFams = new Set(subset.map((d) => propFamily(d.prop)));
      // Safe: rest can override subset because rest stays inline (higher specificity than class)!
      // Only guard against putting a longhand in subset while shorthand stays in rest (inline shorthand would clobber it — wait, inline overrides class anyway, so only if shorthand came BEFORE longhand in original!).
      for (const r of rest) {
        if (subFams.has(propFamily(r.prop))) {
          const rIdx = item.decls.indexOf(r);
          const anySubAfter = subset.some((s) => propFamily(s.prop) === propFamily(r.prop) && item.decls.indexOf(s) > rIdx);
          if (anySubAfter) return;
        }
      }
      const key = candKey(subset);
      let c = candidates.get(key);
      if (!c) candidates.set(key, (c = { decls: subset, members: [], score: 0 }));
      if (!c.members.some((m) => m.el === item.el)) {
        c.members.push({ el: item.el, decls: item.decls, rest });
      }
    };

    for (const item of unassigned) {
      offer(item, item.decls);
      const noSpace = item.decls.filter((d) => !/^(margin|padding)(-|$)/.test(d.prop));
      if (noSpace.length && noSpace.length < item.decls.length) offer(item, noSpace);
      const typo = item.decls.filter((d) => TYPO.has(d.prop));
      if (typo.length >= 2) offer(item, typo);
      const typoNc = item.decls.filter((d) => TYPO_NO_COLOR.has(d.prop));
      if (typoNc.length >= 2) offer(item, typoNc);
      const box = item.decls.filter((d) => BOX.has(d.prop));
      if (box.length >= 2) offer(item, box);
    }

    let best: { key: string; decls: Decl[]; members: Array<{ el: TagEl; decls: Decl[]; rest: Decl[] }>; gain: number } | null = null;
    for (const [key, c] of candidates.entries()) {
      if (c.members.length < 2) continue;
      // Exact byte savings estimate (accounting for 2-byte compressed class name + CSS rule definition)
      let saved = -(key.length + 6);
      for (const m of c.members) {
        const before = printStyle(m.decls).length + 9; // ` style="..."`
        const after = (m.rest.length ? printStyle(m.rest).length + 9 : 0) + 3; // class token
        saved += before - after;
      }
      if (saved > 0 && (!best || saved > best.gain)) {
        best = { key, decls: c.decls, members: c.members, gain: saved };
      }
    }

    if (!best) break;
    const cls = `mah-b${idx++}`;
    rules.push(`.${cls}{${best.key}}`);
    for (const m of best.members) {
      prependClasses(m.el, [cls]);
      setTStyle(m.el, m.rest);
      for (const u of unassigned) {
        if (u.el === m.el) {
          unassigned.delete(u);
          break;
        }
      }
    }
  }

  const out: string[] = [];
  writeTree(root, out);
  return injectBaseRules(out.join(''), rules);
}

/**
 * S5c helper: Coalesce co-occurring classes!
 * If a generated desktop class `mah-bN` (or `mah-cN`) and another class `other`
 * appear on the EXACT same set of elements in the HTML (and `other` is only
 * referenced via simple `.other` selectors, not in MSO/Velocity/attribute selectors),
 * merge `other` into `mah-bN` so `class="a b"` collapses into `class="a"`!
 */
function coalesceCooccurringClasses(html: string): string {
  if (templateRanges(html).length > 0 && /class\s*=\s*["'][^"']*[$#{]/.test(html)) return html;
  const { parts } = splitStyleBlocks(html);
  const styleParts = parts.filter((p) => p.kind === 'style');
  if (!styleParts.length || styleParts.some((p) => templateRanges(p.css || '').length > 0)) return html;
  if (/\[\s*class\b/i.test(styleParts.map((p) => p.css).join('\n'))) return html;

  const root = parseTree(html);
  if (!root) return html;

  // Map each class name -> set of element indices carrying it
  const classEls = new Map<string, number[]>();
  let elIdx = 0;
  walkTree(root, (el) => {
    const idx = elIdx++;
    if (el.code) return;
    const cls = (tAttr(el, 'class') || '').split(/\s+/).filter(Boolean);
    for (const c of cls) {
      let arr = classEls.get(c);
      if (!arr) classEls.set(c, (arr = []));
      arr.push(idx);
    }
  });

  // Protect classes referenced in MSO blocks or complex selectors
  const protectedCls = new Set<string>();
  for (const m of html.matchAll(/<!--\[if[\s\S]*?<style[\s\S]*?<\/style>[\s\S]*?<!\[endif\]-->/gi)) {
    for (const c of m[0].matchAll(/\.([A-Za-z_-][\w-]*)/g)) protectedCls.add(c[1]);
  }
  const parsedSheets = styleParts.map((p) => parseCss(p.css || ''));
  const scanComplex = (items: CssItem[]) => {
    for (const it of items) {
      if (it.type === 'at') {
        if (it.rules) scanComplex(it.rules);
        continue;
      }
      for (const s of it.selector.split(',').map((x) => x.trim())) {
        if (!/^\.[A-Za-z_-][\w-]*$/.test(s)) {
          for (const m of s.matchAll(/\.([A-Za-z_-][\w-]*)/g)) protectedCls.add(m[1]);
        }
      }
    }
  };
  parsedSheets.forEach(scanComplex);

  // Group classes that appear on the EXACT same element index list
  const byElemSet = new Map<string, string[]>();
  for (const [cls, indices] of classEls.entries()) {
    if (protectedCls.has(cls) || !indices.length) continue;
    const key = indices.join(',');
    let arr = byElemSet.get(key);
    if (!arr) byElemSet.set(key, (arr = []));
    arr.push(cls);
  }

  // Merge non-protected co-occurring classes into the FIRST class (keeps desktop class first for Classic Outlook!)
  const rename = new Map<string, string>();
  for (const list of byElemSet.values()) {
    if (list.length < 2) continue;
    // Prefer a generated desktop class (`mah-b*`/`mah-c*`) as canonical so it stays first
    const canon = list.find((c) => /^mah-[bc]\d+$/.test(c)) ?? list[0];
    for (const c of list) {
      if (c !== canon) rename.set(c, canon);
    }
  }
  if (!rename.size) return html;

  const rewriteItems = (items: CssItem[]): CssItem[] =>
    items.map((it) => {
      if (it.type === 'at') return it.rules ? { ...it, rules: rewriteItems(it.rules) } : it;
      const sels = it.selector.split(',').map((s) => {
        const m = /^\.([A-Za-z_-][\w-]*)$/.exec(s.trim());
        return m && rename.has(m[1]) ? `.${rename.get(m[1])}` : s.trim();
      });
      return { ...it, selector: Array.from(new Set(sels)).join(',') };
    });

  let styleIdx = 0;
  return parts
    .map((p) => {
      if (p.kind === 'style') {
        const items = rewriteItems(parsedSheets[styleIdx++]);
        return `${p.open}${printCssCompact(items)}${p.close}`;
      }
      return p.raw.replace(/<!--[\s\S]*?-->|(\sclass\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, (whole, pre?: string, dq?: string, sq?: string) => {
        if (!pre) return whole;
        const val = dq ?? sq ?? '';
        const q = sq !== undefined ? "'" : '"';
        const toks = val
          .split(/\s+/)
          .filter(Boolean)
          .map((t) => rename.get(t) ?? t);
        return `${pre}${q}${Array.from(new Set(toks)).join(' ')}${q}`;
      });
    })
    .join('');
}

/**
 * S5d helper: Safe element-tag default hoisting (`p{...}`, `h2{...}`, `img{...}`, `a{...}`).
 *
 * For each target tag T (with >= 3 instances, no Velocity in tags):
 * A property `prop: dominantVal` is hoisted to a base `T{...}` rule in `<style>` ONLY if:
 *  1) EVERY `<T>` in the document explicitly sets `prop` inline (so zero `<T>` ever
 *     accidentally gains a property it didn't previously have),
 *  2) No `<T>` has a shorthand/longhand ordering hazard in the same property family,
 *  3) No existing top-level `<style>` rule already sets that property family on `<T>`,
 *  4) Hoisting saves bytes overall.
 *
 * Elements with the dominant value drop `prop` from inline `style=""` (zero class needed!);
 * minority elements keep their explicit override (inline or via base-delta class).
 */
function extractTagDefaults(html: string): string {
  const root = parseTree(html);
  if (!root) return html;

  const { parts } = splitStyleBlocks(html);
  const styleParts = parts.filter((p) => p.kind === 'style');
  if (!styleParts.length || styleParts.some((p) => templateRanges(p.css || '').length > 0)) return html;

  // Check property families touched by existing top-level base rules
  const baseTouchedFams = new Set<string>();
  for (const sp of styleParts) {
    for (const it of parseCss(sp.css || '')) {
      if (it.type === 'rule') for (const f of rulePropFamilies(it)) baseTouchedFams.add(f);
    }
  }

  const TARGET_TAGS = ['p', 'h1', 'h2', 'h3', 'h4', 'a', 'img'];
  const CANDIDATE_PROPS = [
    'font-family',
    'font-size',
    'line-height',
    'color',
    'font-weight',
    'margin',
    'display',
    'max-width',
    'height',
    'text-decoration',
  ];

  const byTag = new Map<string, TagEl[]>();
  walkTree(root, (el) => {
    if (TARGET_TAGS.includes(el.name)) {
      let arr = byTag.get(el.name);
      if (!arr) byTag.set(el.name, (arr = []));
      arr.push(el);
    }
  });

  const tagRules: string[] = [];

  for (const tag of TARGET_TAGS) {
    const els = byTag.get(tag) || [];
    if (els.length < 3) continue;
    if (els.some((e) => e.code)) continue;

    // Parse compact decls for every instance of this tag
    const elDecls = els.map((e) => {
      const raw = tAttr(e, 'style');
      return raw ? compactDecls(parseDecls(raw)) : [];
    });
    if (elDecls.some((d) => d.some((x) => x.velocity))) continue;

    const hoistedDecls: Decl[] = [];
    for (const prop of CANDIDATE_PROPS) {
      const fam = propFamily(prop);
      if (baseTouchedFams.has(fam)) continue;
      // Skip if any element has `mah-o*` class (Word MSO style rules)
      if (els.some((e) => /\bmah-o\d+\b/.test(tAttr(e, 'class') || ''))) continue;

      // Every single `<tag>` in the document must explicitly set `prop` (no !important, no other prop in same family)
      const vals: string[] = [];
      let allExplicit = true;
      for (const list of elDecls) {
        const sameFam = list.filter((d) => propFamily(d.prop) === fam);
        if (sameFam.length !== 1 || sameFam[0].prop !== prop || sameFam[0].important) {
          allExplicit = false;
          break;
        }
        vals.push(sameFam[0].value);
      }
      if (!allExplicit) continue;

      // Find the most frequent value
      const freq = new Map<string, number>();
      for (const v of vals) freq.set(v, (freq.get(v) || 0) + 1);
      const [bestVal, bestCount] = Array.from(freq.entries()).sort((a, b) => b[1] - a[1])[0];
      if (bestCount < 2) continue;
      const declLen = prop.length + bestVal.length + 2;
      if (bestCount * declLen <= declLen + tag.length + 4) continue;

      hoistedDecls.push({ prop, value: bestVal, important: false });
      // Remove from matching elements
      els.forEach((e, i) => {
        if (vals[i] === bestVal) {
          elDecls[i] = elDecls[i].filter((d) => d.prop !== prop);
          setTStyle(e, elDecls[i]);
        }
      });
    }

    if (hoistedDecls.length) {
      tagRules.push(`${tag}{${printStyle(hoistedDecls)}}`);
    }
  }

  if (!tagRules.length) return html;
  const out: string[] = [];
  writeTree(root, out);
  // Prepend tag defaults BEFORE class rules & @media so classes and @media override them cleanly!
  const { parts: outParts } = splitStyleBlocks(out.join(''));
  let done = false;
  return outParts
    .map((p) => {
      if (done || p.kind !== 'style') return p.raw;
      done = true;
      const css = p.css || '';
      const atIdx = css.search(/@media\b/i);
      const injected = tagRules.join('');
      const nextCss = atIdx >= 0 ? css.slice(0, atIdx) + injected + css.slice(atIdx) : css + injected;
      return `${p.open}${nextCss}${p.close}`;
    })
    .join('');
}

/**
 * S6: Atomic CSS utility extraction (modern clients only — theoretical floor).
 * Every individual `prop:value` used >= 2 times (when profitable) becomes its own class.
 */
function extractAtomic(html: string): string {
  const root = parseTree(html);
  if (!root) return html;

  const isShorthand = (prop: string) => ['margin', 'padding', 'border', 'background', 'font'].includes(prop);
  const declCounts = new Map<string, { decl: Decl; count: number }>();
  const items: Array<{ el: TagEl; decls: Decl[] }> = [];

  walkTree(root, (el) => {
    if (skipExtraction(el)) return;
    const raw = tAttr(el, 'style');
    if (!raw) return;
    const decls = compactDecls(parseDecls(raw));
    if (!decls.length || decls.some((d) => d.velocity)) return;
    items.push({ el, decls });
    for (const d of decls) {
      if (d.important) continue;
      const k = `${d.prop}:${d.value}`;
      const cur = declCounts.get(k);
      if (cur) cur.count++;
      else declCounts.set(k, { decl: d, count: 1 });
    }
  });

  // Assign atomic class names to profitable declarations; order shorthands BEFORE longhands in `<style>`
  const atomicKeys = Array.from(declCounts.entries())
    .filter(([k, v]) => v.count >= 2 && v.count * (k.length + 1) > k.length + 6 + v.count * 3)
    .sort((a, b) => {
      const sa = isShorthand(a[1].decl.prop) ? 0 : 1;
      const sb = isShorthand(b[1].decl.prop) ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return b[1].count - a[1].count;
    });

  const keyToClass = new Map<string, string>();
  const rules: string[] = [];
  atomicKeys.forEach(([k], i) => {
    const cls = `mah-a${i}`;
    keyToClass.set(k, cls);
    rules.push(`.${cls}{${k}}`);
  });

  for (const { el, decls } of items) {
    const add: string[] = [];
    const keep: Decl[] = [];
    // Guard against shorthand/longhand ordering conflicts inside one element
    const famOrder = new Map<string, number>();
    for (let idx = 0; idx < decls.length; idx++) {
      const d = decls[idx];
      const k = `${d.prop}:${d.value}`;
      const cls = !d.important ? keyToClass.get(k) : undefined;
      const fam = propFamily(d.prop);
      // If an earlier declaration in the same family is kept inline or is a longhand before a shorthand, keep this inline too
      const earlierIdx = famOrder.get(fam);
      const conflict = earlierIdx !== undefined && (isShorthand(d.prop) || keep.some((x) => propFamily(x.prop) === fam));
      if (cls && !conflict) add.push(cls);
      else keep.push(d);
      famOrder.set(fam, idx);
    }
    if (add.length) {
      prependClasses(el, add);
      setTStyle(el, keep);
    }
  }

  const out: string[] = [];
  writeTree(root, out);
  return injectBaseRules(out.join(''), rules);
}

/* ========================================================================== */
/* Strategy catalog                                                           */
/* ========================================================================== */

/** Final polish common to S3+: prune unused CSS/classes, compact CSS, compress class names, minify HTML. */
function finalize(html: string): string {
  let out = removeUnusedCss(html).html;
  out = compactStylesheets(out);
  out = compressClassNames(out);
  out = removeEmptyConditionals(out);
  out = minifyHtml(out);
  return out;
}

export const STRATEGIES: StrategyDef[] = [
  {
    id: 'S0-baseline',
    label: 'Baseline (compileMah)',
    outlookSafe: 'yes',
    gmailImapSafe: true,
    run: (html) => html,
  },
  {
    id: 'S1-prod-default',
    label: 'Prod default (unused + minify)',
    outlookSafe: 'yes',
    gmailImapSafe: true,
    run: (html) => minifyHtml(removeEmptyConditionals(removeUnusedCss(html).html)),
  },
  {
    id: 'S2-prod-opt',
    label: 'Prod + optimizeHtml + short classes',
    outlookSafe: 'yes',
    gmailImapSafe: true,
    run: (html) => {
      let out = removeUnusedCss(html).html;
      out = optimizeHtml(out);
      out = compressClassNames(out);
      out = removeEmptyConditionals(out);
      return minifyHtml(out);
    },
  },
  {
    id: 'S3-css-compact',
    label: 'S2 + deep @media & CSS compaction',
    outlookSafe: 'yes',
    gmailImapSafe: true,
    run: (html) => {
      let out = removeUnusedCss(html).html;
      out = optimizeHtml(out);
      return finalize(out);
    },
  },
  {
    id: 'S4-inline-compact',
    label: 'S3 + tighter inline compaction',
    outlookSafe: 'yes',
    gmailImapSafe: true,
    run: (html) => {
      let out = removeUnusedCss(html).html;
      out = optimizeHtml(out);
      out = compactInlineSafe(out);
      return finalize(out);
    },
  },
  {
    id: 'S5a-combo-class',
    label: 'Single-class combos + drop !important',
    outlookSafe: 'single-class',
    gmailImapSafe: false,
    run: (html) => {
      let out = removeUnusedCss(html).html;
      out = optimizeHtml(out);
      out = compactInlineSafe(out);
      out = extractExactCombos(out);
      out = stripRedundantImportant(out);
      return finalize(out);
    },
  },
  {
    id: 'S5b-base-delta',
    label: 'Base bundle class + inline override delta',
    outlookSafe: 'single-class',
    gmailImapSafe: false,
    run: (html) => {
      let out = removeUnusedCss(html).html;
      out = optimizeHtml(out);
      out = compactInlineSafe(out);
      out = extractBasePlusDelta(out);
      out = stripRedundantImportant(out);
      return finalize(out);
    },
  },
  {
    id: 'S5c-coalesced',
    label: 'Base+delta + merged desktop/media classes',
    outlookSafe: 'single-class',
    gmailImapSafe: false,
    run: (html) => {
      let out = removeUnusedCss(html).html;
      out = optimizeHtml(out);
      out = compactInlineSafe(out);
      out = extractBasePlusDelta(out);
      out = compactStylesheets(out);
      out = coalesceCooccurringClasses(out);
      out = stripRedundantImportant(out);
      return finalize(out);
    },
  },
  {
    id: 'S5d-tag-defaults',
    label: 'Tag defaults + base-delta + coalesced',
    outlookSafe: 'single-class',
    gmailImapSafe: false,
    run: (html) => {
      let out = removeUnusedCss(html).html;
      out = optimizeHtml(out);
      out = compactInlineSafe(out);
      out = extractTagDefaults(out);
      out = extractBasePlusDelta(out);
      out = compactStylesheets(out);
      out = coalesceCooccurringClasses(out);
      out = stripRedundantImportant(out);
      return finalize(out);
    },
  },
  {
    id: 'S6-atomic-floor',
    label: 'Atomic utility classes (modern floor)',
    outlookSafe: 'no',
    gmailImapSafe: false,
    run: (html) => {
      let out = removeUnusedCss(html).html;
      out = optimizeHtml(out);
      out = compactInlineSafe(out);
      out = extractAtomic(out);
      out = stripRedundantImportant(out);
      return finalize(out);
    },
  },
];

/** Detailed byte, DOM, Gmail-limit, and unused-class breakdown of a compiled HTML string. */
export function inspectBytes(html: string, renderedBytes?: number) {
  const bytes = Buffer.byteLength(html, 'utf8');
  const styleMatches = html.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || [];
  const styles = styleMatches.join('');
  const maxStyleBlockBytes = styleMatches.reduce((m, s) => Math.max(m, Buffer.byteLength(s, 'utf8')), 0);
  const inlineStyles = html.match(/\sstyle=(?:"[^"]*"|'[^']*')/gi) || [];
  const classAttrs = html.match(/\sclass=(?:"[^"]*"|'[^']*')/gi) || [];
  const msoBlocks = html.match(/<!--\[if[^>]*>[\s\S]*?<!\[endif\]-->/gi) || [];
  const importantCount = (styles.match(/!important/gi) || []).length;
  const mediaCount = (styles.match(/@media\b/gi) || []).length;
  const tables = (html.match(/<table\b/gi) || []).length;

  // DOM metrics: total element nodes, max table nesting depth, unused class count
  let domNodes = 0;
  let maxTableDepth = 0;
  const wornClasses = new Set<string>();
  const root = parseTree(html);
  if (root) {
    const walk = (el: TagEl, tblDepth: number) => {
      for (const c of el.children) {
        if (!isTagEl(c)) continue;
        domNodes++;
        const nextDepth = c.name === 'table' ? tblDepth + 1 : tblDepth;
        if (nextDepth > maxTableDepth) maxTableDepth = nextDepth;
        const cls = tAttr(c, 'class');
        if (cls && !c.code) {
          for (const tok of cls.split(/\s+/).filter(Boolean)) wornClasses.add(tok);
        }
        walk(c, nextDepth);
      }
    };
    walk(root, 0);
  }
  const styledClasses = new Set<string>();
  for (const m of styles.matchAll(/\.([A-Za-z_-][\w-]*)/g)) styledClasses.add(m[1]);
  let unusedClasses = 0;
  for (const c of wornClasses) if (!styledClasses.has(c)) unusedClasses++;

  const effBytes = renderedBytes ?? bytes;
  const gmailClipHeadroom = 102 * 1024 - effBytes;

  return {
    bytes,
    styleBytes: Buffer.byteLength(styles, 'utf8'),
    maxStyleBlockBytes,
    gmailStyleOk: maxStyleBlockBytes <= 16384,
    gmailClipHeadroom,
    inlineStyleBytes: inlineStyles.reduce((s, x) => s + Buffer.byteLength(x, 'utf8'), 0),
    inlineStyleCount: inlineStyles.length,
    classBytes: classAttrs.reduce((s, x) => s + Buffer.byteLength(x, 'utf8'), 0),
    msoBytes: msoBlocks.reduce((s, x) => s + Buffer.byteLength(x, 'utf8'), 0),
    tables,
    maxTableDepth,
    domNodes,
    unusedClasses,
    mediaBlocks: mediaCount,
    importantCount,
  };
}

/**
 * Fast (<5 ms) compiler invariant gate checked on every strategy output:
 *  - balanced & non-nested Outlook conditional comments
 *  - zero `data-mah-*` attribute leaks
 *  - zero unresolved `var(--...)` in styles
 *  - zero quoted `url("...")` / `url('...')` in inline `style=""`
 *  - zero 3-digit hex in `bgcolor="..."`
 *  - every `<style>` block <= 16 KB (Gmail drop threshold) and balanced `{}` braces
 *  - zero error-level `auditCompiledHtml` issues (excluding size limit)
 */
export function checkInvariants(html: string, renderedHtml?: string): string[] {
  const errs: string[] = [];

  // 1. Balanced & non-nested conditional comments
  let openRevealed = 0;
  for (const m of html.matchAll(/<!--\[if\b[\s\S]*?-->|<!--<!\[endif\]-->/gi)) {
    const tok = m[0];
    if (/^<!--\[if\b/i.test(tok) && /<!-->$/.test(tok)) {
      openRevealed++;
      if (openRevealed > 1) errs.push('nested <!--[if !mso]><!--> conditional');
    } else if (/^<!--<!\[endif\]-->$/i.test(tok)) {
      openRevealed--;
      if (openRevealed < 0) errs.push('unmatched <!--<![endif]--> conditional');
    } else if (/^<!--\[if\b/i.test(tok) && !/<!\[endif\]-->$/i.test(tok)) {
      errs.push(`unclosed conditional comment: ${tok.slice(0, 40)}`);
    }
  }
  if (openRevealed !== 0) errs.push(`unbalanced revealed conditionals (depth=${openRevealed})`);

  // 2. Zero data-mah-* leaks
  if (/\sdata-mah-[a-z-]+\b/i.test(html)) errs.push('leaked data-mah-* attribute');

  // 3. Zero unresolved var(--...) in inline style="" or <style>
  for (const m of html.matchAll(/\sstyle=(?:"([^"]*)"|'([^']*)')/gi)) {
    const v = m[1] ?? m[2] ?? '';
    if (/var\(\s*--/i.test(v)) {
      errs.push('unresolved var(--...) in inline style');
      break;
    }
    if (/url\(\s*["']/.test(v)) {
      errs.push('quoted url() in inline style');
      break;
    }
  }

  // 4. Zero 3-digit hex in bgcolor=""
  if (/\bbgcolor\s*=\s*["']#[0-9a-f]{3}["']/i.test(html)) errs.push('3-digit hex in bgcolor attribute');

  // 5. Non-MSO <style> blocks: <= 16 KB (Gmail) + balanced braces + no var(--)
  const { parts } = splitStyleBlocks(html);
  for (const p of parts) {
    if (p.kind !== 'style') continue;
    const css = p.css || '';
    const sz = Buffer.byteLength(p.raw, 'utf8');
    if (sz > 16384) errs.push(`<style> block exceeds Gmail 16 KB limit (${sz} B)`);
    if (/var\(\s*--/i.test(css)) errs.push('unresolved var(--...) in <style>');
    let depth = 0;
    let q = '';
    for (let i = 0; i < css.length; i++) {
      const c = css[i];
      if (q) {
        if (c === '\\') i++;
        else if (c === q) q = '';
      } else if (c === '"' || c === "'") q = c;
      else if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth < 0) break;
      }
    }
    if (depth !== 0) errs.push(`unbalanced braces in <style> (depth=${depth})`);
  }

  // 6. auditCompiledHtml error check (ignore 102 KB size error which is reported via headroom)
  const audit = auditCompiledHtml(html, renderedHtml ? { rendered: [{ name: 'case', html: renderedHtml }] } : undefined);
  for (const issue of audit) {
    if (issue.level === 'error' && !/KB\b/i.test(issue.text)) {
      errs.push(`audit: ${issue.text}`);
    }
  }

  return errs;
}
