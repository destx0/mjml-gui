/**
 * mahMail's service worker: later visits open from this browser's own copy,
 * offline too. The build (tools/vite-offline.mjs) writes it to dist-app/sw.js
 * with VERSION (a hash of every file served) and PRECACHE filled in;
 * src/workspace/serviceWorker.ts registers it (production builds only).
 *
 * - One cache per build. Installing fills it with PRECACHE, taking the hashed
 *   files the last build's cache already has, so an update only downloads
 *   what changed. The build before this one stays, for tabs still open on it.
 * - Pages: the server first, so an update shows on the next load; the cached
 *   page when the server is down, fails or takes over PAGE_WAIT_MS.
 * - Files: the cache first. The ones not in PRECACHE (the Inspector, brand
 *   fonts) are kept when first used.
 * - Never touched: /api/, the installers and downloads, /why, other origins,
 *   anything but GET.
 */
/* global self, caches, fetch, Response, URL, setTimeout, clearTimeout */
'use strict';

const VERSION = '__VERSION__';
const PRECACHE = '__PRECACHE__';

const PREFIX = 'mahmail-app-';
const CACHE = PREFIX + VERSION;
const PAGE_WAIT_MS = 800;
const INDEX = '/index.html';
/** Build files with a content hash in the name: the same name is always the same file. */
const HASHED = /^\/assets\/.+\.[0-9a-f]{8,}\.[a-z0-9]+$/;
/** Files that change with the build (or never), so this build's cache can keep them. */
const KEPT = /^\/(vendor|fonts|email-client-fonts|placeholders)\/|^\/(favicon(-local)?\.svg|theme-sync\.js)$/;
const NOT_THE_APP = /^\/(api|install|install\.ps1|install\.js|get|mahmail\.tgz|skills|skills\.md|why|outlook-worker|vendor|assets)(\/|$)/;
/** The same addresses tools/serve.js answers with the app's page. */
const APP_PAGE = /^\/(projects|library|can-i-email)(\/|$)|\/[^./]*$/;
const MATCH = { ignoreVary: true };

/**
 * A file from the server. Without a hash in its name, a proxy (Cloudflare)
 * may still hold the last build's copy: this build's version in the address
 * asks past it. The answer is remade so the page sees the address it asked for.
 */
async function fromServer(url) {
  const { pathname } = new URL(url, self.location.origin);
  if (HASHED.test(pathname)) return fetch(url);
  const res = await fetch(`${pathname}?v=${VERSION}`);
  return res.status === 200 ? new Response(res.body, { status: 200, headers: res.headers }) : res;
}

const appCaches = async () => (await caches.keys()).filter((name) => name.startsWith(PREFIX));

async function fill() {
  const cache = await caches.open(CACHE);
  const missing = [];
  for (const url of PRECACHE) {
    if (HASHED.test(url)) {
      if (await cache.match(url, MATCH)) continue;
      const had = await caches.match(url, MATCH);
      if (had) {
        await cache.put(url, had);
        continue;
      }
    }
    missing.push(url);
  }
  // A few at a time: this runs behind the open app.
  const next = async () => {
    for (let url = missing.shift(); url; url = missing.shift()) {
      const res = await fromServer(url);
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      await cache.put(url, res);
    }
  };
  await Promise.all([next(), next(), next(), next()]);
}

self.addEventListener('install', (event) => {
  event.waitUntil(fill().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // caches.keys() is oldest first: keep this build and the one before it.
      const others = (await appCaches()).filter((name) => name !== CACHE);
      await Promise.all(others.slice(0, -1).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

async function page(request) {
  const cached = () => caches.open(CACHE).then((cache) => cache.match(INDEX, MATCH));
  const server = fetch(request);
  let timer;
  const slow = new Promise((resolve) => {
    timer = setTimeout(resolve, PAGE_WAIT_MS);
  });
  try {
    const res = await Promise.race([server, slow]);
    // 404: the build is being written right now.
    if (res && res.status < 500 && res.status !== 404) return res;
  } catch {
    // offline, or the server is not running
  } finally {
    clearTimeout(timer);
  }
  server.catch(() => undefined);
  return (await cached()) || server;
}

async function file(request, pathname) {
  const hashed = HASHED.test(pathname);
  const cache = await caches.open(CACHE);
  const options = hashed ? MATCH : { ...MATCH, ignoreSearch: true };
  // A tab still open on the build before: its files are in that build's cache.
  const hit = (await cache.match(request, options)) || (hashed ? await caches.match(request, options) : undefined);
  if (hit) return hit;
  const res = await fromServer(request.url);
  // Another build's file (this worker is about to be replaced) isn't this cache's to keep.
  if (res.status === 200 && (!hashed || PRECACHE.includes(pathname))) {
    const copy = res.clone();
    cache.put(request, copy).catch(() => undefined);
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const { pathname } = url;
  if (HASHED.test(pathname) || KEPT.test(pathname)) event.respondWith(file(request, pathname));
  else if (request.mode === 'navigate' && !NOT_THE_APP.test(pathname) && APP_PAGE.test(pathname)) event.respondWith(page(request));
});
