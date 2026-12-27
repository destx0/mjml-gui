/** What the project knows of names: classes, test data, variables Velocity makes. Read from its files; for `unknownNames.ts`. Pure. */

/** What a project's `.mah` files and test data say of its names (`CompletionContext.names`). */
export interface KnownNames {
  /** Classes the stylesheets have; undefined when there are none, or they aren't all known. */
  classes?: ReadonlySet<string>;
  /** Starts of classes Sass writes in a loop (`.m-#{$i}`), or Velocity does (`.btn-$size`). */
  classStarts?: string[];
  /** The test data of each case; undefined when there is none. */
  data?: Record<string, unknown>[];
  /** Variables Velocity code makes, in any file of the project. */
  made?: ReadonlySet<string>;
}

const CLASS = /\.(-?[A-Za-z_][\w-]*)/g;
const WRITTEN_START = /\.(-?[A-Za-z_][\w-]*-)(?:#\{|\$!?\{?[A-Za-z_])/g;
const STYLES = /<(style|raw)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;

/** The classes a stylesheet mentions, in any selector (loosely: a file name's end counts too). */
export const cssClassNames = (css: string): string[] => Array.from(css.matchAll(CLASS), (m) => m[1]);
export const cssClassStarts = (css: string): string[] => Array.from(css.matchAll(WRITTEN_START), (m) => m[1]);
/** Classes a `.mah` file writes rules for itself. */
export const ownClassNames = (src: string): string[] => Array.from(src.matchAll(STYLES)).flatMap((m) => cssClassNames(m[2]));
export const ownClassStarts = (src: string): string[] => Array.from(src.matchAll(STYLES)).flatMap((m) => cssClassStarts(m[2]));

/** `#set($a = …)`, `#foreach($a in …)`, `#macro(name $a $b)`, `#define($a)`. */
export function madeVariables(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/#\{?(set|foreach|define|macro)\}?\s*\(([^)]*)/g)) {
    const names = Array.from(m[2].matchAll(/\$!?\{?([A-Za-z_]\w*)/g), (n) => n[1]);
    out.push(...(m[1] === 'macro' ? names : names.slice(0, 1)));
  }
  return out;
}
