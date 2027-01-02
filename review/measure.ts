/** Alt over an email, as in Studio: the thing under the pointer, and how far it is from the picked one, or from what it is in. */
import { type Gap, gapsBetween } from '../src/htmlTools/measureTools';
import type { Area, Scene, SceneItem } from './types';

const sides = (b: Area) => ({ left: b[0], top: b[1], right: b[0] + b[2], bottom: b[1] + b[3] });
const holds = (o: Area, i: Area) => i[0] >= o[0] - 0.5 && i[1] >= o[1] - 0.5 && i[0] + i[2] <= o[0] + o[2] + 0.5 && i[1] + i[3] <= o[1] + o[3] + 0.5;
const size = (b: Area) => b[2] * b[3];

/** The smallest box around it that is larger than it; else the email. */
export function around(scene: Scene, it: SceneItem): Area {
  const out = scene.items.filter((o) => o !== it && holds(o.box, it.box) && size(o.box) > size(it.box) + 4).sort((a, b) => size(a.box) - size(b.box))[0];
  return out?.box ?? [0, 0, scene.width, scene.height];
}
export function measured(scene: Scene, it: SceneItem, picked: SceneItem | null): { from: Area; gaps: Gap[] } {
  const from = picked && picked !== it ? picked.box : around(scene, it);
  return { from, gaps: gapsBetween(sides(it.box), sides(from)) };
}
