/**
 * Logic panel for .mah Velocity directive nodes (`#if`, `#elseif`, `#else`,
 * `#foreach`, `#set`, `#end`).
 *
 * Uses the condition/loop builder UI and `velocityGrammar` (templating/),
 * operating on sibling `mahl-directive` components at the same
 * nesting depth inside their parent.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../../icons';
import { CLS, escapeHtml, h } from '../../inspector/fields';
import { OPERATORS, hasValue } from '../../inspector/logicSection';
import { getTemplateLanguage } from '../../templating';
import { scenarioPaths } from '../../templating/tokens';
import type { ConditionOp, ConditionRow, LoopSpec } from '../../templating/types';
import { velocityGrammar } from '../../templating/velocityGrammar';
import { conditionCode, projectSettings } from '../../library/projectSettings';
import { losesBlocks } from './boardGuard';
import { T } from './convert';
import { type DirectiveKind, directiveKind } from './directives';
import { templateSource } from './source';
import { textFlags } from './textFlags';

export interface MahDirectiveBlock {
  kind: 'if' | 'foreach';
  opener: Component;
  branches: Component[];
  closer: Component | null;
  /** From the opening line to its `#end`, with what is between. */
  lines: Component[];
}

const OPENER_RE = /^#\{?(if|foreach|macro|define)\b/i;

export { directiveKind };

const isDirective = (c: Component) => c.get('type') === T.directive;
const codeOf = (c: Component) => String(c.get('mahValue') || '');

/** Find the matching sibling block (`#if`…`#end` or `#foreach`…`#end`) containing `cmp`. */
export function directiveBlock(cmp: Component): MahDirectiveBlock | null {
  if (!isDirective(cmp)) return null;
  const parent = cmp.parent();
  if (!parent) return null;
  const siblings = parent.components().models as Component[];
  const idx = siblings.indexOf(cmp);
  if (idx < 0) return null;
  const kind = directiveKind(codeOf(cmp));

  // Locate the opening directive (`#if` or `#foreach`) at our nesting level.
  let openIdx = -1;
  if (kind === 'if' || kind === 'foreach') {
    openIdx = idx;
  } else if (kind === 'elseif' || kind === 'else' || kind === 'end') {
    let depth = 0;
    for (let i = idx - 1; i >= 0; i--) {
      if (!isDirective(siblings[i])) continue;
      const k = directiveKind(codeOf(siblings[i]));
      if (k === 'end') depth++;
      else if (OPENER_RE.test(codeOf(siblings[i]).trim())) {
        if (depth === 0) {
          if (k === 'if' || k === 'foreach') openIdx = i;
          break;
        }
        depth--;
      }
    }
  }
  if (openIdx < 0) return null;

  const opener = siblings[openIdx];
  const openKind = directiveKind(codeOf(opener)) as 'if' | 'foreach';
  const branches: Component[] = [opener];
  let closer: Component | null = null;
  let depth = 0;

  for (let i = openIdx + 1; i < siblings.length; i++) {
    if (!isDirective(siblings[i])) continue;
    const raw = codeOf(siblings[i]).trim();
    const k = directiveKind(raw);
    if (OPENER_RE.test(raw)) {
      depth++;
    } else if (k === 'end') {
      if (depth === 0) {
        closer = siblings[i];
        break;
      }
      depth--;
    } else if (depth === 0 && openKind === 'if' && (k === 'elseif' || k === 'else')) {
      branches.push(siblings[i]);
    }
  }
  return { kind: openKind, opener, branches, closer, lines: closer ? siblings.slice(openIdx, siblings.indexOf(closer) + 1) : [] };
}

/** Update a directive's source, label and canvas chip view. */
export function setDirectiveCode(cmp: Component, next: string): void {
  const trimmed = next.replace(/\s+$/, '');
  if (!trimmed || trimmed === codeOf(cmp)) return;
  cmp.set('mahValue', trimmed);
  const label = trimmed.trim();
  cmp.set('name', label.length > 48 ? `${label.slice(0, 47)}…` : label);
  (cmp as any).view?.render();
}

