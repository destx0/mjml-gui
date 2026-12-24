/**
 * `#if` on any block: one of the project's named conditions (or a new
 * one) puts the block between `#if(…)` and `#end`; "None" takes them away.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../../icons';
import { CLS, Field, escapeHtml, h } from '../../inspector/fields';
import { NamedCondition, conditionCode, projectSettings, saveProjectSettings } from '../../library/projectSettings';
import { T } from './convert';
import { conditionBuilder, directiveKind, setDirectiveCode, variablePaths } from './logic';
import type { ConditionRow } from '../../templating/types';
import { textFlags } from './textFlags';
import { velocityGrammar } from '../../templating/velocityGrammar';

const codeOf = (c: Component | undefined) => String(c?.get('mahValue') || '');
const isDirective = (c: Component | undefined) => c?.get('type') === T.directive;

/** The `#if` right around this block alone, with nothing else in it. */
function ownIf(cmp: Component): { opener: Component; closer: Component } | undefined {
  const siblings = (cmp.parent()?.components().models || []).filter((c: Component) => c.get('type') !== T.comment) as Component[];
  const i = siblings.indexOf(cmp);
  const opener = siblings[i - 1];
  const closer = siblings[i + 1];
  if (!isDirective(opener) || !isDirective(closer)) return undefined;
  return directiveKind(codeOf(opener)) === 'if' && directiveKind(codeOf(closer)) === 'end' ? { opener, closer } : undefined;
}

/** What `#if(…)` this block alone sits in ('' = always shown). */
export function conditionOf(cmp: Component): string {
  const own = ownIf(cmp);
  return own ? conditionCode(codeOf(own.opener)) : '';
}

/** Show `cmp` only when `code` holds; `''` = always. The block stays selected. */
export function setCondition(editor: Editor, cmp: Component, code: string): void {
  const own = ownIf(cmp);
  if (!code) {
    own?.closer.remove();
    own?.opener.remove();
  } else if (own) setDirectiveCode(own.opener, `#if(${code})`);
  else {
    const parent = cmp.parent();
    if (!parent || cmp.get('mahFrozen')) return;
    const at = cmp.index();
    parent.components().add({ type: T.directive, mahValue: '#end' } as any, { at: at + 1 });
    parent.components().add({ type: T.directive, mahValue: `#if(${code})` } as any, { at });
  }
  editor.select(cmp);
}

const squeeze = (code: string) => code.replace(/\s+/g, ' ').trim();
const nameOf = (list: NamedCondition[], code: string) => list.find((c) => squeeze(c.code) === squeeze(code))?.name;

