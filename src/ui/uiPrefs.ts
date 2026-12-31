/**
 * Settings → Appearance, applied: interface font, stronger secondary text,
 * motion, scrollbars, focus outlines and how much of a problem's message
 * shows in code. One stylesheet for the whole app, rewritten on change.
 */
import { barLabelsCss } from './barLabels';
import { headerHeightCss } from './headerHeight';
import { railLabelsCss } from './railLabels';
import { spacingCss } from './spacing';
import { AppPreferences, appPreferences, onPref } from '../settings/preferences';

const FONTS: Record<AppPreferences['uiFont'], string> = {
  theme: '',
  system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  humanist: '"Segoe UI", Seravek, "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", source-sans-pro, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};

export function uiPrefsCss(p: AppPreferences): string {
  const out: string[] = [];
  const root: string[] = [];
  if (FONTS[p.uiFont])
    root.push(
      `--mj-font: ${FONTS[p.uiFont]} !important;`,
      `--mj-font-ui: ${FONTS[p.uiFont]} !important;`,
      `--mj-font-heading: ${FONTS[p.uiFont]} !important;`,
    );
  if (p.uiContrast)
    root.push(
      '--mj-fg-3: color-mix(in srgb, var(--mj-fg-2) 82%, var(--mj-fg)) !important;',
      '--mj-line-2: color-mix(in srgb, var(--mj-fg) 26%, transparent) !important;',
      '--mj-glass-alpha: 100% !important;',
    );
  if (root.length) out.push(`html[data-mjml-palette] { ${root.join(' ')} }`);
  out.push(railLabelsCss(p.railLabels), barLabelsCss(p.railLabels));
  if (p.spacing !== 'normal') out.push(spacingCss(p.spacing));
  if (p.headerHeight) out.push(headerHeightCss(p.headerHeight));
  if (!p.uiMotion)
    out.push('*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; animation-duration: .001ms !important; animation-delay: 0s !important; scroll-behavior: auto !important; }');
  if (p.uiScrollbars !== 'thin')
    out.push(`html[data-mjml-theme] * { scrollbar-width: ${p.uiScrollbars === 'hidden' ? 'none' : 'auto'} !important; }`);
  if (p.uiFocusRings) out.push(':is(button, a, input, textarea, select, [tabindex], [role="button"]):focus { outline: 2px solid var(--mj-accent) !important; outline-offset: 1px; }');
  if (p.editorProblemsInline === 'off') out.push('.mjml-lens-msg::after { display: none !important; } .mjml-lens-line { background: none !important; }');
  if (p.editorProblemsInline === 'errors') out.push(':is(.mjml-lens-msg--warning, .mjml-lens-msg--info)::after { display: none !important; } .mjml-lens-line--warning { background: none !important; }');
  return out.join('\n');
}

let started = false;

export function applyUiPrefs() {
  if (typeof document === 'undefined') return;
  const paint = () => {
    let style = document.head.querySelector<HTMLStyleElement>('style[data-mah-ui-prefs]');
    if (!style) {
      style = document.createElement('style');
      style.setAttribute('data-mah-ui-prefs', '');
      document.head.append(style);
    }
    const css = uiPrefsCss(appPreferences.get());
    if (style.textContent !== css) style.textContent = css;
  };
  paint();
  if (started) return;
  started = true;
  appPreferences.subscribe(paint);
  // The canvas starts lower or higher: what lies over it is measured again.
  onPref(['headerHeight', 'spacing', 'railLabels'], () => window.dispatchEvent(new Event('resize')));
}
