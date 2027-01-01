/**
 * Vite: `npm start` (dev server on :8080), `npm run build:app` (the
 * standalone production app in `dist-app/`, served by mahmail.service) and
 * `npm test` (Vitest).
 *
 * Bundles the local GrapesJS fork (libs/grapesjs-core), its compiled SCSS and
 * both plugins from dev/main.ts — never a CDN copy of GrapesJS JS or CSS.
 */
import { buildGitEngine } from './tools/build-git-engine.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { keepReplacedAssets, writeBrotli, writeServiceWorker } from './tools/vite-offline.mjs';
import { spacingCss } from './tools/vite-spacing.mjs';
import { copyDevtools, slimDeps } from './tools/vite-slim.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
/** `MAHMAIL_OUT`: a build to look at, beside the one that is served. */
const OUT = path.resolve(ROOT, process.env.MAHMAIL_OUT || 'dist-app');
const require = createRequire(import.meta.url);
const sass = require('sass');

/** The open stand-in fonts the email client previews draw with (served at /email-client-fonts/). */
const EMAIL_CLIENT_FONTS = path.dirname(require.resolve('@hyper-elements/email-clients/package.json')) + '/fonts';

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
function outlookRenders() {
  let api = null;
  const get = () => {
    if (!api) {
      api = require('./tools/outlook-render-api').createOutlookRenderApi();
      const stop = () => api.shutdown().finally(() => process.exit(0));
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    }
    return api;
  };
  return { get, middleware: (req, res, next) => ((req.url || '').startsWith('/api/outlook-render') ? get().middleware(req, res, next) : next()) };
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
      // So is /review (review/index.html), also for every /review/<id>.
      server.middlewares.use((req, _res, next) => {
        if (/^\/review(\/\w*)?\/?(\?|$)/.test(req.url || '')) req.url = '/review/index.html';
        next();
      });
      server.middlewares.use((req, res, next) => {
        if ((req.url || '').split('?')[0] !== '/theme-sync.js') return next();
        res.setHeader('Content-Type', MIME['.js']);
        fs.createReadStream(path.resolve(ROOT, 'tools', 'theme-sync.js')).pipe(res);
      });
      server.middlewares.use(serveDir('/email-client-fonts', EMAIL_CLIENT_FONTS));
      server.middlewares.use(serveDir('/vendor/chii/front_end', CHII_FRONT_END));
      // Placeholder images, any size (`/placeholders/600x300-3b82f6.png`); the build ships a fixed set.
      server.middlewares.use(require('./tools/placeholders').placeholderMiddleware);
      const wine = outlookRenders();
      server.middlewares.use(wine.middleware);
      const artwork = require('./tools/artwork-api').createArtworkApi();
      server.middlewares.use((req, res, next) => artwork(req, res) || next());
      // The same daemon as tools/serve.js, with the same data.
      void buildGitEngine().catch((err) => server.config.logger.error(`[git engine] ${err.message}`));
      const worker = require('./tools/outlook-worker-host').createOutlookWorkerHost({ script: path.resolve(ROOT, 'tools/windows-outlook-worker/mahmail-outlook-worker.bat'), dir: ROOT });
      server.middlewares.use((req, res, next) => worker.handle(req, res) || next());
      const daemon = require('./tools/daemon/index.js').createDaemon({ dataDir: path.resolve(process.env.MAHMAIL_DATA || path.join(ROOT, 'data')), version: require('./package.json').version, worker, wine: wine.get });
      server.middlewares.use((req, res, next) => daemon(req, res) || next());
      server.httpServer?.once('close', () => void Promise.all([daemon.shutdown(), worker.shutdown()]));
      const agents = require('./tools/xray-api').createXrayApi();
      server.middlewares.use((req, res, next) => agents(req, res) || next());
      server.httpServer?.once('close', () => void agents.shutdown());
      const checkUrls = require('./tools/url-check-api').createUrlCheckApi();
      server.middlewares.use((req, res, next) => checkUrls(req, res) || next());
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
    async buildStart() {
      keepReplacedAssets(out);
      await buildGitEngine();
    },
    async closeBundle() {
      const OUT = out;
      for (const icon of ['favicon.svg', 'favicon-local.svg']) fs.copyFileSync(path.resolve(ROOT, icon), path.resolve(OUT, icon));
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
      // The Studio Inspector's DevTools frontend (chii, MIT): the Elements panel and what it needs.
      const chii = path.resolve(OUT, 'vendor', 'chii');
      fs.rmSync(chii, { recursive: true, force: true });
      copyDevtools(CHII_FRONT_END, path.join(chii, 'front_end'));
      fs.copyFileSync(path.join(CHII_FRONT_END, '..', '..', 'LICENSE'), path.join(chii, 'LICENSE'));
      // The Windows render worker (real Classic Outlook previews): one file, batch + PowerShell.
      // Windows line endings: cmd.exe needs them in .bat files.
      const worker = fs.readFileSync(path.resolve(ROOT, 'tools', 'windows-outlook-worker', 'mahmail-outlook-worker.bat'), 'utf8');
      fs.mkdirSync(path.resolve(OUT, 'outlook-worker'), { recursive: true });
      fs.writeFileSync(path.resolve(OUT, 'outlook-worker', 'mahmail-outlook-worker.bat'), worker.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'));
      // Web fonts (incl. the git-ignored commercial ones present on this machine).
      const fonts = path.resolve(ROOT, 'fonts');
      if (fs.existsSync(fonts)) fs.cpSync(fonts, path.resolve(OUT, 'fonts'), { recursive: true, filter: (src) => !/\.(md|txt)$/i.test(src) || /OFL/.test(src) });
      // Last, over everything above: the compressed copies, then the offline copy's file list.
      await writeBrotli(OUT);
      writeServiceWorker(OUT, path.resolve(ROOT, 'tools', 'sw.js'));
    },
  };
}

