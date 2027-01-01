/**
 * How the app moves and what its colours stand for, in one place.
 *
 *   Motion   smooth and quick, never bouncing: --mj-fast (150 ms) answers a
 *            click, --mj-mid (180 ms) opens something, --mj-slow (240 ms) moves
 *            something. Leaving is quicker than arriving (`leave`).
 *   Colour   a kind of thing has one colour everywhere, from the active theme:
 *            --mj-k-folder, -email, -component, -image, -style, -code, -data.
 *            Actions (copy, undo…) stay in the text's colour.
 *   Icons    carry their name (`data-i`, icons.ts); the parts that move are `mj-m`.
 *
 * Part of the theme's stylesheet (theme.ts), so every page has it.
 */

/** Rows of things: menus, the palette, file names. There an icon takes its kind's colour. */
const LISTS = ':is(.mjws-menu-item, .mjws-menu-title, .mjml-menu button, [data-item], .mjws-crumb-file, .mjws-trail-step, .mj-kinds)';
const KINDS: Record<string, string[]> = {
  folder: ['folder'],
  email: ['mail', 'tBody', 'inbox', 'send'],
  component: ['component', 'instance'],
  image: ['tImage'],
  style: ['palette', 'style'],
  code: ['code', 'studio', 'vscode', 'tRaw'],
  data: ['data', 'logic', 'loop'],
  guide: ['guide'],
};
const kindCss = Object.entries(KINDS)
  .map(([kind, icons]) => `html[data-mjml-theme] ${LISTS} svg:is(${icons.map((i) => `[data-i="${i}"]`).join(', ')}) { color: var(--mj-k-${kind}); }`)
  .join('\n');

/** One of a few choices, side by side: the mark behind the chosen one slides to the next, and wears its paint. [strip, chosen item, ground, shadow, corners] */
const SEG = ['var(--ds-sheen), var(--ds-seg-on)', 'var(--ds-seg-on-shadow)', 'var(--ds-seg-r)'] as const;
const SLIDERS: [string, string, string, string, string][] = [
  ['.mjf-tablist', '.mjf-tab[aria-selected="true"]', ...SEG],
  ['.mjws-mode', 'button[aria-checked="true"]', 'var(--mj-bar-on)', 'var(--mj-bar-on-shadow)', 'var(--mj-bar-r)'],
  ['.mjws-seg', 'button[aria-checked="true"]', ...SEG],
  ['.mjf-seg[role="radiogroup"]', '.mjf-seg-btn[aria-checked="true"]', ...SEG],
  ['.mjc-seg', 'button.is-on', ...SEG],
  // A page's own strip of choices, or its list of pages.
  ['.mj-slide:where(:not([data-slot="toggle-group"], [data-ds="seg"]))', ':is([data-state="on"], [aria-selected="true"], [aria-current="page"])', 'var(--ds-row-on)', 'var(--ds-row-on-shadow)', 'var(--ds-r-ctl)'],
  ['.mj-slide:is([data-slot="toggle-group"], [data-ds="seg"])', ':is([data-state="on"], [aria-checked="true"])', ...SEG],
];
const sliderCss = SLIDERS.map(
  ([strip, on, mark, shadow, radius]) => `
html[data-mjml-theme] ${strip} { position: relative; isolation: isolate; anchor-scope: --mj-on; }
html[data-mjml-theme] ${strip} > ${on} { anchor-name: --mj-on; background: transparent; box-shadow: none; }
html[data-mjml-theme] ${strip}:has(> ${on})::before {
  content: ''; position: absolute; z-index: -1; position-anchor: --mj-on;
  top: anchor(top); left: anchor(left); width: anchor-size(width); height: anchor-size(height);
  border-radius: ${radius}; background: ${mark}; box-shadow: ${shadow}; pointer-events: none;
  transition: left var(--mj-slow) var(--mj-ease), top var(--mj-slow) var(--mj-ease), width var(--mj-slow) var(--mj-ease), height var(--mj-slow) var(--mj-ease);
}`,
).join('');

const HOVER = ':is(button, a, [role="option"], summary):not(:disabled, .gjs-disabled):hover';
const moves: [string, string][] = [
  ['settings', 'rotate: 45deg'],
  ['close', 'rotate: 90deg'],
  ['plus', 'rotate: 90deg'],
  ['reset', 'rotate: -40deg'],
  ['undo', 'translate: -1px 0; rotate: -8deg'],
  ['redo', 'translate: 1px 0; rotate: 8deg'],
  ['send', 'translate: 1.5px -1.5px'],
  ['search', 'scale: 1.1'],
  ['palette', 'rotate: -14deg'],
  ['history', 'rotate: -24deg'],
  ['sun', 'rotate: 45deg'],
  ['moon', 'rotate: -14deg'],
  ['component', 'rotate: 90deg'],
  ['pin', 'rotate: 12deg'],
];
const parts: [string, string][] = [
  ['export', 'translate: 0 -2px'],
  ['upload', 'translate: 0 -2px'],
  ['import', 'translate: 0 2px'],
  ['trash', 'translate: 0 -1.5px; rotate: -10deg'],
  ['copy', 'translate: 1px 1px'],
  ['duplicate', 'translate: 1px 1px'],
  ['layers', 'translate: 0 -1.5px'],
];

/** The icons that move as a whole, and those that have a part that does. */
export const MOVES = moves.map(([icon]) => icon);
export const PARTS = parts.map(([icon]) => icon);

