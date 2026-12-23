/**
 * Shared pieces of the Velocity condition editor (see `mah/editor/logic.ts`):
 * the operators it offers and its panel styles.
 */
import type { ConditionOp } from '../templating/types';
import { CLS } from './fields';

/** In words; what is written is in the title. */
export const OPERATORS: { op: ConditionOp; label: string; title: string }[] = [
  { op: 'truthy', label: 'is true', title: 'Set, and not false or empty: $name' },
  { op: 'falsy', label: 'is false', title: 'False, empty or missing: !$name' },
  { op: '==', label: 'is', title: 'Exactly this text or number: ==' },
  { op: '!=', label: 'is not', title: 'Anything but this: !=' },
  { op: 'equalsIgnoreCase', label: 'is (any case)', title: 'Same text, ignoring upper/lower case: .equalsIgnoreCase("…")' },
  { op: '>', label: 'is over', title: 'Greater than (numbers): >' },
  { op: '<', label: 'is under', title: 'Less than (numbers): <' },
  { op: 'contains', label: 'contains', title: 'Text contains: .contains("…")' },
];
/** These say it all by themselves. */
export const hasValue = (op: ConditionOp) => op !== 'truthy' && op !== 'falsy';

export const LOGIC_PANEL_CSS = `
.${CLS}-logic-modes { align-self: flex-start; width: 140px; }
.${CLS}-cond { display: flex; flex-direction: column; gap: 4px; }
.${CLS}-cond-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px; align-items: center; }
.${CLS}-cond-row > .${CLS}-cond-var { grid-column: 1 / -1; }
.${CLS}-cond-row > .${CLS}-cond-del { grid-column: 3; }
.${CLS}-cond-row.${CLS}-loop-row { grid-template-columns: auto minmax(0, 1fr); }
.${CLS}-loop-row > .${CLS}-cond-var { grid-column: 2; }
.${CLS}-cond-word { color: var(--mj-fg-2); font-size: 12px; }
.${CLS}-cond input, .${CLS}-cond select, .${CLS}-loop-row input {
  min-width: 0; height: 26px; padding: 0 7px; border: 1px solid transparent; border-radius: 5px;
  background: var(--mj-input); color: var(--mj-fg); font: 12px var(--mj-mono, ui-monospace, monospace); outline: none;
}
.${CLS}-cond select { font-family: inherit; }
.${CLS}-cond input:focus, .${CLS}-cond select:focus, .${CLS}-loop-row input:focus { border-color: var(--mj-accent); }
.${CLS}-cond input[hidden] { display: none; }
.${CLS}-cond-join {
  align-self: flex-start; height: 20px; padding: 0 8px; border: 0; border-radius: 10px; background: var(--mj-bg-3); color: var(--mj-fg-2);
  font: 600 11px/20px var(--mj-font, sans-serif); cursor: pointer;
}
/* “and” goes first: an “or” parts the groups. */
.${CLS}-cond-join[data-join="or"] { align-self: stretch; margin: 6px 0; text-align: center; }
.${CLS}-cond-join:hover { color: var(--mj-fg); }
.${CLS}-cond > .${CLS}-tpl-add { align-self: flex-start; }
.${CLS}-cond select { width: 100%; }
.${CLS}-logic-edit { display: grid; gap: 6px; }
.${CLS}-tpl-code {
  width: 100%; min-height: 56px; resize: vertical; padding: 7px 8px; border: 1px solid transparent; border-radius: 5px; box-sizing: border-box;
  background: var(--mj-input); color: var(--mj-fg); font: 11.5px/17px var(--mj-mono, ui-monospace, monospace); outline: none; user-select: text;
  font-variant-ligatures: none;
}
.${CLS}-tpl-code:focus { border-color: var(--mj-accent); }
.${CLS}-tpl-block { display: flex; flex-wrap: wrap; gap: 6px; }
.${CLS}-tpl-block > .${CLS}-full { flex: 1; }
.${CLS}-tpl-step {
  height: 26px; padding: 0 9px; border: 0; border-radius: 5px; background: var(--mj-bg-2); color: var(--mj-fg-2);
  font: 500 12px var(--mj-font, system-ui, sans-serif); cursor: pointer; white-space: nowrap;
}
.${CLS}-tpl-step:hover { background: var(--mj-bg-3); color: var(--mj-fg); }
.${CLS}-tpl-add { background: none; color: var(--mj-accent); }
.${CLS}-tpl-add:disabled { opacity: .45; cursor: default; }
.${CLS}-tpl-step.is-current { background: var(--mj-accent-soft); color: var(--mj-fg); cursor: default; }
`;
