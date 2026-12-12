/**
 * Design panel for a template block (`mah-if`, its branches, `mah-each`):
 * the condition as rows (variable · operator · value, joined by AND / OR)
 * or the loop as "each item in list", with a one-click switch to the code.
 * Variables come from the Data tab scenarios and the template itself.
 */
import { templateSource } from '../mah/editor';
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { getTemplateLanguage } from '../templating';
import { LOGIC_TAGS, blockOf, blockParts, isBranch } from '../templating/logic';
import { scenarioPaths } from '../templating/tokens';
import type { ConditionOp, ConditionRow, LoopSpec } from '../templating/types';
import { CLS, h } from './fields';

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const typeOf = (cmp?: Component | null) => String(cmp?.get?.('type') || '');

export const OPERATORS: { op: ConditionOp; label: string; title: string }[] = [
  { op: 'equalsIgnoreCase', label: 'equals (any case)', title: 'Same text, ignoring upper/lower case: .equalsIgnoreCase("…")' },
  { op: '==', label: '==', title: 'Equal to (exact text or number)' },
  { op: '!=', label: '!=', title: 'Not equal to' },
  { op: 'truthy', label: 'is truthy', title: 'Set and not false or empty' },
  { op: '>', label: '>', title: 'Greater than (numbers)' },
  { op: '<', label: '<', title: 'Less than (numbers)' },
  { op: 'contains', label: 'contains', title: 'Text contains: .contains("…")' },
];

/** Builder or code, remembered while the app is open. */
let preferCode = false;
let listSeq = 0;

/** Variable paths for the picker: Data tab scenarios first, then what the template reads. */
async function variablePaths(editor: Editor): Promise<string[]> {
  const seen = new Set<string>(await scenarioPaths(editor).catch(() => [] as string[]));
  const lang = getTemplateLanguage(editor);
  try {
    const src = templateSource(editor);
    lang?.variables(src).forEach((p) => seen.add(p.replace(/\[\]/g, '')));
  } catch {
    // Nothing to read yet.
  }
  return Array.from(seen);
}

const NAMES: Record<string, string> = { [LOGIC_TAGS.if]: 'If', [LOGIC_TAGS.elseif]: 'Else if', [LOGIC_TAGS.else]: 'Else', [LOGIC_TAGS.each]: 'For each' };

export interface LogicSection {
  el: HTMLElement;
  /** Show the model again (after undo), unless the user is typing in it. */
  update(): void;
}

