/**
 * Shared pieces of the Velocity condition editor (see `mah/editor/logic.ts`):
 * the operators it offers and its panel styles.
 */
import type { ConditionOp } from '../templating/types';
import { CLS } from './fields';

export const OPERATORS: { op: ConditionOp; label: string; title: string }[] = [
  { op: 'equalsIgnoreCase', label: 'equals (any case)', title: 'Same text, ignoring upper/lower case: .equalsIgnoreCase("…")' },
  { op: '==', label: '==', title: 'Equal to (exact text or number)' },
  { op: '!=', label: '!=', title: 'Not equal to' },
  { op: 'truthy', label: 'is truthy', title: 'Set and not false or empty' },
  { op: '>', label: '>', title: 'Greater than (numbers)' },
  { op: '<', label: '<', title: 'Less than (numbers)' },
  { op: 'contains', label: 'contains', title: 'Text contains: .contains("…")' },
];

export const LOGIC_PANEL_CSS = `
.${CLS}-logic-modes { align-self: flex-start; width: 140px; }
.${CLS}-cond { display: flex; flex-direction: column; gap: 4px; }
.${CLS}-cond-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px; align-items: center; }
.${CLS}-cond-row > .${CLS}-cond-var { grid-column: 1 / -1; }
.${CLS}-cond-row > .${CLS}-cond-del { grid-column: 3; }
.${CLS}-cond-row.${CLS}-loop-row { grid-template-columns: auto minmax(0, 1fr); }
.${CLS}-loop-row > .${CLS}-cond-var { grid-column: 2; }
.${CLS}-cond-word { color: var(--mj-fg-2); font-size: 11px; }
.${CLS}-cond input, .${CLS}-cond select, .${CLS}-loop-row input {
  min-width: 0; height: 26px; padding: 0 7px; border: 1px solid transparent; border-radius: 5px;
  background: var(--mj-input); color: var(--mj-fg); font: 11.5px var(--mj-mono, ui-monospace, monospace); outline: none;
}
.${CLS}-cond select { font-family: inherit; }
.${CLS}-cond input:focus, .${CLS}-cond select:focus, .${CLS}-loop-row input:focus { border-color: var(--mj-accent); }
.${CLS}-cond input[hidden] { display: none; }
.${CLS}-cond-join {
  align-self: flex-start; height: 20px; padding: 0 8px; border: 0; border-radius: 10px; background: var(--mj-bg-3); color: var(--mj-fg-2);
  font: 600 10px/20px inherit; letter-spacing: .06em; cursor: pointer;
}
.${CLS}-cond-join:hover { color: var(--mj-fg); }
.${CLS}-cond > .${CLS}-tpl-add { align-self: flex-start; }
`;
