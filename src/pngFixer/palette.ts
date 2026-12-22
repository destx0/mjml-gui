/** The PNG fixer in the command palette: its images are the files, its buttons the commands. */
import { isCompatGuideOpen } from '../compat/guideState';
import { PaletteItem, providePlace } from '../core/palette';
import { bind, flip } from '../palette/catalog';
import { askStep } from '../palette/steps';
import type { Fixer } from './fixer.svelte';
import { clampSize } from './geometry';
import type { Align } from './geometry';

export interface PngActions {
  pick: () => unknown;
  copy: () => unknown;
  download: () => unknown;
  downloadAll: () => unknown;
  close: () => unknown;
}

const ALIGN = ['Top left', 'Top', 'Top right', 'Left', 'Centre', 'Right', 'Bottom left', 'Bottom', 'Bottom right'];
const SIZES = [24, 32, 48, 60, 64, 96, 128, 256];

export function providePngPlace(fixer: Fixer, act: PngActions): () => void {
  const size = (w: number, h: number) => {
    fixer.S.link = w === h;
    fixer.S.w = clampSize(w);
    fixer.S.h = clampSize(h);
    fixer.zoom = 0;
  };
  const files = () =>
    fixer.sources.map(
      (s, i): PaletteItem => ({
        id: `png:${i}:${s.name}`,
        title: s.name,
        detail: `${s.img.width} × ${s.img.height}`,
        icon: 'tImage',
        group: 'Images',
        checked: i === fixer.current,
        run: () => fixer.select(i),
        actions: () => [
          { id: 'show', title: 'Show it', icon: 'tImage', run: () => fixer.select(i) },
          { id: 'remove', title: 'Remove', icon: 'trash', danger: true, run: () => fixer.remove(i) },
        ],
      }),
    );
  const commands = () => {
    const s = fixer.cur;
    const n = fixer.sources.length;
    const { S } = fixer;
    const turn = (by: number) => () => fixer.transform(s!, { rot: s!.t.rot + by });
    return bind({
      'png.add': act.pick,
      'png.download': !!s && { detail: s.name, run: act.download },
      'png.zip': n > 1 && { detail: `${n} images`, run: act.downloadAll },
      'png.copy': !!s && act.copy,
      'png.size': {
        value: `${S.w} × ${S.h}`,
        step: () =>
          askStep({
            title: 'Canvas size',
            now: `${S.w} × ${S.h}`,
            placeholder: '64, or 120 x 80',
            check: (t) => (/^\d{1,5}(\s*[x×,\s]\s*\d{1,5})?$/i.test(t) ? '' : 'A size like 64, or 120 x 80'),
            run: (t) => {
              const [w, h] = t.split(/[^\d]+/).filter(Boolean).map(Number);
              size(w, h || w);
            },
            extra: SIZES.map((v): PaletteItem => ({ id: `size:${v}`, title: `${v} × ${v}`, icon: 'ruler', checked: S.w === v && S.h === v, run: () => size(v, v) })),
          }),
      },
      'png.fit': !!s && (() => fixer.fitTo(s, 'fit')),
      'png.fill': !!s && (() => fixer.fitTo(s, 'fill')),
      'png.align': {
        step: () => ({
          title: 'Line up',
          items: () => ALIGN.map((title, i): PaletteItem => ({ id: `align:${i}`, title, icon: 'alignCenter', checked: S.ax === i % 3 && S.ay === Math.floor(i / 3) && !s?.moved, run: () => fixer.align((i % 3) as Align, Math.floor(i / 3) as Align) })),
        }),
      },
      'png.left': !!s && turn(-90),
      'png.right': !!s && turn(90),
      'png.flipH': !!s && flip(s.t.fx, () => fixer.transform(s, { fx: !s.t.fx })),
      'png.flipV': !!s && flip(s.t.fy, () => fixer.transform(s, { fy: !s.t.fy })),
      'png.reset': !!s && (() => fixer.reset(s)),
      'png.applyAll': !!s && n > 1 && (() => fixer.applyToAll(s)),
      'png.remove': !!s && { detail: s.name, danger: true, run: () => fixer.remove(fixer.current) },
      'png.grid': flip(fixer.grid, () => (fixer.grid = !fixer.grid)),
      'png.next': n > 1 && (() => fixer.select((fixer.current + 1) % n)),
      'png.zoom': !!s && (() => (fixer.zoom = 0)),
      'app.close': act.close,
    });
  };
  return providePlace({ id: 'png', priority: 70, active: () => !isCompatGuideOpen(), commands, files });
}
