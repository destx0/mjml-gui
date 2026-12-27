/**
 * Shared pieces of the Velocity condition editor (see `mah/editor/logic.ts`):
 * the operators it offers and its panel styles.
 */
import type { ConditionOp } from '../templating/types';
import { CLS } from './fields';

/** As it is written in the condition; what it asks is in the title. */
export const OPERATORS: { op: ConditionOp; label: string; title: string }[] = [
  { op: 'truthy', label: '$x', title: 'Set, and not false or empty: #if($x)' },
  { op: 'falsy', label: '!$x', title: 'False, empty or missing: #if(!$x)' },
  { op: '==', label: '==', title: 'Exactly this text or number' },
  { op: '!=', label: '!=', title: 'Anything but this' },
  { op: 'equalsIgnoreCase', label: '.equalsIgnoreCase()', title: 'Same text, ignoring upper and lower case' },
  { op: '>', label: '>', title: 'Greater than (numbers)' },
  { op: '<', label: '<', title: 'Less than (numbers)' },
  { op: 'contains', label: '.contains()', title: 'Text contains' },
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
  min-width: 0; height: var(--ds-field-h); padding: 0 7px; border: 0; border-radius: var(--ds-r-ctl); box-shadow: var(--ds-field-shadow);
  background: var(--ds-field); color: var(--mj-fg); font: 12px var(--mj-mono, ui-monospace, monospace);
}
.${CLS}-cond select { font-family: inherit; }
.${CLS}-cond input[hidden] { display: none; }
.${CLS}-cond-join {
  align-self: flex-start; height: 20px; padding: 0 8px; border: 0; border-radius: var(--ds-r-in); background: var(--mj-bg-3); color: var(--mj-fg-2);
  font: 600 11px/20px var(--mj-font-ui, sans-serif); cursor: pointer;
}
/* “and” goes first: an “or” parts the groups. */
.${CLS}-cond-join[data-join="or"] { align-self: stretch; margin: 6px 0; text-align: center; }
.${CLS}-cond-join:hover { color: var(--mj-fg); }
.${CLS}-cond > .${CLS}-tpl-add { align-self: flex-start; }
.${CLS}-cond select { width: 100%; }
.${CLS}-logic-edit { display: grid; gap: 6px; }
.${CLS}-tpl-code {
  width: 100%; min-height: 56px; resize: vertical; padding: 7px 8px; border: 0; border-radius: var(--ds-r-ctl); box-sizing: border-box;
  background: var(--ds-field); box-shadow: var(--ds-field-shadow); color: var(--mj-fg); font: 12px/17px var(--mj-mono, ui-monospace, monospace); user-select: text;
  font-variant-ligatures: none;
}
.${CLS}-tpl-block { display: flex; flex-wrap: wrap; gap: 6px; }
.${CLS}-tpl-block > .${CLS}-full { flex: 1; }
.${CLS}-tpl-step {
  height: var(--ds-field-h); padding: 0 9px; border: 0; border-radius: var(--ds-r-ctl); background: var(--ds-sheen), var(--ds-btn); box-shadow: var(--ds-btn-shadow); color: var(--mj-fg);
  font: 500 12px var(--mj-font-ui, system-ui, sans-serif); cursor: pointer; white-space: nowrap;
}
.${CLS}-tpl-step:hover { background: var(--ds-sheen), var(--ds-btn-hover); }
.${CLS}-tpl-add { background: none; box-shadow: none; color: var(--mj-accent); }
.${CLS}-tpl-add:disabled { opacity: .45; cursor: default; }
.${CLS}-tpl-step.is-current { background: var(--mj-accent-soft); color: var(--mj-fg); cursor: default; }
`;
