/**
 * Wireframe previews of .mah components for the Elements panel: the
 * component's own source drawn as an SVG sketch. Boxes are tinted cards,
 * `<img>` an image tile, text grey bars (headings thicker), links and
 * `<btn>` the accent colour, `<content />` a dashed drop area. Colours are
 * `currentColor` and `--mj-accent`, so the preview follows the theme.
 */
import { MahElement, MahNode, getAttr, isBlankText, isComponentUse } from '../ast';
import { parseMah } from '../parse';

export interface PreviewOptions {
  /** Source of a component used inside this one (`<Name>` or an include's src), for nested previews. */
  resolve?(node: MahElement): string | undefined;
}

/** Drawing width; the email's 560px content width maps onto it. */
const W = 160;
const SCALE = W / 560;
const MAX_H = 64;
const GAP = 3;
const MAX_LINES = 3;
const NEUTRAL = 'fill:currentColor';
const ACCENT = 'fill:var(--mj-accent, #a7c080)';
const HEADINGS: Record<string, number> = { h1: 30, h2: 24, h3: 20, h4: 18, h5: 16, h6: 14 };
const TEXT_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a', 'span', 'li', 'td', 'th', 'blockquote', 'label']);

interface Ctx {
  opts: PreviewOptions;
  depth: number;
  align: 'left' | 'center' | 'right';
}

/** Something laid out at a width: its height, and how to draw it at (x, y). */
interface Laid {
  h: number;
  /** Natural width (images, buttons, short text); undefined fills the width. */
  w?: number;
  draw(x: number, y: number): string;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const rect = (x: number, y: number, w: number, h: number, style: string, extra = '') =>
  `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(Math.max(w, 0.5))}" height="${r1(Math.max(h, 0.5))}" style="${style}"${extra}/>`;
const px = (v: string | null | undefined): number | undefined => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(px)?\s*$/.exec(String(v ?? ''));
  return m ? Number(m[1]) : undefined;
};
const classes = (n: MahElement) => String(getAttr(n, 'class') || '').split(/\s+/).filter(Boolean);
const elementsOf = (nodes: MahNode[]) => nodes.filter((c): c is MahElement => c.type === 'element');
const empty: Laid = { h: 0, draw: () => '' };

