'use strict';

/**
 * `mah outlook-render`: real Classic Outlook renders of many emails at once,
 * from the mahMail render worker (tools/windows-outlook-worker), which
 * listens on the Windows PC's loopback address. Run this where that address
 * is reachable: on the PC itself, or through a tunnel
 * (`ssh -L 24818:127.0.0.1:24818 <pc>`).
 *
 * `--wine` renders on the mahMail server instead: Outlook under Wine, up to
 * four at once (tools/outlook-render-api.js; `--server` for another address).
 *
 *   npm run mah -- outlook-render <project|dir|file.mah|file.html>... [--out ./outlook-previews]
 *       [--worker http://127.0.0.1:24818 | --wine | --server http://127.0.0.1:24817]
 *       [--mode word|outlook] [--width 820] [--dpi 96]
 *       [--format png|pdf] [--data sample.json] [--concurrency 6] [--fresh]
 *
 * `.mah` emails are compiled; Velocity is rendered with `--data` (or no values,
 * so `#if` takes its else branch). Project images (`assets/…`, `cid:name`)
 * travel as inline parts; a `cid:` with no file gets a placeholder of its size.
 */

const fs = require('fs');
const path = require('path');
const { placeholderPng } = require('./placeholders.js');

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' };

const HELP = `Usage:
  mah outlook-render <project|dir|file.mah|file.html>... [--out <dir>]
      [--worker http://127.0.0.1:24818 | --wine | --server http://127.0.0.1:24817]
      [--mode word|outlook] [--width 820] [--dpi 96] [--format png|pdf]
      [--data <sample.json>] [--concurrency 6] [--fresh]

  --wine     render on the mahMail server: Outlook under Wine (default mode outlook)
  --server   the same, on a mahMail server at this address`;

function parseArgs(argv) {
  const targets = [];
  const o = { worker: process.env.MAHMAIL_WORKER || 'http://127.0.0.1:24818', server: '', mode: '', width: 820, dpi: 96, format: 'png', out: 'outlook-previews', concurrency: 0, fresh: false, data: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => argv[++i] || '';
    if (a === '--worker') o.worker = val();
    else if (a === '--wine') o.server = o.server || process.env.MAHMAIL_SERVER || 'http://127.0.0.1:24817';
    else if (a === '--server') o.server = val();
    else if (a === '--mode') o.mode = val();
    else if (a === '--width') o.width = Number(val());
    else if (a === '--dpi') o.dpi = Number(val());
    else if (a === '--format') o.format = val();
    else if (a === '--out' || a === '-o') o.out = val();
    else if (a === '--concurrency' || a === '-j') o.concurrency = Number(val());
    else if (a === '--data') o.data = val();
    else if (a === '--fresh') o.fresh = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else targets.push(a);
  }
  // Word is the worker's quick engine; the server's farm keeps Outlook itself warm.
  if (!o.mode) o.mode = o.server ? 'outlook' : 'word';
  return { targets, o };
}

/** Emails to render: `{ file, root, rel }` (root = the project folder, for `assets/`). */
function collectEmails(targets) {
  const out = [];
  const isEmail = (f) => /\.(mah|html?)$/i.test(f);
  for (const t of targets) {
    const abs = path.resolve(t);
    if (!fs.existsSync(abs)) throw new Error(`Not found: ${t}`);
    if (fs.statSync(abs).isFile()) {
      const dir = path.dirname(abs);
      const root = ['emails', 'components'].includes(path.basename(dir)) ? path.dirname(dir) : dir;
      out.push({ file: abs, root, rel: path.relative(root, abs).split(path.sep).join('/') });
      continue;
    }
    const emailsDir = path.join(abs, 'emails');
    const dir = fs.existsSync(emailsDir) && fs.statSync(emailsDir).isDirectory() ? emailsDir : abs;
    for (const f of fs.readdirSync(dir).filter(isEmail).sort()) {
      const file = path.join(dir, f);
      out.push({ file, root: abs, rel: path.relative(abs, file).split(path.sep).join('/') });
    }
  }
  return out;
}