export const FEEL_CSS = `
html[data-mjml-theme] {
  --mj-ease: cubic-bezier(.16, 1, .3, 1); --mj-fast: .15s; --mj-mid: .18s; --mj-slow: .24s;
  --mj-k-folder: var(--mj-yellow); --mj-k-email: var(--mj-blue); --mj-k-component: var(--mj-magenta); --mj-k-image: var(--mj-green);
  --mj-k-style: var(--mj-orange); --mj-k-code: var(--mj-cyan); --mj-k-data: var(--mj-cyan); --mj-k-guide: var(--mj-green);
}

/* ---------- kinds ---------- */
${kindCss}

/* ---------- arriving ---------- */
@keyframes mj-fade { from { opacity: 0; } }
@keyframes mj-pop { from { opacity: 0; transform: translateY(var(--mj-from, -4px)) scale(.97); } }
@keyframes mj-rise { from { opacity: 0; transform: translateY(8px) scale(.985); } }
@keyframes mj-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes mj-drain { to { transform: scaleX(0); } }
/* A tick that says "done" is drawn, not switched on. */
.mj-done svg[data-i="check"] path { stroke-dasharray: 1; animation: mj-draw .32s var(--mj-ease) both; }
/* A full-screen page: its header is the one that was there, the rest settles in under it. */
@keyframes mj-page { from { opacity: 0; translate: 0 6px; } 60% { opacity: 1; } }
html[data-mjml-theme] .page-overlay:not([hidden], .mj-cover) > :not(header) { animation: mj-page var(--mj-slow) var(--mj-ease); }
/* Its outline while it loads: nothing for a moment (most pages are here by then), then breathing slowly. */
.mj-bones { animation: mj-fade .2s ease-out .12s both; }
.mj-bone { display: block; flex: none; border-radius: var(--ds-r-in); background: color-mix(in srgb, var(--mj-fg) 9%, transparent); animation: mj-breathe 1.6s ease-in-out .3s infinite; }
@keyframes mj-breathe { 50% { opacity: .45; } }
/* An email or a file's code that was just drawn, where there was nothing yet. */
.mj-drawn { animation: mj-fade var(--mj-slow) ease-out; }
/* Unfolded by hand: it opens as tall as what is in it. */
.mj-unfold { interpolate-size: allow-keywords; animation: mj-unfold var(--mj-slow) var(--mj-ease); }
@keyframes mj-unfold { from { height: 0; opacity: 0; overflow: clip; } to { overflow: clip; } }
/* One more in a row: a tab. */
@keyframes mj-grow { from { opacity: 0; min-width: 0; max-width: 0; padding-inline: 0; } }
/* Another tab of a side panel. */
.mjf-tabpanel:not([hidden]), .mjf-design-host:not([hidden]) { animation: mj-fade var(--mj-mid) ease-out; }

/* ---------- the chosen one ---------- */
@supports (anchor-scope: all) {${sliderCss}
  /* Resizing a panel: the mark goes with it. */
  html.mjml-dragging *::before { transition: none !important; }
}

/* ---------- icons ---------- */
svg[data-i="spinner"] { animation: mj-turn .8s linear infinite; }
@keyframes mj-turn { to { transform: rotate(360deg); } }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  svg[data-i]:not([data-i="spinner"]), svg[data-i] .mj-m { transition: translate var(--mj-mid) var(--mj-ease), rotate var(--mj-slow) var(--mj-ease), scale var(--mj-mid) var(--mj-ease); }
  svg[data-i] .mj-m { transform-box: view-box; transform-origin: 50% 50%; }
  svg[data-i="trash"] .mj-m { transform-origin: 15% 30%; }
${moves.map(([i, to]) => `  ${HOVER} svg[data-i="${i}"] { ${to}; }`).join('\n')}
${parts.map(([i, to]) => `  ${HOVER} svg[data-i="${i}"] .mj-m { ${to}; }`).join('\n')}
}
/* Opened by it: the chevron points back up. */
:is(.mjws-appmenu, [aria-haspopup]) > :is(svg[data-i="chevron"], .mjws-ico > svg[data-i="chevron"]) { transition: rotate var(--mj-mid) var(--mj-ease); }
:is(.mjws-appmenu, [aria-haspopup])[aria-expanded="true"] > :is(svg[data-i="chevron"], .mjws-ico > svg[data-i="chevron"]) { rotate: 180deg; }
.mjws-menu-item[aria-expanded="true"] > .mjws-menu-more > svg { rotate: none !important; }

/* Less motion: things still fade, nothing travels. */
@media (prefers-reduced-motion: reduce) {
  html[data-mjml-theme] { --mj-slow: .01s; }
  @keyframes mj-pop { from { opacity: 0; } }
  @keyframes mj-page { from { opacity: 0; } }
  @keyframes mj-unfold { from { opacity: 0; } }
  @keyframes mj-grow { from { opacity: 0; } }
  .mj-bone { animation: none; }
  @keyframes mj-rise { from { opacity: 0; } }
  .mj-done svg[data-i="check"] path { animation: none; }
}
`;

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Takes `el` out of the page with a short fade. From the first moment it is
 * gone for everything but the eye: no clicks, no focus, no role.
 */
export function leave(el: HTMLElement, to: Keyframe = { transform: 'translateY(-2px) scale(.985)' }, ms = 100) {
  if (!el.isConnected || typeof el.animate !== 'function' || document.visibilityState === 'hidden') return el.remove();
  el.inert = true;
  el.style.pointerEvents = 'none';
  el.removeAttribute('role');
  el.dataset.leaving = '';
  const gone = el.animate([{}, { opacity: 0, ...(still() ? {} : to) }], { duration: ms, easing: 'ease-out', fill: 'forwards' });
  gone.onfinish = gone.oncancel = () => el.remove();
  // The page may never draw another frame (a background tab): out all the same.
  setTimeout(() => el.remove(), ms + 200);
}
