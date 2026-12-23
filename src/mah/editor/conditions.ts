/**
 * "Show when" on any block: one of the project's named conditions (or a new
 * one) puts the block between `#if(…)` and `#end`; "Always" takes them away.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../../icons';
import { CLS, Field, escapeHtml, h } from '../../inspector/fields';
import { hasValue } from '../../inspector/logicSection';
import { NamedCondition, conditionCode, projectSettings, saveProjectSettings } from '../../library/projectSettings';
import { T } from './convert';
import { conditionBuilder, directiveBlock, directiveKind, setDirectiveCode, variablePaths } from './logic';
import type { ConditionRow } from '../../templating/types';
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

/** The blocks a named condition shows (the first of each branch), for the canvas badges. Others say their code on the canvas already. */
export function conditionBadges(editor: Editor): { cmp: Component; label: string; title: string }[] {
  const list = projectSettings(editor).conditions;
  if (!list.length) return [];
  const out: { cmp: Component; label: string; title: string }[] = [];
  editor.getWrapper()?.onAll((c) => {
    if (!isDirective(c) || c.get('mahFrozen') || !['if', 'elseif', 'else'].includes(directiveKind(codeOf(c)))) return;
    const block = directiveBlock(c);
    const siblings = (c.parent()?.components().models || []) as Component[];
    const first = siblings.slice(siblings.indexOf(c) + 1).find((s) => s.get('type') !== T.comment);
    if (!first || isDirective(first) || !block) return;
    const kind = directiveKind(codeOf(c));
    const cond = conditionCode(codeOf(c).replace(/^#\{?elseif\}?/i, '#if'));
    const label = kind !== 'else' ? nameOf(list, cond) : nameOf(list, conditionCode(codeOf(block.opener))) && 'Otherwise';
    if (!label) return;
    out.push({ cmp: first, label: label.length > 32 ? `${label.slice(0, 31)}…` : label, title: kind === 'else' ? 'Shown when the condition above doesn’t hold' : `Shown when ${cond}` });
  });
  return out;
}

/** Colours to tell nested conditions apart. */
const HUES = 4;
/**
 * Each condition's lines on the canvas: how deep it is, and what its `#end`
 * ends. Only on the canvas's elements, not in the email.
 */
export function markLogic(editor: Editor): void {
  const { conditions } = projectSettings(editor);
  const visit = (parent: Component, outer: number) => {
    const open: string[] = [];
    parent.components().forEach((c: Component) => {
      if (!isDirective(c)) return visit(c, outer + open.length);
      const code = codeOf(c);
      const kind = directiveKind(code);
      const opens = kind === 'if' || kind === 'foreach' || /^#\{?(macro|define)\b/i.test(code.trim());
      if (opens) open.push(kind === 'if' ? nameOf(conditions, conditionCode(code)) || conditionCode(code) : code.trim().replace(/^#\{?\w+\}?\s*\(([\s\S]*)\)$/, '$1'));
      const el = c.getEl?.() as HTMLElement | undefined;
      const of = open[open.length - 1];
      if (el?.setAttribute) {
        const depth = outer + open.length - 1;
        if (of === undefined || kind === 'set' || kind === 'comment' || kind === 'other') ['data-mah-depth', 'data-mah-hue', 'data-mah-of'].forEach((a) => el.removeAttribute(a));
        else {
          el.setAttribute('data-mah-depth', String(depth));
          el.setAttribute('data-mah-hue', String(depth % HUES));
          el.setAttribute('data-mah-of', of.length > 60 ? `${of.slice(0, 59)}…` : of);
          el.style.setProperty('--mah-in', String(Math.min(depth, 6)));
        }
        // Long ones are cut off on the canvas.
        el.title = opens || kind === 'elseif' ? code : of ? `${code.trim()} of ${of}` : '';
      }
      if (kind === 'end') open.pop();
    });
  };
  const root = editor.getWrapper();
  root && visit(root, 0);
}

const SAYS: Record<string, string> = { equalsIgnoreCase: 'is', '==': 'is', '!=': 'is not', truthy: '', falsy: 'is false', '>': 'over', '<': 'under', contains: 'contains' };
/** A condition in words, for one without a name: `$lead.tier == "vip"` → “Tier is vip”. */
export function conditionLabel(rows: ConditionRow[]): string {
  const words = rows
    .map((r, i) => {
      const what = r.variable.slice(r.variable.lastIndexOf('.') + 1).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
      return [i ? (r.join === 'or' ? 'or' : 'and') : '', what, SAYS[r.op] ?? r.op, hasValue(r.op) ? r.value : ''].filter(Boolean).join(' ');
    })
    .join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
const autoName = (code: string) => {
  const rows = velocityGrammar.parseCondition(`#if(${conditionCode(code)})`);
  return rows ? conditionLabel(rows) : squeeze(conditionCode(code));
};

/** The simple yes-or-no conditions of the open email, each with its opposite. */
function usedConditions(editor: Editor): string[] {
  const out = new Set<string>();
  editor.getWrapper()?.onAll((c) => {
    if (!isDirective(c) || c.get('mahFrozen') || directiveKind(codeOf(c)) !== 'if') return;
    const rows = velocityGrammar.parseCondition(codeOf(c));
    if (rows?.length !== 1 || !rows[0].variable || !['truthy', 'falsy'].includes(rows[0].op)) return;
    (['truthy', 'falsy'] as const).forEach((op) => out.add(conditionCode(velocityGrammar.formatCondition('#if($x)', [{ ...rows[0], op }]))));
  });
  return [...out];
}

// Never valid as an #if code.
const NEW = '#new';
const EDIT = '#edit';

export function showWhenField(editor: Editor, cmp: Component): Field {
  const el = h('label', { class: `${CLS}-input ${CLS}-select ${CLS}-full`, 'data-attr': 'mah:show-when', title: 'Show this block only when a condition holds (#if in the template)' });
  const select = h('select', { 'aria-label': 'Show when' });
  el.append(select, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));
  const update = () => {
    if (document.activeElement === select) return;
    const { conditions } = projectSettings(editor);
    const code = conditionOf(cmp);
    const name = nameOf(conditions, code);
    const opts: [string, string][] = [['', 'Always'], ...conditions.map((c): [string, string] => [c.code, c.name])];
    // What the email already asks, and its opposite: no need to write it again.
    usedConditions(editor).forEach((c) => nameOf(conditions, c) || opts.push([c, / is false$/.test(autoName(c)) ? autoName(c) : `${autoName(c)} is true`]));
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
      const auto = () => (terms && c.code ? conditionLabel(terms) : 'VIP customers');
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
          conditionBuilder(terms!, listId, (now) => {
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
    const conditions = list.map((c) => ({ name: c.name.trim() || autoName(c.code), code: conditionCode(c.code), was: c.was })).filter((c) => c.name && c.code);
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
