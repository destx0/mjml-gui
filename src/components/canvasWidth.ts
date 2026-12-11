/**
 * Canvas fidelity: each element compiles on its own (an MJML snippet), so
 * MJML would size it for a 600px body. The real space an element gets
 * comes from the email: the body's width, then every section, column, row
 * and box padding and border on the way down. The snippet's `<mj-body>` gets
 * that width, so images, buttons and columns compile at their real size.
 */
import type { Component } from 'grapesjs';

const DEFAULT_BODY = 600;

const px = (value: unknown): number | null => {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*(px)?\s*$/.exec(String(value ?? ''));
  return m ? Number(m[1]) : null;
};

/** Left + right of a CSS box shorthand (`10px 20px` → 40), with longhands winning. */
function sides(attrs: Record<string, any>, name: string): number {
  const parts = String(attrs[name] ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => px(p) ?? 0);
  // CSS order: top, right, bottom, left (right defaults to top, left to right).
  const r = parts[1] ?? parts[0] ?? 0;
  const l = parts[3] ?? r;
  const right = px(attrs[`${name}-right`]) ?? r;
  const left = px(attrs[`${name}-left`]) ?? l;
  return left + right;
}

/** Left + right border widths (`border`, `border-left`, `border-right`). */
function borders(attrs: Record<string, any>, name = 'border'): number {
  const w = (v: unknown) => {
    const m = /(\d+(?:\.\d+)?)px/.exec(String(v ?? ''));
    return m ? Number(m[1]) : 0;
  };
  const all = w(attrs[name]);
  const left = attrs[`${name}-left`] !== undefined ? w(attrs[`${name}-left`]) : all;
  const right = attrs[`${name}-right`] !== undefined ? w(attrs[`${name}-right`]) : all;
  return left + right;
}

/**
 * Attributes with the type's defaults under them. An element's own shorthand
 * (`padding="0 20px"`) replaces the default longhands (`padding-left: 0px`).
 */
const attrsOf = (cmp: Component): Record<string, any> => {
  const own = cmp.getAttributes() as Record<string, any>;
  const defaults = { ...(cmp.get('style-default') || {}) } as Record<string, any>;
  ['padding', 'inner-padding', 'border'].forEach((name) => {
    if (own[name] === undefined || own[name] === '') return;
    ['top', 'right', 'bottom', 'left'].forEach((side) => delete defaults[`${name}-${side}`]);
  });
  return { ...defaults, ...own };
};
const typeOf = (cmp?: Component) => String(cmp?.get('type') || '');
const isTemplateMarker = (cmp: Component) => typeOf(cmp) === 'mj-tpl' || typeOf(cmp) === 'mj-raw';

/** A width attribute (`50%`, `200px`) of `total`; null when unset. */
function sized(value: unknown, total: number): number | null {
  const v = String(value ?? '').trim();
  if (!v || v === 'auto') return null;
  if (v.endsWith('%')) return (total * parseFloat(v)) / 100;
  return px(v);
}

/** Content width inside `cmp` (what its children get), in px. */
export function contentWidth(cmp: Component | undefined): number {
  if (!cmp) return DEFAULT_BODY;
  const type = typeOf(cmp);
  const a = attrsOf(cmp);
  const parent = cmp.parent();
  switch (type) {
    case 'mj-body':
      return px(a.width) ?? DEFAULT_BODY;
    case 'wrapper':
    case 'mjml':
      return DEFAULT_BODY;
    case 'mj-wrapper':
    case 'mj-section':
    case 'mj-hero':
      return Math.max(0, contentWidth(parent) - sides(a, 'padding') - borders(a));
    case 'mj-group':
      return sized(a.width, contentWidth(parent)) ?? contentWidth(parent);
    case 'mj-column': {
      const outer = columnOuterWidth(cmp);
      return Math.max(0, outer - sides(a, 'padding') - borders(a));
    }
    case 'mah-row':
      return Math.max(0, contentWidth(parent) - sides(a, 'padding') - sides(a, 'inner-padding') - borders(a));
    case 'mah-box': {
      const room = contentWidth(parent) - sides(a, 'padding');
      const own = sized(a.width, room) ?? room;
      return Math.max(0, Math.min(own, room) - borders(a) - sides(a, 'inner-padding'));
    }
    case 'mj-icon-card':
      return Math.max(0, contentWidth(parent) - sides(a, 'padding') - sides(a, 'inner-padding') - borders(a));
    default:
      return contentWidth(parent);
  }
}

/** A column's width before its own padding: its share of the section, group or row. */
function columnOuterWidth(col: Component): number {
  const parent = col.parent();
  const total = contentWidth(parent);
  const siblings = (parent?.components().models || []).filter((c: Component) => !isTemplateMarker(c)) as Component[];
  const own = sized(col.getAttributes().width, total);
  if (typeOf(parent) === 'mah-row') {
    const gap = px(parent!.getAttributes().gap) ?? 12;
    const room = total - gap * Math.max(0, siblings.length - 1);
    if (own !== null) return Math.min(own, room);
    // Fill columns share what fixed ones leave.
    const fixed = siblings.filter((c) => c !== col && sized(c.getAttributes().width, total) !== null);
    const taken = fixed.reduce((sum, c) => sum + (sized(c.getAttributes().width, total) || 0), 0);
    return Math.max(0, (room - taken) / Math.max(1, siblings.length - fixed.length));
  }
  if (own !== null) return own;
  return total / Math.max(1, siblings.filter((c) => typeOf(c) === 'mj-column' || typeOf(c) === 'mj-group').length);
}

/** Space an element's own snippet has: its container's content width. */
export function canvasWidthFor(cmp: Component): number {
  // Directly in a row, an element is a slot: its share of the row.
  if (typeOf(cmp.parent()) === 'mah-row') return Math.max(1, Math.round(columnOuterWidth(cmp)));
  // Content sits in the nearest container; anything between (a social
  // group, an accordion) takes the full width there.
  const CONTAINERS = new Set(['mj-column', 'mj-hero', 'mah-box', 'mah-row', 'mj-icon-card', 'mj-body', 'mj-wrapper', 'mj-section']);
  let node = cmp.parent();
  while (node && !CONTAINERS.has(typeOf(node))) node = node.parent();
  return Math.max(1, Math.round(contentWidth(node)));
}

/**
 * Give a canvas snippet's `<mj-body>` the real width, when the snippet
 * doesn't set one (an image's `width="auto"`, a section's real body tag).
 * A column snippet (`<mj-section …><mj-column>`) gets its section's outer
 * width; anything else its container's content width.
 */
export function withCanvasWidth(mjml: string, cmp: Component): string {
  const body = /<mj-body\b([^>]*)>/.exec(mjml);
  if (!body || /\swidth=/.test(body[1])) return mjml;
  const type = typeOf(cmp);
  let width: number;
  if (type === 'mj-column' || type === 'mj-group') {
    const section = cmp.parent();
    if (typeOf(section) !== 'mj-section') return mjml;
    width = Math.round(contentWidth(section!.parent()));
  } else if (/^<mjml>\s*<mj-body\b[^>]*>\s*<mj-(column|hero)\b/.test(mjml)) {
    width = canvasWidthFor(cmp);
  } else return mjml;
  if (!(width > 0) || width === DEFAULT_BODY) return mjml;
  return `${mjml.slice(0, body.index)}<mj-body width="${width}px"${body[1]}>${mjml.slice(body.index + body[0].length)}`;
}
