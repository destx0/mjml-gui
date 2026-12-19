/**
 * Pixel tools over Studio's preview, while Alt is held with the pointer on it:
 * - a loupe (8×) following the pointer: an emulated client is magnified live
 *   (a copy of its frame, so modeled dark-mode colours show as drawn); a real
 *   Word/Outlook picture by its own pixels;
 * - the element under the pointer outlined with its size, the pointer's
 *   place in email pixels, and the colours there (text and background; a
 *   picture's pixel);
 * - Alt+drag measures a box in email pixels; Alt+click copies the colour.
 * Nothing reaches the email meanwhile (no link opens, nothing selects).
 */

export interface PixelTarget {
  /** The emulated client's frame, or a real client's picture. */
  el: HTMLIFrameElement | HTMLImageElement;
}

export interface PixelToolsOptions {
  cls: string;
  /** The preview's scroller: Alt with the pointer over it starts the tools. */
  stage: HTMLElement;
  target: () => PixelTarget | null;
  onCopy: (hex: string, what: string) => void;
}

const ZOOM = 8;
const LOUPE = 132;

/** `rgb(…)` / `rgba(…)` → `#rrggbb` (null when transparent). */
export function hexOf(css: string): string | null {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(css);
  if (!m) return null;
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  if (a === 0) return null;
  return '#' + [m[1], m[2], m[3]].map((v) => Math.round(Number(v)).toString(16).padStart(2, '0')).join('').toUpperCase();
}

const hex2 = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();

/** What colours are at (x, y) of a drawn email: its text there, its background, an image's pixel. */
export function coloursAt(doc: Document, x: number, y: number): { el: Element | null; text: string | null; bg: string | null; image: string | null } {
  const el = doc.elementFromPoint(x, y);
  if (!el) return { el, text: null, bg: null, image: null };
  const win = doc.defaultView!;
  let text: string | null = null;
  const range = (doc as any).caretRangeFromPoint?.(x, y) as Range | null;
  const node = range?.startContainer;
  if (node && node.nodeType === 3 && node.textContent) {
    const r = doc.createRange();
    const at = Math.min(range!.startOffset, node.textContent.length - 1);
    for (const o of [at, at - 1]) {
      if (o < 0) continue;
      r.setStart(node, o);
      r.setEnd(node, o + 1);
      const b = r.getBoundingClientRect();
      if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom && node.textContent[o].trim()) {
        text = hexOf(win.getComputedStyle(node.parentElement!).color);
        break;
      }
    }
  }
  let image: string | null = null;
  if (el instanceof win.HTMLImageElement && el.complete && el.naturalWidth) {
    const b = el.getBoundingClientRect();
    image = pixelOf(el, ((x - b.left) * el.naturalWidth) / (b.width || 1), ((y - b.top) * el.naturalHeight) / (b.height || 1));
  }
  let bg: string | null = null;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const c = hexOf(win.getComputedStyle(e).backgroundColor);
    if (c) {
      bg = c;
      break;
    }
  }
  return { el, text, bg: bg ?? '#FFFFFF', image };
}

const canvases = new WeakMap<HTMLImageElement, CanvasRenderingContext2D | null>();
/** A picture's pixel (null when the browser won't tell: another origin's picture). */
export function pixelOf(img: HTMLImageElement, x: number, y: number): string | null {
  let ctx = canvases.get(img);
  if (ctx === undefined) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    ctx = c.getContext('2d', { willReadFrequently: true });
    try {
      ctx?.drawImage(img, 0, 0);
    } catch {
      ctx = null;
    }
    canvases.set(img, ctx);
  }
  if (!ctx) return null;
  try {
    const d = ctx.getImageData(Math.max(0, Math.min(img.naturalWidth - 1, Math.floor(x))), Math.max(0, Math.min(img.naturalHeight - 1, Math.floor(y))), 1, 1).data;
    return d[3] === 0 ? null : hex2(d[0], d[1], d[2]);
  } catch {
    canvases.set(img, null);
    return null;
  }
}

