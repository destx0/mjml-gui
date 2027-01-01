/** What a label of the X-ray says of a thing, and where the labels stand. */
import { cornersText } from '../../../xray/facts';
import type { Item, Run } from '../../../xray/types';
import type { XrayLayer } from '../types';
import { sizeText } from './measure';

/** One line of a label: words, with a swatch before each colour. */
export type Line = Array<{ text: string; color?: string; dim?: boolean }>;

const WEIGHTS: Record<number, string> = { 100: 'thin', 200: 'extra light', 300: 'light', 400: '', 500: 'medium', 600: 'semibold', 700: 'bold', 800: 'extra bold', 900: 'black' };
export const weightWord = (w: number) => WEIGHTS[w] ?? String(w);
export const fontLine = (r: Run) => [`${r.size}/${r.line ?? 'auto'}`, r.family, weightWord(r.weight), r.italic && 'italic'].filter(Boolean).join(' ');

const KIND = { text: '', button: 'Button', image: 'Image', box: 'Box', line: 'Line' } as const;
/** Styles of a text written out; more are counted. */
const STYLES = 3;

export function linesOf(it: Item, layers: readonly XrayLayer[]): Line[] {
  const on = (l: XrayLayer) => layers.includes(l);
  const out: Line[] = [];
  const colours = on('colours');
  const shape = it.kind !== 'text';
  if (on('sizes')) out.push([{ text: sizeText(it) }]);
  const styles = new Map<string, Line>();
  if (on('fonts') || colours)
    for (const r of it.runs) {
      const line: Line = [];
      if (on('fonts')) line.push({ text: fontLine(r) });
      if (colours) line.push({ text: r.color, color: r.color });
      styles.set(line.map((p) => p.text).join(' '), line);
    }
  const all = [...styles.values()];
  out.push(...all.slice(0, STYLES));
  if (all.length > STYLES) out.push([{ text: `+${all.length - STYLES} more styles`, dim: true }]);
  if (colours && it.fill.color !== 'none' && it.kind !== 'image') out.push([{ text: 'on', dim: true }, { text: it.fill.color, color: it.fill.color }, ...(it.fill.image ? [{ text: '+ picture', dim: true }] : [])].slice(shape && !it.runs.length ? 1 : 0));
  if (colours && shape && it.border) out.push([{ text: 'border', dim: true }, { text: it.border.includes(',') ? it.border : it.border.replace(/ solid /, ' '), color: it.borderColor }]);
  if (on('corners') && shape && it.corners.some((c) => c > 0)) out.push([{ text: 'corners', dim: true }, { text: cornersText(it.corners) }]);
  else if (on('corners') && it.hiddenCorners) out.push([{ text: 'corners', dim: true }, { text: `${cornersText(it.hiddenCorners.set)}, not showing` }]);
  if (out.length && KIND[it.kind]) out[0] = [{ text: KIND[it.kind], dim: true }, ...out[0]];
  return out;
}

/**
 * Tops for labels of these heights, each as near as it gets to where it wants
 * to be, in order and `gap` apart, none above 0.
 */
export function settle(wants: number[], heights: number[], gap: number): number[] {
  const groups: Array<{ from: number; n: number; sum: number; h: number }> = [];
  const top = (g: { n: number; sum: number }) => Math.max(0, g.sum / g.n);
  wants.forEach((want, i) => {
    let g = { from: i, n: 1, sum: want, h: heights[i] + gap };
    for (let prev = groups[groups.length - 1]; prev && top(prev) + prev.h > top(g); prev = groups[groups.length - 1]) {
      groups.pop();
      // What joins wants its place less what stands above it in the group.
      g = { from: prev.from, n: prev.n + g.n, sum: prev.sum + g.sum - g.n * prev.h, h: prev.h + g.h };
    }
    groups.push(g);
  });
  const out: number[] = [];
  for (const g of groups) {
    let y = top(g);
    for (let i = g.from; i < g.from + g.n; i++) {
      out.push(y);
      y += heights[i] + gap;
    }
  }
  return out;
}