/**
 * What /install (or /review) needs of the app's own code (theme, icons, menus, controls), as one small file both load.
 * Left to the bundler it lands in the app's largest chunk, and that page loads most of the app.
 */
function sharedWith(page, name) {
  const entry = path.resolve(ROOT, page);
  const dir = entry + path.sep;
  let ids;
  return (id, graph) => {
    if (!ids) {
      ids = new Set();
      const todo = [path.join(entry, 'main.ts')];
      for (let next = todo.pop(); next; next = todo.pop()) {
        if (ids.has(next)) continue;
        ids.add(next);
        todo.push(...(graph.getModuleInfo(next)?.importedIds ?? []));
      }
    }
    return ids.has(id) && !id.startsWith(dir) ? name : null;
  };
}

/** Hex hashes after a dot: tools/serve.js and the service worker keep `name.<hex>.ext` files for good. */
const HASHED_NAMES = {
  hashCharacters: 'hex',
  entryFileNames: 'assets/[name].[hash].js',
  chunkFileNames: 'assets/[name].[hash].js',
  assetFileNames: 'assets/[name].[hash][extname]',
};

export default defineConfig({
  root: ROOT,
  publicDir: false,
  appType: 'spa',
  define: { __GJS_VERSION__: JSON.stringify('0.23.9-fork'), __APP_VERSION__: JSON.stringify(require('./package.json').version) },
  resolve: {
    // Vitest mounts Svelte components in happy-dom: the browser build of svelte, not its SSR one.
    ...(process.env.VITEST ? { conditions: ['browser'] } : {}),
    alias: [
      // shadcn-svelte components (src/lib/components/ui) and their utils.
      { find: /^\$lib(?=\/|$)/, replacement: path.resolve(ROOT, 'src/lib') },
      { find: /^grapesjs$/, replacement: path.resolve(ROOT, 'libs/grapesjs-core/src/index.ts') },
      { find: /^grapesjs-styles\//, replacement: path.resolve(ROOT, 'libs/grapesjs-core/src/styles/scss') + '/' },
      // isomorphic-git (workspace versioning) needs Node's Buffer in the browser.
      { find: /^buffer$/, replacement: require.resolve('buffer/') },
    ],
  },
  plugins: [
    slimDeps(),
    scssAsString(),
    // Svelte 5 + Tailwind v4, page by page beside the vanilla UI (src/ui/kit).
    svelte({ compilerOptions: { runes: true } }),
    tailwindcss(),
    devServerRoutes(),
    buildExtras(),
  ],
  css: { postcss: { plugins: [spacingCss()] } },
  worker: {
    format: 'es',
    // `w-`: what only the workers load, told from the page's own copy of it (tools/vite-offline.mjs).
    rolldownOptions: { output: { ...HASHED_NAMES, chunkFileNames: 'assets/w-[name].[hash].js' } },
  },
  server: { port: 8080, open: true },
  // Vitest: the same pipeline as the app (aliases, TypeScript, SCSS), in happy-dom.
  test: {
    include: ['tests/specs/**/*.test.{ts,js}'],
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['tests/setup.js'],
    globalSetup: ['tests/globalSetup.js'],
  },
  build: {
    outDir: OUT,
    emptyOutDir: true,
    sourcemap: true,
    // Monaco and GrapesJS are big, and load on demand.
    chunkSizeWarningLimit: 4096,
    rolldownOptions: {
      // The app, the standalone /install and /review pages (no app code, work offline in the portable copy), and the
      // page tools/xray-api.js draws emails in for agents.
      input: { main: path.resolve(ROOT, 'index.html'), install: path.resolve(ROOT, 'install', 'index.html'), review: path.resolve(ROOT, 'review', 'index.html'), xray: path.resolve(ROOT, 'xray', 'index.html') },
      output: {
        ...HASHED_NAMES,
        codeSplitting: { includeDependenciesRecursively: false, groups: [{ debugName: 'base', name: sharedWith('install', 'base'), priority: 2 }, { debugName: 'controls', name: sharedWith('review', 'controls'), priority: 1 }] },
        entryFileNames: (chunk) => (['install', 'review', 'xray'].includes(chunk.name) ? `assets/${chunk.name}.[hash].js` : 'assets/app.[hash].js'),
      },
      onLog(level, log, handler) {
        // Modules both imported and lazy-loaded stay in the main chunk, as they did with webpack.
        if (log.code === 'INEFFECTIVE_DYNAMIC_IMPORT') return;
        handler(level, log);
      },
    },
  },
});
