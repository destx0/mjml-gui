/**
 * Design tokens and stylesheet classes for .mah documents:
 *
 * - Reads SCSS variables (`$name: value;`) from `styles/tokens.scss` (or
 *   `_tokens.scss`) and any linked/imported stylesheets, grouping them into
 *   colors, spacing and breakpoints.
 * - Reads compiled classes from the document's stylesheet (`system.scss` etc.)
 *   with their declarations and a short preview summary for the Style picker.
 */
import type { Editor } from 'grapesjs';
import { MahNode, getAttr } from '../ast';
import { Decl, parseCss } from '../css';
import { resolvePath } from '../include';
import { documentCss } from './canvas';
import { MahDocState, getMahState } from './state';

export interface ColorToken {
  name: string;
  value: string;
}

export interface SpacingToken {
  name: string;
  value: string;
}

export interface MahTokens {
  colors: ColorToken[];
  spacing: SpacingToken[];
  breakpoints: { mobile?: number; tablet?: number };
}

export type StyleCategory = 'Type' | 'Buttons' | 'Boxes' | 'Utilities' | 'Other';

export interface MahStyleClass {
  name: string;
  category: StyleCategory;
  summary: string;
  color?: string;
  background?: string;
  decls: Record<string, string>;
}

const CSS_COLOR_NAMES = new Set([
  'transparent',
  'black',
  'white',
  'red',
  'green',
  'blue',
  'yellow',
  'orange',
  'purple',
  'pink',
  'gray',
  'grey',
  'navy',
  'teal',
  'silver',
  'maroon',
  'olive',
  'lime',
  'aqua',
  'fuchsia',
  'indigo',
  'coral',
  'crimson',
  'gold',
  'ivory',
  'khaki',
  'lavender',
  'linen',
  'magenta',
  'mintcream',
  'mistyrose',
  'moccasin',
  'oldlace',
  'orchid',
  'peru',
  'plum',
  'salmon',
  'sienna',
  'skyblue',
  'slateblue',
  'slategray',
  'snow',
  'tan',
  'thistle',
  'tomato',
  'turquoise',
  'violet',
  'wheat',
]);

const isColorValue = (v: string): boolean => {
  const s = v.trim().toLowerCase();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s)) return true;
  if (/^(rgba?|hsla?)\([^)]+\)$/.test(s)) return true;
  return CSS_COLOR_NAMES.has(s);
};

const isLengthList = (v: string): boolean => {
  const parts = v.trim().split(/\s+/);
  return parts.length >= 1 && parts.length <= 4 && parts.every((p) => /^(0|-?\d*\.?\d+(px|rem|em|%))$/i.test(p));
};

const isBreakpointName = (name: string) => /^(bp[-_]|breakpoint)/i.test(name);
const isNonSpacingLengthName = (name: string) =>
  isBreakpointName(name) || /(font|fs[-_]|text|line|lh[-_]|radius|rad[-_]|width|max-w|container|border)/i.test(name);

/** Parse top-level `$name: value;` declarations from SCSS text. */
export function parseScssVars(src: string): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  // Strip block comments and line comments outside strings.
  const cleaned = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  const re = /(?:^|\n)\s*(\$[A-Za-z_][\w-]*)\s*:\s*([^;\n]+?)\s*(?:!default\s*)?;/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned))) {
    out.push({ name: m[1], value: m[2].trim() });
  }
  return out;
}

