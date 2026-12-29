/**
 * The artworks, each drawn twice: wide, for under the preview, and small, for
 * the side panel. A narrow preview cuts the wide one off on both sides, a
 * little more on the left (index.ts): what it is about stands from 650 to 1150.
 */
import type { OmarchyThemePalette } from '../themesData';
import type { FootArtId } from './arts';
import { type Inks, disc, faint, inksOf, land, layer, line, pen, trail } from './draw';

export const ART_HEIGHT = 220;
export const ART_WIDTH = { wide: 1600, panel: 480 } as const;
export type ArtSize = keyof typeof ART_WIDTH;

type Scene = (c: Inks, wide: boolean) => string[];
const H = ART_HEIGHT;
const W = ART_WIDTH.wide;
const w = ART_WIDTH.panel;

const valley: Scene = (c, wide) => {
  const p = pen(c);
  return wide
    ? [
        faint(0.55, ...[70, 420, 700, 980, 1290, 1540].map((x, i) => p.peak(x, 92 + (i % 3) * 12, 120, 190, false, c.far))),
        layer(p.peak(230, 66, 150, 200), p.peak(860, 82, 130, 200), p.peak(1230, 58, 160, 200)),
        layer(land(W, H, [150, 138, 158, 142, 160, 146, 154], c.hill)),
        layer(p.house(520, 156, 40, c.cream, c.warm), p.house(478, 160, 30, p.lit(c.ground, 0.4), p.shade(c.warm)), p.house(574, 159, 32, p.lit(c.warm, 0.6), c.peak), ...[330, 352, 660, 820, 1010, 1030].map((x, i) => p.pine(x, 152 + (i % 2) * 4, 30 + (i % 3) * 7))),
        layer(land(W, H, [180, 172, 184, 176, 188, 176, 182], c.near)),
        trail([[540, 158], [520, 172], [580, 186], [540, 204], [480, 224]], c.cream),
        trail([[1096, 118], [1040, 74], [950, 48], [830, 46]], c.thread),
        layer(p.letter(806, 46, 32, -12)),
        layer(p.letter(980, 58, 23, -6)),
        layer(land(W, H, [206, 200, 208, 202, 210, 202, 206], c.ground)),
        layer(p.letterbox(1110, 212, 0.86), p.pine(60, 216, 100), p.pine(112, 218, 66), p.pine(700, 214, 74), p.pine(738, 216, 50), p.pine(1500, 216, 96), p.pine(1548, 218, 124), p.pine(1330, 214, 58)),
      ]
    : [
        layer(p.peak(150, 78, 96, 200), p.peak(330, 92, 90, 200)),
        layer(land(w, H, [154, 142, 150, 156], c.hill)),
        layer(p.house(226, 152, 36, c.cream, c.warm), p.house(188, 154, 26, p.lit(c.ground, 0.4), p.shade(c.warm)), p.house(272, 154, 29, p.lit(c.warm, 0.6), c.peak)),
        layer(land(w, H, [178, 170, 172, 178], c.near)),
        trail([[243, 154], [228, 166], [262, 180], [226, 198], [190, 224]], c.cream),
        layer(land(w, H, [204, 210, 206, 202], c.ground)),
        trail([[226, 200], [205, 212], [190, 224]], c.cream),
        layer(p.pine(154, 212, 70), p.pine(180, 216, 42), p.pine(326, 212, 62), p.pine(60, 214, 80), p.pine(420, 214, 86)),
      ];
};