/** Add an empty `#elseif` or `#else` branch into `cmp`'s `#if` block. */
export function addMahBranch(editor: Editor, cmp: Component, kind: 'elseif' | 'else'): Component | null {
  const block = directiveBlock(cmp);
  const parent = cmp.parent();
  if (!block || block.kind !== 'if' || !parent) return null;
  if (kind === 'else' && block.branches.some((b) => directiveKind(codeOf(b)) === 'else')) return null;

  const siblings = parent.components().models as Component[];
  const existingElse = block.branches.find((b) => directiveKind(codeOf(b)) === 'else');
  const anchor = kind === 'elseif' && existingElse ? existingElse : block.closer;
  const at = anchor ? siblings.indexOf(anchor) : siblings.length;
  const code = kind === 'else' ? '#else' : '#elseif($condition)';
  const added = parent.components().add({ type: T.directive, mahValue: code } as any, { at });
  const dir = Array.isArray(added) ? added[0] : added;
  dir && editor.select(dir as any);
  return dir || null;
}

/** An `#if`'s branch: its line and what it shows, up to the next branch or `#end`. */
export function branchRange(cmp: Component): Component[] {
  const block = directiveBlock(cmp);
  const parent = cmp.parent();
  const at = block?.branches.indexOf(cmp) ?? -1;
  if (!block || !parent || at < 0) return [];
  const siblings = parent.components().models as Component[];
  const stop = block.branches[at + 1] || block.closer;
  return siblings.slice(siblings.indexOf(cmp), stop ? siblings.indexOf(stop) : siblings.length);
}

/** `list` with all of each `#if` or `#foreach` that one of its lines is in it of. In order, per parent. */
export function wholeLogic(list: Component[]): Component[] {
  const out = new Set<Component>();
  list.forEach((c) => {
    const block = directiveBlock(c);
    const siblings = (c.parent()?.components().models || []) as Component[];
    if (block?.closer) siblings.slice(siblings.indexOf(block.opener), siblings.indexOf(block.closer) + 1).forEach((s) => out.add(s));
    else out.add(c);
  });
  return Array.from(out);
}

/** Remove an `#elseif` or `#else` branch and its body up to the next sibling branch/`#end`. */
export function removeMahBranch(editor: Editor, cmp: Component): void {
  const block = directiveBlock(cmp);
  if (!block || block.kind !== 'if' || block.branches.indexOf(cmp) <= 0) return;
  branchRange(cmp).forEach((c) => c.remove());
  editor.select(block.opener as any);
}

/** First and last of blocks that follow each other, so one condition can go around them. */
export function wrapRange(list: Component[]): { first: Component; last: Component } | undefined {
  const parent = list[0]?.parent();
  if (!parent || list.some((c) => c.parent() !== parent || c.get('mahFrozen'))) return undefined;
  const all = new Set(wholeLogic(list));
  const siblings = parent.components().models as Component[];
  const at = Array.from(all, (c) => siblings.indexOf(c));
  const range = siblings.slice(Math.min(...at), Math.max(...at) + 1);
  const passed = (c: Component) => all.has(c) || c.get('type') === T.comment || (c.get('type') === 'textnode' && !String(c.get('content') ?? '').trim());
  return range.every(passed) ? { first: range[0], last: range[range.length - 1] } : undefined;
}

/** Put blocks inside `#if(…)` or `#foreach(…)`: a line before them and `#end` after. */
export function wrapMahBlock(editor: Editor, blocks: Component | Component[], code: string): Component | null {
  const range = wrapRange(([] as Component[]).concat(blocks));
  const parent = range?.first.parent();
  if (!range || !parent || losesBlocks(editor, parent)) return null;
  const at = range.first.index();
  parent.components().add({ type: T.directive, mahValue: '#end' } as any, { at: range.last.index() + 1 });
  const added = parent.components().add({ type: T.directive, mahValue: code } as any, { at });
  const opener = (Array.isArray(added) ? added[0] : added) as Component | undefined;
  opener && editor.select(opener as any);
  return opener || null;
}

/**
 * Remove `#if`/`#foreach` and its matching `#end`, keeping the body content inside.
 * With other branches: only what's in `keep` stays.
 */
export function unwrapMahBlock(editor: Editor, cmp: Component, keep?: Component): void {
  const block = directiveBlock(cmp);
  if (!block) return;
  if (block.kind === 'if' && block.branches.length > 1) {
    if (!keep || !block.branches.includes(keep)) return;
    const kept = branchRange(keep).slice(1);
    const gone = [...block.branches.flatMap((b) => (b === keep ? [b] : branchRange(b))), ...(block.closer ? [block.closer] : [])];
    gone.forEach((c) => c.remove());
    editor.select(kept.find((c) => !isDirective(c)) as any);
    return;
  }
  const parent = cmp.parent();
  const siblings = parent ? (parent.components().models as Component[]) : [];
  const nextSel = siblings[siblings.indexOf(block.opener) + 1];
  block.closer?.remove();
  block.opener.remove();
  if (nextSel && nextSel !== block.closer) editor.select(nextSel as any);
  else editor.select(undefined as any);
}