export function createPixelTools(opts: PixelToolsOptions): { dispose: () => void } {
  const c = `${opts.cls}-px`;
  const { stage } = opts;
  let over = false;
  let last: { x: number; y: number } | null = null;
  let active: {
    t: PixelTarget;
    layer: HTMLElement;
    box: HTMLElement;
    boxLabel: HTMLElement;
    loupe: HTMLElement;
    lens: HTMLIFrameElement | HTMLCanvasElement;
    info: HTMLElement;
    measure: HTMLElement;
    from: { x: number; y: number } | null;
    downAt: { x: number; y: number } | null;
    copy: string | null;
    copyWhat: string;
  } | null = null;

  const div = (cls: string) => {
    const d = document.createElement('div');
    d.className = cls;
    return d;
  };
  /** The target's place on screen and its scale (screen px per email px). */
  const geometry = (t: PixelTarget) => {
    const r = t.el.getBoundingClientRect();
    const natural = t.el instanceof HTMLImageElement ? t.el.naturalWidth || t.el.offsetWidth : t.el.offsetWidth;
    return { r, scale: natural ? r.width / natural : 1 };
  };

  const start = () => {
    if (active) return;
    const t = opts.target();
    if (!t) return;
    const layer = div(c);
    const box = div(`${c}-box`);
    const boxLabel = div(`${c}-boxlabel`);
    const measure = div(`${c}-measure`);
    measure.hidden = true;
    const loupe = div(`${c}-loupe`);
    let lens: HTMLIFrameElement | HTMLCanvasElement;
    if (t.el instanceof HTMLIFrameElement) {
      const f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-same-origin');
      f.setAttribute('tabindex', '-1');
      f.setAttribute('aria-hidden', 'true');
      f.style.width = `${t.el.offsetWidth}px`;
      f.style.height = `${t.el.offsetHeight}px`;
      const doc = t.el.contentDocument;
      f.srcdoc = doc ? `<!DOCTYPE html>${doc.documentElement.outerHTML}` : '';
      lens = f;
    } else {
      const cv = document.createElement('canvas');
      cv.width = LOUPE;
      cv.height = LOUPE;
      lens = cv;
    }
    lens.classList.add(`${c}-lens`);
    const cross = div(`${c}-cross`);
    loupe.append(lens, cross);
    const info = div(`${c}-info`);
    // Over the preview while the tools are on: the pointer reaches them, not the email.
    const catcher = div(`${c}-catch`);
    const sr = stage.getBoundingClientRect();
    place(catcher, sr.left, sr.top, stage.clientWidth, stage.clientHeight);
    layer.append(catcher, box, boxLabel, measure, loupe, info);
    // In the page's own layer (a full-screen page stacks above the body's children).
    (stage.closest('.mhw') ?? document.body).append(layer);
    stage.classList.add('is-pixel-tools');
    active = { t, layer, box, boxLabel, loupe, lens, info, measure, from: null, downAt: null, copy: null, copyWhat: '' };
    paint();
  };
  const stop = () => {
    if (!active) return;
    active.layer.remove();
    active = null;
    stage.classList.remove('is-pixel-tools');
  };

  const place = (el: HTMLElement, left: number, top: number, width: number, height: number) => {
    Object.assign(el.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  };

  const paint = () => {
    if (!active || !last) return;
    const a = active;
    if (!a.t.el.isConnected) return stop();
    const { r, scale } = geometry(a.t);
    const inside = last.x >= r.left && last.x <= r.right && last.y >= r.top && last.y <= r.bottom;
    a.layer.classList.toggle('is-off', !inside);
    if (!inside) return;
    // In email pixels.
    const ex = (last.x - r.left) / scale;
    const ey = (last.y - r.top) / scale;
    const rows: string[] = [];
    let copy: string | null = null;
    let what = '';
    if (a.t.el instanceof HTMLIFrameElement) {
      const doc = a.t.el.contentDocument;
      const col = doc ? coloursAt(doc, ex, ey) : null;
      const el = col?.el;
      if (el && el !== doc!.documentElement && el !== doc!.body) {
        const b = el.getBoundingClientRect();
        place(a.box, r.left + b.left * scale, r.top + b.top * scale, b.width * scale, b.height * scale);
        a.box.hidden = false;
        a.boxLabel.hidden = false;
        a.boxLabel.textContent = `${el.tagName.toLowerCase()} ${Math.round(b.width)} × ${Math.round(b.height)}`;
        a.boxLabel.style.left = `${r.left + b.left * scale}px`;
        a.boxLabel.style.top = `${Math.max(0, r.top + b.top * scale - 18)}px`;
      } else {
        a.box.hidden = true;
        a.boxLabel.hidden = true;
      }
      if (col?.image) rows.push(swatch(col.image, 'image'));
      if (col?.text) rows.push(swatch(col.text, 'text'));
      if (col?.bg) rows.push(swatch(col.bg, 'background'));
      copy = col?.image ?? col?.text ?? col?.bg ?? null;
      what = col?.image ? 'image pixel' : col?.text ? 'text colour' : 'background';
      // The copy, magnified about the pointer.
      const lens = a.lens as HTMLIFrameElement;
      lens.style.transform = `translate(${LOUPE / 2 - ex * ZOOM}px, ${LOUPE / 2 - ey * ZOOM}px) scale(${ZOOM})`;
    } else {
      const img = a.t.el;
      const k = img.naturalWidth / (r.width || 1);
      const px = (last.x - r.left) * k;
      const py = (last.y - r.top) * k;
      const hex = pixelOf(img, px, py);
      if (hex) rows.push(swatch(hex, 'pixel'));
      copy = hex;
      what = 'pixel';
      a.box.hidden = true;
      a.boxLabel.hidden = true;
      const cv = a.lens as HTMLCanvasElement;
      const ctx = cv.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, LOUPE, LOUPE);
        const n = LOUPE / ZOOM;
        try {
          ctx.drawImage(img, Math.floor(px) - n / 2, Math.floor(py) - n / 2, n, n, 0, 0, LOUPE, LOUPE);
        } catch {
          // another origin's picture: no loupe
        }
      }
    }
    a.copy = copy;
    a.copyWhat = what;
    if (a.from) {
      const fx = r.left + a.from.x * scale;
      const fy = r.top + a.from.y * scale;
      place(a.measure, Math.min(fx, last.x), Math.min(fy, last.y), Math.abs(last.x - fx), Math.abs(last.y - fy));
      a.measure.hidden = false;
      a.measure.dataset.size = `${Math.round(Math.abs(ex - a.from.x))} × ${Math.round(Math.abs(ey - a.from.y))}`;
    }
    a.info.innerHTML = `<div class="${c}-xy">${Math.round(ex)}, ${Math.round(ey)}${a.from ? ` · ${a.measure.dataset.size}` : ''}</div>${rows.join('')}`;
    // The loupe and its card beside the pointer, kept on screen.
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const lx = last.x + 22 + LOUPE > vw ? last.x - 22 - LOUPE : last.x + 22;
    const ly = Math.min(vh - LOUPE - 70, Math.max(8, last.y - LOUPE / 2));
    place(a.loupe, lx, ly, LOUPE, LOUPE);
    a.info.style.left = `${lx}px`;
    a.info.style.top = `${ly + LOUPE + 6}px`;
  };
  const swatch = (hex: string, label: string) => `<div class="${c}-row"><i style="background:${hex}"></i><b>${hex}</b><span>${label}</span></div>`;

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Alt') return;
    if (e.type === 'keydown') {
      if (!over || e.repeat) return;
      // Alt alone would focus the browser's menu on some systems.
      e.preventDefault();
      start();
    } else stop();
  };
  const onMove = (e: PointerEvent) => {
    last = { x: e.clientX, y: e.clientY };
    if (active && !e.altKey) return stop();
    if (!active && e.altKey && over) start();
    if (active) paint();
  };
  const onDown = (e: PointerEvent) => {
    if (!active || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const { r, scale } = geometry(active.t);
    active.from = { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
    active.downAt = { x: e.clientX, y: e.clientY };
    active.measure.hidden = true;
  };
  const onUp = (e: PointerEvent) => {
    if (!active || e.button !== 0 || !active.downAt) return;
    e.preventDefault();
    e.stopPropagation();
    const moved = Math.hypot(e.clientX - active.downAt.x, e.clientY - active.downAt.y) > 3;
    active.downAt = null;
    if (moved) return; // a measured box stays until the next click or Alt is let go
    active.from = null;
    active.measure.hidden = true;
    if (active.copy) opts.onCopy(active.copy, active.copyWhat || 'colour');
    paint();
  };
  const onWheel = (e: WheelEvent) => {
    if (!active) return;
    e.preventDefault();
    stage.scrollTop += e.deltaY;
    stage.scrollLeft += e.deltaX;
    requestAnimationFrame(paint);
  };
  /** Over a frame, the page hears nothing: the frame's own document tells where the pointer is, and Alt. */
  const hooked = new WeakSet<Document>();
  const hookFrame = (f: HTMLIFrameElement) => {
    const doc = f.contentDocument;
    if (!doc || hooked.has(doc)) return;
    hooked.add(doc);
    doc.addEventListener('pointermove', (e) => {
      const r = f.getBoundingClientRect();
      const k = f.offsetWidth ? r.width / f.offsetWidth : 1;
      over = true;
      onMove({ clientX: r.left + e.clientX * k, clientY: r.top + e.clientY * k, altKey: e.altKey } as PointerEvent);
    });
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('keyup', onKey, true);
  };
  const onOver = (e: PointerEvent) => {
    if (e.target instanceof HTMLIFrameElement) hookFrame(e.target);
  };
  const onEnter = () => (over = true);
  const onLeave = () => (over = false);
  const block = (e: Event) => {
    if (active) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  stage.addEventListener('pointerover', onOver);
  stage.addEventListener('pointerenter', onEnter);
  stage.addEventListener('pointerleave', onLeave);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  window.addEventListener('blur', stop);
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('click', block, true);
  window.addEventListener('contextmenu', block, true);
  window.addEventListener('wheel', onWheel, { capture: true, passive: false });
  stage.addEventListener('scroll', () => active && requestAnimationFrame(paint), { passive: true });

  return {
    dispose() {
      stop();
      stage.removeEventListener('pointerover', onOver);
      stage.removeEventListener('pointerenter', onEnter);
      stage.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('blur', stop);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('click', block, true);
      window.removeEventListener('contextmenu', block, true);
      window.removeEventListener('wheel', onWheel, { capture: true });
    },
  };
}
