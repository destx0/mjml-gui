/**
 * Real-Chromium verification for compile strategies (parallel worker pool):
 * Compares each candidate output against `S0-baseline` across:
 *   - desktop     (1200px, light)
 *   - tablet      (800px,  light)
 *   - mobile      (375px,  light)
 *   - dark        (375px,  dark)
 *   - outlook-sim (1200px, @media stripped + Word first-class-only simulation)
 *
 * Checks:
 *   1. Visible text & link parity
 *   2. Computed styles on every visible text run + image (font, size, weight,
 *      line-height, color, text-align, decoration, letter-spacing, transform,
 *      effective background color, bounding box)
 *   3. Exact pixel diff (PNG decoded inside Chromium via canvas, zero extra deps)
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { openHidden } = require('../xray-browser.js');

export const VIEWPORTS = [
  { id: 'desktop', width: 1200, dark: false, outlookSim: false, stripStyle: false },
  { id: 'tablet', width: 800, dark: false, outlookSim: false, stripStyle: false },
  { id: 'mobile', width: 375, dark: false, outlookSim: false, stripStyle: false },
  { id: 'dark', width: 375, dark: true, outlookSim: false, stripStyle: false },
  { id: 'outlook-sim', width: 1200, dark: false, outlookSim: true, stripStyle: false },
  { id: 'no-style', width: 640, dark: false, outlookSim: false, stripStyle: true },
];

/** Simulate Gmail App on non-Gmail IMAP/POP accounts: strip every `<style>` block. */
function stripStyleBlocks(html) {
  return html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
}

/**
 * Simulate Classic Outlook's CSS limitations on HTML:
 *  - strip `@media` blocks (Word ignores them)
 *  - truncate `class="a b c"` to ONLY the first class `class="a"` (Word reads
 *    only the first class in a multi-class attribute).
 */
function simulateOutlookCss(html) {
  const stripMedia = (css) => {
    let out = '';
    let i = 0;
    while (i < css.length) {
      const idx = css.slice(i).search(/@media\b/i);
      if (idx < 0) {
        out += css.slice(i);
        break;
      }
      out += css.slice(i, i + idx);
      let j = i + idx;
      const open = css.indexOf('{', j);
      if (open < 0) break;
      let depth = 0;
      for (j = open; j < css.length; j++) {
        if (css[j] === '{') depth++;
        else if (css[j] === '}' && --depth === 0) {
          j++;
          break;
        }
      }
      i = j;
    }
    return out;
  };
  let out = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, o, css, c) => `${o}${stripMedia(css)}${c}`);
  out = out.replace(/(\sclass\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, (_m, pre, dq, sq) => {
    const val = (dq ?? sq ?? '').trim();
    const first = val.split(/\s+/)[0] || '';
    const q = sq !== undefined ? "'" : '"';
    return first ? `${pre}${q}${first}${q}` : '';
  });
  return out;
}

