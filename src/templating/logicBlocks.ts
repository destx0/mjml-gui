/**
 * Template blocks as editor containers (see ./logic.ts):
 *
 *   mah-if      #if(…)       its content, then its branches, then #end
 *   mah-elseif  #elseif(…)   (inside mah-if)
 *   mah-else    #else        (inside mah-if, last)
 *   mah-each    #foreach(…)  its content, then #end
 *
 * Each prints its directives around its children's MJML, exactly like the
 * markers it replaces, so moving, copying or deleting a block can't leave
 * a stray `#end`. A block stands where its content could: sections in the
 * body or a wrapper, content in a column, hero or box.
 */
import type { Component, Editor } from 'grapesjs';
import { getTemplateLanguage } from '.';
import { describeMarker } from './component';
import { BRANCH_TYPES, LOGIC_HOST_TAGS, LOGIC_TAGS, LOGIC_TYPES, isBranch, isLogic, layoutParent } from './logic';
import { END_ATTR, MARKER_ATTR, vmComment } from './transform';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const decode = (s: string | null) => {
  if (s == null) return '';
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const typeOf = (cmp?: Component | null) => String(cmp?.get?.('type') || '');

/** A directive in MJML: a VM comment, or `<mj-raw>` when the code holds `-->`. */
export const directiveHtml = (code: string) => vmComment(code) ?? `<mj-raw>${code}</mj-raw>`;

const DEFAULT_CODE: Record<string, (editor: Editor) => string> = {
  [LOGIC_TAGS.if]: (e) => getTemplateLanguage(e)?.wrap.condition[0] || '#if($condition)',
  [LOGIC_TAGS.elseif]: (e) => getTemplateLanguage(e)?.branches?.elseif || '#elseif($condition)',
  [LOGIC_TAGS.else]: (e) => getTemplateLanguage(e)?.branches?.else || '#else',
  [LOGIC_TAGS.each]: (e) => getTemplateLanguage(e)?.wrap.loop[0] || '#foreach($item in $items)',
};

/** The closing directive of a block (`#end`). */
export const endCodeOf = (editor: Editor, cmp: Component) => String(cmp.get('endCode') || '') || getTemplateLanguage(editor)?.wrap.condition[1] || '#end';

/** Does `cmp` match a `draggable` / `droppable` selector? (By its element, or its type when it has none yet.) */
function matches(cmp: Component, selector: string): boolean {
  try {
    const el = cmp.getEl?.();
    if (el?.matches) return el.matches(selector);
    const probe = document.createElement('div');
    probe.setAttribute('data-gjs-type', typeOf(cmp));
    return probe.matches(selector);
  } catch {
    return false;
  }
}

/** May `src` be a child of `host` (a real element, not a template container)? */
function allowedIn(src: Component, host: Component): boolean {
  if (isLogic(src)) return fitsIn(src, host);
  const drag = src.get('draggable') as unknown;
  const dragOk = typeof drag === 'function' ? !!drag(src, host) : typeof drag === 'string' ? matches(host, drag) : drag !== false;
  if (!dragOk) return false;
  const drop = host.get('droppable') as unknown;
  return typeof drop === 'function' ? !!drop(src, host) : typeof drop === 'string' ? matches(src, drop) : drop !== false;
}

/** Can a template container (and everything in it) stand in `host`? */
function fitsIn(block: Component, host: Component): boolean {
  if (!LOGIC_HOST_TAGS.includes(typeOf(host))) return false;
  return (block.components().models as Component[]).every((child) => (isBranch(child) ? fitsIn(child, host) : allowedIn(child, host)));
}

/** Drop rule of a container: what its host would take (branches: only into `mah-if`). */
export function canDropInto(src: Component, target: Component): boolean {
  if (isBranch(src)) {
    if (typeOf(target) !== LOGIC_TAGS.if) return false;
    // One #else per condition.
    return typeOf(src) !== LOGIC_TAGS.else || !(target.components().models as Component[]).some((c) => c !== src && typeOf(c) === LOGIC_TAGS.else);
  }
  const host = isLogic(target) ? layoutParent(target) : target;
  return !!host && allowedIn(src, host);
}

/**
 * Content after a branch belongs to that branch (that's how it prints), and
 * `#else` comes last: keep the tree in that shape.
 */
function normalizeBranches(block: Component) {
  const coll = block.components();
  const kids = coll.models.slice() as Component[];
  let branch: Component | null = null;
  kids.forEach((kid) => {
    if (isBranch(kid)) branch = kid;
    else if (branch) {
      coll.remove(kid, { temporary: true } as any);
      branch.components().add(kid);
    }
  });
  const elseBranch = kids.find((k) => typeOf(k) === LOGIC_TAGS.else);
  if (elseBranch && coll.indexOf(elseBranch) !== coll.length - 1) {
    coll.remove(elseBranch, { temporary: true } as any);
    coll.add(elseBranch);
  }
}

/** Canvas CSS: containers are plain blocks with a chip on top (and "end if" below). */
export const LOGIC_CANVAS_CSS = `
${LOGIC_TYPES.map((t) => `[data-gjs-type="${t}"]`).join(', ')} { display: block; position: relative; box-sizing: border-box; pointer-events: all; }
.mahlogic-body { display: block; }
.mahlogic-body:empty {
  display: flex; align-items: center; justify-content: center; min-height: 36px; margin: 2px auto 4px; box-sizing: border-box;
  border: 1px dashed rgba(127, 127, 127, .45); border-radius: 4px;
}
.mahlogic-body:empty::before { content: attr(data-empty); font: 500 11px/16px ui-sans-serif, system-ui, sans-serif; color: rgba(110, 110, 110, .9); }
.mahlogic-head > .mjtpl { cursor: pointer; }
html.mjml-hide-vm .mahlogic-head, html.mjml-hide-vm .mahlogic-foot, html.mjml-previewing .mahlogic-head, html.mjml-previewing .mahlogic-foot { display: none; }
html.mjml-hide-vm .mahlogic-body:empty, html.mjml-previewing .mahlogic-body:empty { display: none; }
`;

export default function loadLogicBlocks(editor: Editor) {
  const Components = editor.Components;
  const defaultView = Components.getType('default')!.view as any;

  const NAMES: Record<string, string> = { [LOGIC_TAGS.if]: 'If', [LOGIC_TAGS.elseif]: 'Else if', [LOGIC_TAGS.else]: 'Else', [LOGIC_TAGS.each]: 'For each' };
  const EMPTY: Record<string, string> = {
    [LOGIC_TAGS.if]: 'Drop what to show when this is true',
    [LOGIC_TAGS.elseif]: 'Drop what to show when this is true',
    [LOGIC_TAGS.else]: 'Drop what to show otherwise',
    [LOGIC_TAGS.each]: 'Drop what to repeat',
  };

  LOGIC_TYPES.forEach((type) => {
    const isBlock = !BRANCH_TYPES.includes(type);
    Components.addType(type, {
      isComponent(el: HTMLElement) {
        if ((el.tagName || '').toLowerCase() !== type) return undefined;
        const end = decode(el.getAttribute?.(END_ATTR) ?? null);
        return { type, code: decode(el.getAttribute?.(MARKER_ATTR) ?? null) || DEFAULT_CODE[type](editor), ...(end ? { endCode: end } : {}) };
      },
      model: {
        defaults: {
          tagName: type,
          name: NAMES[type],
          code: '',
          endCode: '',
          draggable: (src: Component, target: Component) => canDropInto(src, target),
          droppable: (src: Component, target: Component) => canDropInto(src, target),
          editable: false,
          stylable: false,
          highlightable: true,
          copyable: true,
          traits: [],
          'style-default': {},
        },
        init(this: any) {
          // The parser copies the source attributes: the code lives in props.
          const attrs = { ...this.getAttributes() };
          if (MARKER_ATTR in attrs || END_ATTR in attrs) {
            delete attrs[MARKER_ATTR];
            delete attrs[END_ATTR];
            this.setAttributes(attrs);
          }
          if (!this.get('code')) this.set('code', DEFAULT_CODE[type](editor));
          this.syncName();
          this.on('change:code', this.syncName);
          if (type === LOGIC_TAGS.if) {
            let pending = false;
            this.listenTo(this.components(), 'add', () => {
              if (pending) return;
              pending = true;
              setTimeout(() => {
                pending = false;
                this.collection && normalizeBranches(this);
              });
            });
          }
        },
        syncName(this: any) {
          const info = describeMarker(String(this.get('code') || ''), editor);
          const label = `${NAMES[type]}${info.detail ? ` ${info.detail}` : ''}`;
          this.set('name', label.slice(0, 80));
        },
        toHTML(this: any, opts: any) {
          const inner = this.getInnerHTML(opts) || '';
          const code = String(this.get('code') || DEFAULT_CODE[type](editor));
          return `${directiveHtml(code)}${inner}${isBlock ? directiveHtml(endCodeOf(editor, this)) : ''}`;
        },
      },
      view: defaultView.extend({
        tagName: 'div',
        events: { dblclick: 'onFocusCode' },
        init(this: any) {
          this.listenTo(this.model, 'change:code change:endCode', this.updateBars);
        },
        getChildrenSelector() {
          return ':scope > .mahlogic-body';
        },
        onFocusCode(this: any, ev: Event) {
          // Only this block's own chips (not a nested block's, not its content).
          const bar = (ev.target as HTMLElement)?.closest?.('.mahlogic-head, .mahlogic-foot');
          if (!bar || bar.parentElement !== this.el) return;
          ev.stopPropagation();
          editor.select(this.model);
          editor.trigger('template:marker:edit', this.model);
        },
        render(this: any, ...args: any[]) {
          this.el.innerHTML = `<div class="mahlogic-head"></div><div class="mahlogic-body" data-empty="${esc(EMPTY[type])}"></div>${isBlock ? '<div class="mahlogic-foot"></div>' : ''}`;
          defaultView.prototype.render.apply(this, args);
          this.updateBars();
          return this;
        },
        updateBars(this: any) {
          const head = this.el.querySelector(':scope > .mahlogic-head') as HTMLElement | null;
          const foot = this.el.querySelector(':scope > .mahlogic-foot') as HTMLElement | null;
          if (!head) return;
          const code = String(this.model.get('code') || '');
          const info = describeMarker(code, editor);
          const label = (info.keyword || '').replace(/^#/, '') || NAMES[type].toLowerCase();
          const family = type === LOGIC_TAGS.each ? 'loop' : 'if';
          head.innerHTML = `<div class="mjtpl mjtpl-${family} mjtpl-${isBlock ? 'open' : 'branch'}" title="${esc(code)}"><span class="mjtpl-chip"><span class="mjtpl-kw">${esc(label)}</span>${
            info.detail ? `<span class="mjtpl-detail"><span>${esc(info.detail)}</span></span>` : ''
          }</span><span class="mjtpl-line"></span></div>`;
          if (foot) {
            const end = endCodeOf(editor, this.model);
            foot.innerHTML = `<div class="mjtpl mjtpl-close${family === 'loop' ? ' mjtpl-in-loop' : ''}" title="${esc(end)}"><span class="mjtpl-chip"><span class="mjtpl-kw">end ${esc(
              type === LOGIC_TAGS.each ? 'foreach' : 'if',
            )}</span></span><span class="mjtpl-line"></span></div>`;
          }
          // Between sections: as wide as the email's content, like the sections.
          const host = layoutParent(this.model);
          const body = typeOf(host) === 'mj-body' ? host : null;
          const width = String(body?.getAttributes?.().width || '600px');
          const max = body ? (/^\d+(px)?$/.test(width) ? (width.endsWith('px') ? width : `${width}px`) : '600px') : '';
          [head, foot, this.el.querySelector(':scope > .mahlogic-body')].forEach((part: HTMLElement | null) => {
            if (!part) return;
            part.style.maxWidth = max;
            part.style.marginLeft = max ? 'auto' : '';
            part.style.marginRight = max ? 'auto' : '';
          });
        },
      }),
    } as any);
  });

  // Content that can stand in a block's host can be dropped into the block
  // (the block's own drop rule then checks the host).
  const logicSel = LOGIC_TYPES.map((t) => `[data-gjs-type="${t}"]`).join(', ');
  const hostSel = LOGIC_HOST_TAGS.map((t) => `"${t}"`);
  (Components.getTypes() as any[]).forEach((def) => {
    if (LOGIC_TYPES.includes(def.id)) return;
    const current = def?.model?.prototype?.defaults?.draggable;
    if (typeof current !== 'string' || current.includes(`"${LOGIC_TAGS.if}"`) || !hostSel.some((t) => current.includes(t))) return;
    Components.addType(def.id, { model: { defaults: { draggable: `${current}, ${logicSel}` } } } as any);
  });
}

/** A block's content components, for a new container (`#if` around `cmps`). */
export const logicDef = (type: string, code: string, components: any[] = [], endCode = '') => ({
  type,
  code,
  ...(endCode ? { endCode } : {}),
  components,
});

/** Is `host` a place a template container may stand (directly or inside another block)? */
export const isLogicHost = (cmp?: Component | null) => !!cmp && (LOGIC_HOST_TAGS.includes(typeOf(cmp)) || isLogic(cmp));
