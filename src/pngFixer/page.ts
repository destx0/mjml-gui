/**
 * PNG fixer (/png): put PNGs on a transparent canvas of one size, line each
 * one up, and download them (one, or all as a zip). Runs entirely in the
 * browser: nothing is uploaded.
 *
 *   top bar:  wordmark · PNG fixer | name  50×60 → 60×60 | Copy · All as zip · Download · ✕
 *   left:     sources (drop, paste or pick; several at once)
 *   centre:   the output at zoom on a checkerboard; drag or nudge the image
 *   right:    output size, fit, position, clean up, background, export
 *
 * Size, fit, alignment, clean-up and background apply to every source; a
 * position set by hand (drag, arrows, X/Y) belongs to one image until Reset.
 * Settings are remembered; the sources stay until the tab reloads.
 */
import type { Editor } from 'grapesjs';
import { downloadFile } from '../exportFiles';
import { uiIcon } from '../icons';
import { brandBar } from '../workspace/ui/appMenu';
import { Align, FixSettings, Placement, Rect, clampSize, opaqueBounds, outputName, place, readSettings, snapCentre, uniqueNames } from './geometry';
import { ensurePngFixerCss } from './styles';
import { zipStore } from './zip';

export const cmdPngFixer = 'mah-png-fixer';
/** Triggered with `true` when the page opens and `false` when it closes (the address bar follows). */
export const evPngFixer = 'mah:png-fixer';

const CLS = 'mpf';
const STORE_KEY = 'mah-png-fixer';
/** Sources bigger than this on a side are refused (the canvas would be huge). */
const MAX_SOURCE = 8192;
const ZOOMS = [0.1, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32];

interface Source {
  id: number;
  name: string;
  img: HTMLCanvasElement;
  bounds: Rect;
  moved: { x: number; y: number } | null;
}

/** Sources outlive the page while the tab is open: closing and coming back keeps them. */
const kept: { sources: Source[]; current: number } = { sources: [], current: -1 };
let nextId = 1;

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" style="fill:none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  arrow: svg('<path d="M4.5 12h15M14 6.5l5.5 5.5-5.5 5.5"/>'),
  zip: svg('<path d="M3.5 8h17v10.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M3.5 8 5.8 4h12.4l2.3 4M12 11.5V17M9.5 14.5 12 17l2.5-2.5"/>'),
  pixels: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>'),
  fit: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
};

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
function button(cls: string, html: string, title: string, onClick: (ev: MouseEvent) => void): HTMLButtonElement {
  const b = h('button', cls, html);
  b.type = 'button';
  if (title) b.title = title;
  b.addEventListener('click', onClick);
  return b;
}
const pressed = (b: Element, on: boolean) => b.setAttribute('aria-pressed', String(on));

function loadSettings(): FixSettings {
  try {
    return readSettings(JSON.parse(localStorage.getItem(STORE_KEY) || 'null'));
  } catch {
    return readSettings(null);
  }
}
function saveSettings(s: FixSettings) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* private mode: settings just aren't remembered */
  }
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Decode an image file into a canvas (any format the browser reads; the output is always PNG). */
function decode(file: File): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const w = img.naturalWidth;
      const ht = img.naturalHeight;
      if (!w || !ht) return reject(new Error('empty'));
      if (w > MAX_SOURCE || ht > MAX_SOURCE) return reject(new Error('too big'));
      const c = canvasOf(w, ht);
      c.getContext('2d')!.drawImage(img, 0, 0);
      resolve(c);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable'));
    };
    img.src = url;
  });
}

