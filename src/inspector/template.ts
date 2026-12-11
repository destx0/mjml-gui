/**
 * Design panel for template code: edit a marker (`#if(…)`, `#end`…), jump
 * through its block, and wrap any element in a condition or a loop.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { getTemplateLanguage } from '../templating';
import { MARKER_PARENTS, codeOf, describeMarker, isMarker, markerBlocks, markerDef } from '../templating/component';
import { BRANCH_TYPES, LOGIC_TAGS, blockOf, isBranch, isLogic, isLogicBlock } from '../templating/logic';
import { isLogicHost, logicDef } from '../templating/logicBlocks';
import { menu } from '../workspace/ui/kit';
import { CLS, h } from './fields';

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const HINTS: Record<string, string> = {
  'open:if': 'Everything up to the matching #else or #end is sent only when this condition is true.',
  'branch:if': 'Used when the conditions before it are false.',
  'open:loop': 'Everything up to the matching #end repeats once per item.',
  'open:macro': 'Defines reusable template code, up to the matching #end.',
  'close:other': 'Ends the block it belongs to.',
  'statement:set': 'Sets a variable for the rest of the email.',
  'statement:macro': 'Runs a macro here.',
  'statement:other': 'Runs here when the email is sent.',
  'comment:comment': 'A note for people editing the template. It is not in the sent email.',
  'output:output': 'Printed here when the email is sent.',
};

/** Focus requested for the next render (after wrapping or double-click). */
const focusNext = new WeakMap<Editor, Component | null>();

export function templateSection(editor: Editor, cmp: Component): HTMLElement | null {
  const lang = getTemplateLanguage(editor);
  if (!lang || !isMarker(cmp)) return null;
  const info = describeMarker(codeOf(cmp), editor);
  const sec = h('section', { class: `${CLS}-sec ${CLS}-sec-tpl` });
  sec.innerHTML = `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title">${uiIcon('logic')}${esc(lang.label)}</span></div>`;
  const body = h('div', { class: `${CLS}-sec-body` });
  sec.appendChild(body);

  const area = h('textarea', { class: `${CLS}-tpl-code`, rows: '3', spellcheck: 'false', 'aria-label': `${lang.label} code` }) as HTMLTextAreaElement;
  area.value = codeOf(cmp);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const apply = () => {
    timer && clearTimeout(timer);
    timer = null;
    const next = area.value.trim();
    if (next && next !== codeOf(cmp)) cmp.set('code', next);
  };
  area.addEventListener('input', () => {
    timer && clearTimeout(timer);
    timer = setTimeout(apply, 400);
  });
  area.addEventListener('blur', apply);
  // Keep editor shortcuts (⌫ deletes the element…) out of the text box.
  area.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) apply();
  });
  body.appendChild(area);

  const hint = HINTS[`${info.role}:${info.family}`] || HINTS[`${info.role}:other`];
  if (hint) (sec.querySelector(`.${CLS}-sec-title`) as HTMLElement | null)?.setAttribute('title', hint);

  // The block this marker belongs to: #if → #elseif → #else → #end.
  const block = markerBlocks(editor).blocks.get(cmp);
  if (block && block.length > 1) {
    const nav = h('div', { class: `${CLS}-tpl-block`, role: 'group', 'aria-label': 'Block' });
    block.forEach((part) => {
      const p = describeMarker(codeOf(part), editor);
      const btn = h('button', { type: 'button', class: `${CLS}-tpl-step${part === cmp ? ' is-current' : ''}`, title: codeOf(part) }, esc(p.keyword));
      part !== cmp && btn.addEventListener('click', () => editor.select(part));
      btn.toggleAttribute('aria-current', part === cmp);
      nav.appendChild(btn);
    });
    body.appendChild(nav);
    // #if / #elseif: add a branch after this one, or a final #else.
    const opener = describeMarker(codeOf(block[0]), editor);
    const branches = lang.branches;
    if (branches && opener.family === 'if' && info.role !== 'close' && sameParent(block)) {
      const hasElse = block.some((part) => describeMarker(codeOf(part), editor).keyword === '#else');
      const isElse = info.keyword === '#else';
      const add = h('div', { class: `${CLS}-tpl-block`, role: 'group', 'aria-label': 'Add branch' });
      const btn = (label: string, title: string, run: () => void, disabled = false) => {
        const b = h('button', { type: 'button', class: `${CLS}-tpl-step ${CLS}-tpl-add`, title }, esc(label)) as HTMLButtonElement;
        b.disabled = disabled;
        b.addEventListener('click', run);
        add.appendChild(b);
      };
      btn('+ #elseif', 'Add a condition checked when the ones before it are false', () => addBranch(editor, cmp, 'elseif'), isElse);
      btn('+ #else', hasElse ? 'This block already has an #else' : 'Add a branch used when every condition is false', () => addBranch(editor, cmp, 'else'), hasElse);
      body.appendChild(add);
    }
  } else if (info.role === 'open' || info.role === 'branch' || info.role === 'close') {
    body.appendChild(h('div', { class: `${CLS}-tpl-warn` }, info.role === 'close' ? 'Nothing opens before this #end.' : 'This block has no matching #end yet.'));
  }

  // Code that must run before anything else (e.g. #set at the top of a .vm file).
  if (info.role === 'statement' || info.role === 'comment' || info.role === 'output') {
    const label = h('label', { class: `${CLS}-tpl-check` });
    const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
    box.checked = cmp.getAttributes().position === 'file-start';
    box.addEventListener('change', () => {
      const attrs = { ...cmp.getAttributes() };
      if (box.checked) attrs.position = 'file-start';
      else delete attrs.position;
      cmp.setAttributes(attrs);
    });
    label.append(box, document.createTextNode('Run at the very top of the email'));
    body.appendChild(label);
  }

  if (focusNext.get(editor) === cmp) {
    focusNext.delete(editor);
    setTimeout(() => {
      area.focus();
      // Select the placeholder ($condition / $items) to type over it.
      const m = /\$(condition|items|name|variable)\b/.exec(area.value);
      m ? area.setSelectionRange(m.index, m.index + m[0].length) : area.select();
    });
  }
  return sec;
}

