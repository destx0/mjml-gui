/**
 * The GrapesJS fork's own stylesheet (libs/grapesjs-core/src/styles),
 * compiled at build time by tools/scss-loader.js. Injected first, so the
 * plugin's theme (added later) wins over it.
 */
// @ts-ignore — resolved by tools/scss-loader.js
import css from 'grapesjs-styles/main.scss';

if (typeof document !== 'undefined' && !document.head.querySelector('style[data-gjs-core]')) {
  const style = document.createElement('style');
  style.setAttribute('data-gjs-core', '');
  style.textContent = css;
  document.head.prepend(style);
}
