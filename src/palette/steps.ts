/** Second lists the palette's commands share: typing a value, picking from a list. */
import type { PaletteItem, PaletteStep } from '../core/palette';
import type { Repo } from '../workspace/git';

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

/** Picks a branch (`others`: not the current one). */
export const branchStep = (title: string, repo: () => Repo | null, others: boolean, run: (branch: string) => unknown, danger = false) => (): PaletteStep => ({
  title,
  placeholder: 'Branch name',
  items: async () => {
    const r = repo();
    if (!r) return [];
    const [all, current] = await Promise.all([r.branches(), r.currentBranch()]);
    return all.filter((b) => !others || b !== current).map((b): PaletteItem => ({ id: `branch:${b}`, title: b, icon: danger ? 'trash' : 'branch', danger, checked: b === current, run: () => (b === current ? undefined : run(b)) }));
  },
});
