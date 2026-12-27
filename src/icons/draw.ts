/** The few shapes the icon packs are drawn with, as path data and as elements. */

export type Point = readonly [number, number];

const n = (v: number) => String(Math.round(v * 100) / 100);

/** A box as path data, its corners rounded by `r`. Clockwise, like `disc`: several in one path add up. */
export function box(x: number, y: number, w: number, h: number, r = 0): string {
  if (!r) return `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;
  const a = (dx: number, dy: number) => `a${n(r)} ${n(r)} 0 0 1 ${n(dx)} ${n(dy)}`;
  return `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}${a(r, r)}v${n(h - 2 * r)}${a(-r, r)}h${n(2 * r - w)}${a(-r, -r)}v${n(2 * r - h)}${a(r, -r)}z`;
}

export const disc = (x: number, y: number, r: number): string => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-2 * r)} 0z`;

/** A line through `points` as a closed shape `w` wide with round ends: what is cut out of a filled icon. */
export function ribbon(points: Point[], w: number): string {
  const h = w / 2;
  const dirs = points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i];
    const len = Math.hypot(x - px, y - py);
    return [(x - px) / len, (y - py) / len] as const;
  });
  const side = (s: 1 | -1) =>
    points.map(([x, y], i) => {
      const a = dirs[Math.max(0, i - 1)];
      const b = dirs[Math.min(dirs.length - 1, i)];
      // The corner of the two offset lines (a mitre).
      const nx = a[1] + b[1];
      const ny = -a[0] - b[0];
      const k = (2 * h) / (nx * nx + ny * ny);
      return `${n(x + s * nx * k)} ${n(y + s * ny * k)}`;
    });
  const [left, right] = [side(1), side(-1).reverse()];
  const cap = `A${n(h)} ${n(h)} 0 0 1 `;
  return `M${left.join('L')}${cap}${right.join('L')}${cap}${left[0]}z`;
}

/** A plus as one shape: arms `r` long, `w` wide. */
export const cross = (x: number, y: number, r: number, w: number): string => {
  const h = w / 2;
  const a = r - h;
  return `M${n(x - h)} ${n(y - r)}h${n(w)}v${n(a)}h${n(a)}v${n(w)}h${n(-a)}v${n(a)}h${n(-w)}v${n(-a)}h${n(-a)}v${n(-w)}h${n(a)}z`;
};

/** The part that moves on hover (ui/feel.ts). */
export const moving = (body: string): string => `<g class="mj-m">${body}</g>`;

/** Corners as they come: no `rx`. */
export const squared = (body: string): string => body.replace(/ rx="[^"]*"/g, '');
