/**
 * Webpack loader: compiles the GrapesJS fork's SCSS with Dart Sass and
 * exports the CSS as a string (the app injects it), so the editor's base
 * styles come from libs/grapesjs-core — not a CDN copy of upstream.
 */
const sass = require('sass');

module.exports = function scssLoader() {
  const out = sass.compile(this.resourcePath, {
    style: this.mode === 'production' ? 'compressed' : 'expanded',
    // Upstream GrapesJS SCSS predates the Sass module system.
    silenceDeprecations: ['legacy-js-api', 'slash-div', 'mixed-decls', 'import', 'global-builtin'],
    quietDeps: true,
    logger: { warn() {}, debug() {} },
  });
  out.loadedUrls.forEach((url) => url.protocol === 'file:' && this.addDependency(decodeURIComponent(url.pathname)));
  return `export default ${JSON.stringify(out.css)};`;
};
