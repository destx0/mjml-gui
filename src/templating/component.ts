/**
 * `mj-tpl`: a template directive between elements (`#if(…)`, `#end`,
 * `#foreach(…)`, `#set(…)`, `## note`, `$output`).
 *
 * In MJML it's `<mj-raw>#if(…)</mj-raw>`, so the compiled HTML carries the
 * directive at exactly that spot. On the canvas it's a labelled bar; selecting
 * one outlines the rest of its block (#if → #else → #end).
 */
import type { Component, Editor } from 'grapesjs';
import { type as typeBody } from '../components/Body';
import { type as typeColumn } from '../components/Column';
import { type as typeGroup } from '../components/Group';
import { type as typeHero } from '../components/Hero';
import { type as typeSection } from '../components/Section';
import { type as typeWrapper } from '../components/Wrapper';
import { componentsToQuery } from '../components/utils';
import { getTemplateLanguage } from '.';
import { MARKER_ATTR } from './transform';

export const TPL_TYPE = 'mj-tpl';
export const isMarker = (cmp?: Component | null) => cmp?.get('type') === TPL_TYPE;
export const codeOf = (cmp: Component) => String(cmp.get('code') || '');

/** Parents that accept `<mj-raw>` (and so markers). */
export const MARKER_PARENTS = [typeBody, typeWrapper, typeSection, typeGroup, typeColumn, typeHero];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export function describeMarker(code: string) {
  const lang = getTemplateLanguage();
  return lang ? lang.describe(code) : { role: 'output' as const, keyword: '', detail: code, family: 'other' as const };
}

/** Markers in document order, grouped into blocks: [#if, #else, #end]. */
export function markerBlocks(editor: Editor) {
  const blocks = new Map<Component, Component[]>();
  const depth = new Map<Component, number>();
  const stack: Component[][] = [];
  editor.getWrapper()?.onAll((cmp) => {
    if (!isMarker(cmp)) return;
    const { role } = describeMarker(codeOf(cmp));
    if (role === 'open') {
      const block = [cmp];
      stack.push(block);
      blocks.set(cmp, block);
      depth.set(cmp, stack.length - 1);
    } else if (role === 'branch' || role === 'close') {
      const block = stack[stack.length - 1];
      depth.set(cmp, Math.max(0, stack.length - 1));
      if (block) {
        block.push(cmp);
        blocks.set(cmp, block);
        role === 'close' && stack.pop();
      }
    } else depth.set(cmp, stack.length);
  });
  return { blocks, depth };
}

export const MARKER_CANVAS_CSS = `
.mjtpl { display: flex; align-items: baseline; gap: 6px; box-sizing: border-box; min-height: 22px; margin: 2px 0; padding: 3px 8px;
  border-radius: 4px; font: 500 11px/16px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; text-align: left;
  color: #6d3a58; background: rgba(214, 153, 182, .16); box-shadow: inset 2px 0 0 #c27aa0; white-space: nowrap; overflow: hidden; cursor: default;
  font-variant-ligatures: none; font-feature-settings: 'liga' 0, 'calt' 0; }
.mjtpl-kw { font-weight: 700; flex: none; }
.mjtpl-detail { overflow: hidden; text-overflow: ellipsis; opacity: .85; }
.mjtpl-loop, .mjtpl-in-loop { color: #2f6b64; background: rgba(127, 187, 179, .18); box-shadow: inset 2px 0 0 #5fa59b; }
.mjtpl-set, .mjtpl-output { color: #7a5b16; background: rgba(219, 188, 127, .2); box-shadow: inset 2px 0 0 #c9a456; }
.mjtpl-macro, .mjtpl-in-macro { color: #35577a; background: rgba(127, 160, 200, .16); box-shadow: inset 2px 0 0 #6f95c0; }
.mjtpl-comment { color: #6b6f6a; background: rgba(140, 140, 140, .12); box-shadow: inset 2px 0 0 #9a9d98; font-style: italic; }
.mjtpl-close .mjtpl-kw, .mjtpl-branch .mjtpl-kw { opacity: .9; }
.mjtpl-pair { outline: 1.5px dashed currentColor; outline-offset: 1px; }
td.mjtpl-cell { padding: 0 !important; }
`;

