/**
 * Measuring over Studio's preview, while Alt is held with the pointer on it
 * (no zoom, no colours: sizes and spacing only):
 * - the element under the pointer with its box model as DevTools draws it:
 *   margin, border, padding and content, the padding and margin of each side
 *   written in its band, and its tag and size above it;
 * - the distances from it to the picked element (DevTools' selection, the
 *   Inspect pick or an Alt+click: one selection for all of them), or, with
 *   nothing picked, to the element it sits in;
 * - Alt+click picks the element under the pointer (DevTools selects it too,
 *   the code shows it); Alt+drag measures a box.
 * All in email pixels, whatever the preview's zoom. Nothing reaches the
 * email meanwhile (no link opens, nothing selects).
 * A real Word/Outlook render is a picture: there only Alt+drag measures.
 */

export interface MeasureTarget {
  /** The emulated client's frame, or a real client's picture. */
  el: HTMLIFrameElement | HTMLImageElement;
}

export interface MeasureToolsOptions {
  cls: string;
  /** The preview's scroller: Alt with the pointer over it starts the tools. */
  stage: HTMLElement;
  target: () => MeasureTarget | null;
  /** The element picked in DevTools / Inspect / by Alt+click (null: none): distances are measured from it. */
  selected: () => Element | null;
  /** Alt+click picked this element. */
  onPick: (el: Element) => void;
  /** Alt is over this element (null: over nothing, or Alt let go). */
  onHover?: (el: Element | null) => void;
}

export interface MeasureTools {
  /** The picked element changed elsewhere (DevTools): draw again if Alt is held. */
  repaint: () => void;
  dispose: () => void;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A distance to draw: from (x1, y1) to (x2, y2), `px` long (email pixels). */
export interface Gap {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  px: number;
}

const within = (a: Box, b: Box) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;

/**
 * The distances between two boxes: one inside the other, from each side of
 * the inner one to the outer one's; side by side, the gap between them
 * (across, and up or down). Nothing under half a pixel.
 */
export function gapsBetween(a: Box, b: Box): Gap[] {
  const out: Gap[] = [];
  const push = (x1: number, y1: number, x2: number, y2: number) => {
    const px = Math.abs(x2 - x1) + Math.abs(y2 - y1);
    if (px >= 0.5) out.push({ x1, y1, x2, y2, px });
  };
  if (within(a, b) || within(b, a)) {
    const [i, o] = within(a, b) ? [a, b] : [b, a];
    const cx = (i.left + i.right) / 2;
    const cy = (i.top + i.bottom) / 2;
    push(o.left, cy, i.left, cy);
    push(i.right, cy, o.right, cy);
    push(cx, o.top, cx, i.top);
    push(cx, i.bottom, cx, o.bottom);
    return out;
  }
  if (a.right <= b.left || b.right <= a.left) {
    const [l, r] = a.right <= b.left ? [a, b] : [b, a];
    const top = Math.max(l.top, r.top);
    const bottom = Math.min(l.bottom, r.bottom);
    const y = top < bottom ? (top + bottom) / 2 : (a.top + a.bottom) / 2;
    push(l.right, y, r.left, y);
  }
  if (a.bottom <= b.top || b.bottom <= a.top) {
    const [t, u] = a.bottom <= b.top ? [a, b] : [b, a];
    const left = Math.max(t.left, u.left);
    const right = Math.min(t.right, u.right);
    const x = left < right ? (left + right) / 2 : (a.left + a.right) / 2;
    push(x, t.bottom, x, u.top);
  }
  // Overlapping without one holding the other: the distances between their matching sides.
  if (!out.length && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)) {
    const cy = (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2;
    const cx = (Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2;
    push(Math.min(a.left, b.left), cy, Math.max(a.left, b.left), cy);
    push(Math.min(a.right, b.right), cy, Math.max(a.right, b.right), cy);
    push(cx, Math.min(a.top, b.top), cx, Math.max(a.top, b.top));
    push(cx, Math.min(a.bottom, b.bottom), cx, Math.max(a.bottom, b.bottom));
  }
  return out;
}

/** `12`, `12.5`: what a distance reads as. */
export const pxText = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return String(Number.isInteger(r) ? r : r.toFixed(1));
};

/** `<td.cta>`-like name of an element (without the tools' own attributes). */
function nameOf(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const id = el.id && !/^yiv\d+$/.test(el.id) ? `#${el.id}` : '';
  const cls = Array.from(el.classList).filter((c) => !/^x_|^yiv/.test(c))[0];
  return `${tag}${id}${cls ? `.${cls}` : ''}`;
}

interface Sides {
  t: number;
  r: number;
  b: number;
  l: number;
}

export function createMeasureTools(opts: MeasureToolsOptions): MeasureTools {
  const c = `${opts.cls}-ms`;
  const { stage } = opts;
  let over = false;
  let last: { x: number; y: number } | null = null;
  let hovered: Element | null = null;
  let active: {
    t: MeasureTarget;
    layer: HTMLElement;
    /** Redrawn on every move. */
    marks: HTMLElement;
    measure: HTMLElement;
    from: { x: number; y: number } | null;
    downAt: { x: number; y: number } | null;
  } | null = null;

  const div = (cls: string, text = '') => {
    const d = document.createElement('div');
    d.className = cls;
    if (text) d.textContent = text;
    return d;
  };
  const place = (el: HTMLElement, left: number, top: number, width: number, height: number) => {
    Object.assign(el.style, { left: `${left}px`, top: `${top}px`, width: `${Math.max(0, width)}px`, height: `${Math.max(0, height)}px` });
  };
  /** The target's place on screen and its scale (screen px per email px). */
  const geometry = (t: MeasureTarget) => {
    const r = t.el.getBoundingClientRect();
    const natural = t.el instanceof HTMLImageElement ? t.el.naturalWidth || t.el.offsetWidth : t.el.offsetWidth;
    return { r, scale: natural ? r.width / natural : 1 };
  };

  const setHovered = (el: Element | null) => {
    if (el === hovered) return;
    hovered = el;
    opts.onHover?.(el);
  };

  const start = () => {
    if (active) return;
    const t = opts.target();
    if (!t) return;
    const layer = div(c);
    const marks = div(`${c}-marks`);
    const measure = div(`${c}-measure`);
    measure.hidden = true;
    // Over the preview while the tools are on: the pointer reaches them, not the email.
    const catcher = div(`${c}-catch`);
    const sr = stage.getBoundingClientRect();
    place(catcher, sr.left, sr.top, stage.clientWidth, stage.clientHeight);
    layer.append(catcher, marks, measure);
    // In the page's own layer (a full-screen page stacks above the body's children).
    (stage.closest('.mhw') ?? document.body).append(layer);
    stage.classList.add('is-measuring');
    active = { t, layer, marks, measure, from: null, downAt: null };
    paint();
  };
  const stop = () => {
    if (!active) return;
    active.layer.remove();
    active = null;
    stage.classList.remove('is-measuring');
    setHovered(null);
  };

  /** The element in the frame under the pointer (not the page itself). */
  const elementAt = (doc: Document, x: number, y: number): Element | null => {
    const el = doc.elementFromPoint(x, y);
    return el && el !== doc.documentElement && el !== doc.body ? el : null;
  };
  /** The element `el` sits in that has a box of its own (not just the same box again). */
  const container = (el: Element): Element | null => {
    const b = el.getBoundingClientRect();
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (p === el.ownerDocument.body || p === el.ownerDocument.documentElement) return null;
      const q = p.getBoundingClientRect();
      if (Math.abs(q.left - b.left) + Math.abs(q.top - b.top) + Math.abs(q.right - b.right) + Math.abs(q.bottom - b.bottom) >= 1) return p;
    }
    return null;
  };