const SET_RE = /^#\{?set\}?\s*\(\s*\$\{?([A-Za-z_][\w-]*)\}?\s*=\s*([\s\S]+?)\s*\)$/;

function parseSet(code: string): { name: string; expr: string } | null {
  const m = SET_RE.exec(code.trim());
  return m ? { name: m[1], expr: m[2] } : null;
}

/** Name this condition's code and keep it (`conditions.ts`). */
export const evSaveCondition = 'mah:save-condition';

let preferCode = false;
let listSeq = 0;

export async function variablePaths(editor: Editor): Promise<string[]> {
  const seen = new Set<string>(await scenarioPaths(editor).catch(() => [] as string[]));
  const lang = getTemplateLanguage(editor);
  try {
    lang?.variables(templateSource(editor)).forEach((p) => seen.add(p.replace(/\[\]/g, '')));
  } catch {
    // Nothing to scan yet.
  }
  return Array.from(seen);
}

const KIND_LABELS: Record<DirectiveKind, string> = {
  if: '#if',
  elseif: '#elseif',
  else: '#else',
  foreach: '#foreach',
  end: '#end',
  set: '#set',
  comment: '## comment',
  other: 'Velocity',
};

const input = (attrs: Record<string, string>, value: string, onInput: (v: string) => void) => {
  const el = h('input', { type: 'text', spellcheck: 'false', ...attrs }) as HTMLInputElement;
  el.value = value;
  el.addEventListener('input', () => onInput(el.value));
  el.addEventListener('keydown', (e) => e.stopPropagation());
  return el;
};

/** An `#if`'s branches by name; several `#elseif` are numbered. */
export function branchNames(block: MahDirectiveBlock): { branch: Component; label: string }[] {
  const more = block.branches.filter((b) => directiveKind(codeOf(b)) === 'elseif');
  return block.branches.map((branch) => ({ branch, label: KIND_LABELS[directiveKind(codeOf(branch))] + (more.length > 1 && more.includes(branch) ? ` ${more.indexOf(branch) + 1}` : '') }));
}

/** Rows of variable, comparison and value that make a condition. `listId`: the variables to suggest. */
export function conditionBuilder(editor: Editor, rows: ConditionRow[], listId: string, onChange: (rows: ConditionRow[]) => void): HTMLElement {
  const wrap = h('div', { class: `${CLS}-cond` });
  const commit = () => onChange(rows);
  const draw = () => {
    wrap.innerHTML = '';
    rows.forEach((row, i) => {
      if (i) {
        const join = h(
          'button',
          { type: 'button', class: `${CLS}-cond-join`, title: '&&: both must hold. ||: one is enough. && goes first. Click to switch.' },
          row.join === 'or' ? '||' : '&&',
        );
        join.dataset.join = row.join;
        join.addEventListener('click', () => {
          row.join = row.join === 'or' ? 'and' : 'or';
          commit();
          draw();
        });
        wrap.appendChild(join);
      }
      const line = h('div', { class: `${CLS}-cond-row`, 'data-row': String(i) });
      const variable = input(
        { class: `${CLS}-cond-var`, list: listId, placeholder: 'Data name', 'aria-label': 'Data name', title: 'Data name: the variable it depends on (see the Data tab)' },
        // What a new condition is written with is no name yet.
        row.variable === 'condition' ? '' : row.variable,
        (v) => {
          row.variable = v.replace(/^\$!?\{?|\}$/g, '').trim();
          commit();
        },
      );
      // A flag that is text in the data: compared, or "false" would count as true.
      variable.addEventListener('change', () => {
        if (hasValue(row.op) || !row.variable || !textFlags(editor)(row.variable)) return;
        row.value = row.op === 'truthy' ? 'true' : 'false';
        row.op = op.value = 'equalsIgnoreCase';
        value.value = row.value;
        value.hidden = false;
        commit();
      });
      const op = h('select', { class: `${CLS}-cond-op`, 'aria-label': 'Comparison', title: 'What it must be' }) as HTMLSelectElement;
      op.innerHTML = OPERATORS.map(
        (o) => `<option value="${escapeHtml(o.op)}" title="${escapeHtml(o.title)}"${o.op === row.op ? ' selected' : ''}>${escapeHtml(o.label)}</option>`,
      ).join('');
      op.addEventListener('change', () => {
        row.op = op.value as ConditionOp;
        value.hidden = !hasValue(row.op);
        commit();
      });
      const value = input({ class: `${CLS}-cond-val`, placeholder: 'Value', 'aria-label': 'Value' }, row.value, (v) => {
        row.value = v;
        delete (row as any).quoted;
        commit();
      });
      value.hidden = !hasValue(row.op);
      const remove = h(
        'button',
        { type: 'button', class: `${CLS}-icon-btn ${CLS}-cond-del`, title: 'Remove this condition', 'aria-label': 'Remove this condition' },
        uiIcon('close'),
      ) as HTMLButtonElement;
      remove.disabled = rows.length < 2;
      remove.addEventListener('click', () => {
        rows.splice(i, 1);
        commit();
        draw();
      });
      line.append(variable, op, value, remove);
      wrap.appendChild(line);
    });
    const add = h('button', { type: 'button', class: `${CLS}-tpl-step ${CLS}-tpl-add`, title: 'Another one that must hold too' }, '+ Condition');
    add.addEventListener('click', () => {
      rows.push({ variable: '', op: 'truthy', value: '', join: 'and' });
      commit();
      draw();
      (wrap.querySelector(`[data-row="${rows.length - 1}"] .${CLS}-cond-var`) as HTMLInputElement | null)?.focus();
    });
    wrap.appendChild(add);
  };
  draw();
  return wrap;
}

