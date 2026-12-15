const path = require('path');
const webpack = require('webpack');

const ROOT = __dirname;

/**
 * Shared app-bundle settings (local GrapesJS fork JS + compiled SCSS +
 * both plugins), used by `npm start` (dev server) and `npm run build:app`
 * (standalone production build in `dist-app/`).
 */
const appAliases = {
  grapesjs$: path.resolve(ROOT, 'libs/grapesjs-core/src/index.ts'),
  'grapesjs-styles': path.resolve(ROOT, 'libs/grapesjs-core/src/styles/scss'),
  // Same as upstream's build: Backbone probes for jQuery, core ships cash-dom.
  jquery: path.resolve(ROOT, 'libs/grapesjs-core/src/utils/cash-dom.ts'),
};

const scssRule = {
  test: /\.scss$/,
  use: [path.resolve(ROOT, 'tools/scss-loader.js')],
};

/** The open stand-in fonts the email client previews draw with (served at /email-client-fonts/). */
const EMAIL_CLIENT_FONTS = path.dirname(require.resolve('@hyper-elements/email-clients/package.json')) + '/fonts';

const defineForkVersion = () => new webpack.DefinePlugin({ __GJS_VERSION__: JSON.stringify('0.21.2-fork') });

/**
 * grapesjs-cli hook. Dev server only: bundle the local GrapesJS fork
 * (libs/grapesjs-core) + its compiled SCSS together with the plugin, so
 * `npm start` runs the exact core the tests and shipped app use — never CDN.
 * Production library builds (`npm run build`) stay untouched (plugin only
 * type-imports core).
 */
function grapesjsCliHook({ config }) {
  // isomorphic-git (workspace versioning) needs Node's Buffer in the browser.
  config.resolve = config.resolve || {};
  config.resolve.fallback = { ...(config.resolve.fallback || {}), buffer: require.resolve('buffer/') };
  if (config.mode === 'production') return config;

  const tsRule = config.module.rules.find((r) => String(r.test) === String(/\.tsx?$/));
  if (tsRule) tsRule.options = { ...tsRule.options, transpileOnly: true };

  return {
    ...config,
    entry: path.resolve(ROOT, 'dev/main.ts'),
    module: {
      ...config.module,
      rules: [...config.module.rules, scssRule],
    },
    resolve: {
      ...config.resolve,
      alias: {
        ...(config.resolve.alias || {}),
        ...appAliases,
      },
    },
    plugins: [...config.plugins, defineForkVersion()],
    // App routes (/projects/…, /compatibility/…) all serve index.html;
    // /why is the standalone pitch page in why/ (copied to dist-app/why/).
    devServer: {
      ...(config.devServer || {}),
      static: [
        { directory: path.resolve(ROOT, 'why'), publicPath: '/why' },
        { directory: EMAIL_CLIENT_FONTS, publicPath: '/email-client-fonts' },
      ],
      historyApiFallback: { rewrites: [{ from: /^\/why\/?$/, to: '/why/index.html' }] },
      // Placeholder images, any size (`/placeholders/600x300-3b82f6.png`); the build ships a fixed set.
      // Real Classic Outlook renders from the Wine farm (`/api/outlook-render`): tools/outlook-render-api.js.
      setupMiddlewares: (middlewares) => [
        { name: 'placeholders', middleware: require('./tools/placeholders').placeholderMiddleware },
        { name: 'outlook-render', middleware: outlookRenderMiddleware() },
        ...middlewares,
      ],
    },
  };
}

/** The Wine farm's API, made on the first request (and its slots stopped with the dev server). */
function outlookRenderMiddleware() {
  let api = null;
  return (req, res, next) => {
    if (!(req.url || '').startsWith('/api/outlook-render')) return next();
    if (!api) {
      api = require('./tools/outlook-render-api').createOutlookRenderApi();
      const stop = () => api.shutdown().finally(() => process.exit(0));
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    }
    return api.middleware(req, res, next);
  };
}

grapesjsCliHook.appAliases = appAliases;
grapesjsCliHook.scssRule = scssRule;
grapesjsCliHook.defineForkVersion = defineForkVersion;
grapesjsCliHook.EMAIL_CLIENT_FONTS = EMAIL_CLIENT_FONTS;

module.exports = grapesjsCliHook;
