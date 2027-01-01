/**
 * Design tokens and stylesheet classes for .mah documents:
 *
 * - Reads custom properties (`--name: value;`) from `styles/tokens.css` and
 *   any linked/imported stylesheets, grouping them into
 *   colors, spacing and breakpoints.
 * - Reads classes from the document's stylesheet (`system.css` etc.)
 *   with their declarations and a short preview summary for the Style picker.
 */
import type { Editor } from 'grapesjs';
import { MahNode, getAttr } from '../ast';
import { Decl, parseCss } from '../css';
import { resolvePath } from '../include';
import { cssImports, isStylePath, resolveVars, rootVars, styleFile } from '../styles';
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

/** Collect stylesheets in token-resolution order: tokens.css first, then linked sheets and their imports. */
function tokenFiles(state: MahDocState): string[] {
  const has = (p: string) => state.files[p] !== undefined;
  // A Set keeps the order, and visits what is added while it is walked.
  const ordered = new Set(['styles/tokens.css'].filter(has));
  Object.keys(state.files)
    .filter((p) => /^styles\/.*tokens.*\.css$/i.test(p))
    .sort()
    .forEach((p) => ordered.add(p));
  const visit = (path: string, depth = 0) => {
    if (!has(path) || depth > 8) return;
    cssImports(state.files[path]).forEach((i) => visit(resolvePath(path, i.target), depth + 1));
    ordered.add(path);
  };
  const walkHead = (nodes: MahNode[]): void =>
    nodes.forEach((n) => {
      if (n.type !== 'element') return;
      if (n.name === 'head') return walkHead(n.children);
      if (n.name === 'link' && /stylesheet/i.test(String(getAttr(n, 'rel') || '')) && getAttr(n, 'href')) visit(styleFile(resolvePath(state.path, String(getAttr(n, 'href'))), has));
    });
  walkHead(state.prefix);
  return [...ordered];
}

interface Read {
  /** The head and every stylesheet, as they were. */
  from: string[];
  tokens: MahTokens;
}
const lastRead = new WeakMap<MahDocState, Read>();

/** Color, spacing and breakpoint tokens of the open project's stylesheets. Every field of the Design panel asks: read once, until a stylesheet changes. */
export function extractMahTokens(state: MahDocState): MahTokens {
  const from = [JSON.stringify(state.prefix)];
  for (const path in state.files) if (isStylePath(path)) from.push(path, state.files[path]);
  const was = lastRead.get(state);
  if (was && was.from.length === from.length && from.every((x, i) => x === was.from[i])) return was.tokens;
  const tokens = readTokens(state);
  lastRead.set(state, { from, tokens });
  return tokens;
}

function readTokens(state: MahDocState): MahTokens {
  const raw = new Map<string, string>();
  for (const path of tokenFiles(state)) {
    rootVars(parseCss(state.files[path] || '')).forEach((value, name) => void (raw.has(name) || raw.set(name, value)));
  }

  const colors: ColorToken[] = [];
  const spacing: SpacingToken[] = [];
  const breakpoints: { mobile?: number; tablet?: number } = {};

  raw.forEach((orig, name) => {
    const value = resolveVars(orig, raw);
    if (isBreakpointName(name.slice(2))) {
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
    if (isLengthList(value) && !isNonSpacingLengthName(name.slice(2))) {
      spacing.push({ name, value });
    }
  });

  return { colors, spacing, breakpoints };
}

export function mahTokens(editor: Editor): MahTokens {
  const state = getMahState(editor);
  return state ? extractMahTokens(state) : { colors: [], spacing: [], breakpoints: {} };
}

/** Categorize and summarize a class from its declarations. */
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
 * Classes defined in the open document's stylesheet (e.g. `system.css`),
 * with their properties, grouped for the Style picker.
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