/** Collect SCSS files in token-resolution order: tokens.scss first, then linked sheets and their imports. */
function tokenFiles(state: MahDocState): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();
  const add = (p: string) => {
    if (seen.has(p) || state.files[p] === undefined) return;
    seen.add(p);
    ordered.push(p);
  };
  // Explicit token files first.
  ['styles/tokens.scss', 'styles/_tokens.scss'].forEach(add);
  Object.keys(state.files)
    .filter((p) => /^styles\/.*tokens.*\.s[ac]ss$/i.test(p))
    .sort()
    .forEach(add);

  // Follow <link rel="stylesheet"> in <head> and their @use/@import/@forward targets.
  const queue: string[] = [];
  const walkHead = (nodes: MahNode[]): void =>
    nodes.forEach((n) => {
      if (n.type !== 'element') return;
      if (n.name === 'head') return walkHead(n.children);
      if (n.name === 'link' && /stylesheet/i.test(String(getAttr(n, 'rel') || '')) && getAttr(n, 'href')) {
        queue.push(resolvePath(state.path, String(getAttr(n, 'href'))));
      }
    });
  walkHead(state.prefix);

  const visitedImports = new Set<string>();
  while (queue.length) {
    const p = queue.shift()!;
    if (visitedImports.has(p)) continue;
    visitedImports.add(p);
    const src = state.files[p];
    if (src === undefined) continue;
    const impRe = /@(?:use|import|forward)\s+['"]([^'"]+)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = impRe.exec(src))) {
      const rel = m[1];
      const base = resolvePath(p, rel);
      const slash = base.lastIndexOf('/');
      const dir = base.slice(0, slash + 1);
      const file = base.slice(slash + 1);
      const cands = /\.(s[ac]ss|css)$/i.test(base)
        ? [base, `${dir}_${file}`]
        : [`${base}.scss`, `${dir}_${file}.scss`, `${base}.sass`, `${dir}_${file}.sass`];
      const hit = cands.find((c) => state.files[c] !== undefined);
      if (hit) {
        add(hit);
        queue.push(hit);
      }
    }
    add(p);
  }
  return ordered;
}

interface Read {
  /** The head and every stylesheet, as they were. */
  from: string[];
  tokens: MahTokens;
}
const lastRead = new WeakMap<MahDocState, Read>();

/** Color, spacing and breakpoint tokens of the open project's SCSS files. Every field of the Design panel asks: read once, until a stylesheet changes. */
export function extractMahTokens(state: MahDocState): MahTokens {
  const from = [JSON.stringify(state.prefix)];
  for (const path in state.files) if (/\.(s[ac]ss|css)$/i.test(path)) from.push(path, state.files[path]);
  const was = lastRead.get(state);
  if (was && was.from.length === from.length && from.every((x, i) => x === was.from[i])) return was.tokens;
  const tokens = readTokens(state);
  lastRead.set(state, { from, tokens });
  return tokens;
}

function readTokens(state: MahDocState): MahTokens {
  const raw = new Map<string, string>();
  for (const path of tokenFiles(state)) {
    for (const { name, value } of parseScssVars(state.files[path] || '')) {
      if (!raw.has(name)) raw.set(name, value);
    }
  }
  // Resolve simple `$a: $b;` aliases.
  const resolve = (val: string, depth = 0): string => {
    if (depth > 8) return val;
    const m = /^(\$[A-Za-z_][\w-]*)$/.exec(val.trim());
    if (m && raw.has(m[1])) return resolve(raw.get(m[1])!, depth + 1);
    return val;
  };

  const colors: ColorToken[] = [];
  const spacing: SpacingToken[] = [];
  const breakpoints: { mobile?: number; tablet?: number } = {};

  raw.forEach((orig, name) => {
    const value = resolve(orig);
    if (isBreakpointName(name.slice(1))) {
      const px = /^(\d+)px$/i.exec(value);
      if (px) {
        if (/mobile/i.test(name)) breakpoints.mobile = Number(px[1]);
        else if (/tablet/i.test(name)) breakpoints.tablet = Number(px[1]);
      }
      return;
    }
    if (isColorValue(value)) {
      colors.push({ name, value });
      return;
    }
    if (isLengthList(value) && !isNonSpacingLengthName(name.slice(1))) {
      spacing.push({ name, value });
    }
  });

  return { colors, spacing, breakpoints };
}

export function mahTokens(editor: Editor): MahTokens {
  const state = getMahState(editor);
  return state ? extractMahTokens(state) : { colors: [], spacing: [], breakpoints: {} };
}