/** Every marker of a block shares one parent (so branches can be added beside them). */
const sameParent = (block: Component[]) => block.every((part) => part.parent() === block[0].parent());

/**
 * Add a branch to the condition `cmp` belongs to: `#elseif` right after
 * `cmp`'s own branch (before the next marker of the block), `#else` before
 * the `#end`. The new branch starts empty; its marker is selected with the
 * condition ready to type over.
 */
export function addBranch(editor: Editor, cmp: Component, kind: 'elseif' | 'else') {
  const lang = getTemplateLanguage(editor);
  if (isLogic(cmp)) return addContainerBranch(editor, cmp, kind);
  const block = markerBlocks(editor).blocks.get(cmp);
  if (!lang?.branches || !block || !sameParent(block)) return;
  const close = block[block.length - 1];
  if (describeMarker(codeOf(close), editor).role !== 'close') return;
  if (kind === 'else' && block.some((part) => describeMarker(codeOf(part), editor).keyword === '#else')) return;
  const ref = kind === 'else' ? close : block[block.indexOf(cmp) + 1];
  if (!ref) return;
  const coll = cmp.parent()!.components();
  editor.UndoManager.add?.(coll as any);
  const added = coll.add(markerDef(lang.branches[kind]) as any, { at: ref.index() }) as unknown as Component | Component[];
  const marker = Array.isArray(added) ? added[0] : added;
  focusNext.set(editor, marker);
  editor.select(marker);
}

/**
 * A condition's new branch: `Else if` right after `cmp`'s own part (before
 * an `Else`), `Else` at the end. Its code is selected, ready to type over.
 */
function addContainerBranch(editor: Editor, cmp: Component, kind: 'elseif' | 'else') {
  const lang = getTemplateLanguage(editor);
  const block = blockOf(cmp);
  if (!lang?.branches || !block || block.get('type') !== LOGIC_TAGS.if) return;
  const coll = block.components();
  const kids = coll.models as Component[];
  const elseAt = kids.findIndex((k) => k.get('type') === LOGIC_TAGS.else);
  if (kind === 'else' && elseAt >= 0) return;
  let at = coll.length;
  if (kind === 'elseif') {
    const firstBranch = kids.findIndex(isBranch);
    at = isBranch(cmp) && cmp.get('type') !== LOGIC_TAGS.else ? kids.indexOf(cmp) + 1 : firstBranch >= 0 ? firstBranch : coll.length;
    if (elseAt >= 0) at = Math.min(at, elseAt);
  }
  const added = coll.add(logicDef(kind === 'else' ? LOGIC_TAGS.else : LOGIC_TAGS.elseif, lang.branches[kind]) as any, { at }) as unknown as Component | Component[];
  const branch = Array.isArray(added) ? added[0] : added;
  focusNext.set(editor, branch);
  editor.select(branch);
}

/** Take a block away and keep its content where it was (no branches). */
export function unwrapBlock(editor: Editor, cmp: Component) {
  const parent = cmp.parent();
  if (!parent || !isLogicBlock(cmp) || (cmp.components().models as Component[]).some(isBranch)) return;
  const coll = parent.components();
  const at = cmp.index();
  const kids = (cmp.components().models as Component[]).slice();
  kids.forEach((k) => cmp.components().remove(k, { temporary: true } as any));
  cmp.remove();
  kids.length && coll.add(kids, { at });
  editor.select(kids[0] || parent);
}

/** Can a container stand where `cmps` are (and hold them)? */
const canContain = (parent: Component) => isLogicHost(parent);

/**
 * Wrap an element, or a run of siblings (`cmp` as a list: from the first to
 * the last of them), in a condition or a loop. Where elements stack (body,
 * wrapper, column, hero, box) that's a container, so the block moves and
 * deletes as one; elsewhere (columns side by side) `open` and `close`
 * markers go around them.
 */