  const paint = () => {
    if (!active || !last) return;
    const a = active;
    if (!a.t.el.isConnected) return stop();
    const { r, scale } = geometry(a.t);
    const inside = last.x >= r.left && last.x <= r.right && last.y >= r.top && last.y <= r.bottom;
    a.layer.classList.toggle('is-off', !inside);
    a.marks.replaceChildren();
    if (!inside) return setHovered(null);
    const ex = (last.x - r.left) / scale;
    const ey = (last.y - r.top) / scale;
    // Email px → screen.
    const sx = (x: number) => r.left + x * scale;
    const sy = (y: number) => r.top + y * scale;
    const frag = document.createDocumentFragment();
    const label = (cls: string, text: string, x: number, y: number) => {
      const l = div(`${c}-num ${cls}`, text);
      l.style.left = `${x}px`;
      l.style.top = `${y}px`;
      frag.append(l);
    };

    if (a.t.el instanceof HTMLIFrameElement) {
      const doc = a.t.el.contentDocument;
      const win = doc?.defaultView;
      const el = doc ? elementAt(doc, ex, ey) : null;
      setHovered(el);
      if (el && win) {
        const cs = win.getComputedStyle(el);
        const side = (p: string): Sides => ({
          t: parseFloat(cs.getPropertyValue(`${p}-top${p === 'border' ? '-width' : ''}`)) || 0,
          r: parseFloat(cs.getPropertyValue(`${p}-right${p === 'border' ? '-width' : ''}`)) || 0,
          b: parseFloat(cs.getPropertyValue(`${p}-bottom${p === 'border' ? '-width' : ''}`)) || 0,
          l: parseFloat(cs.getPropertyValue(`${p}-left${p === 'border' ? '-width' : ''}`)) || 0,
        });
        const m = side('margin');
        const bd = side('border');
        const pd = side('padding');
        const b = el.getBoundingClientRect();
        // The four boxes, from the margin in.
        const mBox = { left: b.left - m.l, top: b.top - m.t, right: b.right + m.r, bottom: b.bottom + m.b };
        const pBox = { left: b.left + bd.l, top: b.top + bd.t, right: b.right - bd.r, bottom: b.bottom - bd.b };
        const cBox = { left: pBox.left + pd.l, top: pBox.top + pd.t, right: pBox.right - pd.r, bottom: pBox.bottom - pd.b };
        const ring = (cls: string, box: Box, w: Sides) => {
          const d = div(`${c}-ring ${cls}`);
          place(d, sx(box.left), sy(box.top), (box.right - box.left) * scale, (box.bottom - box.top) * scale);
          d.style.borderWidth = `${w.t * scale}px ${w.r * scale}px ${w.b * scale}px ${w.l * scale}px`;
          frag.append(d);
        };
        if (m.t || m.r || m.b || m.l) ring('is-margin', mBox, { t: Math.max(0, m.t), r: Math.max(0, m.r), b: Math.max(0, m.b), l: Math.max(0, m.l) });
        if (bd.t || bd.r || bd.b || bd.l) ring('is-border', b, bd);
        if (pd.t || pd.r || pd.b || pd.l) ring('is-padding', pBox, pd);
        const content = div(`${c}-content`);
        place(content, sx(cBox.left), sy(cBox.top), (cBox.right - cBox.left) * scale, (cBox.bottom - cBox.top) * scale);
        frag.append(content);
        // Each side's padding and margin, written in its band.
        const bands = (w: Sides, outer: Box, inner: Box, cls: string) => {
          const midX = sx((inner.left + inner.right) / 2);
          const midY = sy((inner.top + inner.bottom) / 2);
          if (w.t >= 1) label(cls, pxText(w.t), midX, sy((outer.top + inner.top) / 2));
          if (w.b >= 1) label(cls, pxText(w.b), midX, sy((outer.bottom + inner.bottom) / 2));
          if (w.l >= 1) label(cls, pxText(w.l), sx((outer.left + inner.left) / 2), midY);
          if (w.r >= 1) label(cls, pxText(w.r), sx((outer.right + inner.right) / 2), midY);
        };
        bands(pd, pBox, cBox, 'is-padding');
        bands(m, mBox, b, 'is-margin');
        // Its name and size, above it (below when there's no room).
        const tag = div(`${c}-tag`);
        tag.innerHTML = `<b></b><span></span>`;
        tag.firstElementChild!.textContent = nameOf(el);
        tag.lastElementChild!.textContent = `${pxText(b.width)} × ${pxText(b.height)}`;
        const tagTop = sy(b.top) - 20;
        tag.style.left = `${Math.max(r.left, sx(b.left))}px`;
        tag.style.top = `${tagTop < r.top - 18 || tagTop < 0 ? sy(b.bottom) + 3 : tagTop}px`;
        frag.append(tag);

        // Distances: to the picked element, or to the one it sits in.
        const picked = opts.selected();
        const ref = picked && picked !== el && picked.isConnected && picked.ownerDocument === doc ? picked : container(el);
        if (ref) {
          const q = ref.getBoundingClientRect();
          const refBox = { left: q.left, top: q.top, right: q.right, bottom: q.bottom };
          const outline = div(`${c}-ref${ref === picked ? ' is-picked' : ''}`);
          place(outline, sx(refBox.left), sy(refBox.top), q.width * scale, q.height * scale);
          frag.append(outline);
          for (const g of gapsBetween({ left: b.left, top: b.top, right: b.right, bottom: b.bottom }, refBox)) {
            const line = div(`${c}-gap${g.y1 === g.y2 ? ' is-h' : ' is-v'}`);
            place(line, sx(Math.min(g.x1, g.x2)), sy(Math.min(g.y1, g.y2)), Math.abs(g.x2 - g.x1) * scale, Math.abs(g.y2 - g.y1) * scale);
            frag.append(line);
            label('is-gap', pxText(g.px), sx((g.x1 + g.x2) / 2), sy((g.y1 + g.y2) / 2));
          }
        }
      }
    } else setHovered(null);

    if (a.from) {
      const fx = sx(a.from.x);
      const fy = sy(a.from.y);
      place(a.measure, Math.min(fx, last.x), Math.min(fy, last.y), Math.abs(last.x - fx), Math.abs(last.y - fy));
      a.measure.hidden = false;
      a.measure.dataset.size = `${pxText(Math.abs(ex - a.from.x))} × ${pxText(Math.abs(ey - a.from.y))}`;
    }
    a.marks.append(frag);
  };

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
    // A click: pick what's under the pointer (DevTools and the code follow).
    if (hovered) opts.onPick(hovered);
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
  const onScroll = () => active && requestAnimationFrame(paint);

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
  stage.addEventListener('scroll', onScroll, { passive: true });

  return {
    repaint: () => active && paint(),
    dispose() {
      stop();
      stage.removeEventListener('pointerover', onOver);
      stage.removeEventListener('pointerenter', onEnter);
      stage.removeEventListener('pointerleave', onLeave);
      stage.removeEventListener('scroll', onScroll);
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