/** Categorize and summarize a class from its compiled declarations. */
function summarizeClass(name: string, decls: Record<string, string>): MahStyleClass {
  const keys = Object.keys(decls);
  const bg = decls['background-color'] || (decls.background && isColorValue(decls.background) ? decls.background : undefined);
  const fg = decls.color;
  const hasFont = !!(decls['font-size'] || decls['font-family'] || decls['line-height']);
  const hasBox = !!(bg || decls['border-radius'] || decls.padding);

  let category: StyleCategory = 'Other';
  if (/^btn\b|^button\b/i.test(name) || (bg && decls['border-radius'] && decls['text-decoration'] === 'none')) {
    category = 'Buttons';
  } else if (hasFont && !bg && !decls.padding) {
    category = 'Type';
  } else if (hasBox && keys.length >= 2) {
    category = 'Boxes';
  } else if (keys.length <= 2 || /^(m[trblxy]?-|p[trblxy]?-|spacer-|center|bold|navy|muted|link-)/i.test(name)) {
    category = 'Utilities';
  } else if (hasFont) {
    category = 'Type';
  }

  const bits: string[] = [];
  if (decls['font-size']) bits.push(decls['font-size']);
  if (decls['font-weight'] && decls['font-weight'] !== 'normal' && decls['font-weight'] !== '400') bits.push(decls['font-weight']);
  if (decls.padding) bits.push(`pad ${decls.padding}`);
  else if (decls['padding-bottom']) bits.push(`pb ${decls['padding-bottom']}`);
  else if (decls['padding-top']) bits.push(`pt ${decls['padding-top']}`);
  if (decls['margin-bottom'] && !decls.margin) bits.push(`mb ${decls['margin-bottom']}`);
  else if (decls.margin && keys.length <= 2) bits.push(`m ${decls.margin}`);
  if (decls['text-align']) bits.push(decls['text-align']);
  if (decls.height && !bits.length) bits.push(`h ${decls.height}`);
  if (!bits.length && decls['border-radius']) bits.push(`r ${decls['border-radius']}`);
  if (!bits.length && keys.length) bits.push(`${keys[0]}: ${decls[keys[0]]}`);

  return { name, category, summary: bits.slice(0, 2).join(' · '), color: fg, background: bg, decls };
}

/**
 * Classes defined in the open document's stylesheet (e.g. `system.scss`),
 * with their compiled properties, grouped for the Style picker.
 */
export function projectStyleClasses(editor: Editor): MahStyleClass[] {
  const state = getMahState(editor);
  if (!state) return [];
  const css = documentCss(state);
  const items = parseCss(css);
  const byName = new Map<string, Record<string, string>>();
  const ensure = (name: string) => byName.get(name) || (byName.set(name, {}), byName.get(name)!);
  const addDecls = (name: string, decls: Decl[]) => {
    const bag = ensure(name);
    decls.forEach((d) => (bag[d.prop] = d.value));
  };
  const SINGLE_CLASS = /^\.([a-zA-Z_][\w-]*)$/;
  const ANY_CLASS = /\.([a-zA-Z_][\w-]*)/g;

  for (const it of items) {
    if (it.type !== 'rule') continue;
    for (const part of it.selector.split(',')) {
      const sel = part.trim();
      const single = SINGLE_CLASS.exec(sel);
      if (single) {
        if (!single[1].startsWith('mah-')) addDecls(single[1], it.decls);
        continue;
      }
      // Also surface classes that only appear in descendant selectors (e.g. `.icon-stat td`),
      // without attributing descendant declarations to the parent class.
      let m: RegExpExecArray | null;
      while ((m = ANY_CLASS.exec(sel))) {
        if (!m[1].startsWith('mah-') && !byName.has(m[1])) ensure(m[1]);
      }
    }
  }

  return Array.from(byName.entries())
    .map(([name, decls]) => summarizeClass(name, decls))
    .sort((a, b) => a.name.localeCompare(b.name));
}
