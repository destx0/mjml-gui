/** What the X-ray says beside an email: size, line height, font, colours and the rest of each thing in it. */
import { type Line, settle, weightWord } from '../src/htmlTools/studio/xray/label';
import { sizeText } from '../src/htmlTools/studio/xray/measure';
import { cornersText } from '../src/xray/facts';
import type { Prefs } from './prefs';
import type { Scene, SceneItem, Sheet } from './types';

/** The column of labels, with the room its lines take to get there. */
export const LEAD = 18;
export const LABELS = 208;
const ROW = 14;
const PAD = 6;

export type Layers = Pick<Prefs, 'xrayFonts' | 'xrayColours' | 'xraySizes' | 'xrayCorners'>;
export const hasLabels = (p: Layers) => p.xrayFonts || p.xrayColours || p.xraySizes || p.xrayCorners;

const KIND: Record<string, string> = { button: 'Button', image: 'Image', box: 'Box', line: 'Line' };
/** Of a text with many styles in it. */
const STYLES = 3;
const few = (lines: Line[]): Line[] => (lines.length > STYLES ? [...lines.slice(0, STYLES), [{ text: `+${lines.length - STYLES} more`, dim: true }]] : lines);
const saysOf = (lines: Line[]) => lines.map((l) => l.map((p) => p.text).join(' ')).join('\n');
const once = (list: Line[]) => [...new Map(list.map((l) => [l.map((p) => p.text).join(' '), l])).values()];

export function linesFor(kind: string, s: Sheet, on: Layers): Line[] {
  const out: Line[] = [];
  const shape = kind !== 'text';
  if (on.xrayFonts) out.push(...few(once(s.runs.map((r): Line => [{ text: `${r.size} px` }, { text: 'line', dim: true }, { text: String(r.line ?? 'auto') }, { text: [r.family, weightWord(r.weight), r.italic && 'italic'].filter(Boolean).join(' ') }]))));
  if (on.xrayColours) {
    const back: Line = s.fill.color !== 'none' && kind !== 'image' ? [...(s.runs.length ? [{ text: 'on', dim: true }] : []), { text: s.fill.color, color: s.fill.color }, ...(s.fill.image ? [{ text: '+ picture', dim: true }] : [])] : [];
    const text = few(once(s.runs.map((r): Line => [{ text: r.color, color: r.color }])));
    // One colour on another fits in a line.
    if (text.length === 1) out.push([...text[0], ...back]);
    else out.push(...text, ...(back.length ? [back] : []));
    if (shape && s.border) out.push([{ text: 'border', dim: true }, { text: s.border.replace(/ solid /g, ' '), color: s.borderColor }]);
  }
  if (on.xraySizes) out.push([{ text: sizeText(s) }]);
  if (on.xrayCorners && shape) {
    if (s.corners.some((c) => c > 0)) out.push([{ text: 'corners', dim: true }, { text: cornersText(s.corners) }]);
    else if (s.hiddenCorners) out.push([{ text: 'corners', dim: true }, { text: `${cornersText(s.hiddenCorners.set)}, not showing` }]);
  }
  if (out.length && KIND[kind]) out[0] = [{ text: KIND[kind], dim: true }, ...out[0]];
  return out;
}

export interface Label {
  items: SceneItem[];
  lines: Line[];
  top: number;
  height: number;
}
/** About what one sees at once, in px: within it the same label is given once. */
const SCREENFUL = 420;
/**
 * Each beside its thing, or as near as the others let it. The same one again
 * nearby isn't repeated (it lights up for all of them): in a long email the
 * labels would else need more room than the email, and drift away from it.
 */
export function labelsOf(scene: Scene, zoom: number, on: Layers): Label[] {
  const out: Label[] = [];
  const near = new Map<string, Label>();
  for (const it of [...scene.items].sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0])) {
    const lines = linesFor(it.kind, it.sheet, on);
    if (!lines.length) continue;
    const says = saysOf(lines);
    const last = near.get(says);
    if (last && (it.box[1] - last.items[0].box[1]) * zoom < SCREENFUL) last.items.push(it);
    else {
      const one = { items: [it], lines, top: 0, height: lines.length * ROW + PAD };
      near.set(says, one);
      out.push(one);
    }
  }
  const tops = settle(out.map((l) => l.items[0].box[1] * zoom), out.map((l) => l.height), 2);
  return out.map((l, i) => ({ ...l, top: tops[i] }));
}

export interface TextStyle {
  says: string;
  lines: Line[];
  items: SceneItem[];
}
/** Every look text and buttons have in this email, the usual ones first: one that is there once is often a slip. */
export function stylesOf(scene: Scene): TextStyle[] {
  const out = new Map<string, TextStyle>();
  for (const it of scene.items) {
    if (it.kind !== 'text' && it.kind !== 'button') continue;
    const lines = linesFor(it.kind, it.sheet, { xrayFonts: true, xrayColours: true, xraySizes: false, xrayCorners: it.kind === 'button' });
    const says = `${it.kind} ${saysOf(lines)}`;
    (out.get(says) ?? out.set(says, { says, lines, items: [] }).get(says)!).items.push(it);
  }
  return [...out.values()].sort((a, b) => b.items.length - a.items.length);
}
