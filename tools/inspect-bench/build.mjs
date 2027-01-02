/** The page of a benchmark (this one's, or the one in `root`), built from a copy of mahMail, and a small server for it. */
import { svelte } from '@sveltejs/vite-plugin-svelte';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

export async function buildPage(app, out, root = here) {
  await build({
    configFile: false,
    root,
    logLevel: 'error',
    define: { __GJS_VERSION__: '"bench"', __APP_VERSION__: '"bench"' },
    resolve: {
      alias: [
        { find: /^@app\//, replacement: `${app}/` },
        { find: /^\$lib(?=\/|$)/, replacement: path.join(app, 'src/lib') },
        { find: /^grapesjs$/, replacement: path.join(app, 'libs/grapesjs-core/src/index.ts') },
        { find: /^buffer$/, replacement: require.resolve('buffer/') },
      ],
    },
    plugins: [svelte({ configFile: false, compilerOptions: { runes: true } })],
    worker: { format: 'es' },
    build: { outDir: out, emptyOutDir: true, minify: false, chunkSizeWarningLimit: 9999, rolldownOptions: { input: path.join(root, 'page.ts'), output: { entryFileNames: 'page.js' } } },
  });
}

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' };
/** What is built, the preview fonts, and the page itself at `/`. */
export async function servePage(out) {
  const fonts = path.join(path.dirname(require.resolve('@hyper-elements/email-clients/package.json')), 'fonts');
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/') return res.setHeader('Content-Type', 'text/html').end('<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module" src="/page.js"></script>');
    const file = url.startsWith('/email-client-fonts/') ? path.join(fonts, path.basename(url)) : path.join(out, path.normalize(url));
    fs.readFile(file, (err, data) => (err ? res.writeHead(404).end() : res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream').end(data)));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://localhost:${server.address().port}/`, stop: () => server.close() };
}