/** The project's named conditions, to use one here or to keep this one. */
function savedConditions(editor: Editor, cmp: Component, redraw: () => void): HTMLElement {
  const el = h('div', { class: `${CLS}-tpl-block` });
  const squeeze = (s: string) => s.replace(/\s+/g, ' ').trim();
  const now = () => squeeze(conditionCode(codeOf(cmp).replace(/^#\{?elseif\}?/i, '#if')));
  const paint = () => {
    const { conditions } = projectSettings(editor);
    const used = conditions.find((c) => squeeze(c.code) === now());
    const field = h('label', { class: `${CLS}-input ${CLS}-select ${CLS}-full`, title: 'Conditions with a name can be used again on any block' });
    const select = h('select', { 'aria-label': 'Saved condition' });
    select.innerHTML = [
      `<option value="">${conditions.length ? 'Saved conditions…' : 'No saved conditions yet'}</option>`,
      ...conditions.map((c, i) => `<option value="${i}">${escapeHtml(c.name)}</option>`),
      used ? '' : '<option value="save">Save this one…</option>',
    ].join('');
    select.value = used ? String(conditions.indexOf(used)) : '';
    select.addEventListener('change', () => {
      if (select.value === 'save') return void editor.trigger(evSaveCondition, now(), paint);
      const pick = conditions[Number(select.value)];
      if (select.value === '' || !pick) return paint();
      setDirectiveCode(cmp, `${/^#\{?\w+\}?/.exec(codeOf(cmp).trim())?.[0] ?? '#if'}(${pick.code})`);
      paint();
      redraw();
    });
    field.append(select, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));
    el.replaceChildren(field);
  };
  paint();
  return el;
}

export function mahLogicSection(editor: Editor, cmp: Component): { el: HTMLElement; update(): void } {
  const kind = directiveKind(codeOf(cmp));
  const listId = `mah-logic-vars-${++listSeq}`;
  const sec = h('section', { class: `${CLS}-sec ${CLS}-sec-tpl` });
  sec.innerHTML = `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title">${uiIcon(kind === 'foreach' ? 'loop' : kind === 'set' ? 'data' : 'logic')}${escapeHtml(KIND_LABELS[kind])}</span></div>`;
  const body = h('div', { class: `${CLS}-sec-body` });
  sec.appendChild(body);
  const datalist = h('datalist', { id: listId }) as HTMLDataListElement;
  sec.appendChild(datalist);
  variablePaths(editor).then((paths) => {
    datalist.innerHTML = paths.map((p) => `<option value="${escapeHtml(p)}"></option>`).join('');
  });

  const editorBox = h('div', { class: `${CLS}-logic-edit` });
  const codeArea = () => {
    const area = h('textarea', {
      class: `${CLS}-tpl-code mah-code`,
      rows: '3',
      spellcheck: 'false',
      'aria-label': 'Velocity code',
    }) as HTMLTextAreaElement;
    area.value = codeOf(cmp);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const apply = () => {
      timer && clearTimeout(timer);
      timer = null;
      setDirectiveCode(cmp, area.value.trim());
    };
    area.addEventListener('input', () => {
      timer && clearTimeout(timer);
      timer = setTimeout(apply, 350);
    });
    area.addEventListener('change', apply);
    area.addEventListener('blur', apply);
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) apply();
    });
    return area;
  };

  const loopBuilder = (loop: LoopSpec) => {
    const wrap = h('div', { class: `${CLS}-cond-row ${CLS}-loop-row` });
    const commit = () => setDirectiveCode(cmp, velocityGrammar.formatLoop(codeOf(cmp), loop));
    const item = input(
      { class: `${CLS}-cond-item`, placeholder: 'item', 'aria-label': 'Item name', title: 'Name of each item ($item inside the loop)' },
      loop.item,
      (v) => {
        loop.item = v.replace(/^\$/, '').trim();
        commit();
      },
    );
    const list = input(
      { class: `${CLS}-cond-var`, list: listId, placeholder: 'items', 'aria-label': 'List', title: 'The list to repeat over (from the Data tab)' },
      loop.list,
      (v) => {
        loop.list = v.replace(/^\$!?\{?|\}$/g, '').trim();
        commit();
      },
    );
    wrap.append(h('span', { class: `${CLS}-cond-word` }, '$'), item, h('span', { class: `${CLS}-cond-word` }, 'in'), list);
    return wrap;
  };

  const setBuilder = (parsed: { name: string; expr: string }) => {
    const wrap = h('div', { class: `${CLS}-cond-row ${CLS}-loop-row` });
    const commit = () => setDirectiveCode(cmp, `#set($${parsed.name || 'name'} = ${parsed.expr || '""'})`);
    const name = input({ class: `${CLS}-cond-item`, placeholder: 'name', 'aria-label': 'Variable name' }, parsed.name, (v) => {
      parsed.name = v.replace(/^\$!?\{?|\}$/g, '').trim();
      commit();
    });
    const expr = input({ class: `${CLS}-cond-var`, placeholder: '"value"', 'aria-label': 'Value expression' }, parsed.expr, (v) => {
      parsed.expr = v.trim();
      commit();
    });
    wrap.append(h('span', { class: `${CLS}-cond-word` }, '$'), name, h('span', { class: `${CLS}-cond-word` }, '='), expr);
    return wrap;
  };

  const canBuild = () => {
    const code = codeOf(cmp);
    if (kind === 'if' || kind === 'elseif') return !!velocityGrammar.parseCondition(code);
    if (kind === 'foreach') return !!velocityGrammar.parseLoop(code);
    if (kind === 'set') return !!parseSet(code);
    return false;
  };

  const supportsBuilder = kind === 'if' || kind === 'elseif' || kind === 'foreach' || kind === 'set';

  const drawEditor = () => {
    editorBox.innerHTML = '';
    if (kind === 'else') return;
    const buildable = canBuild();
    const asCode = !supportsBuilder || preferCode || !buildable;
    if (supportsBuilder) {
      const modes = h('div', { class: `${CLS}-seg ${CLS}-logic-modes`, role: 'radiogroup', 'aria-label': 'Edit as' });
      const mode = (label: string, isCode: boolean, title: string, disabled = false) => {
        const b = h(
          'button',
          { type: 'button', role: 'radio', class: `${CLS}-seg-btn`, title, 'aria-checked': String(asCode === isCode) },
          label,
        ) as HTMLButtonElement;
        b.disabled = disabled;
        b.addEventListener('click', () => {
          preferCode = isCode;
          drawEditor();
        });
        modes.appendChild(b);
      };
      mode('Builder', false, buildable ? 'Build from variables' : 'Too complex for the builder — edit as code', !buildable);
      mode('Code', true, 'Edit Velocity code');
      editorBox.appendChild(modes);
    }
    if (asCode) {
      editorBox.appendChild(codeArea());
      return;
    }
    const code = codeOf(cmp);
    if (kind === 'foreach') editorBox.appendChild(loopBuilder(velocityGrammar.parseLoop(code)!));
    else if (kind === 'set') editorBox.appendChild(setBuilder(parseSet(code)!));
    else editorBox.appendChild(conditionBuilder(editor, velocityGrammar.parseCondition(code)!, listId, (rows) => setDirectiveCode(cmp, velocityGrammar.formatCondition(codeOf(cmp), rows))));
  };

  drawEditor();
  if (kind === 'if' || kind === 'elseif') body.appendChild(savedConditions(editor, cmp, drawEditor));
  body.appendChild(editorBox);

  // Branch navigation and block actions.
  const block = directiveBlock(cmp);
  if (block && kind === 'end') {
    const nav = h('div', { class: `${CLS}-tpl-block` });
    const jump = h(
      'button',
      { type: 'button', class: `${CLS}-tpl-step`, title: codeOf(block.opener) },
      `Jump to ${escapeHtml(KIND_LABELS[block.kind])}`,
    );
    jump.addEventListener('click', () => editor.select(block.opener as any));
    nav.appendChild(jump);
    body.appendChild(nav);
  }
  if (block && block.kind === 'if' && kind !== 'end') {
    if (block.branches.length > 1) {
      const nav = h('div', { class: `${CLS}-tpl-block`, role: 'group', 'aria-label': 'Branches' });
      block.branches.forEach((part) => {
        const k = directiveKind(codeOf(part));
        const btn = h(
          'button',
          { type: 'button', class: `${CLS}-tpl-step${part === cmp ? ' is-current' : ''}`, title: codeOf(part) },
          escapeHtml(KIND_LABELS[k]),
        );
        part !== cmp && btn.addEventListener('click', () => editor.select(part as any));
        part === cmp ? btn.setAttribute('aria-current', 'true') : btn.removeAttribute('aria-current');
        nav.appendChild(btn);
      });
      body.appendChild(nav);
    }
    if (kind !== 'else') {
      const hasElse = block.branches.some((b) => directiveKind(codeOf(b)) === 'else');
      const add = h('div', { class: `${CLS}-tpl-block`, role: 'group', 'aria-label': 'Add branch' });
      const btn = (label: string, title: string, run: () => void, disabled = false) => {
        const b = h('button', { type: 'button', class: `${CLS}-tpl-step ${CLS}-tpl-add`, title }, escapeHtml(label)) as HTMLButtonElement;
        b.disabled = disabled;
        b.addEventListener('click', run);
        add.appendChild(b);
      };
      btn('+ #elseif', 'Add an #elseif branch before #else / #end', () => addMahBranch(editor, cmp, 'elseif'));
      btn('+ #else', hasElse ? 'This condition already has an #else' : 'Add an #else branch', () => addMahBranch(editor, cmp, 'else'), hasElse);
      body.appendChild(add);
    }
  }
  if (block && (kind === 'if' || kind === 'foreach')) {
    const hasBranches = block.kind === 'if' && block.branches.length > 1;
    const row = h('div', { class: `${CLS}-tpl-block` });
    const step = (label: string, title: string, run: () => void) => {
      const b = h('button', { type: 'button', class: `${CLS}-tpl-step`, title }, escapeHtml(label));
      b.addEventListener('click', run);
      return b;
    };
    const unwrap = step(
      kind === 'foreach' ? 'Remove #foreach' : 'Remove #if',
      hasBranches ? 'Remove the condition, keeping the content of one branch' : kind === 'foreach' ? 'Remove #foreach and #end, keeping the content' : 'Remove #if and #end, keeping the content',
      () => {
        if (!hasBranches) return unwrapMahBlock(editor, cmp);
        // Which content stays?
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', 'Keep the content of');
        row.replaceChildren(...branchNames(block).map(({ branch, label }) => step(`Keep ${label}`, codeOf(branch), () => unwrapMahBlock(editor, cmp, branch))));
        row.querySelector('button')?.focus();
      },
    );
    row.appendChild(unwrap);
    body.appendChild(row);
  } else if (block && (kind === 'elseif' || kind === 'else')) {
    const row = h('div', { class: `${CLS}-tpl-block` });
    const del = h(
      'button',
      { type: 'button', class: `${CLS}-tpl-step`, title: 'Remove this branch and its content' },
      kind === 'else' ? 'Remove #else' : 'Remove #elseif',
    );
    del.addEventListener('click', () => removeMahBranch(editor, cmp));
    row.appendChild(del);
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