/** Visible text of nodes, with props and Velocity references standing in as words. */
function textOf(nodes: MahNode[]): string {
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text') out += n.value;
    else if (n.type === 'element') out += ' ' + textOf(n.children) + ' ';
  }
  return out
    .replace(/\{\{[^}]*\}\}/g, 'Lorem ipsum dolor sit amet')
    .replace(/\$!?\{?[\w.]+(\([^)]*\))?\}?/g, 'value')
    .replace(/&[a-z]+;|&#\d+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Font size (px) of a text element, from its tag or an `fs-NN` class. */
function fontSize(n: MahElement): number {
  const fs = classes(n)
    .map((c) => /^fs-(\d+)/.exec(c))
    .find(Boolean);
  return fs ? Number(fs![1]) : HEADINGS[n.name] ?? 16;
}

/** Text as rounded bars: up to three lines, the last one shorter. */
function textBlock(n: MahElement, w: number, ctx: Ctx, link = false): Laid {
  const text = textOf(n.children);
  if (!text) return empty;
  const size = fontSize(n);
  const t = Math.min(5.5, Math.max(2, size * 0.17));
  const strong = size >= 20 || n.name.startsWith('h') || classes(n).includes('bold');
  const isLink = link || n.name === 'a' || (elementsOf(n.children).length === 1 && elementsOf(n.children)[0].name === 'a' && textOf(n.children) === textOf(elementsOf(n.children)[0].children));
  const perLine = Math.max(4, Math.floor(w / (t * 0.85)));
  const total = Math.ceil(text.length / perLine);
  const lines = Math.min(MAX_LINES, total);
  const lineH = t * 2;
  const widths = Array.from({ length: lines }, (_, i) => {
    if (i < lines - 1) return w;
    if (total > MAX_LINES) return w * 0.6;
    const rest = text.length - (lines - 1) * perLine;
    return Math.max(Math.min(w, 8), (rest / perLine) * w);
  });
  const natural = lines === 1 ? widths[0] : undefined;
  const style = `${isLink ? ACCENT : NEUTRAL};fill-opacity:${isLink ? 0.9 : strong ? 0.7 : 0.4}`;
  return {
    h: lines * lineH - (lineH - t),
    w: natural,
    draw: (x, y) =>
      widths
        .map((lw, i) => {
          const dx = ctx.align === 'center' ? (w - lw) / 2 : ctx.align === 'right' ? w - lw : 0;
          return rect(x + dx, y + i * lineH, lw, t, style, ` rx="${r1(t / 2)}"`);
        })
        .join(''),
  };
}

function image(n: MahElement, w: number): Laid {
  const iw = px(getAttr(n, 'width'));
  const ih = px(getAttr(n, 'height'));
  const width = Math.min(w, iw ? Math.max(4, iw * SCALE) : w);
  const height = iw && ih ? (width * ih) / iw : iw ? width : Math.min(width * 0.5, 40);
  return {
    h: height,
    w: width,
    draw: (x, y) => {
      let out = rect(x, y, width, height, `${NEUTRAL};fill-opacity:0.2`, ` rx="${r1(Math.min(3, width / 4))}"`);
      // A sun and a hill when there's room.
      if (width >= 12 && height >= 10) {
        const s = Math.min(width, height);
        out += `<circle cx="${r1(x + width * 0.32)}" cy="${r1(y + height * 0.34)}" r="${r1(s * 0.09)}" style="${NEUTRAL};fill-opacity:0.35"/>`;
        out += `<path d="M${r1(x + width * 0.14)} ${r1(y + height * 0.8)} L${r1(x + width * 0.42)} ${r1(y + height * 0.5)} L${r1(x + width * 0.6)} ${r1(y + height * 0.66)} L${r1(x + width * 0.72)} ${r1(y + height * 0.56)} L${r1(x + width * 0.86)} ${r1(y + height * 0.8)} Z" style="${NEUTRAL};fill-opacity:0.35"/>`;
      }
      return out;
    },
  };
}

/** Vertical stack of a node list. */
function stack(nodes: MahNode[], w: number, ctx: Ctx): Laid {
  const items = nodes
    .filter((n) => n.type === 'element' || (n.type === 'text' && !isBlankText(n)))
    .map((n) => (n.type === 'element' ? layout(n, w, ctx) : textBlock({ type: 'element', name: 'p', attrs: [], children: [n] }, w, ctx)))
    .filter((l) => l.h > 0);
  if (!items.length) return empty;
  const h = items.reduce((s, l) => s + l.h, 0) + GAP * (items.length - 1);
  const natural = items.length === 1 ? items[0].w : undefined;
  return {
    h,
    w: natural,
    draw: (x, y) => {
      let out = '';
      let at = y;
      for (const l of items) {
        const dx = l.w !== undefined && ctx.align !== 'left' ? (ctx.align === 'center' ? (w - l.w) / 2 : w - l.w) : 0;
        out += l.draw(x + dx, at);
        at += l.h + GAP;
      }
      return out;
    },
  };
}

/** `<box>` / `<section>`: a tinted card around its content. */
function card(n: MahElement, w: number, ctx: Ctx, opacity: number): Laid {
  const pad = 5;
  const align = (getAttr(n, 'align') as Ctx['align']) || ctx.align;
  const inner = stack(n.children, w - pad * 2, { ...ctx, align });
  if (!inner.h) return empty;
  return {
    h: inner.h + pad * 2,
    draw: (x, y) => rect(x, y, w, inner.h + pad * 2, `${NEUTRAL};fill-opacity:${opacity}`, ' rx="3"') + inner.draw(x + pad, y + pad),
  };
}

/** `<row>`: columns side by side; fixed widths scale, the rest share what's left. */
function row(n: MahElement, w: number, ctx: Ctx): Laid {
  const cols = elementsOf(n.children);
  if (!cols.length) return empty;
  const gap = Math.min(6, Math.max(2, (px(getAttr(n, 'gap')) ?? 10) * SCALE));
  const auto = getAttr(n, 'width') === 'auto';
  const valign = String(getAttr(n, 'valign') || 'top');
  const avail = w - gap * (cols.length - 1);
  const fixed = cols.map((c) => {
    const cw = String(getAttr(c, 'width') || '');
    if (/%$/.test(cw)) return (avail * parseFloat(cw)) / 100;
    const v = px(cw);
    return v !== undefined ? Math.min(avail * 0.45, Math.max(3, v * SCALE)) : undefined;
  });
  let widths: number[];
  if (auto) {
    // Each column as wide as what it holds.
    widths = cols.map((c, i) => fixed[i] ?? Math.min(avail / cols.length, stack(c.children, avail / cols.length, ctx).w ?? avail / cols.length));
  } else {
    const used = fixed.reduce<number>((s, v) => s + (v ?? 0), 0);
    const flex = fixed.filter((v) => v === undefined).length;
    widths = fixed.map((v) => v ?? Math.max(8, (avail - used) / Math.max(1, flex)));
  }
  const laid = cols.map((c, i) => (c.name === 'col' ? stack(c.children, widths[i], ctx) : layout(c, widths[i], ctx)));
  const h = Math.max(...laid.map((l) => l.h));
  const total = widths.reduce((s, v) => s + v, 0) + gap * (cols.length - 1);
  const rowAlign = String(getAttr(n, 'align') || (auto ? ctx.align : 'left'));
  return {
    h,
    w: auto ? total : undefined,
    draw: (x, y) => {
      let at = x + (auto && rowAlign === 'center' ? (w - total) / 2 : auto && rowAlign === 'right' ? w - total : 0);
      return laid
        .map((l, i) => {
          const dy = valign === 'middle' ? (h - l.h) / 2 : valign === 'bottom' ? h - l.h : 0;
          const out = l.draw(at, y + dy);
          at += widths[i] + gap;
          return out;
        })
        .join('');
    },
  };
}

function layout(n: MahElement, w: number, ctx: Ctx): Laid {
  if (isComponentUse(n)) {
    const src = ctx.depth < 3 ? ctx.opts.resolve?.(n) : undefined;
    if (src !== undefined) return stack(parseMah(src).doc.children, w, { ...ctx, depth: ctx.depth + 1 });
    return { h: 12, draw: (x, y) => rect(x, y, w, 12, `${NEUTRAL};fill-opacity:0.06;stroke:currentColor;stroke-opacity:0.4;stroke-width:0.6;stroke-dasharray:2 2`, ' rx="2"') };
  }
  switch (n.name) {
    case 'head':
    case 'style':
    case 'script':
    case 'title':
    case 'meta':
    case 'link':
    case 'br':
      return empty;
    case 'section':
      return card(n, w, ctx, 0.05);
    case 'box':
      return card(n, w, ctx, 0.1);
    case 'row':
      return row(n, w, ctx);
    case 'col':
    case 'body':
      return stack(n.children, w, ctx);
    case 'img':
      return image(n, w);
    case 'hr':
      return { h: 1, draw: (x, y) => rect(x, y, w, 0.8, `${NEUTRAL};fill-opacity:0.3`) };
    case 'btn': {
      const bw = Math.min(w, 56);
      return { h: 10, w: bw, draw: (x, y) => rect(x, y, bw, 10, ACCENT, ' rx="5"') + rect(x + bw * 0.25, y + 4, bw * 0.5, 2, 'fill:var(--mj-bg, #fff);fill-opacity:0.8', ' rx="1"') };
    }
    case 'content': {
      // Fallback content: drawn inside the dashed drop area.
      if (n.children.some((c) => c.type === 'element' || (c.type === 'text' && !isBlankText(c)))) {
        const inner = stack(n.children, w - 6, ctx);
        if (inner.h) {
          return {
            h: inner.h + 6,
            draw: (x, y) =>
              rect(x + 0.3, y + 0.3, w - 0.6, inner.h + 5.4, 'fill:none;stroke:var(--mj-accent, #a7c080);stroke-width:0.7;stroke-dasharray:2.5 2', ' rx="2"') +
              inner.draw(x + 3, y + 3),
          };
        }
      }
      return {
        h: 12,
        draw: (x, y) =>
          rect(x + 0.3, y + 0.3, w - 0.6, 11.4, 'fill:none;stroke:var(--mj-accent, #a7c080);stroke-width:0.7;stroke-dasharray:2.5 2', ' rx="2"') +
          rect(x + w / 2 - 3, y + 5.6, 6, 0.8, ACCENT) +
          rect(x + w / 2 - 0.4, y + 3, 0.8, 6, ACCENT),
      };
    }
    case 'ul':
    case 'ol': {
      // Items may come through a `<content>` area (its fallback `<li>`s).
      const items = elementsOf(n.children)
        .flatMap((c) => (c.name === 'content' ? elementsOf(c.children) : [c]))
        .slice(0, MAX_LINES);
      const lines = items.map((li) => textBlock(li, w - 5, ctx));
      const h = lines.reduce((s, l) => s + l.h, 0) + GAP * Math.max(0, lines.length - 1);
      return {
        h,
        draw: (x, y) => {
          let at = y;
          return lines
            .map((l) => {
              const out = `<circle cx="${r1(x + 1.4)}" cy="${r1(at + 1.4)}" r="1.2" style="${NEUTRAL};fill-opacity:0.5"/>` + l.draw(x + 5, at);
              at += l.h + GAP;
              return out;
            })
            .join('');
        },
      };
    }
  }
  const kids = n.children.filter((c) => c.type === 'element' || (c.type === 'text' && !isBlankText(c)));
  // A coloured dot or swatch: an empty element with a background.
  const bg = /background(?:-color)?\s*:\s*([^;]+)/i.exec(String(getAttr(n, 'style') || ''))?.[1]?.trim();
  if (!kids.length && bg) {
    const size = Math.min(w, 6);
    const literal = /^#[0-9a-f]{3,8}$|^rgb/i.test(bg) ? `fill:${bg}` : ACCENT;
    return { h: size, w: size, draw: (x, y) => `<circle cx="${r1(x + size / 2)}" cy="${r1(y + size / 2)}" r="${r1(size / 2)}" style="${literal}"/>` };
  }
  const hasText = n.children.some((c) => c.type === 'text' && c.value.trim());
  if (hasText || (TEXT_TAGS.has(n.name) && !elementsOf(n.children).some((c) => c.name === 'img' || c.name === 'row' || c.name === 'box'))) {
    return textBlock(n, w, ctx);
  }
  return stack(n.children, w, ctx);
}

let uid = 0;

/** An SVG wireframe of a component's source, or '' when there's nothing to draw. */
export function componentPreviewSvg(src: string, opts: PreviewOptions = {}): string {
  const nodes = parseMah(src).doc.children;
  const laid = stack(nodes, W - 8, { opts, depth: 0, align: 'left' });
  if (!laid.h) return '';
  const full = laid.h + 8;
  const h = Math.min(full, MAX_H);
  const id = `mahpv${++uid}`;
  // Taller than the frame: fade out at the bottom.
  const fade =
    full > MAX_H
      ? `<defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0.7" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${r1(h)}"><rect width="${W}" height="${r1(h)}" fill="url(#${id}g)"/></mask></defs>`
      : '';
  return `<svg class="mah-cmp-preview" viewBox="0 0 ${W} ${r1(h)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${fade}<g${fade ? ` mask="url(#${id}m)"` : ''}>${laid.draw(4, 4)}</g></svg>`;
}