const camp: Scene = (c, wide) => {
  const p = pen(c);
  return wide
    ? [
        faint(0.55, ...[180, 520, 800, 1100, 1420].map((x, i) => p.peak(x, 86 + (i % 2) * 18, 150, 190, false, c.far))),
        layer(p.orb(690, 58, 22)),
        layer(p.peak(360, 60, 170, 200), p.peak(960, 48, 180, 200), p.peak(1450, 80, 140, 200)),
        layer(land(W, H, [160, 148, 166, 150, 162, 150, 160], c.hill)),
        layer(...[60, 90, 128, 470, 500, 620, 650, 1230, 1262, 1290, 1400].map((x, i) => p.pine(x, 162, 34 + ((i * 7) % 20)))),
        layer(land(W, H, [190, 184, 194, 186, 192, 186, 190], c.ground)),
        layer(p.tent(1060, 206, 88), p.tent(430, 204, 62)),
        p.fire(950, 208, 1),
        layer(p.walker(896, 206, 1.1, c.rose), p.pine(30, 216, 110), p.pine(250, 214, 80), p.pine(286, 216, 56), p.pine(760, 214, 92), p.pine(800, 216, 60), p.pine(1220, 214, 84), p.pine(1540, 218, 128)),
      ]
    : [
        layer(p.peak(200, 74, 110, 200), p.peak(330, 100, 90, 200)),
        layer(land(w, H, [158, 150, 154, 160], c.hill)),
        layer(...[60, 100, 176, 200, 310, 380, 420].map((x, i) => p.pine(x, 160, 30 + ((i * 7) % 18)))),
        layer(land(w, H, [186, 182, 184, 188], c.ground)),
        layer(p.tent(268, 202, 66)),
        p.fire(200, 206, 0.8),
        layer(p.pine(156, 212, 78), p.pine(344, 214, 70), p.pine(40, 216, 90), p.pine(440, 216, 96)),
      ];
};

const lake: Scene = (c, wide) => {
  const p = pen(c);
  const sheen = (list: [number, number, number][]) => list.map(([x, y, l]) => line(`M${x} ${y}h${l}`, c.cream, 1.6, ' opacity=".35"')).join('');
  /** A crown's colour on the water. */
  const mirror = (x: number, y: number, r: number, fill: string) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.42}" fill="${fill}" opacity=".28"/>`;
  return wide
    ? [
        layer(p.orb(880, 132, 34)),
        faint(0.8, land(W, H, [128, 112, 136, 118, 138, 114, 130], c.far)),
        layer(land(W, H, [146, 138, 150, 142, 148, 138, 146], c.peak)),
        layer(land(W, H, [162, 162, 162, 162], c.water)),
        mirror(470, 180, 46, c.warm) + mirror(1180, 184, 50, c.rose) + mirror(1040, 172, 24, c.glow) + mirror(880, 176, 40, c.glow),
        sheen([[120, 176, 60], [600, 172, 90], [700, 190, 50], [820, 182, 34], [930, 178, 60], [1240, 174, 70], [1400, 188, 60]]),
        layer(p.tree(430, 166, 26, c.warm), p.tree(490, 164, 18, c.glow), p.tree(1040, 164, 17, c.glow), p.tree(1180, 168, 30, c.rose), p.tree(1128, 165, 20, c.warm)),
        layer(p.boat(770, 192, 0.8)),
        layer(land(W, H, [186, 204, 226, 232, 230, 222, 204, 190], c.ground)),
        layer(p.tree(90, 206, 40, c.warm), p.tree(172, 208, 27, c.rose), p.tree(1500, 208, 42, c.warm), p.tree(1420, 212, 26, c.glow)),
      ]
    : [
        layer(p.orb(240, 128, 24)),
        layer(land(w, H, [140, 130, 142, 132], c.peak)),
        layer(land(w, H, [154, 154, 154], c.water)),
        mirror(186, 168, 24, c.warm) + mirror(312, 170, 22, c.rose) + mirror(240, 164, 26, c.glow),
        sheen([[90, 170, 40], [216, 176, 30], [270, 186, 40], [360, 168, 40]]),
        layer(p.tree(180, 158, 18, c.warm), p.tree(312, 158, 20, c.rose), p.tree(340, 157, 13, c.glow), p.tree(90, 158, 20, c.glow)),
        layer(p.boat(248, 188, 0.6)),
        layer(land(w, H, [190, 206, 226, 204, 192], c.ground)),
        layer(p.tree(40, 206, 30, c.rose), p.tree(440, 206, 32, c.warm)),
      ];
};

