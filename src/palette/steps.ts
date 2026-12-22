/** Second lists the palette's commands share: typing a value, picking from a list. */
import type { PaletteItem, PaletteStep } from '../core/palette';

/** Asks for a value in the palette's own field; `check` says what is wrong with it (or nothing). */
export function askStep(o: { title: string; now?: string; placeholder: string; detail?: string; check?: (text: string) => string; verb?: string; run: (text: string) => unknown; extra?: PaletteItem[] }): PaletteStep {
  return {
    title: o.title,
    placeholder: o.placeholder,
    filtered: true,
    items: (query) => {
      const text = query.trim();
      if (!text) return [...(o.now ? [{ id: 'ask:now', title: `Now ${o.now}`, detail: o.detail, icon: 'info' as const }] : o.detail ? [{ id: 'ask:now', title: o.detail, icon: 'info' as const }] : []), ...(o.extra || [])];
      const wrong = o.check?.(text);
      if (wrong) return [{ id: 'ask:wrong', title: wrong, icon: 'alert' }];
      return [{ id: 'ask:ok', title: `${o.verb || 'Set to'} ${text}`, detail: o.detail, icon: 'check', run: () => o.run(text) }];
    },
  };
}
