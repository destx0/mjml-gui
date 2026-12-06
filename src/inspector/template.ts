/**
 * Design panel for template code: edit a marker (`#if(…)`, `#end`…), jump
 * through its block, and wrap any element in a condition or a loop.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { getTemplateLanguage } from '../templating';
import { MARKER_PARENTS, codeOf, describeMarker, isMarker, markerBlocks, markerDef } from '../templating/component';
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

/** Put `open` before and `close` after an element. */
export function wrapIn(editor: Editor, cmp: Component, [open, close]: [string, string]) {
  const parent = cmp.parent();
  if (!parent) return;
  const coll = parent.components();
  const at = cmp.index();
  editor.UndoManager.add?.(coll as any);
  coll.add(markerDef(close) as any, { at: at + 1 });
  const added = coll.add(markerDef(open) as any, { at }) as unknown as Component | Component[];
  const marker = Array.isArray(added) ? added[0] : added;
  focusNext.set(editor, marker);
  editor.select(marker);
}

const canWrap = (cmp: Component) => !isMarker(cmp) && MARKER_PARENTS.includes(String(cmp.parent()?.get('type') || ''));

/** Header button: wrap the selection in a condition or a loop. */
export function templateHeaderActions(editor: Editor, cmp: Component, act: (icon: any, label: string, fn: () => void, disabled?: boolean) => void) {
  const lang = getTemplateLanguage(editor);
  if (!lang || !canWrap(cmp)) return;
  act('logic', 'Show only if… / Repeat for each…', () => {
    const anchor = document.querySelector(`.${CLS}-head-actions [title^="Show only if"], .${CLS}-head-actions [data-mj-tip^="Show only if"]`) as HTMLElement;
    menu(anchor, [
      { label: 'Show only if…', icon: 'logic', hint: lang.wrap.condition[0], run: () => wrapIn(editor, cmp, lang.wrap.condition) },
      { label: 'Repeat for each…', icon: 'loop', hint: lang.wrap.loop[0], run: () => wrapIn(editor, cmp, lang.wrap.loop) },
    ], { align: 'right' });
  });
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
.${CLS}-tpl-step.is-current { background: var(--mj-accent-soft); color: var(--mj-fg); cursor: default; }
.${CLS}-tpl-warn { color: var(--mj-warn); }
.${CLS}-tpl-check { display: flex; align-items: center; gap: 6px; color: var(--mj-fg-2); cursor: pointer; }
`;