const hills: Scene = (c, wide) => {
  const p = pen(c);
  const a = p.lit(c.peak, 0.16);
  const kite = (x: number, y: number, k: number) => `<g transform="translate(${x} ${y}) rotate(18) scale(${k})"><path d="M0-22L14 0 0 22-14 0Z" fill="${c.rose}"/><path d="M0-22L14 0H-14Z" fill="${c.warm}"/></g>`;
  /** Flowers in the grass, thicker near the front. */
  const flowers = (width: number, count: number, top: number) =>
    Array.from({ length: count }, (_, i) => {
      const t = ((i * 37) % 23) / 22;
      return disc((i * width * 0.618) % width, top + t * (H - top - 4), 1.2 + t * 1.3, [c.cream, c.rose, c.glow, c.warm][i % 4]);
    }).join('');
  return wide
    ? [
        layer(p.cloud(560, 62, 90), p.cloud(1320, 46, 70)),
        faint(0.7, land(W, H, [120, 98, 124, 100, 118, 92, 116], c.far)),
        layer(land(W, H, [140, 128, 112, 140, 124, 138, 120], a)),
        layer(...[300, 322, 540, 1240, 1262, 1290].map((x, i) => p.tree(x, 128 + (i % 2) * 3, 7 + (i % 3)))),
        layer(land(W, H, [160, 150, 162, 142, 136, 158, 150], c.hill)),
        layer(p.house(410, 160, 30, c.cream, c.rose), p.tree(456, 160, 12)),
        layer(land(W, H, [186, 180, 188, 174, 160, 178, 188], c.near)),
        line('M1072 146C1020 110 960 90 890 60', c.thread, 1.2, ' opacity=".7"'),
        line('M880 74C890 90 872 98 884 112S872 128 880 138', c.rose, 1.6),
        layer(kite(884, 52, 1)),
        layer(p.walker(1076, 166, 1.2)),
        layer(land(W, H, [206, 198, 206, 200, 194, 200, 208], c.ground)),
        flowers(W, 110, 202),
      ]
    : [
        layer(p.cloud(320, 62, 50)),
        layer(land(w, H, [128, 112, 126, 116], a)),
        layer(...[170, 184, 330, 90].map((x, i) => p.tree(x, 118 + (i % 2) * 2, 6 + (i % 3)))),
        layer(land(w, H, [156, 146, 140, 154], c.hill)),
        layer(land(w, H, [184, 174, 164, 180], c.near)),
        line('M290 156C270 128 240 110 204 92', c.thread, 1, ' opacity=".7"'),
        line('M196 102C204 112 192 120 200 130', c.rose, 1.4),
        layer(kite(200, 84, 0.7)),
        layer(p.walker(293, 172, 1)),
        layer(land(w, H, [202, 196, 194, 200], c.ground)),
        flowers(w, 44, 200),
      ];
};

