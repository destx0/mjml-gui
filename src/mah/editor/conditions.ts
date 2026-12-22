/**
 * "Show when" on any block: one of the project's named conditions (or a new
 * one) puts the block between `#if(…)` and `#end`; "Always" takes them away.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../../icons';
import { CLS, Field, escapeHtml, h } from '../../inspector/fields';
import { NamedCondition, conditionCode, projectSettings, saveProjectSettings } from '../../library/projectSettings';
import { T } from './convert';
import { directiveBlock, directiveKind, setDirectiveCode } from './logic';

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
    if (code && !name) opts.push([code, code]);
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
export function openConditions(editor: Editor, o: { add?: boolean; onDone?: (added?: NamedCondition) => void } = {}): void {
  const before = projectSettings(editor).conditions;
  const list = before.map((c) => ({ ...c, was: c.code }));
  o.add && list.push({ name: '', code: '', was: '' });
  const wrap = h('div', { class: 'mah-saved-links' });
  const rows = h('div', { class: 'mah-saved-rows' });
  const paint = (focusLast = false) => {
    rows.innerHTML = '';
    list.forEach((c, i) => {
      const r = h('div', { class: 'mah-saved-row' });
      const name = h('input', { type: 'text', value: c.name, placeholder: 'VIP customers', 'aria-label': 'Name' });
      const code = h('input', { type: 'text', value: c.code, placeholder: '$lead.tier == "vip"', 'aria-label': 'Condition', class: `${CLS}-mono`, spellcheck: 'false' });
      name.addEventListener('input', () => (c.name = name.value));
      code.addEventListener('input', () => (c.code = code.value));
      [name, code].forEach((f) => f.addEventListener('keydown', (e) => (e.stopPropagation(), e.key === 'Enter' && save())));
      const del = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: `Remove ${c.name}`, 'aria-label': 'Remove' }, uiIcon('close'));
      del.addEventListener('click', () => (list.splice(i, 1), paint()));
      r.append(name, code, del);
      rows.appendChild(r);
      focusLast && i === list.length - 1 && setTimeout(() => name.focus());
    });
  };
  const add = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-icon` }, `${uiIcon('plus')}<span>Condition</span>`);
  add.addEventListener('click', () => (list.push({ name: '', code: '', was: '' }), paint(true)));
  const done = h('button', { type: 'button', class: `${CLS}-btn mah-primary` }, 'Save');
  let saved = false;
  const save = async () => {
    const conditions = list.map((c) => ({ name: c.name.trim(), code: conditionCode(c.code), was: c.was })).filter((c) => c.name && c.code);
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
  wrap.append(rows, foot);
  paint(o.add);
  editor.Modal.open({ title: 'Conditions', content: wrap });
  editor.Modal.onceClose?.(() => !saved && o.onDone?.());
}