export function logicSection(
  editor: Editor,
  cmp: Component,
  actions: { addBranch(cmp: Component, kind: 'elseif' | 'else'): void; unwrap(cmp: Component): void },
): LogicSection | null {
  const lang = getTemplateLanguage(editor);
  if (!lang) return null;
  const type = typeOf(cmp);
  const grammar = lang.grammar;
  const listId = `mjlogic-vars-${++listSeq}`;

  const sec = h('section', { class: `${CLS}-sec ${CLS}-sec-tpl` });
  const titles: Record<string, string> = {
    [LOGIC_TAGS.if]: 'Shown only when the condition is true. Add Else if / Else for the other cases.',
    [LOGIC_TAGS.elseif]: 'Checked when the conditions before it are false.',
    [LOGIC_TAGS.else]: 'Shown when every condition before it is false.',
    [LOGIC_TAGS.each]: 'Repeats its content once per item of the list.',
  };
  sec.innerHTML = `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title" title="${esc(titles[type] || '')}">${uiIcon(type === LOGIC_TAGS.each ? 'loop' : 'logic')}${esc(NAMES[type] || lang.label)}</span></div>`;
  const body = h('div', { class: `${CLS}-sec-body` });
  sec.appendChild(body);
  const datalist = h('datalist', { id: listId }) as HTMLDataListElement;
  sec.appendChild(datalist);
  variablePaths(editor).then((paths) => {
    datalist.innerHTML = paths.map((p) => `<option value="${esc(p)}"></option>`).join('');
  });

  const code = () => String(cmp.get('code') || '');
  const setCode = (next: string) => next && next !== code() && cmp.set('code', next);

  // ── The condition / loop ──────────────────────────────────────────
  const editorBox = h('div', { class: `${CLS}-logic-edit` });
  const canBuild = () =>
    !!grammar && (type === LOGIC_TAGS.each ? !!grammar.parseLoop(code()) : type !== LOGIC_TAGS.else ? !!grammar.parseCondition(code()) : false);

  const codeArea = () => {
    const area = h('textarea', { class: `${CLS}-tpl-code`, rows: '3', spellcheck: 'false', 'aria-label': `${lang.label} code` }) as HTMLTextAreaElement;
    area.value = code();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const apply = () => {
      timer && clearTimeout(timer);
      timer = null;
      setCode(area.value.trim());
    };
    area.addEventListener('input', () => {
      timer && clearTimeout(timer);
      timer = setTimeout(apply, 400);
    });
    area.addEventListener('blur', apply);
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) apply();
    });
    return area;
  };

  const input = (attrs: Record<string, string>, value: string, onInput: (v: string) => void) => {
    const el = h('input', { type: 'text', spellcheck: 'false', ...attrs }) as HTMLInputElement;
    el.value = value;
    el.addEventListener('input', () => onInput(el.value));
    el.addEventListener('keydown', (e) => e.stopPropagation());
    return el;
  };

  const conditionBuilder = (rows: ConditionRow[]) => {
    const wrap = h('div', { class: `${CLS}-cond` });
    const commit = () => setCode(grammar!.formatCondition(code(), rows));
    const draw = () => {
      wrap.innerHTML = '';
      rows.forEach((row, i) => {
        if (i) {
          const join = h('button', { type: 'button', class: `${CLS}-cond-join`, title: 'Both must be true (AND) or either one (OR). Click to switch.' }, row.join === 'or' ? 'OR' : 'AND');
          join.addEventListener('click', () => {
            row.join = row.join === 'or' ? 'and' : 'or';
            commit();
            draw();
          });
          wrap.appendChild(join);
        }
        const line = h('div', { class: `${CLS}-cond-row`, 'data-row': String(i) });
        const variable = input({ class: `${CLS}-cond-var`, list: listId, placeholder: 'lead.Country', 'aria-label': 'Variable', title: 'Variable (from the Data tab)' }, row.variable, (v) => {
          row.variable = v.replace(/^\$!?\{?|\}$/g, '').trim();
          commit();
        });
        const op = h('select', { class: `${CLS}-cond-op`, 'aria-label': 'Operator' }) as HTMLSelectElement;
        op.innerHTML = OPERATORS.map((o) => `<option value="${esc(o.op)}" title="${esc(o.title)}"${o.op === row.op ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
        op.addEventListener('change', () => {
          row.op = op.value as ConditionOp;
          value.hidden = row.op === 'truthy';
          commit();
        });
        const value = input({ class: `${CLS}-cond-val`, placeholder: 'Value', 'aria-label': 'Value' }, row.value, (v) => {
          row.value = v;
          delete (row as any).quoted;
          commit();
        });
        value.hidden = row.op === 'truthy';
        const remove = h('button', { type: 'button', class: `${CLS}-icon-btn ${CLS}-cond-del`, title: 'Remove this condition', 'aria-label': 'Remove this condition' }, uiIcon('close'));
        (remove as HTMLButtonElement).disabled = rows.length < 2;
        remove.addEventListener('click', () => {
          rows.splice(i, 1);
          commit();
          draw();
        });
        line.append(variable, op, value, remove);
        wrap.appendChild(line);
      });
      const add = h('button', { type: 'button', class: `${CLS}-tpl-step ${CLS}-tpl-add`, title: 'Add another condition (AND)' }, '+ Condition');
      add.addEventListener('click', () => {
        rows.push({ variable: '', op: '==', value: '', join: 'and' });
        commit();
        draw();
        (wrap.querySelector(`[data-row="${rows.length - 1}"] .${CLS}-cond-var`) as HTMLInputElement | null)?.focus();
      });
      wrap.appendChild(add);
    };
    draw();
    return wrap;
  };

  const loopBuilder = (loop: LoopSpec) => {
    const wrap = h('div', { class: `${CLS}-cond-row ${CLS}-loop-row` });
    const commit = () => setCode(grammar!.formatLoop(code(), loop));
    const item = input({ class: `${CLS}-cond-item`, placeholder: 'item', 'aria-label': 'Item name', title: 'Name of each item ($item inside the loop)' }, loop.item, (v) => {
      loop.item = v.replace(/^\$/, '').trim();
      commit();
    });
    const list = input({ class: `${CLS}-cond-var`, list: listId, placeholder: 'lead.Orders', 'aria-label': 'List', title: 'The list to repeat over (from the Data tab)' }, loop.list, (v) => {
      loop.list = v.replace(/^\$!?\{?|\}$/g, '').trim();
      commit();
    });
    wrap.append(h('span', { class: `${CLS}-cond-word` }, 'each'), item, h('span', { class: `${CLS}-cond-word` }, 'in'), list);
    return wrap;
  };

  const drawEditor = () => {
    editorBox.innerHTML = '';
    if (type === LOGIC_TAGS.else) return;
    const buildable = canBuild();
    const asCode = preferCode || !buildable;
    // Builder ⇄ Code switch.
    const modes = h('div', { class: `${CLS}-seg ${CLS}-logic-modes`, role: 'radiogroup', 'aria-label': 'Edit as' });
    const mode = (label: string, isCode: boolean, title: string, disabled = false) => {
      const b = h('button', { type: 'button', role: 'radio', class: `${CLS}-seg-btn`, title, 'aria-checked': String(asCode === isCode) }, label) as HTMLButtonElement;
      b.disabled = disabled;
      b.addEventListener('click', () => {
        preferCode = isCode;
        drawEditor();
      });
      modes.appendChild(b);
    };
    if (grammar) {
      mode('Builder', false, buildable ? 'Build the condition from variables' : 'This code is too complex for the builder. Edit it as code.', !buildable);
      mode('Code', true, `Edit the ${lang.label} code`);
      editorBox.appendChild(modes);
    }
    if (asCode) {
      const area = codeArea();
      editorBox.appendChild(area);
      return;
    }
    if (type === LOGIC_TAGS.each) editorBox.appendChild(loopBuilder(grammar!.parseLoop(code())!));
    else editorBox.appendChild(conditionBuilder(grammar!.parseCondition(code())!));
  };
  drawEditor();
  body.appendChild(editorBox);

  // ── The parts of a condition, and its actions ─────────────────────
  const block = blockOf(cmp);
  if (block && typeOf(block) === LOGIC_TAGS.if) {
    const parts = blockParts(block);
    if (parts.length > 1) {
      const nav = h('div', { class: `${CLS}-tpl-block`, role: 'group', 'aria-label': 'Branches' });
      parts.forEach((part) => {
        const btn = h('button', { type: 'button', class: `${CLS}-tpl-step${part === cmp ? ' is-current' : ''}`, title: String(part.get('code') || '') }, esc(NAMES[typeOf(part)]));
        part !== cmp && btn.addEventListener('click', () => editor.select(part));
        btn.toggleAttribute('aria-current', part === cmp);
        nav.appendChild(btn);
      });
      body.appendChild(nav);
    }
    if (lang.branches && type !== LOGIC_TAGS.else) {
      const hasElse = parts.some((p) => typeOf(p) === LOGIC_TAGS.else);
      const add = h('div', { class: `${CLS}-tpl-block`, role: 'group', 'aria-label': 'Add branch' });
      const btn = (label: string, title: string, run: () => void, disabled = false) => {
        const b = h('button', { type: 'button', class: `${CLS}-tpl-step ${CLS}-tpl-add`, title }, esc(label)) as HTMLButtonElement;
        b.disabled = disabled;
        b.addEventListener('click', run);
        add.appendChild(b);
      };
      btn('+ Else if', 'Add a condition checked when the ones before it are false', () => actions.addBranch(cmp, 'elseif'));
      btn('+ Else', hasElse ? 'This condition already has an Else' : 'Add what to show when every condition is false', () => actions.addBranch(cmp, 'else'), hasElse);
      body.appendChild(add);
    }
  }
  if (!isBranch(cmp)) {
    const hasBranches = (cmp.components().models as Component[]).some(isBranch);
    const row = h('div', { class: `${CLS}-tpl-block` });
    const unwrap = h(
      'button',
      {
        type: 'button',
        class: `${CLS}-tpl-step`,
        title: hasBranches ? 'Remove the Else if / Else branches first' : type === LOGIC_TAGS.each ? 'Show the content once, without repeating it' : 'Always show the content',
      },
      type === LOGIC_TAGS.each ? 'Remove loop' : 'Remove condition',
    ) as HTMLButtonElement;
    unwrap.disabled = hasBranches;
    unwrap.addEventListener('click', () => actions.unwrap(cmp));
    row.appendChild(unwrap);
    body.appendChild(row);
  }

  return {
    el: sec,
    update() {
      if (sec.contains(document.activeElement)) return;
      drawEditor();
    },
  };
}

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
