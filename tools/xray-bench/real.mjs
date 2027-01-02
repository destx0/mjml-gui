#!/usr/bin/env node
/**
 * The X-ray of your own email against two other ways of looking at it: every
 * word the browser shows has to be in it, and the colours it names have to be
 * those of a screenshot's pixels.
 *
 *   node tools/xray-bench/real.mjs <email> [--data file] [--case 2] [--clients gmail,apple-mail] [--root <built app>]
 */
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { openHidden } = require('../xray-browser.js');
const { readEmail } = require('../xray-api.js');
const arg = (name, or) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : or);
const file = path.resolve(process.argv[2]);
const root = path.resolve(arg('root', path.join(here, '../../dist-app')));
const data = arg('data') && path.resolve(arg('data'));
const input = readEmail({ path: file, data, case: arg('case') });
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (err, body) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' });
    res.end(body);
  });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const browser = await openHidden(`http://localhost:${server.address().port}/xray/`);

/** In the page: the client's frame, alone and in sight. Gives its height and the words a person sees in it. */
const look = (width) => `(() => {
  const hosts = [...document.querySelectorAll('.xray-host')];
  // As written it is drawn twice, for a desktop and for a phone.
  const host = hosts.filter((h) => h.querySelector('iframe').clientWidth === ${width}).at(-1);
  hosts.forEach((h) => (h.style.cssText = h === host ? 'visibility:visible;left:0;top:0;position:absolute' : 'display:none'));
  const frame = host.querySelector('iframe');
  const doc = frame.contentDocument;
  const walk = doc.createTreeWalker(doc.body, 4);
  const words = [];
  while (walk.nextNode()) {
    const n = walk.currentNode;
    const e = n.parentElement;
    if (!/[\\p{L}\\p{N}]/u.test(n.nodeValue) || !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const range = doc.createRange();
    range.selectNodeContents(n);
    const box = [...range.getClientRects()].find((q) => q.width > 1 && q.height > 2);
    if (!box) continue;
    // Whatever the page says is at that place: cut off or covered words are not.
    frame.style.pointerEvents = 'auto';
    const hit = doc.elementsFromPoint(box.left + Math.min(3, box.width / 2), box.top + box.height / 2);
    if (hit.length && !hit.includes(e)) continue;
    words.push(n.nodeValue.replace(/\\s+/g, ' ').trim());
  }
  return { words, height: doc.documentElement.scrollHeight, width: frame.clientWidth };
})()`;

let wrong = 0;
try {
  const page = await browser.page();
  for (const client of arg('clients', 'width:820,gmail,apple-mail,yahoo,width:375,gmail-app.iphone,apple-mail.iphone').split(',')) {
    const a = await page.run(`xray(${JSON.stringify({ tool: 'find', id: `r-${client}`, input, args: { clients: [client] } })})`);
    if (a.error) throw new Error(a.error);
    const { scale, width } = (await page.run(`xray(${JSON.stringify({ tool: 'map', id: `r-${client}`, args: { clients: [client] } })})`)).data[0];
    const { items } = a.data[0];
    const seen = await page.run(look(width));
    const letters = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    const all = letters(items.map((i) => i.name).join(' '));
    const missing = seen.words.filter((w) => !all.includes(letters(w)));
    const shown = letters(seen.words.join(' '));
    const extra = items.filter((i) => (i.kind === 'text' || i.kind === 'button') && !shown.includes(letters(i.name)) && !shown.includes(letters(i.name).slice(0, 12)));
    const lines = input.source.split('\n');
    // Pixels: just inside the top edge of each coloured thing, where nothing stands yet.
    let dots = 0;
    const off = [];
    const PART = 4000;
    for (let y = 0; y < seen.height; y += PART) {
      const png = await page.shot(seen.width, Math.min(PART, seen.height - y), y);
      const at = items
        .filter((i) => (i.kind === 'box' || i.kind === 'button') && /^#[0-9A-F]{6}$/.test(i.background) && i.width > 24 && i.height > 10 && !(i.kind === 'button' && parseFloat(i.padding) < 3) && !/url\(|\bbackground=/i.test(lines[i.line - 1] ?? ''))
        .flatMap((i) => {
          const top = i.top + (i['border-width'] || 0) + 2;
          const on = (x, o) => o !== i && !(o.left <= i.left && o.top <= i.top && o.left + o.width >= i.left + i.width && o.top + o.height >= i.top + i.height) && o.left - 1 <= x && o.left + o.width + 1 >= x && o.top - 1 <= top && o.top + o.height + 1 >= top;
          const x = [0.5, 0.3, 0.7, 0.15, 0.85].map((k) => i.left + i.width * k).find((q) => !items.some((o) => on(q, o)));
          return x === undefined ? [] : [{ n: i.n, name: i.name, line: i.line, want: i.background, x: Math.round(x * scale), y: Math.round(top * scale) - y }];
        })
        .filter((q) => q.y >= 0 && q.y < PART && q.x < seen.width);
      const got = await page.run(`(async () => { const c = new OffscreenCanvas(1, 1).getContext('2d'); const b = await createImageBitmap(await (await fetch('data:image/png;base64,${png.toString('base64')}')).blob()); return ${JSON.stringify(at.map((q) => [q.x, q.y]))}.map(([x, y]) => { c.drawImage(b, x, y, 1, 1, 0, 0, 1, 1); return '#' + [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase(); }); })()`);
      at.forEach((q, i) => {
        dots++;
        const far = [1, 3, 5].some((k) => Math.abs(parseInt(got[i]?.slice(k, k + 2), 16) - parseInt(q.want.slice(k, k + 2), 16)) > 3);
        if (far) off.push({ ...q, got: got[i] });
      });
    }
    await page.run(`document.querySelectorAll('.xray-host').forEach((h) => h.removeAttribute('style'))`);
    wrong += missing.length + extra.length + off.length;
    console.log(`${client}: ${items.length} things · ${seen.words.length} pieces of text, ${missing.length} missing, ${extra.length} nobody sees · ${dots} colours, ${off.length} not as on the screenshot`);
    missing.slice(0, 5).forEach((w) => console.log(`  missing: "${w.slice(0, 80)}"`));
    extra.slice(0, 5).forEach((i) => console.log(`  not seen: #${i.n} "${i.name.slice(0, 80)}" line ${i.line}`));
    off.slice(0, 5).forEach((q) => console.log(`  colour: #${q.n} ${q.name} line ${q.line}: ${q.want}, on the picture ${q.got}`));
  }
} finally {
  await browser.close();
  server.close();
}
process.exitCode = wrong ? 1 : 0;