/** Replace cid: image URLs with deterministic inline SVG data URIs so images load identically offline. */
function stubCidImages(html) {
  const svgOf = (name) => {
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
    const hue = hash % 360;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="hsl(${hue},45%,55%)"/></svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  };
  return html
    .replace(/src=(["'])cid:([^"']+)\1/gi, (_m, q, name) => `src=${q}${svgOf(name)}${q}`)
    .replace(/url\(\s*(["']?)cid:([^)"']+)\1\s*\)/gi, (_m, _q, name) => `url(${svgOf(name)})`);
}

const SNAPSHOT_SCRIPT = `(() => {
  const isVisible = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      if (n.getAttribute('aria-hidden') === 'true' && cs.maxHeight === '0px') return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const effectiveBg = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const bg = getComputedStyle(n).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg;
    }
    return 'rgb(255, 255, 255)';
  };
  const normFont = (f) => f.replace(/['"]/g, '').replace(/\\s*,\\s*/g, ',').trim().toLowerCase();

  const runs = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const txt = node.nodeValue.replace(/[\\u034f\\u200c\\u00a0\\s]+/g, ' ').trim();
    if (!txt) continue;
    const el = node.parentElement;
    if (!el || !isVisible(el)) continue;
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    runs.push({
      text: txt.slice(0, 60),
      tag: el.tagName.toLowerCase(),
      fontFamily: normFont(cs.fontFamily),
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      fontStyle: cs.fontStyle,
      lineHeight: cs.lineHeight,
      color: cs.color,
      textAlign: cs.textAlign,
      textDecorationLine: cs.textDecorationLine,
      letterSpacing: cs.letterSpacing,
      textTransform: cs.textTransform,
      bg: effectiveBg(el),
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
    });
  }

  const imgs = Array.from(document.querySelectorAll('img')).filter(isVisible).map((img) => {
    const cs = getComputedStyle(img);
    const r = img.getBoundingClientRect();
    return {
      alt: img.alt || '',
      display: cs.display,
      border: cs.borderTopWidth,
      x: Math.round(r.x),
      y: Math.round(r.y),
      w: Math.round(r.width),
      h: Math.round(r.height),
    };
  });

  const links = Array.from(document.querySelectorAll('a[href]')).filter(isVisible).map((a) => a.getAttribute('href')).sort();
  const docH = document.documentElement.scrollHeight;
  const docW = document.documentElement.scrollWidth;
  return { runs, imgs, links, docH, docW };
})()`;

const STYLE_KEYS = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'lineHeight',
  'color',
  'textAlign',
  'textDecorationLine',
  'letterSpacing',
  'textTransform',
  'bg',
];

function diffSnapshots(base, cand) {
  const diffs = [];
  if (base.links.length !== cand.links.length || base.links.some((l, i) => l !== cand.links[i])) {
    diffs.push({ kind: 'links', detail: `links count ${base.links.length} vs ${cand.links.length}` });
  }
  if (Math.abs(base.docH - cand.docH) > 2) {
    diffs.push({ kind: 'height', detail: `scrollHeight ${base.docH}px vs ${cand.docH}px` });
  }
  if (Math.abs(base.docW - cand.docW) > 2) {
    diffs.push({ kind: 'width', detail: `scrollWidth ${base.docW}px vs ${cand.docW}px` });
  }
  if (base.runs.length !== cand.runs.length) {
    diffs.push({ kind: 'runs', detail: `visible text runs ${base.runs.length} vs ${cand.runs.length}` });
  } else {
    for (let i = 0; i < base.runs.length; i++) {
      const a = base.runs[i];
      const b = cand.runs[i];
      if (a.text !== b.text) {
        diffs.push({ kind: 'text', detail: `run#${i} "${a.text}" vs "${b.text}"` });
        continue;
      }
      for (const k of STYLE_KEYS) {
        if (a[k] !== b[k]) {
          diffs.push({ kind: 'style', prop: k, text: a.text, expected: a[k], actual: b[k] });
        }
      }
      if (Math.abs(a.x - b.x) > 2 || Math.abs(a.y - b.y) > 2 || Math.abs(a.w - b.w) > 2 || Math.abs(a.h - b.h) > 2) {
        diffs.push({
          kind: 'rect',
          text: a.text,
          expected: `${a.x},${a.y} ${a.w}x${a.h}`,
          actual: `${b.x},${b.y} ${b.w}x${b.h}`,
        });
      }
    }
  }
  if (base.imgs.length !== cand.imgs.length) {
    diffs.push({ kind: 'imgs', detail: `visible imgs ${base.imgs.length} vs ${cand.imgs.length}` });
  } else {
    for (let i = 0; i < base.imgs.length; i++) {
      const a = base.imgs[i];
      const b = cand.imgs[i];
      if (a.display !== b.display || a.border !== b.border || Math.abs(a.x - b.x) > 2 || Math.abs(a.y - b.y) > 2 || Math.abs(a.w - b.w) > 2 || Math.abs(a.h - b.h) > 2) {
        diffs.push({ kind: 'img', detail: `img#${i} ${JSON.stringify(a)} vs ${JSON.stringify(b)}` });
      }
    }
  }
  return diffs;
}

async function pixelDiffPercent(page, pngA, pngB) {
  if (pngA.equals(pngB)) return { pct: 0, diffPixels: 0, total: 0, sizeMismatch: false };
  const b64A = pngA.toString('base64');
  const b64B = pngB.toString('base64');
  return page.run(`(async () => {
    const load = (b64) => new Promise((ok, no) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = no;
      img.src = 'data:image/png;base64,' + b64;
    });
    const [a, b] = await Promise.all([load(${JSON.stringify(b64A)}), load(${JSON.stringify(b64B)})]);
    const w = Math.max(a.width, b.width);
    const h = Math.max(a.height, b.height);
    if (!w || !h) return { pct: 0, diffPixels: 0, total: 0, sizeMismatch: false };
    const mk = (img) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, w, h).data;
    };
    const da = mk(a);
    const db = mk(b);
    let diff = 0;
    for (let i = 0; i < da.length; i += 4) {
      if (Math.abs(da[i] - db[i]) > 2 || Math.abs(da[i + 1] - db[i + 1]) > 2 || Math.abs(da[i + 2] - db[i + 2]) > 2) diff++;
    }
    const total = w * h;
    return { pct: Number(((diff / total) * 100).toFixed(4)), diffPixels: diff, total, sizeMismatch: a.width !== b.width || a.height !== b.height };
  })()`);
}

export async function createVerifier({ jobs = 4, pixels = true } = {}) {
  const browser = await openHidden('about:blank', { timeout: 90000 });
  const pages = [];
  for (let i = 0; i < Math.max(1, jobs); i++) pages.push(await browser.page());
  const diffPage = await browser.page();

  async function renderOn(page, rawHtml, vp) {
    let transformed = rawHtml;
    if (vp.outlookSim) transformed = simulateOutlookCss(transformed);
    if (vp.stripStyle) transformed = stripStyleBlocks(transformed);
    const html = stubCidImages(transformed);
    await page.send('Emulation.setEmulatedMedia', {
      media: 'screen',
      features: [{ name: 'prefers-color-scheme', value: vp.dark ? 'dark' : 'light' }],
    });
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: vp.width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: vp.width <= 480,
    });
    const { frameTree } = await page.send('Page.getFrameTree');
    await page.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
    await page.run('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
    const snap = await page.run(SNAPSHOT_SCRIPT);
    if (!pixels) return { snap, png: null };
    const capH = Math.min(Math.max(snap.docH, 200), 6000);
    const png = await page.shot(vp.width, capH, 0);
    return { snap, png };
  }

  /** Run a list of tasks across the page pool with bounded concurrency. */
  async function runPool(tasks) {
    const queue = tasks.slice();
    const out = new Array(tasks.length);
    const worker = async (page) => {
      for (;;) {
        const next = queue.shift();
        if (!next) break;
        out[next.idx] = await next.fn(page);
      }
    };
    await Promise.all(pages.map(worker));
    return out;
  }

  async function captureBaseline(baselineHtml) {
    const list = await runPool(VIEWPORTS.map((vp, idx) => ({ idx, fn: (page) => renderOn(page, baselineHtml, vp) })));
    const out = {};
    VIEWPORTS.forEach((vp, i) => (out[vp.id] = list[i]));
    return out;
  }

  /** Verify many `{ id, html }` candidates against `baselineMap` in parallel across Chromium pages. */
  async function verifyBatch(baselineMap, candidates) {
    const tasks = [];
    for (const c of candidates) {
      for (const vp of VIEWPORTS) {
        tasks.push({
          idx: tasks.length,
          id: c.id,
          vp,
          fn: async (page) => {
            const base = baselineMap[vp.id];
            const cand = await renderOn(page, c.html, vp);
            const diffs = diffSnapshots(base.snap, cand.snap);
            return { id: c.id, vpId: vp.id, diffs, candDocW: cand.snap.docW, basePng: base.png, candPng: cand.png };
          },
        });
      }
    }
    const rendered = await runPool(tasks);
    const results = {};
    for (const r of rendered) {
      const pix = pixels && r.basePng && r.candPng ? await pixelDiffPercent(diffPage, r.basePng, r.candPng) : { pct: 0 };
      if (!results[r.id]) results[r.id] = {};
      const vpObj = VIEWPORTS.find((v) => v.id === r.vpId);
      const overflowPx = vpObj && r.vpId === 'mobile' ? Math.max(0, r.candDocW - vpObj.width) : 0;
      results[r.id][r.vpId] = {
        ok: r.diffs.length === 0 && pix.pct === 0,
        styleDiffs: r.diffs.length,
        pixelDiffPct: pix.pct,
        overflowPx,
        sampleDiffs: r.diffs.slice(0, 5),
      };
    }
    return results;
  }

  return {
    captureBaseline,
    verifyBatch,
    close: () => browser.close(),
  };
}
