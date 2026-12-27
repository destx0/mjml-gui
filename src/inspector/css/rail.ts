/**
 * A rail of icons on one edge of what it scrolls (`rail.ts`):
 * `.mjf-work[data-edge]` holds the `.mjf-rail` first, then the scroller. The
 * active icon's tab has the panel's own colour and runs into it.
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
.${CLS}-rail[data-edge="left"] { padding: 4px 0 4px 3px; }
.${CLS}-rail[data-edge="right"] { padding: 4px 3px 4px 0; }
.${CLS}-rail[data-edge="top"] { padding: 3px 4px 0; }
.${CLS}-rail[data-edge="bottom"] { padding: 0 4px 3px; }

.${CLS}-cat {
  position: relative; flex: none; display: grid; place-items: center; width: 29px; height: 28px; padding: 0; border: 0;
  background: none; color: var(--mj-fg-3) !important; cursor: pointer; transition: color var(--mj-fast, .12s), opacity var(--mj-mid, .18s);
}
[aria-orientation="horizontal"] > .${CLS}-cat { width: 32px; height: 29px; }
[data-edge="left"] > .${CLS}-cat { border-radius: var(--mj-r-sm, 4px) 0 0 var(--mj-r-sm, 4px); }
[data-edge="right"] > .${CLS}-cat { border-radius: 0 var(--mj-r-sm, 4px) var(--mj-r-sm, 4px) 0; }
[data-edge="top"] > .${CLS}-cat { border-radius: var(--mj-r-sm, 4px) var(--mj-r-sm, 4px) 0 0; }
[data-edge="bottom"] > .${CLS}-cat { border-radius: 0 0 var(--mj-r-sm, 4px) var(--mj-r-sm, 4px); }
.${CLS}-cat > svg { width: 16px; height: 16px; }
.${CLS}-cat[data-set] { color: var(--mj-fg-2) !important; }
.${CLS}-cat:hover { color: var(--mj-fg) !important; background: var(--mj-hover); }
.${CLS}-cat[aria-selected="true"] { background: var(--mj-bg); color: var(--mj-accent) !important; }
.${CLS}-cat[data-dim] { opacity: .4; }
.${CLS}-cat:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${CLS}-cat-n {
  position: absolute; right: 2px; bottom: 1px; padding-left: 1px; border-radius: 3px;
  background: var(--mj-canvas); color: var(--mj-override); font: 600 10px/11px var(--mj-font); font-variant-numeric: tabular-nums;
}
.${CLS}-cat[aria-selected="true"] > .${CLS}-cat-n { background: var(--mj-bg); }
.${CLS}-cat-n:empty { display: none; }
`;