const harbour: Scene = (c, wide) => {
  const p = pen(c);
  const waves = (width: number, y: number, fill: string, shift: number) => {
    let d = `M${-40 + shift} ${y}`;
    for (let x = -40 + shift; x < width + 40; x += 40) d += 'q10-9 20 0t20 0';
    return `<path d="${d}V${H + 10}H-40Z" fill="${fill}"/>`;
  };
  const gull = (x: number, y: number, s: number) => line(`M${x - s} ${y - s * 0.4}Q${x - s * 0.4} ${y - s * 0.7} ${x} ${y}Q${x + s * 0.4} ${y - s * 0.7} ${x + s} ${y - s * 0.4}`, c.thread, 1.8, ' opacity=".8"');
  return wide
    ? [
        layer(p.orb(520, 116, 28)),
        faint(0.7, land(W, H, [158, 140, 160, 158, 160, 144, 156], c.far)),
        gull(760, 58, 9) + gull(800, 74, 7) + gull(930, 50, 8) + gull(300, 70, 8),
        layer(waves(W, 162, p.lit(c.water, 0.12), 0)),
        layer(p.boat(660, 176, 0.95), p.boat(290, 172, 0.6), p.boat(890, 172, 0.55)),
        layer(waves(W, 180, c.water, 14)),
        layer(land(W, H, [250, 250, 250, 250, 236, 190, 176, 188, 184], c.ground)),
        layer(p.lighthouse(1110, 192, 1), p.house(1152, 190, 36, c.cream, c.rose), p.pine(1230, 186, 50), p.pine(1500, 190, 70), p.pine(1540, 192, 50)),
        layer(waves(W, 200, p.shade(c.water, 0.2), 4)),
      ]
    : [
        layer(p.orb(170, 118, 20)),
        gull(210, 74, 6) + gull(186, 88, 5),
        layer(waves(w, 162, p.lit(c.water, 0.12), 0)),
        layer(p.boat(196, 176, 0.7)),
        layer(waves(w, 180, c.water, 14)),
        layer(land(w, H, [250, 250, 236, 186, 180, 184], c.ground)),
        layer(p.lighthouse(300, 194, 0.84), p.house(328, 192, 28, c.cream, c.rose), p.pine(420, 190, 60)),
        layer(waves(w, 200, p.shade(c.water, 0.2), 4)),
      ];
};

