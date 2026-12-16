/**
 * Brand icons for the email clients (from dashboardicons.com, bundled here
 * so they work offline). Colour logos (Outlook, Gmail) are images, so
 * their gradient ids never clash; one-colour logos (Apple, AOL) take the
 * text colour, so they stay visible in both themes; Yahoo keeps its purple.
 */
import outlook from './icons/outlook.svg?raw';
import gmail from './icons/gmail.svg?raw';
import apple from './icons/apple.svg?raw';
import yahoo from './icons/yahoo.svg?raw';
import aol from './icons/aol.svg?raw';
import type { ClientVariant } from './clients';

const COLOR: Record<string, string> = { Outlook: outlook, Gmail: gmail };
// Yahoo's one purple is too dark on the dark theme: it is drawn in
// currentColor, set from --mj-brand-yahoo (lighter in dark, brand in light).
const MONO: Record<string, string> = { 'Apple Mail': apple, AOL: aol, Yahoo: yahoo.replace(/fill="#5f01d1"/gi, '') };
const TINT: Record<string, string> = { Yahoo: 'color:var(--mj-brand-yahoo,#6001d2)' };

const asImage = (svg: string, cls: string) => `<img class="${cls}" src="data:image/svg+xml,${encodeURIComponent(svg)}" alt="" aria-hidden="true" draggable="false">`;
const asInline = (svg: string, cls: string, style = '') =>
  svg.replace(/<svg\b/, `<svg class="${cls}" fill="currentColor" aria-hidden="true" focusable="false"${style ? ` style="${style}"` : ''}`);

/** The icon of a client group ("Outlook", "Gmail", …) as HTML, or '' when there is none. */
export function clientGroupIcon(group: string, cls = 'mjcp-client-icon'): string {
  if (COLOR[group]) return asImage(COLOR[group], cls);
  if (MONO[group]) return asInline(MONO[group], cls, TINT[group]);
  return '';
}

/** The icon of a client variant (its group's brand). */
export const clientIcon = (v: Pick<ClientVariant, 'group'>, cls?: string) => clientGroupIcon(v.group, cls);
