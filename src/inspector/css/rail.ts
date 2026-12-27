/**
 * A rail of icons on one edge of what it scrolls (`rail.ts`):
 * `.mjf-work[data-edge]` holds the `.mjf-rail` first, then the scroller. The
 * active icon is lit like a key (`--ds-rail-on`), the same on every edge.
 */
import { CLS } from '../fields/base';

export const RAIL_CSS = `
.${CLS}-work { --mjf-rail: 32px; flex: 1; min-height: 0; min-width: 0; display: flex; }
.${CLS}-work[data-edge="right"] { flex-direction: row-reverse; }
.${CLS}-work[data-edge="top"] { flex-direction: column; }
.${CLS}-work[data-edge="bottom"] { flex-direction: column-reverse; }
.${CLS}-work > :not(.${CLS}-rail) { flex: 1; min-width: 0; min-height: 0; }

.${CLS}-rail { flex: none; display: flex; gap: 2px; background: var(--mj-canvas); scrollbar-width: none; user-select: none; }
.${CLS}-rail::-webkit-scrollbar { display: none; }
.${CLS}-rail[hidden] { display: none; }
.${CLS}-rail[aria-orientation="vertical"] { flex-direction: column; width: var(--mjf-rail); overflow: hidden auto; }
.${CLS}-rail[aria-orientation="horizontal"] { flex-direction: row; height: var(--mjf-rail); overflow: auto hidden; }
.${CLS}-rail[aria-orientation="vertical"] { padding: 4px 2px; }
.${CLS}-rail[aria-orientation="horizontal"] { padding: 2px 4px; }

.${CLS}-cat {
  position: relative; flex: none; display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0;
  background: none; color: var(--mj-fg-2); cursor: pointer; transition: color var(--ds-fast), opacity var(--ds-mid);
}
.${CLS}-cat > svg { width: 16px; height: 16px; }
.${CLS}-cat:hover { color: var(--mj-fg); background: var(--ds-row-hover); }
.${CLS}-cat[aria-selected="true"] { background: var(--ds-sheen), var(--ds-rail-on); color: var(--ds-rail-on-ink); }
.${CLS}-cat[data-dim] { opacity: .4; }
.${CLS}-cat-n {
  position: absolute; right: 2px; bottom: 1px; padding-left: 1px; border-radius: var(--ds-r-in);
  background: var(--mj-canvas); color: var(--mj-override); font: 600 10px/11px var(--mj-font-ui); font-variant-numeric: tabular-nums;
}
.${CLS}-cat[aria-selected="true"] > .${CLS}-cat-n { background: none; }
.${CLS}-cat-n:empty { display: none; }
`;