export function wrapIn(editor: Editor, cmp: Component | Component[], [open, close]: [string, string]) {
  const list = (Array.isArray(cmp) ? cmp : [cmp]).filter(Boolean);
  const parent = list[0]?.parent();
  if (!parent || list.some((c) => c.parent() !== parent)) return;
  const coll = parent.components();
  const indexes = list.map((c) => c.index());
  const first = Math.min(...indexes);
  const last = Math.max(...indexes);
  const lang = getTemplateLanguage(editor);
  if (canContain(parent)) {
    const isLoop = !!lang && open === lang.wrap.loop[0];
    const defaultEnd = lang?.wrap.condition[1] || '#end';
    const run = (coll.models as Component[]).slice(first, last + 1);
    run.forEach((c) => coll.remove(c, { temporary: true } as any));
    const added = coll.add(logicDef(isLoop ? LOGIC_TAGS.each : LOGIC_TAGS.if, open, [], close !== defaultEnd ? close : '') as any, { at: first }) as unknown as Component | Component[];
    const block = Array.isArray(added) ? added[0] : added;
    block.components().add(run);
    focusNext.set(editor, block);
    editor.select(block);
    return;
  }
  editor.UndoManager.add?.(coll as any);
  coll.add(markerDef(close) as any, { at: last + 1 });
  const added = coll.add(markerDef(open) as any, { at: first }) as unknown as Component | Component[];
  const marker = Array.isArray(added) ? added[0] : added;
  focusNext.set(editor, marker);
  editor.select(marker);
}

const canWrap = (cmp: Component) =>
  !isMarker(cmp) && !BRANCH_TYPES.includes(String(cmp.get('type'))) && (MARKER_PARENTS.includes(String(cmp.parent()?.get('type') || '')) || isLogic(cmp.parent()));

/** What "Show only if…" wraps: the whole selection when it's siblings of one parent, else `cmp`. */
export function wrapTargets(editor: Editor, cmp: Component): Component[] {
  const all = (editor.getSelectedAll?.() || []) as Component[];
  if (all.length > 1 && all.includes(cmp) && all.every((c) => canWrap(c) && c.parent() === cmp.parent())) return all;
  return [cmp];
}

/** Header button: wrap the selection in a condition or a loop. */
export function templateHeaderActions(editor: Editor, cmp: Component, act: (icon: any, label: string, fn: () => void, disabled?: boolean) => void) {
  const lang = getTemplateLanguage(editor);
  if (!lang || !canWrap(cmp)) return;
  act('logic', 'Show only if… / Repeat for each…', () => {
    const anchor = document.querySelector(`.${CLS}-head-actions [title^="Show only if"], .${CLS}-head-actions [data-mj-tip^="Show only if"]`) as HTMLElement;
    const targets = wrapTargets(editor, cmp);
    const many = targets.length > 1 ? ` (${targets.length} elements)` : '';
    menu(anchor, [
      { label: `Show only if…${many}`, icon: 'logic', hint: lang.wrap.condition[0], run: () => wrapIn(editor, targets, lang.wrap.condition) },
      { label: `Repeat for each…${many}`, icon: 'loop', hint: lang.wrap.loop[0], run: () => wrapIn(editor, targets, lang.wrap.loop) },
    ], { align: 'right' });
  });
}

/** Was a focus on `cmp`'s code requested (a new block, a double-click)? Consumes the request. */
export function takeFocus(editor: Editor, cmp: Component) {
  if (focusNext.get(editor) !== cmp) return false;
  focusNext.delete(editor);
  return true;
}

/** Double-click on a marker: focus its code. */
export function onMarkerEdit(editor: Editor, schedule: () => void) {
  editor.on('template:marker:edit', (cmp: Component) => {
    focusNext.set(editor, cmp);
    schedule();
  });
}

export const TEMPLATE_PANEL_CSS = `
.${CLS}-tpl-code {
  width: 100%; min-height: 56px; resize: vertical; padding: 7px 8px; border: 1px solid transparent; border-radius: 5px;
  background: var(--mj-input); color: var(--mj-fg); font: 11.5px/17px var(--mj-mono, ui-monospace, monospace); outline: none; user-select: text;
  font-variant-ligatures: none;
}
.${CLS}-tpl-code:focus { border-color: var(--mj-accent); }
.${CLS}-tpl-block { display: flex; flex-wrap: wrap; gap: 4px; }
.${CLS}-tpl-step {
  height: 24px; padding: 0 8px; border: 0; border-radius: 5px; background: var(--mj-bg-3); color: var(--mj-fg-2);
  font: 500 11px var(--mj-mono, ui-monospace, monospace); cursor: pointer;
}
.${CLS}-tpl-step:hover { color: var(--mj-fg); }
.${CLS}-tpl-add { color: var(--mj-accent); }
.${CLS}-tpl-add:disabled { opacity: .45; cursor: default; }
.${CLS}-tpl-step.is-current { background: var(--mj-accent-soft); color: var(--mj-fg); cursor: default; }
.${CLS}-tpl-warn { color: var(--mj-warn); }
.${CLS}-tpl-check { display: flex; align-items: center; gap: 6px; color: var(--mj-fg-2); cursor: pointer; }
`;
