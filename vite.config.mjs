/**
 * Vite: `npm start` (dev server on :8080), `npm run build:app` (the
 * standalone production app in `dist-app/`, served by mahmail.service) and
 * `npm test` (Vitest).
 *
 * Bundles the local GrapesJS fork (libs/grapesjs-core), its compiled SCSS and
 * both plugins from dev/main.ts — never a CDN copy of GrapesJS JS or CSS.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(ROOT, 'dist-app');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const sass = require('sass');

/** The open stand-in fonts the email client previews draw with (served at /email-client-fonts/). */
const EMAIL_CLIENT_FONTS = path.dirname(require.resolve('@hyper-elements/email-clients/package.json')) + '/fonts';
/** Font Awesome 4.7 (GrapesJS's toolbar icons), served at /vendor/font-awesome/ instead of from a CDN. */
const FONT_AWESOME = path.dirname(require.resolve('font-awesome/package.json'));

/**
 * Our TypeScript, compiled as ts-loader did (repo tsconfig, `target: es5`,
 * per file, no type check). ES5 classes are load-bearing: the GrapesJS fork
 * extends its TS classes Backbone-style (`Collection.extend()`, `addType`),
 * and Backbone's `parent.apply(this)` can't call a native `class`.
 */
function typescriptEs5() {
  const { options } = ts.parseJsonConfigFileContent(ts.readConfigFile(path.resolve(ROOT, 'tsconfig.json'), ts.sys.readFile).config, ts.sys, ROOT);
  const compilerOptions = { ...options, module: ts.ModuleKind.ESNext, noEmit: false, declaration: false, sourceMap: true, inlineSourceMap: false, inlineSources: true };
  // Svelte modules (`*.svelte.ts`): types stripped only, modern output, real class
  // fields (`count = $state(0)` must stay a field) for vite-plugin-svelte to compile.
  const svelteModuleOptions = { ...compilerOptions, target: ts.ScriptTarget.ES2022, useDefineForClassFields: true, verbatimModuleSyntax: false, preserveValueImports: false };
  return {
    name: 'mahmail:typescript-es5',
    enforce: 'pre',
    transform(code, id) {
      if (!/\.tsx?$/.test(id) || id.includes('/node_modules/') || id.endsWith('.d.ts')) return null;
      const svelteModule = /\.svelte\.ts$/.test(id);
      const out = ts.transpileModule(code, { fileName: id, compilerOptions: svelteModule ? svelteModuleOptions : compilerOptions });
      return { code: out.outputText.replace(/\/\/# sourceMappingURL=.*$/m, ''), map: out.sourceMapText };
    },
  };
}

/**
 * `import css from '….scss'` in our own code: the fork's SCSS compiled with
 * Dart Sass and exported as a string (dev/styles.ts injects it), not Vite's
 * CSS pipeline.
 */
function scssAsString() {
  const PREFIX = '\0mahmail-scss:';
  /** Each compiled module's Sass sources, for reloads in the dev server. */
  const sources = new Map();
  let production = false;
  return {
    name: 'mahmail:scss-string',
    enforce: 'pre',
    configResolved(config) {
      production = config.command === 'build';
    },
    async resolveId(source, importer) {
      if (!/\.scss$/.test(source) || !importer || importer.includes('/node_modules/')) return null;
      const resolved = await this.resolve(source, importer, { skipSelf: true });
      // Ends in .js, so Vite's CSS plugin leaves it alone.
      return resolved && `${PREFIX}${resolved.id}.js`;
    },
    load(id) {
      if (!id.startsWith(PREFIX)) return null;
      const out = sass.compile(id.slice(PREFIX.length, -3), {
        style: production ? 'compressed' : 'expanded',
        // Upstream GrapesJS SCSS predates the Sass module system.
        silenceDeprecations: ['legacy-js-api', 'slash-div', 'mixed-decls', 'import', 'global-builtin'],
        quietDeps: true,
        logger: { warn() {}, debug() {} },
      });
      const files = out.loadedUrls.filter((url) => url.protocol === 'file:').map((url) => fileURLToPath(url));
      files.forEach((file) => this.addWatchFile(file));
      sources.set(id, new Set(files));
      return `export default ${JSON.stringify(out.css)};`;
    },
    // A Sass source changed: recompile its module and reload the page.
    handleHotUpdate({ file, server }) {
      const ids = [...sources].filter(([, files]) => files.has(file)).map(([id]) => id);
      if (!ids.length) return;
      ids.forEach((id) => {
        const mod = server.moduleGraph.getModuleById(id);
        if (mod) server.moduleGraph.invalidateModule(mod);
      });
      server.config.logger.info(`page reload ${path.relative(ROOT, file)}`, { timestamp: true });
      server.ws.send({ type: 'full-reload' });
      return [];
    },
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mjs': 'text/javascript; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
};

/** The DevTools frontend (chii) the Studio Inspector embeds, served from /vendor/chii/front_end. */
const CHII_FRONT_END = path.join(path.dirname(require.resolve('chii/package.json')), 'public', 'front_end');
/** Parts of it the embedded Inspector never loads: other DevTools apps, tests, Lighthouse, notes. */
const CHII_UNUSED = new RegExp(
  '^(' +
    [
      'Tests\\.js',
      'legacy_test_runner',
      '(devtools_app|inspector|integration_test_runner|js_app|ndb_app|node_app|worker_app|device_mode_emulation_frame)\\.html',
      'entrypoints/(devtools_app|inspector|js_app|ndb_app|node_app|worker_app|lighthouse_worker|device_mode_emulation_frame)',
      'panels/lighthouse',
      'third_party/lighthouse',
    ].join('|') +
    ')(/|$)|\\.(md|map)$',
);
const chiiUsed = (rel) => !CHII_UNUSED.test(rel.split(path.sep).join('/'));

/** Serves files under `dir` at `prefix` (`/why` → why/index.html). */
function serveDir(prefix, dir) {
  return (req, res, next) => {
    const pathname = decodeURIComponent((req.url || '').split('?')[0]);
    if (pathname !== prefix && !pathname.startsWith(prefix + '/')) return next();
    let file = path.join(dir, pathname.slice(prefix.length));
    if (!file.startsWith(dir)) return next();
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) return next();
    res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  };
}

/** The Wine farm's API (`/api/outlook-render`), made on the first request; its slots stop with the dev server. */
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

/**
 * Dev server: /why (the standalone pitch page), /install (how to install), the email client fonts,
 * placeholder images of any size and real Classic Outlook renders. App
 * routes (/projects/…) fall back to index.html (Vite's SPA mode).
 */
function devServerRoutes() {
  return {
    name: 'mahmail:dev-routes',
    apply: (_config, env) => env.command === 'serve' && !process.env.VITEST,
    configureServer(server) {
      server.middlewares.use(serveDir('/why', path.resolve(ROOT, 'why')));
      // /install is its own Vite page (install/index.html, Svelte): `/install` → `/install/`.
      server.middlewares.use((req, res, next) => {
        if ((req.url || '').split('?')[0] !== '/install') return next();
        res.statusCode = 302;
        res.setHeader('Location', '/install/');
        res.end();
      });
      server.middlewares.use((req, res, next) => {
        if ((req.url || '').split('?')[0] !== '/theme-sync.js') return next();
        res.setHeader('Content-Type', MIME['.js']);
        fs.createReadStream(path.resolve(ROOT, 'tools', 'theme-sync.js')).pipe(res);
      });
      server.middlewares.use(serveDir('/email-client-fonts', EMAIL_CLIENT_FONTS));
      server.middlewares.use(serveDir('/vendor/font-awesome', FONT_AWESOME));
      server.middlewares.use(serveDir('/vendor/chii/front_end', CHII_FRONT_END));
      // Placeholder images, any size (`/placeholders/600x300-3b82f6.png`); the build ships a fixed set.
      server.middlewares.use(require('./tools/placeholders').placeholderMiddleware);
      server.middlewares.use(outlookRenderMiddleware());
    },
  };
}

/** After the build: the files dist-app/ serves beside the bundle. */
function buildExtras() {
  let out = OUT;
  return {
    name: 'mahmail:build-extras',
    apply: 'build',
    configResolved(config) {
      out = config.build.outDir;
    },
    closeBundle() {
      const OUT = out;
      fs.copyFileSync(path.resolve(ROOT, 'favicon.svg'), path.resolve(OUT, 'favicon.svg'));
      fs.copyFileSync(path.resolve(ROOT, 'tools', 'theme-sync.js'), path.resolve(OUT, 'theme-sync.js'));
      // Standalone presentation pages (e.g. /why).
      const why = path.resolve(ROOT, 'why');
      if (fs.existsSync(why)) fs.cpSync(why, path.resolve(OUT, 'why'), { recursive: true });
      // How to install the Windows copy (/install) is a page of the build itself (install/index.html).
      // Placeholder images for the editor's default assets (drawn here, no image host).
      require('./tools/placeholders').writePlaceholders(path.resolve(OUT, 'placeholders'));
      // Email client previews: the open stand-in fonts the client models draw with (SIL OFL 1.1).
      fs.cpSync(EMAIL_CLIENT_FONTS, path.resolve(OUT, 'email-client-fonts'), { recursive: true });
      // …and the models' own licence, which travels with the bundled package.
      fs.copyFileSync(path.resolve(path.dirname(require.resolve('@hyper-elements/email-client-models')), '../LICENSE'), path.resolve(OUT, 'email-client-models-LICENSE.txt'));
      // Font Awesome (GrapesJS's toolbar icons): the stylesheet, its fonts and licence notes.
      for (const dir of ['css', 'fonts']) fs.cpSync(path.join(FONT_AWESOME, dir), path.resolve(OUT, 'vendor', 'font-awesome', dir), { recursive: true, filter: (src) => !/\.(eot|svg|otf)$/i.test(src) });
      fs.copyFileSync(path.join(FONT_AWESOME, 'README.md'), path.resolve(OUT, 'vendor', 'font-awesome', 'README.md'));
      // The Studio Inspector's DevTools frontend (chii, MIT), without the parts it never loads.
      const chii = path.resolve(OUT, 'vendor', 'chii');
      fs.rmSync(chii, { recursive: true, force: true });
      fs.cpSync(CHII_FRONT_END, path.join(chii, 'front_end'), { recursive: true, filter: (src) => chiiUsed(path.relative(CHII_FRONT_END, src)) });
      fs.copyFileSync(path.join(CHII_FRONT_END, '..', '..', 'LICENSE'), path.join(chii, 'LICENSE'));
      // The Windows render worker (real Classic Outlook previews): one file, batch + PowerShell.
      // Windows line endings: cmd.exe needs them in .bat files.
      const worker = fs.readFileSync(path.resolve(ROOT, 'tools', 'windows-outlook-worker', 'mahmail-outlook-worker.bat'), 'utf8');
      fs.mkdirSync(path.resolve(OUT, 'outlook-worker'), { recursive: true });
      fs.writeFileSync(path.resolve(OUT, 'outlook-worker', 'mahmail-outlook-worker.bat'), worker.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'));
      // Web fonts (incl. the git-ignored commercial ones present on this machine).
      const fonts = path.resolve(ROOT, 'fonts');
      if (fs.existsSync(fonts)) fs.cpSync(fonts, path.resolve(OUT, 'fonts'), { recursive: true, filter: (src) => !/\.(md|txt)$/i.test(src) || /OFL/.test(src) });
    },
  };
}

export default defineConfig({
  root: ROOT,
  publicDir: false,
  appType: 'spa',
  define: { __GJS_VERSION__: JSON.stringify('0.21.2-fork') },
  resolve: {
    // Vitest mounts Svelte components in happy-dom: the browser build of svelte, not its SSR one.
    ...(process.env.VITEST ? { conditions: ['browser'] } : {}),
    alias: [
      // shadcn-svelte components (src/lib/components/ui) and their utils.
      { find: /^\$lib(?=\/|$)/, replacement: path.resolve(ROOT, 'src/lib') },
      { find: /^grapesjs$/, replacement: path.resolve(ROOT, 'libs/grapesjs-core/src/index.ts') },
      { find: /^grapesjs-styles\//, replacement: path.resolve(ROOT, 'libs/grapesjs-core/src/styles/scss') + '/' },
      // Same as upstream's build: Backbone probes for jQuery, core ships cash-dom.
      { find: /^jquery$/, replacement: path.resolve(ROOT, 'libs/grapesjs-core/src/utils/cash-dom.ts') },
      // isomorphic-git (workspace versioning) needs Node's Buffer in the browser.
      { find: /^buffer$/, replacement: require.resolve('buffer/') },
    ],
  },
  // Our .ts goes through typescriptEs5() instead.
  oxc: false,
  plugins: [
    typescriptEs5(),
    scssAsString(),
    // Svelte 5 + Tailwind v4, page by page beside the vanilla UI (src/ui/kit).
    svelte({ compilerOptions: { runes: true } }),
    tailwindcss(),
    devServerRoutes(),
    buildExtras(),
  ],
  worker: {
    format: 'es',
    plugins: () => [typescriptEs5()],
  },
  server: { port: 8080, open: true },
  // Vitest: the same pipeline as the app (aliases, ES5 TypeScript, SCSS), in happy-dom.
  test: {
    include: ['tests/specs/**/*.test.{ts,js}'],
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['tests/setup.js'],
  },
  build: {
    outDir: OUT,
    emptyOutDir: true,
    sourcemap: true,
    // Dart Sass (for .mah styles) alone is ~3 MB, loaded on demand.
    chunkSizeWarningLimit: 4096,
    rolldownOptions: {
      // The app, and the standalone /install page (no app code, works offline in the portable copy).
      input: { main: path.resolve(ROOT, 'index.html'), install: path.resolve(ROOT, 'install', 'index.html') },
      output: {
        // Hex hashes after a dot: mahmail-serve caches `name.<hex>.ext` files as immutable.
        hashCharacters: 'hex',
        entryFileNames: (chunk) => (chunk.name === 'install' ? 'assets/install.[hash].js' : 'assets/app.[hash].js'),
        chunkFileNames: 'assets/[name].[hash].js',
        assetFileNames: 'assets/[name].[hash][extname]',
      },
      // Most of the build is typescriptEs5() by design; no timing report each build.
      checks: { pluginTimings: false },
      onLog(level, log, handler) {
        // Modules both imported and lazy-loaded stay in the main chunk, as they did with webpack.
        if (log.code === 'INEFFECTIVE_DYNAMIC_IMPORT') return;
        handler(level, log);
      },
    },
  },
});