/** The name of the condition in this line, if the project has one for it. */
export const nameOfCondition = (list: NamedCondition[], line: string): string | undefined =>
  ['if', 'elseif'].includes(directiveKind(line)) ? nameOf(list, conditionCode(line.trim().replace(/^#\{?elseif\}?/i, '#if'))) : undefined;

/** The simple yes-or-no conditions of the open email, each with its opposite. */
function usedConditions(editor: Editor): string[] {
  const out = new Set<string>();
  const isText = textFlags(editor);
  editor.getWrapper()?.onAll((c) => {
    if (!isDirective(c) || c.get('mahFrozen') || directiveKind(codeOf(c)) !== 'if') return;
    const rows = velocityGrammar.parseCondition(codeOf(c));
    if (rows?.length !== 1 || !rows[0].variable) return;
    const [row] = rows;
    const compared = row.op === 'equalsIgnoreCase' && /^(true|false)$/i.test(row.value);
    if (!compared && row.op !== 'truthy' && row.op !== 'falsy') return;
    const both: ConditionRow[] = compared || isText(row.variable) ? ['true', 'false'].map((value) => ({ ...row, op: 'equalsIgnoreCase', value })) : [{ ...row, op: 'truthy' }, { ...row, op: 'falsy' }];
    both.forEach((r) => out.add(conditionCode(velocityGrammar.formatCondition('#if($x)', [r]))));
  });
  return [...out];
}

// Never valid as an #if code.
const NEW = '#new';
const EDIT = '#edit';

export function showWhenField(editor: Editor, cmp: Component): Field {
  const el = h('label', { class: `${CLS}-input ${CLS}-select ${CLS}-full`, 'data-attr': 'mah:show-when', title: 'Put #if(…) and #end around this block' });
  const select = h('select', { 'aria-label': '#if' });
  el.append(select, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));
  const update = () => {
    if (document.activeElement === select) return;
    const { conditions } = projectSettings(editor);
    const code = conditionOf(cmp);
    const name = nameOf(conditions, code);
    const opts: [string, string][] = [['', 'None'], ...conditions.map((c): [string, string] => [c.code, c.name])];
    // What the email already asks, and its opposite: no need to write it again.
    usedConditions(editor).forEach((c) => nameOf(conditions, c) || opts.push([c, c]));
    if (code && !opts.some(([v]) => v === code)) opts.push([code, code]);
    opts.push([NEW, 'New condition…']);
    conditions.length && opts.push([EDIT, 'Edit conditions…']);
    select.innerHTML = opts.map(([v, l]) => `<option value="${escapeHtml(v)}">${escapeHtml(l)}</option>`).join('');
    select.value = name ? conditions.find((c) => c.name === name)!.code : code;
  };
  select.addEventListener('change', () => {
    const v = select.value;
    select.blur();
    if (v === NEW) openConditions(editor, { add: true, onDone: (added) => (added ? setCondition(editor, cmp, added.code) : update()) });
    else if (v === EDIT) openConditions(editor, { onDone: update });
    else setCondition(editor, cmp, v);
  });
  update();
  return { el, update };
}

/** The project's conditions: name and `#if` code each. Renaming the code updates the open email's blocks that use it. */
export function openConditions(editor: Editor, o: { add?: boolean; code?: string; onDone?: (added?: NamedCondition) => void } = {}): void {
  const before = projectSettings(editor).conditions;
  const list: (NamedCondition & { was: string; asCode?: boolean })[] = before.map((c) => ({ ...c, was: c.code }));
  o.add && list.push({ name: '', code: o.code || '', was: '' });
  const wrap = h('div', { class: 'mah-saved-links' });
  const rows = h('div', { class: 'mah-saved-rows' });
  const listId = 'mah-conditions-vars';
  const vars = h('datalist', { id: listId });
  variablePaths(editor).then((paths) => (vars.innerHTML = paths.map((p) => `<option value="${escapeHtml(p)}"></option>`).join('')));
  const paint = (focusLast = false) => {
    rows.innerHTML = '';
    list.forEach((c, i) => {
      const r = h('div', { class: 'mah-cond-item' });
      const terms = velocityGrammar.parseCondition(`#if(${c.code || '$'})`) ?? (c.code ? null : [{ variable: '', op: 'truthy' as const, value: '', join: 'and' as const }]);
      const auto = () => squeeze(c.code) || 'Name';
      const name = h('input', { type: 'text', value: c.name, placeholder: auto(), 'aria-label': 'Name', class: 'mah-cond-name' });
      name.addEventListener('input', () => (c.name = name.value));
      const del = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: `Remove ${c.name}`, 'aria-label': 'Remove' }, uiIcon('close'));
      del.addEventListener('click', () => (list.splice(i, 1), paint()));
      r.append(name, del);
      const asCode = !terms || !!c.asCode;
      if (asCode) {
        const code = h('input', { type: 'text', value: c.code, placeholder: '$lead.tier == "vip"', 'aria-label': 'Condition', class: `${CLS}-mono mah-cond-code`, spellcheck: 'false' });
        code.addEventListener('input', () => (c.code = code.value));
        r.appendChild(code);
      } else {
        r.appendChild(
          conditionBuilder(editor, terms!, listId, (now) => {
            // Without a variable it isn't a condition yet.
            c.code = now.some((t) => t.variable) ? conditionCode(velocityGrammar.formatCondition('#if($x)', now.filter((t) => t.variable))) : '';
            name.placeholder = auto();
          }),
        );
      }
      const mode = h('button', { type: 'button', class: `${CLS}-tpl-step mah-cond-mode`, title: terms ? '' : 'Too complex for the builder' }, asCode ? 'Use the builder' : 'Write it as code') as HTMLButtonElement;
      mode.disabled = !terms;
      mode.addEventListener('click', () => {
        c.asCode = !asCode;
        paint();
      });
      r.appendChild(mode);
      r.addEventListener('keydown', (e) => (e.stopPropagation(), e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && save()));
      rows.appendChild(r);
      focusLast && i === list.length - 1 && setTimeout(() => (r.querySelector<HTMLElement>(`.${CLS}-cond-var`) || name).focus());
    });
  };
  const add = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-icon` }, `${uiIcon('plus')}<span>New condition</span>`);
  add.addEventListener('click', () => (list.push({ name: '', code: '', was: '' }), paint(true)));
  const done = h('button', { type: 'button', class: `${CLS}-btn mah-primary` }, 'Save');
  let saved = false;
  const save = async () => {
    const conditions = list.map((c) => ({ name: c.name.trim() || squeeze(conditionCode(c.code)), code: conditionCode(c.code), was: c.was })).filter((c) => c.name && c.code);
    saved = true;
    editor.Modal.close();
    // Blocks of the open email follow a changed condition.
    const changed = new Map(conditions.filter((c) => c.was && c.was !== c.code).map((c) => [squeeze(c.was), c.code]));
    changed.size &&
      editor.getWrapper()?.onAll((d) => {
        if (!isDirective(d) || d.get('mahFrozen') || directiveKind(codeOf(d)) !== 'if') return;
        const next = changed.get(squeeze(conditionCode(codeOf(d))));
        next && setDirectiveCode(d, `#if(${next})`);
      });
    await saveProjectSettings(editor, { conditions: conditions.map(({ name, code }) => ({ name, code })) });
    const last = conditions[conditions.length - 1];
    o.onDone?.(o.add && last && !last.was ? { name: last.name, code: last.code } : undefined);
  };
  done.addEventListener('click', save);
  const foot = h('div', { class: 'mah-saved-foot' });
  foot.append(add, done);
  wrap.append(rows, vars, foot);
  paint(o.add);
  editor.Modal.open({ title: 'Conditions', content: wrap });
  editor.Modal.onceClose?.(() => !saved && o.onDone?.());
}

export const CONDITIONS_CSS = `
.mah-cond-item { display: grid; grid-template-columns: minmax(0, 1fr) 24px; gap: 6px; align-items: start; padding-bottom: 12px; border-bottom: 1px solid var(--mj-line, rgba(127,127,127,.2)); }
.mah-cond-item > .mah-cond-name, .mah-cond-item > .mah-cond-code { height: 26px; padding: 0 8px; border: 1px solid var(--mj-line-2, rgba(255,255,255,.12)); border-radius: 5px; background: var(--mj-input, rgba(0,0,0,.2)); color: var(--mj-fg); font: inherit; min-width: 0; }
.mah-cond-item > .mah-cond-code, .mah-cond-item > .${CLS}-cond, .mah-cond-item > .mah-cond-mode { grid-column: 1; }
.mah-cond-item .${CLS}-cond-row { grid-template-columns: minmax(0, 1.2fr) auto minmax(0, 1fr) 24px; }
.mah-cond-item .${CLS}-cond-row > .${CLS}-cond-var { grid-column: auto; }
.mah-cond-item .${CLS}-cond-row > .${CLS}-cond-del { grid-column: 4; }
.mah-cond-item > .mah-cond-mode { justify-self: start; }
`;
