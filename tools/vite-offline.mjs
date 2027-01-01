/**
 * After the build (vite.config.mjs, buildExtras): the service worker
 * (tools/sw.js, with this build's files filled in) and a Brotli copy beside
 * every text file, which tools/serve.js sends instead of compressing.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const brotli = promisify(zlib.brotliCompress);

/** Text files, as COMPRESSIBLE in tools/serve.js; source maps are only opened by DevTools. */
const TEXT = /\.(html|m?js|css|json|svg|txt)$/i;

/** Kept from the start, beside everything in assets/: what every page draws with. */
const SHELL = /^(index\.html|favicon(-local)?\.svg|placeholders\/.+|fonts\/[^/]+\.woff2)$/;

/** Every file served from `dir`, as sorted relative URLs. */
function served(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !/\.(map|br)$/.test(entry.name))
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

const KEEP_DAYS = 7;

/**
 * Before the build empties `out`: its hashed files go to `<out>-old/`, where
 * tools/serve.js finds them for tabs still open on that build. Dropped a week
 * after they were replaced.
 */
export function keepReplacedAssets(out, now = Date.now()) {
  const from = path.join(out, 'assets');
  const to = path.join(`${out}-old`, 'assets');
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    if (name.endsWith('.map')) continue;
    fs.copyFileSync(path.join(from, name), path.join(to, name));
    fs.utimesSync(path.join(to, name), now / 1000, now / 1000); // when it was replaced
  }
  for (const name of fs.readdirSync(to)) {
    if (fs.statSync(path.join(to, name)).mtimeMs < now - KEEP_DAYS * 864e5) fs.rmSync(path.join(to, name));
  }
}

/** Not kept for offline use ahead of time: other pages' files, and what the page only loads when a worker can't start (`w-` is the worker's own). */
const RARE = /^assets\/(install|xray|sass\.default|gitLib|gitRepo)\./;

/** Writes `out/sw.js`. Its version changes when any served file does. */
export function writeServiceWorker(out, template) {
  const files = served(out).filter((file) => file !== 'sw.js');
  const hash = crypto.createHash('sha256').update(fs.readFileSync(template));
  for (const file of files) hash.update(`\0${file}\0`).update(fs.readFileSync(path.join(out, file)));
  const precache = files.filter((file) => (file.startsWith('assets/') && !RARE.test(file)) || SHELL.test(file)).map((file) => `/${file}`);
  const source = fs
    .readFileSync(template, 'utf8')
    .replace("'__VERSION__'", () => JSON.stringify(hash.digest('hex').slice(0, 16)))
    .replace("'__PRECACHE__'", () => JSON.stringify(precache));
  fs.writeFileSync(path.join(out, 'sw.js'), source);
}

/** Writes `<file>.br` beside every text file it makes smaller. */
export async function writeBrotli(out) {
  const files = served(out).filter((file) => TEXT.test(file));
  const next = async () => {
    for (let file = files.shift(); file; file = files.shift()) {
      const data = await fs.promises.readFile(path.join(out, file));
      if (data.length <= 1024) continue;
      const packed = await brotli(data, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length,
        },
      });
      if (packed.length >= data.length) continue;
      // In one step: the hosted app serves this folder while it is written.
      const dest = path.join(out, `${file}.br`);
      await fs.promises.writeFile(`${dest}.tmp`, packed);
      await fs.promises.rename(`${dest}.tmp`, dest);
    }
  };
  await Promise.all(Array.from({ length: 4 }, next));
}
