/** Final Touch in the command palette. */
import { isCompatGuideOpen } from '../compat/guideState';
import { type PaletteItem, providePlace } from '../core/palette';
import { TOOLS } from '../htmlTools/toolsInfo';
import { bind, flip } from '../palette/catalog';
import type { Bench, Side } from './bench.svelte';

export interface FinalActions {
  pick: () => unknown;
  paste: () => unknown;
  copy: () => unknown;
  download: () => unknown;
  send: () => unknown;
  wrap: { on: () => boolean; flip: () => unknown };
  close: () => unknown;
}

export function provideFinalPlace(bench: Bench, act: FinalActions): () => void {
  const view = (side: Side) => ({
    value: bench.views[side] === 'code' ? 'Code' : 'Email',
    step: () => ({
      title: side === 'input' ? 'Input as' : 'Output as',
      items: () => (['code', 'email'] as const).map((v): PaletteItem => ({ id: `final:${side}:${v}`, title: v === 'code' ? 'Code' : 'Email', icon: v === 'code' ? 'code' : 'eye', checked: bench.views[side] === v, run: () => (bench.views[side] = v) })),
    }),
  });
  const commands = () => {
    const on = !!bench.email;
    return bind({
      'final.open': act.pick,
      'final.paste': act.paste,
      'final.copy': on && act.copy,
      'final.download': on && act.download,
      'final.send': on && act.send,
      'final.tools': on && {
        step: () => ({ title: 'Tools', items: () => TOOLS.map((t): PaletteItem => ({ id: `final:tool:${t.id}`, title: t.label, detail: t.group, icon: 'settings', ...flip(bench.settings.tools[t.id], () => bench.tool(t.id)) } as PaletteItem)) }),
      },
      'final.input': on && view('input'),
      'final.output': on && view('output'),
      'final.wrap': on && flip(act.wrap.on(), act.wrap.flip),
      'app.close': act.close,
    });
  };
  return providePlace({ id: 'final', priority: 70, active: () => !isCompatGuideOpen(), commands });
}
