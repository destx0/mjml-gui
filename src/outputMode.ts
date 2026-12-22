/**
 * The light half of production.ts: which output the user picked, and where
 * the template code is. loadProduction.ts loads the rest.
 */
import { VELOCITY_SYNTAX_RE, lexVelocity } from './templating/velocity';

export type OutputMode = 'minified' | 'readable';

const MODE_KEY = 'mahmail.outputMode';

export function outputMode(): OutputMode {
  try {
    return globalThis.localStorage?.getItem(MODE_KEY) === 'readable' ? 'readable' : 'minified';
  } catch {
    return 'minified';
  }
}

export function setOutputMode(mode: OutputMode) {
  try {
    globalThis.localStorage?.setItem(MODE_KEY, mode);
  } catch {
    // in memory only: the next export uses the default
  }
}

/** Template code (Velocity directives, comments, references; Marketo tokens) as `[start, end]`. */
export function templateRanges(src: string): [number, number][] {
  if (!VELOCITY_SYNTAX_RE.test(src)) return [];
  return lexVelocity(src)
    .filter((t) => t.kind !== 'text')
    .map((t) => [t.start, t.end] as [number, number]);
}

/** Directives or comments: code whose meaning depends on line breaks. */
export function hasTemplateLines(src: string): boolean {
  if (!VELOCITY_SYNTAX_RE.test(src)) return false;
  return lexVelocity(src).some((t) => t.kind === 'directive' || t.kind === 'comment' || t.kind === 'literal');
}
