/**
 * `<mj-breakpoint>` follows the editor's Tablet breakpoint, so standard
 * MJML columns and `fluid-on-mobile` images switch at the same width as
 * rows, icon cards and tier overrides. MJML's default (480px) needs no tag.
 *
 * A small registry (no import of the responsive controller) so the MJML
 * compiler can use it without import cycles.
 */
import type { Editor } from 'grapesjs';

const MJML_DEFAULT = 480;
const resolvers = new WeakMap<Editor, () => number>();

export const setTabletResolver = (editor: Editor, fn: () => number) => resolvers.set(editor, fn);

/** The width `<mj-breakpoint>` should have for this editor (undefined: no editor). */
export const tabletBreakpoint = (editor?: Editor) => (editor ? resolvers.get(editor)?.() : undefined);

const TAG_RE = /<mj-breakpoint\b[^>]*?(?:\/>|>\s*<\/mj-breakpoint>)\s*/gi;

/**
 * MJML with exactly one `<mj-breakpoint width="{tablet}px" />` in its head
 * (none for MJML's default). Leaves MJML without a `<mjml>` root alone.
 */
export function syncMjBreakpoint(mjml: string, tablet: number | undefined): string {
  if (typeof mjml !== 'string' || !tablet || !/<mjml\b/i.test(mjml)) return mjml;
  const width = Math.round(tablet);
  const stripped = mjml.replace(TAG_RE, '');
  if (width === MJML_DEFAULT) return stripped;
  const tag = `<mj-breakpoint width="${width}px" />`;
  if (/<mj-head\b[^>]*\/>/i.test(stripped)) return stripped.replace(/<mj-head\b([^>]*)\/>/i, `<mj-head$1>${tag}</mj-head>`);
  if (/<mj-head\b[^>]*>/i.test(stripped)) return stripped.replace(/<mj-head\b[^>]*>/i, (open) => `${open}${tag}`);
  return stripped.replace(/<mjml\b[^>]*>/i, (open) => `${open}<mj-head>${tag}</mj-head>`);
}