const ASSET_RE = /(\s(?:src|background)=["'])(\.?\/?assets\/[^"']+)(["'])/g;
const ASSET_URL_RE = /url\((['"]?)(\.?\/?assets\/[^'")]+)\1\)/g;
const CID_RE = /(\s(?:src|background)=["'])cid:([^"']+)(["'])|url\((['"]?)cid:([^'")]+)\4\)/gi;

/** Project images as inline parts; a `cid:` with no file gets a placeholder of the image's size. */
function inlineImages(html, root) {
  const parts = new Map(); // cid (lowercase) → part
  const fileFor = (rel) => {
    const abs = path.resolve(root, rel.replace(/^\.?\//, ''));
    return abs.startsWith(path.resolve(root) + path.sep) && fs.existsSync(abs) && fs.statSync(abs).isFile() ? abs : '';
  };
  const addFile = (abs, cid) => {
    if (!parts.has(cid.toLowerCase())) {
      const ext = path.extname(abs).slice(1).toLowerCase();
      parts.set(cid.toLowerCase(), { cid, filename: path.basename(abs), contentType: MIME[ext] || 'application/octet-stream', data: fs.readFileSync(abs).toString('base64') });
    }
    return cid;
  };
  const cidForPath = (rel) => {
    const abs = fileFor(rel);
    if (!abs) return '';
    const base = path.basename(abs).replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-') || 'image';
    let cid = base;
    for (let n = 2; parts.has(cid.toLowerCase()) && parts.get(cid.toLowerCase()).filename !== path.basename(abs); n++) cid = `${base}-${n}`;
    return addFile(abs, cid);
  };
  // `cid:logo` → assets/logo.<ext>
  const assetsDir = path.join(root, 'assets');
  const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
  const placeholder = (cid, w, h) => {
    parts.set(cid.toLowerCase(), { cid, filename: `${cid}.png`, contentType: 'image/png', data: placeholderPng(w, h).toString('base64') });
  };
  const cidFile = (cid) => {
    const name = cid.replace(/@.*$/, '').toLowerCase();
    const hit = assetFiles.find((f) => f.toLowerCase() === name || f.toLowerCase().replace(/\.[^.]+$/, '') === name);
    return hit ? path.join(assetsDir, hit) : '';
  };

  html = html
    .replace(ASSET_RE, (m, a, rel, z) => {
      const cid = cidForPath(rel);
      return cid ? `${a}cid:${cid}${z}` : m;
    })
    .replace(ASSET_URL_RE, (m, q, rel) => {
      const cid = cidForPath(rel);
      return cid ? `url(${q}cid:${cid}${q})` : m;
    });
  html = html.replace(/<img\b[^>]*>/gi, (tag) =>
    tag.replace(/(\ssrc=)(["'])cid:([^"']+)\2/i, (m, a, q, cid) => {
      if (parts.has(cid.toLowerCase())) return m;
      const file = cidFile(cid);
      if (file) return addFile(file, cid), m;
      const num = (n) => Number((new RegExp(`\\s${n}=["']?(\\d{1,4})`, 'i').exec(tag) || [])[1]) || 0;
      const w = Math.min(2000, num('width') || 600);
      placeholder(cid, w, Math.min(2000, num('height') || Math.round(w / 2)));
      return m;
    }),
  );
  html = html.replace(CID_RE, (m, a, cid, z, q, cid2) => {
    const name = a ? cid : cid2;
    if (parts.has(name.toLowerCase())) return m;
    const file = cidFile(name);
    if (file) return addFile(file, name), m;
    placeholder(name, 600, 300);
    return m;
  });
  return { html, inline: [...parts.values()] };
}

function renderVelocity(html, data) {
  if (!/[#$]/.test(html)) return html;
  try {
    return require('velocityjs').render(html, data || {});
  } catch {
    return html;
  }
}

async function runOutlookRender(argv, { compile, io = { out: (s) => process.stdout.write(`${s}\n`), err: (s) => process.stderr.write(`${s}\n`) }, fetchImpl = globalThis.fetch } = {}) {
  const { targets, o } = parseArgs(argv);
  if (o.help || !targets.length) {
    (o.help ? io.out : io.err)(HELP);
    return o.help ? 0 : 1;
  }
  if (!['word', 'outlook'].includes(o.mode)) return io.err('--mode is word or outlook'), 1;
  let data = {};
  if (o.data) {
    try {
      data = JSON.parse(fs.readFileSync(o.data, 'utf8'));
    } catch (err) {
      return io.err(`--data: ${err.message}`), 1;
    }
  }
  let emails;
  try {
    emails = collectEmails(targets);
  } catch (err) {
    return io.err(err.message), 1;
  }
  if (!emails.length) return io.err('No .mah or .html emails found.'), 1;

  const wine = Boolean(o.server);
  const base = (wine ? o.server : o.worker).replace(/\/+$/, '');
  const renderUrl = wine ? `${base}/api/outlook-render` : `${base}/render`;
  let concurrency = o.concurrency || 6;
  try {
    if (wine) {
      const st = await (await fetchImpl(`${base}/api/outlook-render/status`)).json();
      if (st.app !== 'mahmail-wine') return io.err(`${base} is not a mahMail server with Outlook renders.`), 1;
      if (!st.online) return io.err(`Outlook under Wine can't render on ${base}: ${st.reason || 'not set up'}.`), 1;
      if (!st.engines || !st.engines[o.mode]) return io.err(`The server's Office has no ${o.mode === 'word' ? 'Word' : 'Outlook'}. Try --mode ${o.mode === 'word' ? 'outlook' : 'word'}.`), 1;
      // As many in flight as the farm has slots (it queues the rest anyway).
      concurrency = o.concurrency || Number(st.maxSlots) || 4;
      if (o.format === 'pdf') io.err('--format pdf is not available on the server: writing PNGs.');
    } else {
      const st = await (await fetchImpl(`${base}/status`)).json();
      if (st.app !== 'mahmail-worker') return io.err(`${base} is not the mahMail worker.`), 1;
      if (!st.engines || !st.engines[o.mode]) return io.err(`The worker at ${base} has no ${o.mode} engine (Outlook not installed?). Try --mode word.`), 1;
    }
  } catch (err) {
    return wine
      ? (io.err(`No mahMail server at ${base} (${err.cause?.code || err.message}).`), 1)
      : (io.err(`The mahMail worker isn't running at ${base} (${err.cause?.code || err.message}). Run mahmail-outlook-worker.bat on the Windows PC.`), 1);
  }

  const outDir = path.resolve(o.out);
  fs.mkdirSync(outDir, { recursive: true });
  const t0 = Date.now();
  let done = 0;
  let failed = 0;
  let next = 0;
  const pad = String(emails.length).length;

  const one = async (email) => {
    const started = Date.now();
    let html;
    if (/\.mah$/i.test(email.file)) {
      const res = compile(email.root, email.rel);
      if (res.errors.length) throw new Error(res.errors[0]);
      html = res.html;
    } else {
      html = fs.readFileSync(email.file, 'utf8');
    }
    const payload = inlineImages(renderVelocity(html, data), email.root);
    const r = await fetchImpl(renderUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, mode: o.mode, width: o.width, dpi: o.dpi, format: o.format, fresh: o.fresh }),
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      throw new Error(d.error || `HTTP ${r.status}`);
    }
    const buf = Buffer.from(await r.arrayBuffer());
    const ext = r.headers.get('content-type') === 'application/pdf' ? 'pdf' : 'png';
    const dest = path.join(outDir, `${path.basename(email.file).replace(/\.[^.]+$/, '')}.${ext}`);
    fs.writeFileSync(dest, buf);
    const cached = r.headers.get('x-outlook-cache') === 'hit';
    const missing = Number(r.headers.get('x-outlook-missing')) || 0;
    if (!buf.length) throw new Error('empty answer');
    return { dest, ms: Date.now() - started, cached, missing, fallback: r.headers.get('x-outlook-fallback') || '', slot: Number(r.headers.get('x-outlook-slot')) || 0 };
  };

  const worker = async () => {
    while (next < emails.length) {
      const email = emails[next++];
      try {
        const r = await one(email);
        done++;
        const notes = [r.cached ? 'cached' : '', r.slot ? `slot ${r.slot}` : '', r.missing ? `${r.missing} image(s) not fetched` : '', r.fallback ? 'printed' : ''].filter(Boolean).join(', ');
        io.out(`[${String(done + failed).padStart(pad)}/${emails.length}] ${email.rel} → ${path.relative(process.cwd(), r.dest)}  ${(r.ms / 1000).toFixed(1)} s${notes ? `  (${notes})` : ''}`);
      } catch (err) {
        failed++;
        io.err(`[${String(done + failed).padStart(pad)}/${emails.length}] ${email.rel} failed: ${err.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(16, concurrency, emails.length)) }, worker));
  io.out(`${done} rendered${failed ? `, ${failed} failed` : ''} in ${((Date.now() - t0) / 1000).toFixed(1)} s (${o.mode}${wine ? ', Wine' : ''}) → ${path.relative(process.cwd(), outDir) || '.'}`);
  return failed ? 1 : 0;
}

module.exports = { runOutlookRender, collectEmails, inlineImages, parseArgs, HELP };