export default function loadTemplateMarker(editor: Editor) {
  const Components = editor.Components;
  const defaultView = Components.getType('default')!.view;

  Components.addType(TPL_TYPE, {
    isComponent(el: HTMLElement) {
      if ((el.tagName || '').toLowerCase() !== 'mj-raw' || !el.hasAttribute?.(MARKER_ATTR)) return undefined;
      const position = el.getAttribute('position') || '';
      return { type: TPL_TYPE, code: safeDecode(el.getAttribute(MARKER_ATTR) || ''), attributes: position ? { position } : {}, components: [] };
    },
    model: {
      defaults: {
        tagName: 'mj-raw',
        name: 'Template',
        code: '',
        draggable: componentsToQuery(MARKER_PARENTS),
        droppable: false,
        editable: false,
        stylable: false,
        highlightable: true,
        copyable: true,
        traits: [],
        'style-default': {},
      },
      init(this: any) {
        // The parser may copy the encoded attribute: the code lives in `code`.
        const attrs = { ...this.getAttributes() };
        if (MARKER_ATTR in attrs) {
          delete attrs[MARKER_ATTR];
          this.setAttributes(attrs);
        }
        this.syncName();
        this.on('change:code', this.syncName);
      },
      syncName(this: any) {
        const info = describeMarker(codeOf(this));
        this.set('name', `${info.keyword}${info.detail ? ` ${info.detail}` : ''}`.trim().slice(0, 80) || 'Template');
      },
      toHTML(this: any) {
        const position = this.getAttributes().position;
        return `<mj-raw${position ? ` position="${position}"` : ''}>${codeOf(this)}</mj-raw>`;
      },
    },
    view: defaultView.extend({
      tagName(this: any) {
        return this.model.parent()?.get('type') === typeColumn ? 'tr' : 'div';
      },
      events: { dblclick: 'onFocusCode' },
      init(this: any) {
        this.listenTo(this.model, 'change:code', this.render);
      },
      onFocusCode(this: any, ev: Event) {
        ev.stopPropagation();
        editor.select(this.model);
        editor.trigger('template:marker:edit', this.model);
      },
      render(this: any) {
        this.renderAttributes();
        const info = describeMarker(codeOf(this.model));
        const bar = `<div class="mjtpl mjtpl-${info.family} mjtpl-${info.role}" title="${esc(codeOf(this.model))}"><span class="mjtpl-kw">${esc(info.keyword || codeOf(this.model))}</span>${
          info.detail && info.keyword ? `<span class="mjtpl-detail">${esc(info.detail)}</span>` : ''
        }</div>`;
        this.el.innerHTML = this.el.tagName === 'TR' ? `<td class="mjtpl-cell">${bar}</td>` : bar;
        this.el.style.pointerEvents = 'all';
        this.postRender?.();
        return this;
      },
    }),
  });

  // Selecting a marker outlines the rest of its block.
  let outlined: Component[] = [];
  const outline = () => {
    outlined.forEach((c) => c.view?.el?.querySelector('.mjtpl')?.classList.remove('mjtpl-pair'));
    outlined = [];
    const sel = editor.getSelected();
    if (!isMarker(sel)) return;
    const block = markerBlocks(editor).blocks.get(sel!) || [];
    outlined = block.filter((c) => c !== sel);
    outlined.forEach((c) => c.view?.el?.querySelector('.mjtpl')?.classList.add('mjtpl-pair'));
  };
  editor.on('component:toggled', outline);

  // #else / #end take their block's color (#end of a loop looks like the loop).
  let timer: ReturnType<typeof setTimeout> | null = null;
  let alive = true;
  const paintFamilies = () => {
    timer = null;
    if (!alive) return;
    let blocks: Map<Component, Component[]>;
    try {
      blocks = markerBlocks(editor).blocks;
    } catch {
      return; // editor torn down
    }
    blocks.forEach((block, cmp) => {
      const family = describeMarker(codeOf(block[0])).family;
      const bar = cmp.view?.el?.querySelector('.mjtpl');
      if (!bar || cmp === block[0]) return;
      bar.classList.remove('mjtpl-in-loop', 'mjtpl-in-macro');
      (family === 'loop' || family === 'macro') && bar.classList.add(`mjtpl-in-${family}`);
    });
  };
  const schedule = () => {
    if (!timer) timer = setTimeout(paintFamilies, 60);
  };
  editor.on('load component:add component:remove component:update:code canvas:frame:load', schedule);
  editor.on('destroy', () => {
    alive = false;
    timer && clearTimeout(timer);
  });
}

/** A marker definition (for blocks and inserts). */
export const markerDef = (code: string) => ({ type: TPL_TYPE, code });