const town: Scene = (c, wide) => {
  const p = pen(c);
  const walls = [p.lit(c.warm, 0.35), c.cream, p.lit(c.water, 0.3), p.lit(c.rose, 0.3), p.lit(c.ground, 0.35), p.lit(c.glow, 0.3)];
  const roofs = [c.rose, c.warm, c.peak, p.shade(c.warm, 0.3), p.shade(c.rose, 0.3)];
  const window = c.dark ? c.glow : p.shade(c.water, 0.3);
  /** A tall, narrow house, its gable to the street. */
  const gable = (x: number, base: number, wide_: number, h: number, i: number) => {
    const wall = p.shade(walls[i % walls.length], c.dark ? 0.24 : 0.04);
    const roof = roofs[i % roofs.length];
    const top = base - h;
    let panes = '';
    for (let y = top + 10, row = 0; y < base - 24; y += 20, row++) for (let k = 0; k < 2; k++) panes += `<rect x="${x + wide_ * (0.2 + k * 0.36)}" y="${y}" width="${wide_ * 0.24}" height="11" rx="1.5" fill="${c.dark && (i * 5 + row * 3 + k) % 4 === 0 ? p.shade(wall, 0.5) : window}"/>`;
    return (
      `<rect x="${x}" y="${top}" width="${wide_}" height="${h}" fill="${wall}"/><rect x="${x + wide_ * 0.84}" y="${top}" width="${wide_ * 0.16}" height="${h}" fill="${p.shade(wall, 0.16)}"/>` +
      `<path d="M${x - 3} ${top}L${x + wide_ / 2} ${top - wide_ * 0.62}L${x + wide_ + 3} ${top}Z" fill="${roof}" stroke="${roof}" stroke-width="2" stroke-linejoin="round"/>${panes}` +
      `<path d="M${x + wide_ * 0.38} ${base}v-13a${wide_ * 0.12} ${wide_ * 0.12} 0 0 1 ${wide_ * 0.24} 0v13Z" fill="${p.shade(roof, 0.3)}"/>`
    );
  };
  const row = (from: number, to: number, base: number, low: number, seed: number) => {
    const out: string[] = [];
    for (let x = from, i = seed; x < to; i++) {
      const size = 34 + ((i * 11) % 14);
      out.push(gable(x, base, size, low + ((i * 17) % 34), i));
      x += size + (i % 4 === 3 ? 16 : 1);
    }
    return out;
  };
  const tower = (x: number, base: number, k: number) =>
    `<g transform="translate(${x} ${base}) scale(${k})"><rect x="-15" y="-120" width="30" height="120" fill="${p.shade(c.cream, c.dark ? 0.22 : 0.06)}"/><rect x="8" y="-120" width="7" height="120" fill="${p.shade(c.cream, 0.32)}"/><path d="M-19-120L0-168L19-120Z" fill="${c.peak}" stroke="${c.peak}" stroke-width="2" stroke-linejoin="round"/><circle cy="-100" r="9" fill="${c.glow}"/><path d="M0-106V-100L4-98" fill="none" stroke="${c.ink}" stroke-width="1.6" stroke-linecap="round"/></g>`;
  const lamp = (x: number, base: number) => line(`M${x} ${base}V${base - 34}`, p.shade(c.pine, 0.4), 2.4) + (c.dark ? disc(x, base - 38, 14, c.glow, ' opacity=".18"') : '') + disc(x, base - 38, 4.4, c.glow);
  /** A line of little flags between two roofs. */
  const bunting = (x: number, y: number, len: number) =>
    line(`M${x} ${y}q${len / 2} 22 ${len} 0`, c.thread, 1.2, ' opacity=".7"') +
    Array.from({ length: 7 }, (_, i) => {
      const t = (i + 0.5) / 7;
      const px = x + len * t;
      const py = y + 44 * t * (1 - t);
      return `<path d="M${(px - 4).toFixed(1)} ${py.toFixed(1)}h8l-4 9Z" fill="${[c.rose, c.glow, c.warm, c.near][i % 4]}"/>`;
    }).join('');
  return wide
    ? [
        layer(p.orb(760, 50, 20)),
        faint(0.45, ...row(-10, W, 200, 84, 5)),
        layer(land(W, H, [186, 178, 188, 180, 188, 180, 186], c.hill)),
        layer(tower(960, 206, 0.98)),
        layer(...row(20, 330, 208, 56, 1), ...row(430, 700, 208, 50, 4), ...row(1000, 1290, 208, 54, 9), ...row(1400, 1610, 208, 60, 2)),
        bunting(700, 128, 236) + bunting(330, 132, 104),
        layer(p.tree(378, 210, 20), p.tree(740, 210, 24), p.tree(900, 210, 17), p.tree(1346, 210, 24)),
        layer(land(W, H, [208, 206, 209, 206, 208], c.ground)),
        lamp(410, 210) + lamp(800, 210) + lamp(1310, 210) + p.walker(840, 212, 1.1, c.rose) + p.walker(856, 213, 0.8, c.water),
      ]
    : [
        faint(0.45, ...row(0, w, 200, 66, 5)),
        layer(tower(236, 206, 0.76)),
        layer(...row(-6, 216, 208, 34, 1), ...row(256, w, 208, 36, 9)),
        layer(land(w, H, [207, 205, 207], c.ground)),
        lamp(226, 210) + p.walker(244, 212, 0.9, c.rose),
      ];
};

const SCENES: Record<FootArtId, Scene> = { valley, camp, lake, hills, harbour, town };

export function footArtSvg(id: FootArtId, size: ArtSize, theme: OmarchyThemePalette): string {
  const width = ART_WIDTH[size];
  const c = inksOf(theme);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${H}" viewBox="0 0 ${width} ${H}">` +
    `<filter id="s" x="0" y="0" width="${width}" height="${H}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="1.5" stdDeviation="2.6" flood-color="#000" flood-opacity="${c.dark ? 0.38 : 0.18}"/></filter>` +
    `<radialGradient id="b" gradientUnits="userSpaceOnUse" cx="0" cy="-114" r="190"><stop stop-color="${c.glow}" stop-opacity=".34"/><stop offset="1" stop-color="${c.glow}" stop-opacity="0"/></radialGradient>` +
    SCENES[id](c, size === 'wide').join('') +
    '</svg>'
  );
}
