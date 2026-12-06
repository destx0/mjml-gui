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
  /** Openers without their #end, and #else/#end without an opener. */
  const unmatched = new Set<Component>();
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
      } else unmatched.add(cmp);
    } else depth.set(cmp, stack.length);
  });
  stack.forEach((block) => unmatched.add(block[0]));
  return { blocks, depth, unmatched };
}

/**
 * Markers are quiet chips on a hairline, aligned with the email's content
 * width; the sections a block controls get a rail on their left edge in the
 * block's color, so you can see what an #if or #foreach wraps.
 */
export const MARKER_CANVAS_CSS = `
.mjtpl {
  --c: #b0628e; --bg: #f9ecf3; --fg: #6a2f52;
  display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 22px; margin: 6px auto; padding: 0;
  font: 500 11px/16px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; text-align: left; cursor: default;
  white-space: nowrap; font-variant-ligatures: none; font-feature-settings: 'liga' 0, 'calt' 0;
}
.mjtpl-chip {
  display: inline-flex; align-items: stretch; min-width: 0; max-width: calc(100% - 28px); height: 20px; overflow: hidden;
  border-radius: 4px; background: var(--bg); color: var(--fg);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 30%, transparent), 0 1px 1px rgba(0, 0, 0, .04);
}
.mjtpl-kw {
  flex: none; display: inline-flex; align-items: center; padding: 0 6px; background: var(--c); color: #fff;
  font-size: 9.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase;
}
.mjtpl-detail {
  display: inline-flex; align-items: center; padding: 0 8px; min-width: 0; overflow: hidden; text-overflow: ellipsis;
  font: 500 11px/20px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.mjtpl-detail > span { overflow: hidden; text-overflow: ellipsis; }
.mjtpl-line { flex: 1; min-width: 12px; border-top: 1px dashed color-mix(in srgb, var(--c) 50%, transparent); }
.mjtpl-branch .mjtpl-kw, .mjtpl-close .mjtpl-kw { background: none; color: var(--c); }
.mjtpl-close { min-height: 16px; margin-top: 2px; }
.mjtpl-close .mjtpl-chip { height: 16px; background: none; box-shadow: none; }
.mjtpl-close .mjtpl-kw { padding-left: 0; font-size: 9px; opacity: .85; }
.mjtpl-close .mjtpl-line { border-top-style: solid; opacity: .45; }
.mjtpl-loop, .mjtpl-in-loop { --c: #3a8a7f; --bg: #e6f3f0; --fg: #1f544c; }
.mjtpl-set { --c: #a9832a; --bg: #f8f0de; --fg: #634a14; }
.mjtpl-output { --c: #a9832a; --bg: #f8f0de; --fg: #634a14; }
.mjtpl-macro, .mjtpl-in-macro { --c: #557dab; --bg: #e7eef7; --fg: #2c4a6d; }
.mjtpl-comment { --c: #8a8e88; --bg: #f0f0ee; --fg: #50554f; }
.mjtpl-comment .mjtpl-detail { font-family: inherit; font-style: italic; }
.mjtpl-set .mjtpl-line, .mjtpl-output .mjtpl-line, .mjtpl-comment .mjtpl-line { opacity: .45; }
.mjtpl-pair .mjtpl-chip { box-shadow: inset 0 0 0 1.5px var(--c); }
.mjtpl-close.mjtpl-pair .mjtpl-chip { box-shadow: none; }
.mjtpl-close.mjtpl-pair .mjtpl-kw { opacity: 1; text-decoration: underline; }
.mjtpl-broken { --c: #d0473d; --bg: #fdecea; --fg: #8f2a22; }
.mjtpl-broken .mjtpl-line { border-top-style: solid; opacity: 1; }
.mjtpl-broken .mjtpl-kw::after { content: ' · unmatched'; text-transform: none; letter-spacing: 0; font-weight: 600; }
[data-mjtpl-rail] { box-shadow: var(--mjtpl-rail) !important; }
td.mjtpl-cell { padding: 0 !important; }
td.mjtpl-cell > .mjtpl { margin: 4px 0; }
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
        const code = codeOf(this.model);
        const info = describeMarker(code);
        const keyword = (info.keyword || '').replace(/^#/, '') || (info.role === 'comment' ? 'note' : 'code');
        const label = info.role === 'comment' ? 'note' : info.role === 'output' ? 'output' : keyword;
        const detail = info.keyword ? info.detail : code;
        const bar = `<div class="mjtpl mjtpl-${info.family} mjtpl-${info.role}" title="${esc(code)}"><span class="mjtpl-chip"><span class="mjtpl-kw">${esc(label)}</span>${
          detail ? `<span class="mjtpl-detail"><span>${esc(detail)}</span></span>` : ''
        }</span><span class="mjtpl-line"></span></div>`;
        this.el.innerHTML = this.el.tagName === 'TR' ? `<td class="mjtpl-cell">${bar}</td>` : bar;
        // Between sections: as wide as the email's content, like the sections.
        if (this.el.tagName !== 'TR') {
          const body = this.model.closestType?.('mj-body');
          const width = String(body?.getAttributes?.().width || '600px');
          this.el.style.maxWidth = /^\d+(px)?$/.test(width) ? (width.endsWith('px') ? width : `${width}px`) : '600px';
          this.el.style.margin = '0 auto';
        }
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
  const RAIL: Record<string, string> = { if: '#b0628e', loop: '#3a8a7f', macro: '#557dab', other: '#8a8e88' };
  let railed = new Set<Component>();
  const railTargets = new WeakMap<Component, HTMLElement>();
  const paintFamilies = () => {
    timer = null;
    if (!alive) return;
    let found: ReturnType<typeof markerBlocks>;
    try {
      found = markerBlocks(editor);
    } catch {
      return; // editor torn down
    }
    const { blocks, unmatched } = found;
    // #else / #end take their block's color and name (“end foreach”).
    blocks.forEach((block, cmp) => {
      const opener = describeMarker(codeOf(block[0]));
      const bar = cmp.view?.el?.querySelector('.mjtpl');
      if (!bar || cmp === block[0]) return;
      bar.classList.remove('mjtpl-in-loop', 'mjtpl-in-macro');
      (opener.family === 'loop' || opener.family === 'macro') && bar.classList.add(`mjtpl-in-${opener.family}`);
      const kw = bar.querySelector('.mjtpl-kw');
      if (kw && describeMarker(codeOf(cmp)).role === 'close') kw.textContent = `end ${opener.keyword.replace(/^#/, '')}`;
    });
    editor.getWrapper()?.onAll((cmp) => {
      if (!isMarker(cmp)) return;
      const bar = cmp.view?.el?.querySelector('.mjtpl');
      bar?.classList.toggle('mjtpl-broken', unmatched.has(cmp));
      bar?.setAttribute('title', unmatched.has(cmp) ? `${codeOf(cmp)} — ${describeMarker(codeOf(cmp)).role === 'open' ? 'no matching #end' : 'no matching opener'}` : codeOf(cmp));
    });

    // Rails + layer indent: siblings between an opener and its #end.
    const scopes = new Map<Component, string[]>();
    blocks.forEach((block, cmp) => {
      if (cmp !== block[0]) return;
      const close = block[block.length - 1];
      const parent = cmp.parent();
      if (!parent || close === cmp || close.parent() !== parent || describeMarker(codeOf(close)).role !== 'close') return;
      const siblings = parent.components().models as Component[];
      const from = siblings.indexOf(cmp);
      const to = siblings.indexOf(close);
      const color = RAIL[describeMarker(codeOf(cmp)).family] || RAIL.other;
      for (let i = from + 1; i < to; i++) {
        if (block.includes(siblings[i])) continue; // its own #else / #elseif
        const list = scopes.get(siblings[i]) || [];
        list.push(color);
        scopes.set(siblings[i], list);
      }
    });
    const next = new Set<Component>();
    scopes.forEach((colors, cmp) => {
      next.add(cmp);
      const el = cmp.view?.el as HTMLElement | undefined;
      // Innermost block closest to the element; 3px per level.
      const rail = colors
        .slice()
        .reverse()
        .map((c, k) => `-${3 * (k + 1)}px 0 0 0 ${c}`)
        .join(', ');
      // The section's element spans the canvas; its content box is the
      // centered child (max-width = email width), so the rail goes there.
      const target = el && !isMarker(cmp) ? ((el.querySelector('div[style*="max-width"]') as HTMLElement | null) ?? el) : null;
      if (target) {
        const prev = railTargets.get(cmp);
        if (prev && prev !== target) {
          prev.removeAttribute('data-mjtpl-rail');
          prev.style.removeProperty('--mjtpl-rail');
        }
        railTargets.set(cmp, target);
        target.setAttribute('data-mjtpl-rail', '');
        target.style.setProperty('--mjtpl-rail', target === el ? rail.replace(/-(\d+)px 0 0 0/g, 'inset $1px 0 0 0') : rail);
      }
      const layer = (cmp as any).viewLayer?.el as HTMLElement | undefined;
      layer?.style.setProperty('--mjtpl-depth', String(colors.length));
    });
    railed.forEach((cmp) => {
      if (next.has(cmp)) return;
      const target = railTargets.get(cmp);
      target?.removeAttribute('data-mjtpl-rail');
      target?.style.removeProperty('--mjtpl-rail');
      railTargets.delete(cmp);
      ((cmp as any).viewLayer?.el as HTMLElement | undefined)?.style.removeProperty('--mjtpl-depth');
    });
    railed = next;
  };
  const schedule = () => {
    if (!timer) timer = setTimeout(paintFamilies, 60);
  };
  editor.on('load component:add component:remove component:update component:update:code canvas:frame:load layer:component', schedule);
  editor.on('destroy', () => {
    alive = false;
    timer && clearTimeout(timer);
  });
}

/** A marker definition (for blocks and inserts). */
export const markerDef = (code: string) => ({ type: TPL_TYPE, code });