function boundsOf(c: HTMLCanvasElement): Rect {
  try {
    return opaqueBounds(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  } catch {
    return { x: 0, y: 0, w: c.width, h: c.height };
  }
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/png'));

export interface PngFixer {
  close: () => void;
  addFiles: (files: File[]) => Promise<void>;
}

export function openPngFixer(editor: Editor, onClose: () => void = () => undefined): PngFixer {
  ensurePngFixerCss();
  const S = loadSettings();
  const sources = kept.sources;
  /** 0 = zoom to fit. */
  let zoom = 0;
  let grid = false;
  let dragging = false;
  let closed = false;

  const cur = () => sources[kept.current] as Source | undefined;
  const placeOf = (s: Source): Placement => place(S, { w: s.img.width, h: s.img.height }, s.bounds, s.moved);

  /** Draw a source's output into `canvas` at `scale` × the output size. */
  function render(s: Source, canvas: HTMLCanvasElement, scale = 1): Placement {
    const p = placeOf(s);
    const w = Math.max(1, Math.round(S.w * scale));
    const ht = Math.max(1, Math.round(S.h * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== ht) canvas.height = ht;
    const c = canvas.getContext('2d')!;
    c.clearRect(0, 0, w, ht);
    if (S.bg) {
      c.fillStyle = S.bg;
      c.fillRect(0, 0, w, ht);
    }
    // Shrinking is always smooth (nearest-neighbour drops pixels); enlarging is crisp unless turned off.
    const kx = (p.dw * scale) / p.src.w;
    const ky = (p.dh * scale) / p.src.h;
    c.imageSmoothingEnabled = kx < 1 || ky < 1 || ((kx > 1 || ky > 1) && !S.crisp);
    c.imageSmoothingQuality = 'high';
    c.drawImage(s.img, p.src.x, p.src.y, p.src.w, p.src.h, p.x * scale, p.y * scale, p.dw * scale, p.dh * scale);
    return p;
  }

  const root = h('div', CLS);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'PNG fixer');

  /* ================= top bar ================= */
  const top = h('header', `${CLS}-top`);
  const topL = h('div', `${CLS}-top-l`);
  topL.append(brandBar(editor, () => close()), h('span', `${CLS}-slash`, '/'), h('span', `${CLS}-page`, 'PNG fixer'));
  const title = h('div', `${CLS}-title`);
  const topR = h('div', `${CLS}-top-r`);
  const copyBtn = button(`${CLS}-btn`, `${uiIcon('copy')}<span>Copy</span>`, 'Copy this PNG to the clipboard', () => copy());
  const allBtn = button(`${CLS}-btn ${CLS}-btn-sub`, `${ICON.zip}<span></span>`, 'Download every source at the output size, in one zip', () => downloadAll());
  const dlBtn = button(`${CLS}-btn ${CLS}-btn-pri`, `${uiIcon('import')}<span>Download</span>`, 'Download this PNG', () => downloadOne());
  const closeBtn = button(`${CLS}-btn ${CLS}-icon`, uiIcon('close'), 'Close', () => close());
  topR.append(copyBtn, allBtn, dlBtn, h('span', `${CLS}-sep`), closeBtn);
  top.append(topL, title, topR);

  /* ================= sources ================= */
  const srcSide = h('aside', `${CLS}-side ${CLS}-src`);
  const srcHead = h('div', `${CLS}-side-h`);
  const srcTitle = h('h2', '', 'Sources ');
  const count = h('span', `${CLS}-count`);
  srcTitle.append(count);
  const fileInput = h('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/png,image/*';
  fileInput.multiple = true;
  fileInput.hidden = true;
  fileInput.addEventListener('change', () => {
    addFiles(Array.from(fileInput.files || []));
    fileInput.value = '';
  });
  const pick = () => fileInput.click();
  srcHead.append(srcTitle, button(`${CLS}-btn ${CLS}-icon`, uiIcon('plus'), 'Add PNGs', pick));
  const list = h('div', `${CLS}-list`);
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Sources');
  const drop = button(`${CLS}-drop`, `${uiIcon('upload')}<div><b>Drop PNGs here</b>or paste with <kbd>${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'}</kbd> <kbd>V</kbd></div>`, 'Choose PNGs', pick);
  srcSide.append(srcHead, list, drop, fileInput);

  /* ================= stage ================= */
  const stage = h('section', `${CLS}-stage`);
  stage.setAttribute('aria-label', 'Preview');
  const world = h('div', `${CLS}-world`);
  const ghost = h('canvas', `${CLS}-ghost`);
  const frame = h('div', `${CLS}-frame`);
  const out = h('canvas');
  const gridEl = h('div', `${CLS}-grid`);
  frame.append(out, gridEl);
  const guideV = h('div', `${CLS}-guide ${CLS}-guide-v`);
  const guideH = h('div', `${CLS}-guide ${CLS}-guide-h`);
  const box = h('div', `${CLS}-box`);
  box.title = 'Drag to move';
  const dimW = h('div', `${CLS}-dim ${CLS}-dim-w`, '<span></span>');
  const dimH = h('div', `${CLS}-dim ${CLS}-dim-h`, '<span></span>');
  world.append(ghost, frame, guideV, guideH, box, dimW, dimH);

  const empty = h('div', `${CLS}-empty`);
  const emptyIn = h('div', '', `<div class="${CLS}-empty-art">${uiIcon('tImage')}</div><h3>Drop PNGs to fix them</h3><p>Set one output size, line each image up,<br>and download them with transparent padding.</p>`);
  emptyIn.append(button(`${CLS}-btn ${CLS}-btn-sub`, `${uiIcon('plus')}<span>Choose files</span>`, '', pick));
  empty.append(emptyIn);

  const dock = h('div', `${CLS}-dock`);
  const zoomOut = button(`${CLS}-btn`, uiIcon('minus'), 'Zoom out', () => stepZoom(-1));
  const zoomVal = h('span', `${CLS}-zoom`);
  const zoomIn = button(`${CLS}-btn`, uiIcon('plus'), 'Zoom in', () => stepZoom(1));
  const zoomFit = button(`${CLS}-btn`, ICON.fit, 'Zoom to fit', () => {
    zoom = 0;
    paintStage();
  });
  const gridBtn = button(`${CLS}-btn`, ICON.pixels, 'Pixel grid (shows from 600%)', () => {
    grid = !grid;
    root.classList.toggle('has-grid', grid);
    pressed(gridBtn, grid);
  });
  pressed(gridBtn, false);
  dock.append(zoomOut, zoomVal, zoomIn, h('span', `${CLS}-dock-sep`), zoomFit, gridBtn);
  stage.append(world, empty, dock);

  /* ================= settings ================= */
  const setSide = h('aside', `${CLS}-side ${CLS}-set`);
  const setHead = h('div', `${CLS}-side-h`, `<h2>Settings</h2><span class="${CLS}-scope" title="Size, fit, alignment, clean-up and background apply to every source; a position set by hand belongs to one image">All sources</span>`);
  const setBody = h('div', `${CLS}-set-body`);
  setSide.append(setHead, setBody);

  const section = (name: string, extra?: HTMLElement) => {
    const sec = h('section', `${CLS}-sec`);
    const head = h('div', `${CLS}-sec-h`);
    head.append(h('h3', '', name));
    extra && head.append(extra);
    sec.append(head);
    setBody.append(sec);
    return sec;
  };

  /** A number field; its letter scrubs the value when dragged. */
  function numField(letter: string, title: string, get: () => number, set: (v: number) => void, unit = 'px') {
    const wrap = h('div', `${CLS}-field`);
    const label = h('label', '', letter);
    label.title = `${title} (drag to change)`;
    const input = h('input');
    input.inputMode = 'numeric';
    input.setAttribute('aria-label', title);
    wrap.append(label, input, h('span', `${CLS}-unit`, unit));
    const commit = (v: number) => {
      if (!Number.isFinite(v)) return paintAll();
      set(Math.round(v));
      paintAll();
    };
    input.addEventListener('change', () => commit(parseFloat(input.value)));
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') input.blur();
      if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
      ev.preventDefault();
      ev.stopPropagation();
      commit(get() + (ev.key === 'ArrowUp' ? 1 : -1) * (ev.shiftKey ? 10 : 1));
      input.select();
    });
    label.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      const x0 = ev.clientX;
      const v0 = get();
      label.setPointerCapture(ev.pointerId);
      const move = (m: PointerEvent) => commit(v0 + Math.round((m.clientX - x0) / 3));
      const up = () => {
        label.removeEventListener('pointermove', move);
        label.removeEventListener('pointerup', up);
        label.removeEventListener('pointercancel', up);
      };
      label.addEventListener('pointermove', move);
      label.addEventListener('pointerup', up);
      label.addEventListener('pointercancel', up);
    });
    return { wrap, input };
  }

  // Output size
  const sizeSec = section('Output size');
  const wField = numField('W', 'Output width', () => S.w, (v) => {
    S.w = clampSize(v);
    if (S.link) S.h = S.w;
    zoom = 0;
  });
  const hField = numField('H', 'Output height', () => S.h, (v) => {
    S.h = clampSize(v);
    if (S.link) S.w = S.h;
    zoom = 0;
  });
  const linkBtn = button(`${CLS}-link`, uiIcon('link'), 'Keep it square', () => {
    S.link = !S.link;
    if (S.link && S.h !== S.w) {
      S.h = S.w;
      zoom = 0;
    }
    paintAll();
  });
  const sizeRow = h('div', `${CLS}-row`);
  sizeRow.append(wField.wrap, linkBtn, hField.wrap);
  const presets = h('div', `${CLS}-chips`);
  sizeSec.append(sizeRow, presets);

  // Fit
  const fitSec = section('Fit');
  const fitSeg = h('div', `${CLS}-seg`);
  const FITS: [FixSettings['fit'], string, string][] = [
    ['none', '1 : 1', 'Keep every pixel as it is and pad with transparency'],
    ['contain', 'Contain', 'Scale to fit inside, keeping proportions'],
    ['cover', 'Cover', 'Scale to fill, cropping what overflows'],
    ['stretch', 'Stretch', 'Stretch to the exact size'],
  ];
  const fitBtns = FITS.map(([v, label, tip]) =>
    button('', label, tip, () => {
      S.fit = v;
      zoom = 0;
      paintAll();
    }),
  );
  fitSeg.append(...fitBtns);
  fitSec.append(fitSeg);

  // Position
  const posScope = h('span', `${CLS}-scope`);
  const posSec = section('Position', posScope);
  const pad = h('div', `${CLS}-pad`);
  pad.setAttribute('role', 'group');
  pad.setAttribute('aria-label', 'Align');
  const NAMES = ['Top left', 'Top', 'Top right', 'Left', 'Centre', 'Right', 'Bottom left', 'Bottom', 'Bottom right'];
  const padBtns: HTMLButtonElement[] = [];
  for (let y = 0; y < 3; y++)
    for (let x = 0; x < 3; x++) {
      const b = button('', '', NAMES[y * 3 + x], () => {
        S.ax = x as Align;
        S.ay = y as Align;
        const s = cur();
        if (s) s.moved = null;
        paintAll();
      });
      b.setAttribute('aria-label', NAMES[y * 3 + x]);
      b.dataset.x = String(x);
      b.dataset.y = String(y);
      padBtns.push(b);
    }
  pad.append(...padBtns);
  const movePos = (patch: Partial<{ x: number; y: number }>) => {
    const s = cur();
    if (!s) return;
    const p = placeOf(s);
    s.moved = { x: p.x, y: p.y, ...patch };
  };
  const xField = numField('X', 'Left offset', () => (cur() ? placeOf(cur()!).x : 0), (v) => movePos({ x: v }));
  const yField = numField('Y', 'Top offset', () => (cur() ? placeOf(cur()!).y : 0), (v) => movePos({ y: v }));
  const xy = h('div', `${CLS}-xy`);
  xy.append(xField.wrap, yField.wrap);
  const pos = h('div', `${CLS}-pos`);
  pos.append(pad, xy);
  const moved = h('div', `${CLS}-moved`, '<span>Moved by hand</span>');
  moved.append(
    button('', `${uiIcon('reset')}Reset`, 'Snap back to the alignment', () => {
      const s = cur();
      if (s) s.moved = null;
      paintAll();
    }),
  );
  posSec.append(pos, moved);

  // Clean up
  const switchRow = (label: string, hint: string, tip: string, get: () => boolean, set: (v: boolean) => void) => {
    const row = h('label', `${CLS}-switch`);
    row.title = tip;
    const text = h('div', '', `<span>${label}</span><small>${hint}</small>`);
    const input = h('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => {
      set(input.checked);
      paintAll();
    });
    row.append(text, input);
    return { row, input, text, get };
  };
  const cleanSec = section('Clean up');
  const trimSw = switchRow('Trim transparent edges', 'Centre on the visible pixels', 'Cut fully transparent rows and columns off each source first, so alignment uses the visible pixels', () => S.trim, (v) => {
    S.trim = v;
    for (const s of sources) s.moved = null;
    zoom = 0;
  });
  const crispSw = switchRow('Crisp scaling', 'No blur when an image is enlarged', 'Nearest-neighbour when enlarging, for pixel art and tiny icons (shrinking is always smooth)', () => S.crisp, (v) => (S.crisp = v));
  cleanSec.append(trimSw.row, crispSw.row);

  // Background
  const bgSec = section('Background');
  const swatches = h('div', `${CLS}-swatches`);
  const swatch = (cls: string, value: string, tip: string, style = '') => {
    const b = button(`${CLS}-sw ${cls}`, '', tip, () => {
      S.bg = value;
      paintAll();
    });
    if (style) b.style.background = style;
    b.setAttribute('aria-label', tip);
    return b;
  };
  const swClear = swatch(`${CLS}-sw-clear`, '', 'Transparent');
  const swWhite = swatch('', '#ffffff', 'White', '#fff');
  const swBlack = swatch('', '#000000', 'Black', '#000');
  const swPick = h('span', `${CLS}-sw ${CLS}-sw-pick`);
  swPick.title = 'Any colour';
  const colorInput = h('input');
  colorInput.type = 'color';
  colorInput.setAttribute('aria-label', 'Background colour');
  colorInput.addEventListener('input', () => {
    S.bg = colorInput.value;
    paintAll();
  });
  swPick.append(colorInput);
  const bgLabel = h('span', `${CLS}-sw-label`);
  swatches.append(swClear, swWhite, swBlack, swPick, bgLabel);
  bgSec.append(swatches);

  // Export
  const exportSec = section('Export');
  const nameWrap = h('div', `${CLS}-field ${CLS}-name`);
  nameWrap.title = '{name}, {w} and {h} are filled in for each file';
  const nameInput = h('input');
  nameInput.setAttribute('aria-label', 'File name');
  nameInput.spellcheck = false;
  nameInput.addEventListener('input', () => {
    S.pattern = nameInput.value;
    saveSettings(S);
  });
  nameInput.addEventListener('change', () => {
    if (!nameInput.value.trim()) S.pattern = '{name}-{w}x{h}';
    paintAll();
  });
  nameWrap.append(nameInput, h('span', `${CLS}-unit`, '.png'));
  const x2Sw = switchRow('Also export @2x', '', 'Also save a double-size copy for high-density screens', () => S.x2, (v) => (S.x2 = v));
  x2Sw.row.style.marginTop = '6px';
  exportSec.append(nameWrap, x2Sw.row);

  /* ================= status bar ================= */
  const status = h('footer', `${CLS}-status`);
  const statusL = h('div', `${CLS}-status-l`);
  const HINT = '<span>Drag the image, or</span><kbd>←</kbd><kbd>↑</kbd><kbd>→</kbd><kbd>↓</kbd><span>to nudge 1 px,</span><kbd>Shift</kbd><span>10 px</span>';
  statusL.innerHTML = HINT;
  const statusC = h('div', `${CLS}-status-c`);
  const statusR = h('div', `${CLS}-status-r`);
  status.append(statusL, statusC, statusR);

  const main = h('div', `${CLS}-main`);
  main.append(srcSide, stage, setSide);
  root.append(top, main, status);
  document.body.appendChild(root);

  /* ================= painting ================= */

  let sayTimer = 0;
  function say(msg: string) {
    clearTimeout(sayTimer);
    statusL.innerHTML = '';
    const m = h('span', '', '');
    m.textContent = msg;
    m.style.color = 'var(--mj-danger)';
    statusL.append(m);
    sayTimer = window.setTimeout(() => (statusL.innerHTML = HINT), 5000);
  }

  function fitZoom(): number {
    const s = cur();
    const r = stage.getBoundingClientRect();
    const p = s ? placeOf(s) : null;
    // Room for the whole image when it hangs over the edges.
    const w = S.w + (p ? 2 * Math.max(0, -p.x, p.x + p.dw - S.w) : 0);
    const ht = S.h + (p ? 2 * Math.max(0, -p.y, p.y + p.dh - S.h) : 0);
    const k = Math.min((r.width - 200) / w, (r.height - 180) / ht);
    if (!(k > 0)) return 1;
    if (k >= 1) return Math.min(16, Math.floor(k));
    return [...ZOOMS].reverse().find((z) => z <= k) || ZOOMS[0];
  }
  function stepZoom(dir: 1 | -1) {
    const z = zoom || fitZoom();
    const i = ZOOMS.findIndex((v) => v >= z);
    const at = i < 0 ? ZOOMS.length - 1 : ZOOMS[i] === z ? i : dir > 0 ? i - 1 : i;
    zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, at + dir))];
    paintStage();
  }

  function paintList() {
    list.textContent = '';
    count.textContent = sources.length ? String(sources.length) : '';
    sources.forEach((s, i) => {
      const thumb = canvasOf(1, 1);
      const p = render(s, thumb, Math.min(1, 68 / Math.max(S.w, S.h)));
      const k = 34 / Math.max(S.w, S.h);
      thumb.style.width = `${Math.max(2, S.w * k)}px`;
      thumb.style.height = `${Math.max(2, S.h * k)}px`;
      const item = h('div', `${CLS}-item${i === kept.current ? ' is-on' : ''}`);
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(i === kept.current));
      item.tabIndex = 0;
      const tw = h('div', `${CLS}-thumb`);
      tw.append(thumb);
      const text = h('div');
      text.style.minWidth = '0';
      const name = h('div', `${CLS}-item-name`);
      name.textContent = s.name;
      name.title = s.name;
      const meta = h('div', `${CLS}-item-meta`, `${s.img.width} × ${s.img.height}`);
      s.moved && meta.append(h('span', `${CLS}-tag ${CLS}-tag-moved`, 'Moved'));
      p.clipped && meta.append(h('span', `${CLS}-tag ${CLS}-tag-clip`, 'Clipped'));
      meta.querySelector(`.${CLS}-tag-moved`)?.setAttribute('title', 'Position set by hand');
      meta.querySelector(`.${CLS}-tag-clip`)?.setAttribute('title', 'Part of the image falls outside the output and will be cut off');
      text.append(name, meta);
      const x = button(`${CLS}-item-x`, uiIcon('close'), `Remove ${s.name}`, (ev) => {
        ev.stopPropagation();
        remove(i);
      });
      item.append(tw, text, x);
      item.addEventListener('click', () => select(i));
      item.addEventListener('keydown', (ev) => {
        if (ev.key === 'Delete' || ev.key === 'Backspace') {
          ev.preventDefault();
          ev.stopPropagation();
          remove(i);
        } else if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          select(i);
        }
      });
      list.append(item);
    });
    allBtn.querySelector('span')!.textContent = sources.length > 1 ? `All ${sources.length} as zip` : 'All as zip';
  }

  function paintStage() {
    const s = cur();
    empty.hidden = !!s;
    world.hidden = dock.hidden = !s;
    copyBtn.disabled = dlBtn.disabled = !s;
    allBtn.disabled = sources.length < 2;
    xField.input.disabled = yField.input.disabled = !s;
    if (!s) {
      moved.hidden = true;
      root.classList.remove('is-moved');
      posScope.textContent = '';
      xField.input.value = yField.input.value = '';
      title.textContent = '';
      statusC.textContent = '';
      statusR.textContent = '';
      return;
    }
    const z = zoom || fitZoom();
    const W = S.w * z;
    const H = S.h * z;
    const p = render(s, out);
    zoomVal.textContent = `${Math.round(z * 100)}%`;
    frame.classList.toggle('is-smooth', z < 1);
    Object.assign(frame.style, { left: `${-W / 2}px`, top: `${-H / 2}px`, width: `${W}px`, height: `${H}px`, background: S.bg || '' });
    gridEl.style.backgroundSize = `${z}px ${z}px`;
    gridEl.hidden = z < 6;
    const at = { left: `${-W / 2 + p.x * z}px`, top: `${-H / 2 + p.y * z}px`, width: `${p.dw * z}px`, height: `${p.dh * z}px` };
    ghost.hidden = !p.clipped;
    if (p.clipped) {
      ghost.width = p.src.w;
      ghost.height = p.src.h;
      ghost.getContext('2d')!.drawImage(s.img, p.src.x, p.src.y, p.src.w, p.src.h, 0, 0, p.src.w, p.src.h);
      Object.assign(ghost.style, at);
    }
    Object.assign(box.style, at);
    box.dataset.size = `${p.dw} × ${p.dh}`;
    // Dimension lines sit clear of an image that hangs over the frame.
    const over = p.clipped ? { left: Math.min(0, p.x) * z, top: Math.min(0, p.y) * z } : { left: 0, top: 0 };
    Object.assign(dimW.style, { left: `${-W / 2}px`, top: `${-H / 2 + over.top - 30}px`, width: `${W}px` });
    dimW.firstElementChild!.textContent = `${S.w} px`;
    Object.assign(dimH.style, { left: `${-W / 2 + over.left - 30}px`, top: `${-H / 2}px`, height: `${H}px` });
    dimH.firstElementChild!.textContent = `${S.h} px`;
    Object.assign(guideV.style, { left: '0', top: `${-H / 2 - 14}px`, height: `${H + 28}px` });
    Object.assign(guideH.style, { top: '0', left: `${-W / 2 - 14}px`, width: `${W + 28}px` });
    guideV.classList.toggle('is-on', dragging && p.centredX);
    guideH.classList.toggle('is-on', dragging && p.centredY);

    title.innerHTML = `<span class="${CLS}-title-name"></span><span class="${CLS}-dims">${s.img.width} × ${s.img.height}${ICON.arrow}<b>${S.w} × ${S.h}</b></span>`;
    const tn = title.firstElementChild as HTMLElement;
    tn.textContent = s.name;
    tn.title = s.name;
    statusC.innerHTML = `<span>Offset</span><b>${p.x}, ${p.y}</b><span>·</span><span>image</span><b>${p.dw} × ${p.dh}</b>${p.clipped ? `<span>·</span><span class="is-warn">cropped at the edges</span>` : ''}`;
    statusR.textContent = `${kept.current + 1} of ${sources.length}`;

    if (document.activeElement !== xField.input) xField.input.value = String(p.x);
    if (document.activeElement !== yField.input) yField.input.value = String(p.y);
    xField.wrap.classList.toggle('is-moved', !!s.moved);
    yField.wrap.classList.toggle('is-moved', !!s.moved);
    moved.hidden = !s.moved;
    root.classList.toggle('is-moved', !!s.moved);
    posScope.textContent = s.moved ? 'This image' : 'All sources';
  }

  function paintSettings() {
    if (document.activeElement !== wField.input) wField.input.value = String(S.w);
    if (document.activeElement !== hField.input) hField.input.value = String(S.h);
    pressed(linkBtn, S.link);
    linkBtn.title = S.link ? 'Width and height move together' : 'Keep it square';
    const largest = sources.reduce((m, s) => Math.max(m, s.img.width, s.img.height), 0);
    presets.textContent = '';
    const chips: [number, string, string][] = [];
    if (largest) chips.push([largest, 'Largest side', `Square at the largest source side (${largest} × ${largest})`]);
    for (const v of [24, 32, 48, 60, 64, 96, 128]) chips.push([v, String(v), `${v} × ${v}`]);
    for (const [v, label, tip] of chips) {
      const c = button(`${CLS}-chip`, label, tip, () => {
        S.w = S.h = v;
        S.link = true;
        zoom = 0;
        paintAll();
      });
      pressed(c, S.w === v && S.h === v && (label === 'Largest side' || v !== largest || !largest));
      presets.append(c);
    }
    fitBtns.forEach((b, i) => pressed(b, FITS[i][0] === S.fit));
    padBtns.forEach((b) => pressed(b, Number(b.dataset.x) === S.ax && Number(b.dataset.y) === S.ay));
    const custom = !!S.bg && S.bg !== '#ffffff' && S.bg !== '#000000';
    pressed(swClear, !S.bg);
    pressed(swWhite, S.bg === '#ffffff');
    pressed(swBlack, S.bg === '#000000');
    pressed(swPick, custom);
    if (custom) colorInput.value = S.bg;
    bgLabel.textContent = S.bg ? S.bg.toUpperCase() : 'Transparent';
    trimSw.input.checked = S.trim;
    crispSw.input.checked = S.crisp;
    x2Sw.input.checked = S.x2;
    x2Sw.text.querySelector('small')!.textContent = `${S.w * 2} × ${S.h * 2} copy next to each file`;
    if (document.activeElement !== nameInput) nameInput.value = S.pattern;
  }

  function paintAll() {
    if (closed) return;
    if (kept.current >= sources.length) kept.current = sources.length - 1;
    if (kept.current < 0 && sources.length) kept.current = 0;
    saveSettings(S);
    paintSettings();
    paintList();
    paintStage();
  }

  function select(i: number) {
    if (i === kept.current) return;
    kept.current = i;
    zoom = 0;
    paintAll();
  }
  function remove(i: number) {
    sources.splice(i, 1);
    if (kept.current > i || kept.current >= sources.length) kept.current--;
    zoom = 0;
    paintAll();
    (list.children[Math.max(0, Math.min(i, sources.length - 1))] as HTMLElement | undefined)?.focus();
  }

  async function addFiles(files: File[]) {
    const images = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(f.name));
    if (!images.length) {
      files.length && say('Those aren’t images: drop PNG, JPEG, WebP or GIF files');
      return;
    }
    const failed: string[] = [];
    for (const f of images) {
      try {
        const img = await decode(f);
        if (closed) return;
        sources.push({ id: nextId++, name: f.name || 'pasted.png', img, bounds: boundsOf(img), moved: null });
        kept.current = sources.length - 1;
      } catch (e) {
        failed.push(`${f.name || 'image'}${(e as Error).message === 'too big' ? ` (over ${MAX_SOURCE} px)` : ''}`);
      }
    }
    zoom = 0;
    paintAll();
    failed.length && say(`Couldn’t read ${failed.join(', ')}`);
  }

  /* ================= files out ================= */

  async function pngs(s: Source): Promise<{ name: string; blob: Blob }[]> {
    const files = [];
    for (const k of S.x2 ? [1, 2] : [1]) {
      const c = canvasOf(1, 1);
      render(s, c, k);
      files.push({ name: outputName(S.pattern, s.name, S.w, S.h, k), blob: await toBlob(c) });
    }
    return files;
  }
  function flash(b: HTMLButtonElement, text: string, ok = true) {
    const span = b.querySelector('span');
    if (!span) return;
    const was = span.textContent;
    span.textContent = text;
    b.classList.add(ok ? 'is-done' : 'is-failed');
    setTimeout(() => {
      span.textContent = was;
      b.classList.remove('is-done', 'is-failed');
    }, 1400);
  }
  async function downloadOne() {
    const s = cur();
    if (!s) return;
    const files = await pngs(s);
    files.forEach((f, i) => setTimeout(() => downloadFile(f.blob, f.name, 'image/png'), i * 250));
  }
  async function downloadAll() {
    if (sources.length < 2) return downloadOne();
    allBtn.disabled = true;
    try {
      const files = (await Promise.all(sources.map(pngs))).flat();
      const names = uniqueNames(files.map((f) => f.name));
      const entries = await Promise.all(files.map(async (f, i) => ({ name: names[i], data: new Uint8Array(await f.blob.arrayBuffer()) })));
      downloadFile(new Blob([zipStore(entries)], { type: 'application/zip' }), `png-fixer-${S.w}x${S.h}.zip`, 'application/zip');
    } catch {
      say('Couldn’t make the zip');
    } finally {
      allBtn.disabled = sources.length < 2;
    }
  }
  async function copy() {
    const s = cur();
    if (!s) return;
    try {
      const c = canvasOf(1, 1);
      render(s, c);
      const blob = await toBlob(c);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      flash(copyBtn, 'Copied');
    } catch {
      flash(copyBtn, 'Not allowed', false);
    }
  }

  /* ================= drag, keys, drop, paste ================= */

  box.addEventListener('pointerdown', (ev) => {
    const s = cur();
    if (!s || ev.button !== 0) return;
    ev.preventDefault();
    box.setPointerCapture(ev.pointerId);
    const p0 = placeOf(s);
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    const z = zoom || fitZoom();
    const before = s.moved;
    let changed = false;
    dragging = true;
    root.classList.add('is-dragging');
    const move = (m: PointerEvent) => {
      const x = p0.x + Math.round((m.clientX - x0) / z);
      const y = p0.y + Math.round((m.clientY - y0) / z);
      // Snap to the centre within a pixel (Alt drags freely).
      const next = m.altKey ? { x, y } : { x: snapCentre(x, p0.dw, S.w), y: snapCentre(y, p0.dh, S.h) };
      changed ||= next.x !== p0.x || next.y !== p0.y;
      if (changed) s.moved = next;
      paintStage();
    };
    const up = () => {
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', up);
      dragging = false;
      root.classList.remove('is-dragging');
      // A click without a move leaves the alignment alone.
      if (!changed) s.moved = before;
      paintAll();
    };
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
  });

  stage.addEventListener('wheel', (ev) => {
    if (!cur() || !(ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    stepZoom(ev.deltaY < 0 ? 1 : -1);
  }, { passive: false });

  const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
  const onKey = (ev: KeyboardEvent) => {
    if (closed || typing(ev.target)) return;
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[ev.key];
    if (d && cur() && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      ev.preventDefault();
      ev.stopPropagation();
      const k = ev.shiftKey ? 10 : 1;
      const p = placeOf(cur()!);
      cur()!.moved = { x: p.x + d[0] * k, y: p.y + d[1] * k };
      paintAll();
      return;
    }
    // Keys with focus outside the page (on <body>) must not reach the editor underneath (Delete, ⌘Z, ⌘V…).
    if (!root.contains(ev.target as Node) && !/^F\d/.test(ev.key)) ev.stopPropagation();
  };
  document.addEventListener('keydown', onKey, true);
  // …nor keys inside it, once the page's own handlers have had them.
  root.addEventListener('keydown', (ev) => ev.stopPropagation());

  const onPaste = (ev: ClipboardEvent) => {
    const files = Array.from(ev.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    ev.preventDefault();
    ev.stopPropagation();
    addFiles(files);
  };
  document.addEventListener('paste', onPaste, true);

  const hasFiles = (ev: DragEvent) => Array.from(ev.dataTransfer?.types || []).includes('Files');
  let dragTimer = 0;
  const onDragOver = (ev: DragEvent) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    root.classList.add('is-dragover');
    clearTimeout(dragTimer);
    dragTimer = window.setTimeout(() => root.classList.remove('is-dragover'), 250);
  };
  const onDrop = (ev: DragEvent) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    ev.stopPropagation();
    root.classList.remove('is-dragover');
    addFiles(Array.from(ev.dataTransfer?.files || []));
  };
  window.addEventListener('dragenter', onDragOver);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop, true);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => !zoom && paintStage()) : null;
  ro?.observe(stage);

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(sayTimer);
    clearTimeout(dragTimer);
    ro?.disconnect();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('paste', onPaste, true);
    window.removeEventListener('dragenter', onDragOver);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('drop', onDrop, true);
    root.remove();
    onClose();
  }

  paintAll();
  return { close, addFiles };
}

/** The command (`cmdPngFixer`) and its event, for the address bar. */
export default function loadPngFixer(editor: Editor) {
  let page: PngFixer | null = null;
  editor.Commands.add(cmdPngFixer, {
    run() {
      if (page) return page;
      page = openPngFixer(editor, () => {
        page = null;
        editor.stopCommand(cmdPngFixer);
        editor.trigger(evPngFixer, false);
      });
      editor.trigger(evPngFixer, true);
      return page;
    },
    stop() {
      page?.close();
    },
  });
}
