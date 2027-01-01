/**
 * Variants of a component: `ButtonOutline.mah` ends with
 * `<!-- variant of Button -->`, or is `Button2.mah`, made by changing one use
 * of Button. Files like any other: only what they belong to is written there.
 */
import { componentTagFor } from './ast';

type Files = Record<string, string>;
const FOLDER = 'components/';
const MARK = /\s*<!--\s*variant of ([A-Z]\w*)\s*-->[ \t]*/g;

export const fileOfTag = (tag: string) => `${FOLDER}${tag}.mah`;
export const tagOfFile = (path: string) => (path.startsWith(FOLDER) ? componentTagFor(path.slice(FOLDER.length)) : null);

/** What a file says it is a variant of, and where it says so. */
export function variantMark(src: string): { name: string; start: number; end: number } | undefined {
  const m = Array.from(src.matchAll(MARK)).pop();
  if (!m) return undefined;
  const start = m.index! + m[0].indexOf(m[1], m[0].indexOf('variant of') + 10);
  return { name: m[1], start, end: start + m[1].length };
}
export const withoutMark = (src: string) => src.replace(MARK, '');
export const withMark = (src: string, root: string) => `${withoutMark(src).trimEnd()}\n<!-- variant of ${root} -->\n`;

/** The component it is a variant of. */
export function variantOf(files: Files, tag: string): string | undefined {
  const said = variantMark(files[fileOfTag(tag)] || '')?.name;
  const from = said ?? (/\d+$/.test(tag) ? tag.replace(/\d+$/, '') : undefined);
  return from && from !== tag && files[fileOfTag(from)] !== undefined ? from : undefined;
}

/** The first of its family: itself when it is nobody's variant. */
export function rootOf(files: Files, tag: string): string {
  const seen = new Set([tag]);
  let at = tag;
  for (let up = variantOf(files, at); up && !seen.has(up); up = variantOf(files, at)) seen.add((at = up));
  return at;
}

/** The component and its variants, itself first. */
export function familyOf(files: Files, tag: string): string[] {
  const root = rootOf(files, tag);
  const others = Object.keys(files).flatMap((path) => {
    const t = tagOfFile(path);
    return t && t !== root && rootOf(files, t) === root ? [t] : [];
  });
  return [root, ...others.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))];
}

const spaced = (s: string) => s.replace(/([a-z])(?=[A-Z\d])|(\d)(?=[A-Z])/g, '$1$2 ');
/** `ButtonOutline` → `Outline`; the component itself → `Default`. */
export function variantLabel(root: string, tag: string): string {
  if (tag === root) return 'Default';
  return spaced(tag.startsWith(root) ? tag.slice(root.length) : tag);
}
/** Letters a tag can have: `Grün groß` → `Grun gross`. */
const LATIN: Record<string, string> = { ß: 'ss', ẞ: 'SS', æ: 'ae', Æ: 'Ae', œ: 'oe', Œ: 'Oe', ø: 'o', Ø: 'O', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ð: 'd', Ð: 'D', þ: 'th', Þ: 'Th', ı: 'i' };
const plainLatin = (s: string) => s.replace(/[ßẞæÆœŒøØłŁđĐðÐþÞı]/g, (c) => LATIN[c]).normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
/** `my button` → `MyButton`; '' when there is no letter or digit in it. */
export const pascalCase = (name: string): string => (plainLatin(name).match(/[A-Za-z0-9]+/g) || []).map((w) => w[0].toUpperCase() + w.slice(1)).join('');

/**
 * The name of a new component's file, as a tag can have it: `My Button` →
 * `MyButton`, `CTA` → `Cta`, `2 columns` → `Component2Columns`.
 */
export function componentName(name: string): string {
  const made = pascalCase(name);
  if (!made) return 'Component';
  const named = /^\d/.test(made) ? `Component${made}` : made;
  return componentTagFor(`${named}.mah`) ?? `${named[0]}${named.slice(1).toLowerCase()}${named.length < 2 ? 'Component' : ''}`;
}

/** `Outline small` → `ButtonOutlineSmall`; '' when nothing is left of it. */
export function variantTag(root: string, label: string): string {
  const words = pascalCase(label);
  return words && root + words;
}

/* ---------- side by side ---------- */

/** All of them on one canvas: opened like a file, never saved as one. */
export const boardName = (root: string) => `${root} variants`;
export const boardOf = (name: string): string | undefined => /^([A-Z]\w*) variants$/.exec(name)?.[1];
export const boardPath = (root: string) => `emails/.${root} variants.mah`;
export const isBoard = (path: string) => /^emails\/\.[A-Z]\w* variants\.mah$/.test(path);

/** Variants asked for side by side. */
export const evVariants = 'mah:component:variants';
