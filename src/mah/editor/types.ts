/**
 * GrapesJS types for .mah documents. Views render what the compiler emits
 * where layout depends on it (`<row>` → table, `<col>` → td with the same
 * width/gap/stacking classes), and plain HTML elsewhere: the canvas loads
 * the project's compiled stylesheet, so author classes apply as written.
 */
import type { Component, Editor } from 'grapesjs';
import type { MahAttr } from '../ast';
import { alignMark, parseDecls, printStyle } from '../css';
import { firstBranches } from '../cssVelocity';
import { gapStyle } from '../boxGap';
import { colShare, rowKey } from './rowCanvas';
import { colCell, fullAtOf, isRtl, px, rowInfo, ROUNDED_ROW, hasRadius } from '../lower';
import { MAH_TYPES, ORIGINAL_SRC, T, decodeEntities, refreshInclude, refreshPrimitive } from './convert';
import { fitBand, isOuter, isWide } from './container';
import { directiveKind } from './directives';
import { blockName } from './names';
import { getMahState } from './state';
import { drawHtml, inertLabel, isInertTag, safeAttrs } from './safeCanvas';
import { isAssetRef } from '../../cidAssets';
import { mapCssUrls } from '../../core/cssUrl';
import { cidPlaceholder, isPlaceholderImage, placeholderImage } from '../../placeholder';

/** Stack breakpoint of the open document (`<body stack-at>`, default 600). */
export function docStackAt(editor: Editor): number {
  const body = getMahState(editor)?.body;
  return px(body?.find((a) => a.name === 'stack-at')?.value) ?? 600;
}

/** The open document is written right to left. */
export function docRtl(editor: Editor): boolean {
  const body = getMahState(editor)?.body;
  const of = (name: string) => body?.find((a) => a.name === name)?.value;
  return isRtl(of('dir'), of('lang'));
}

/** A row as the open document lays it out. */
export const rowInfoOf = (row: Component, editor: Editor) => rowInfo(attrsOf(row), docStackAt(editor), docRtl(editor));

/** `full-at` of a picture or button; without a value, the width its columns stack at. */
export function fullAt(m: Component, editor: Editor): number | undefined {
  const value = attr(m, 'full-at');
  if (value === undefined) return undefined;
  let at = m.parent();
  while (at && !(at.get('type') === T.row && rowInfoOf(at, editor).steps.some((s) => s.under))) at = at.parent();
  return fullAtOf(value, (at && rowInfoOf(at, editor).steps.find((s) => s.under)?.bp) || docStackAt(editor));
}

/** The gap of the box a block stands in, through the component or content area around it. */
function gapAround(m: Component): number | undefined {
  let at = m.parent();
  while (at && (at.get('type') === T.include || at.get('type') === T.slot)) at = at.parent();
  return at?.get('type') === T.box ? px(attr(at, 'gap')) : undefined;
}

const attrsOf = (m: Component): MahAttr[] => (m.get('mahAttrs') as MahAttr[]) || [];
const attr = (m: Component, name: string) => attrsOf(m).find((a) => a.name === name)?.value;

/**
 * Placeholder for images the canvas can't load, at the element's size: a
 * `cid:` image without a project file shows its name and size, a Velocity
 * URL its size.
 */
function placeholderSrc(src: string, w?: string | null, h?: string | null): string {
  if (/^\s*cid:/i.test(src)) return cidPlaceholder(src, px(w), px(h));
  return placeholderImage(px(w) ?? 120, px(h) ?? px(w) ?? 80, { seed: src });
}

/** Canvas value of an attribute: decoded; image sources resolved or replaced by a placeholder. */
type AssetResolver = (path: string) => string | undefined;

const canvasSrc = (src: string, resolve: AssetResolver, w?: string | null, h?: string | null) => {
  const local = /^(https?:|data:|blob:)/.test(src) ? src : resolve(src);
  // A cid: image with no project file resolves to a generic placeholder: draw it at this size.
  const generic = local && /^\s*cid:/i.test(src) && isPlaceholderImage(local);
  return local && !generic && !/[$#{]/.test(src) ? local : placeholderSrc(src, w, h);
};

/** A style's pictures as the canvas can load them; an address made by template code stays. */
const canvasStyle = (style: string, resolve: AssetResolver) =>
  mapCssUrls(style, (src) => {
    if (/[$#{]/.test(src) || !(isAssetRef(src) || /^\s*cid:/i.test(src))) return undefined;
    return resolve(src.trim()) ?? (isAssetRef(src) ? undefined : cidPlaceholder(src));
  });

/** Every image without a file, drawn again: another placeholder style was chosen. */
export function redrawPlaceholders(editor: Editor, resolve: AssetResolver): void {
  editor.Canvas?.getDocument?.()?.querySelectorAll<HTMLImageElement>(`img[${ORIGINAL_SRC}]`).forEach((img) => {
    img.setAttribute('src', canvasSrc(img.getAttribute(ORIGINAL_SRC) || '', resolve, img.getAttribute('width'), img.getAttribute('height')));
  });
  editor.getWrapper()?.onAll((c: Component) => {
    if (c.get('mahTag') === 'img' || attrsOf(c).some((a) => /url\(|^\s*cid:/i.test(a.value || ''))) (c as any).view?.renderAttributes?.();
  });
}

/** Images inside text content (rendered from source): same treatment as image components. */
function fixImages(root: HTMLElement, resolve: AssetResolver): void {
  root.querySelectorAll?.('img').forEach((img) => {
    if (img.closest('[data-gjs-type]') !== root) return;
    const src = img.getAttribute('src') || '';
    if (img.hasAttribute(ORIGINAL_SRC)) return;
    // The source keeps its own reference (restored if rich-text editing re-reads this HTML).
    img.setAttribute(ORIGINAL_SRC, src);
    img.setAttribute('src', canvasSrc(src, resolve, img.getAttribute('width'), img.getAttribute('height')));
  });
}

/** A block's attributes as the canvas has them: nothing that runs code (the source keeps it). */
export function canvasAttrs(m: Component, resolve: AssetResolver): Record<string, string> {
  const out: Record<string, string> = {};
  // A built-in block's attributes are drawn by what it compiles to, inside it.
  if (m.get('type') === T.prim) return out;
  attrsOf(m).forEach((a) => {
    if (a.name === 'id') return;
    out[a.name] = a.value === null ? '' : decodeEntities(a.value);
    // One page shows one branch of a condition.
    if (a.name === 'class' || a.name === 'style') out[a.name] = firstBranches(out[a.name]);
  });
  if (out.style?.includes('url(')) out.style = canvasStyle(out.style, resolve);
  if (isAssetRef(out.background || '')) out.background = resolve(out.background) ?? out.background;
  // Visibility shows through the canvas stylesheet (hiddenCss), not a raw attribute.
  if (out['hide-on'] !== undefined) {
    out['data-mah-hide'] = out['hide-on'].trim().toLowerCase();
    delete out['hide-on'];
    const at = parseInt(out['hide-at'] || '', 10);
    if (at > 0) out['data-mah-hide-at'] = String(at);
    delete out['hide-at'];
  }
  if (m.get('mahTag') === 'img') {
    out.src = canvasSrc(out.src || '', resolve, out.width, out.height);
    // An image's align is a block alignment in .mah (the compiler wraps it), not a float.
    if (['left', 'center', 'right'].includes((out.align || '').toLowerCase())) {
      out['data-mah-align'] = out.align.toLowerCase();
      delete out.align;
    }
  }
  // The box is placed by it, not the text in it.
  if (m.get('type') === T.box && px(out.width) !== undefined) delete out.align;
  return safeAttrs(out);
}

/** The data table a cell belongs to (`<table stripe cell-padding lines>`), and whether its row is striped. */
export function dataCellStyle(cell: Component): string {
  const row = cell.parent();
  if (!row || row.get('mahTag') !== 'tr') return '';
  let table: Component | undefined = row.parent();
  while (table && table.get('mahTag') !== 'table') table = table.parent();
  if (!table) return '';
  const stripe = attr(table, 'stripe');
  const pad = attr(table, 'cell-padding');
  const lines = attr(table, 'lines');
  if (!stripe && !pad && !lines) return '';
  const decls: string[] = [];
  if (pad) decls.push(`padding:${pad}`);
  if (lines) decls.push(`border-bottom:${lines}`);
  if (cell.get('mahTag') === 'th') decls.push('text-align:left');
  if (stripe) {
    // Body rows (not in <thead>, not all <th>), counted in order: every second one.
    let n = 0;
    let striped = false;
    const visit = (list: Component[], head: boolean): void =>
      list.forEach((c) => {
        const tag = c.get('mahTag');
        if (tag === 'thead') return visit(c.components().models, true);
        if (tag === 'tbody' || tag === 'tfoot') return visit(c.components().models, false);
        if (tag !== 'tr') return;
        const cells = c.components().models;
        const isHead = head || (cells.length > 0 && cells.every((x: Component) => x.get('mahTag') === 'th'));
        if (isHead) return;
        if (c === row) striped = n % 2 === 1;
        n++;
      });
    visit(table.components().models, false);
    if (striped) decls.push(`background-color:${stripe}`);
  }
  return decls.join(';');
}

/** Extra attributes and style the layout adds on the canvas (never saved). */
function layoutOf(m: Component, editor: Editor): { attrs: Record<string, string>; style: string; classes: string[] } {
  const type = m.get('type');
  const tag = m.get('mahTag');
  if (tag === 'td' || tag === 'th') return { attrs: {}, style: dataCellStyle(m), classes: [] };
  if (tag === 'table' && (attr(m, 'stripe') || attr(m, 'cell-padding') || attr(m, 'lines'))) {
    return { attrs: { cellpadding: '0', cellspacing: '0', border: '0', ...(attr(m, 'width') ? {} : { width: '100%' }) }, style: 'border-collapse:collapse', classes: [] };
  }
  if (type === T.col) {
    const row = m.parent();
    if (!row || row.get('type') !== T.row) return { attrs: {}, style: '', classes: [] };
    const info = rowInfoOf(row, editor);
    const cell = colCell(attrsOf(m), info);
    const attrs: Record<string, string> = {};
    let classes: string[] = [];
    cell.attrs.forEach((a) => {
      if (a.name === 'class') classes = String(a.value || '').split(/\s+/).filter(Boolean);
      else if (a.name !== 'style') attrs[a.name] = a.value === null ? '' : decodeEntities(a.value);
    });
    const cols = row.components().filter((c: Component) => c.get('type') === T.col);
    const valign = attrs.valign === 'middle' ? 'center' : attrs.valign === 'bottom' ? 'end' : '';
    const style = [`vertical-align:${attrs.valign}`, valign && `align-content:${valign}`, colShare(attrsOf(m), cols.map(attrsOf), info, attr(row, 'width') === 'auto')].filter(Boolean).join(';');
    return { attrs: safeAttrs(attrs), style, classes };
  }
  if (type === T.row) {
    const info = rowInfoOf(m, editor);
    const width = attr(m, 'width');
    const attrs: Record<string, string> = { role: 'presentation', cellpadding: '0', cellspacing: '0', border: '0' };
    if (width !== 'auto') attrs.width = width ? String(px(width) ?? width) : '100%';
    if (info.rtl || info.textDir) attrs.dir = info.rtl ? 'rtl' : 'ltr';
    attrs['data-mah-cols'] = rowKey(info);
    return { attrs, style: hasRadius(attrsOf(m)) ? ROUNDED_ROW : '', classes: [] };
  }
  if (type === T.box) {
    const wide = isOuter(m) ? px(attr(m, 'max-width')) : undefined;
    const width = isWide(m) ? undefined : px(attr(m, 'width'));
    const decls: string[] = [];
    const attrs: Record<string, string> = {};
    if (width !== undefined) {
      decls.push(`width:${width}px`, 'max-width:100%');
      const align = attr(m, 'align');
      if (align === 'center') decls.push('margin-left:auto !important', 'margin-right:auto !important');
      if (align === 'right') decls.push('margin-left:auto !important');
    }
    if (isOuter(m) && attr(m, 'full-bleed') !== undefined) attrs['data-mah-wide'] = 'full';
    else if (wide !== undefined) {
      decls.push(`--mah-wide:${wide}px`);
      attrs['data-mah-wide'] = String(wide);
    }
    const gap = px(attr(m, 'gap'));
    if (gap !== undefined) attrs['data-mah-gap'] = String(gap);
    const height = px(attr(m, 'height'));
    if (height !== undefined) {
      const at = attr(m, 'valign');
      decls.push(`min-height:${height}px`, 'box-sizing:border-box', `align-content:${at === 'top' ? 'start' : at === 'bottom' ? 'end' : 'center'}`);
    }
    return { attrs, style: decls.join(';'), classes: [] };
  }
  if (type === T.btn) {
    const width = /^\s*\d+(\.\d+)?%\s*$/.test(attr(m, 'width') || '') ? attr(m, 'width')!.trim() : px(attr(m, 'width'));
    // None: where the block it's in puts it, as in the email.
    const align = attr(m, 'align');
    const decls = ['text-decoration:none', 'text-align:center'];
    if (width !== undefined) decls.push('display:block', `width:${typeof width === 'number' ? `${width}px` : width}`, 'max-width:100%', 'box-sizing:border-box');
    // Its own table, not the row's: `border-collapse` is inherited, and collapsed there is no padding and no corners.
    else decls.push('display:table', 'border-collapse:separate', 'border-spacing:0');
    if (align === 'center') decls.push('margin-left:auto !important', 'margin-right:auto !important');
    else if (align === 'right') decls.push('margin-left:auto !important', 'margin-right:0');
    else if (align) decls.push('margin-left:0', 'margin-right:auto');
    const full = fullAt(m, editor);
    const out: Record<string, string> = full ? { 'data-mah-full': String(full) } : {};
    if (attr(m, 'hover-bg') || attr(m, 'hover-color') || attr(m, 'hover-border')) out['data-mah-hover'] = (m as any).cid;
    return { attrs: out, style: decls.join(';'), classes: [] };
  }
  if (tag === 'img') {
    const full = fullAt(m, editor);
    return { attrs: full ? { 'data-mah-full': String(full) } : {}, style: '', classes: [] };
  }
  return { attrs: {}, style: '', classes: [] };
}

export default function loadMahTypes(editor: Editor, resolve: AssetResolver) {
  const { Components } = editor;

  /** Shared view behaviour: the element's attributes come from `mahAttrs` plus the layout. */
  const mahView = (base: any) => ({
    init(this: any, ...args: any[]) {
      base.init?.apply(this, args);
      this.listenTo(this.model, 'change:mahAttrs', this.renderAttributes);
    },
    updateAttributes(this: any) {
      const { model, el } = this;
      Array.from((el as HTMLElement).attributes).forEach((a) => el.removeAttribute(a.name));
      const own = canvasAttrs(model, resolve);
      const tag = String(model.get('mahTag') || '');
      const layout = layoutOf(model, editor);
      const set: Record<string, string> = {
        ...own,
        ...layout.attrs,
        id: own.id || model.getId(),
        'data-gjs-type': model.get('type'),
      };
      if (tag === 'box') set['data-mah-box'] = '';
      if (tag === 'box') set['data-mah-cell'] = '';
      // The compiler's `trim-end` is for these.
      if (/^(p|h[1-6]|ul|ol)$/.test(tag) && !/(^|[;\s])margin(-bottom)?\s*:/.test(own.style || '')) set['data-mah-plain'] = (own.class || '').trim();
      if (this.__isDraggable?.()) set.draggable = 'true';
      if (model.get('mahFrozen')) set.contenteditable = 'false';
      const mark = alignMark(parseDecls(own.style || ''));
      // The picture for dark mode, for the Dark toggle.
      const dark = tag === 'img' && attr(model, 'dark-src')?.trim();
      const darkUrl = dark && canvasSrc(decodeEntities(dark), resolve, own.width, own.height);
      if (darkUrl) set['data-mah-dark'] = '';
      // In a box with a gap, that places it, not the margins it has.
      const gap = own.style && /margin/.test(own.style) ? gapAround(model) : undefined;
      if (gap !== undefined) {
        const { rest, top, bottom } = gapStyle(own.style, gap);
        own.style = printStyle([...rest, ...Object.entries({ top, bottom }).flatMap(([side, value]) => (value ? [{ prop: `margin-${side}`, value, important: false }] : []))]);
      }
      const style = [layout.style, darkUrl && `--mah-dark:url("${darkUrl.replace(/["\\\n]/g, encodeURIComponent)}")`, own.style, mark && `${mark.prop}:${mark.value}`].filter(Boolean).join(';');
      delete set.style;
      delete set.class;
      Object.keys(set).forEach((k) => {
        try {
          el.setAttribute(k, set[k]);
        } catch {
          // invalid attribute name in the source: skip on the canvas
        }
      });
      style && el.setAttribute('style', style);
      this.updateClasses();
      this.updateHighlight?.();
    },
    updateClasses(this: any) {
      const own = String(canvasAttrs(this.model, resolve).class || '')
        .split(/\s+/)
        .filter(Boolean);
      const cls = [...own, ...layoutOf(this.model, editor).classes];
      cls.length ? this.el.setAttribute('class', cls.join(' ')) : this.el.removeAttribute('class');
      fitBand(this.el);
      this.updateStatus?.();
    },
    updateStyle() {
      // Style comes from mahAttrs (see updateAttributes).
    },
    updateContent(this: any) {
      drawHtml(this.getChildrenContainer(), this.model.components().length ? '' : String(this.model.get('content') || ''));
    },
  });

  const defaultView = Components.getType('default')!.view;
  const textView = Components.getType('text')!.view;
  const defaultProto = defaultView.prototype as any;
  const textProto = textView.prototype as any;

  const mahName = (m: Component) => blockName(String(m.get('mahTag') || 'div'));
  const common = { draggable: true, copyable: true, mahTag: '', mahAttrs: [] as MahAttr[] };
  const never = () => false;

  Components.addType(T.box, {
    isComponent: never,
    model: {
      defaults: { ...common, name: blockName('box'), droppable: `:not([data-gjs-type="${T.col}"])` },
      init(this: any) {
        this.set('name', mahName(this));
        // What a gap does to the margins of what is in it.
        let gap = attr(this, 'gap');
        this.listenTo(this, 'change:mahAttrs', () => {
          const now = attr(this, 'gap');
          if (now === gap) return;
          gap = now;
          this.components().forEach((c: Component) => c.onAll((x) => void (x as any).view?.renderAttributes()));
        });
      },
    },
    view: { ...mahView(defaultProto) },
  });

  Components.addType(T.row, {
    isComponent: never,
    model: {
      defaults: { ...common, name: blockName('row'), tagName: 'table', droppable: `[data-gjs-type="${T.col}"], [data-gjs-type="${T.directive}"], [data-gjs-type="${T.comment}"]` },
      init(this: any) {
        this.set('name', mahName(this));
        // Columns depend on their siblings (they share the width) and on the row's settings.
        const relayout = () => this.components().forEach((c: Component) => (c as any).view?.renderAttributes());
        this.listenTo(this.components(), 'add remove reset', relayout);
        this.listenTo(this, 'change:mahAttrs', relayout);
      },
    },
    view: {
      ...mahView(defaultProto),
      render(this: any) {
        this.el.innerHTML = '<tbody><tr></tr></tbody>';
        return defaultProto.render.call(this);
      },
      getChildrenContainer(this: any) {
        return this.el.firstElementChild?.firstElementChild || this.el;
      },
    },
  });

  Components.addType(T.col, {
    isComponent: never,
    model: {
      defaults: { ...common, name: blockName('col'), tagName: 'td', draggable: `[data-gjs-type="${T.row}"]`, droppable: `:not([data-gjs-type="${T.col}"])` },
      init(this: any) {
        this.listenTo(this, 'change:mahAttrs', () => this.collection?.forEach((c: any) => c !== this && c.view?.renderAttributes()));
      },
    },
    view: { ...mahView(defaultProto) },
  });

  Components.addType(T.btn, {
    extend: 'text',
    isComponent: never,
    model: { defaults: { ...common, name: blockName('btn'), tagName: 'a', droppable: false } },
    view: { ...mahView(textProto), events(this: any) {
      // A text's events are a function: spread, its double click (type in it) was lost.
      const own = typeof textProto.events === 'function' ? textProto.events.call(this) : textProto.events;
      return { ...own, click: (e: Event) => e.preventDefault() };
    } },
  });

  Components.addType(T.text, {
    extend: 'text',
    isComponent: never,
    model: {
      defaults: { ...common, name: blockName('p'), droppable: false },
      init(this: any) {
        this.set('name', mahName(this));
      },
    },
    view: {
      ...mahView(textProto),
      onRender(this: any, ...args: any[]) {
        textProto.onRender?.apply(this, args);
        fixImages(this.el, resolve);
      },
    },
  });

  Components.addType(T.el, {
    isComponent: never,
    model: {
      defaults: { ...common, name: blockName('div') },
      init(this: any) {
        const tag = this.get('mahTag');
        this.set('name', mahName(this));
        if (tag === 'img') this.set({ droppable: false, resizable: false });
        else if (this.get('mahInline')) this.set({ droppable: false });
      },
    },
    view: {
      ...mahView(defaultProto),
      updateAttributes(this: any) {
        const { model, el } = this;
        const tag = String(model.get('mahTag') || '');
        if (!isInertTag(tag)) return mahView(defaultProto).updateAttributes.call(this);
        // Never the tag itself: its name, where it is in the email.
        const set: Record<string, string> = { id: model.getId(), 'data-gjs-type': T.el, 'data-mah-inert': inertLabel(tag), contenteditable: 'false', title: `${inertLabel(tag)} doesn’t run here, nor in any inbox` };
        if (this.__isDraggable?.()) set.draggable = 'true';
        Object.keys(set).forEach((k) => el.setAttribute(k, set[k]));
        this.updateStatus?.();
      },
      updateClasses(this: any) {
        isInertTag(String(this.model.get('mahTag') || '')) ? this.updateStatus?.() : mahView(defaultProto).updateClasses.call(this);
      },
      updateContent(this: any) {
        isInertTag(String(this.model.get('mahTag') || '')) ? this.el.replaceChildren() : mahView(defaultProto).updateContent.call(this);
      },
    },
  });

  Components.addType(T.include, {
    isComponent: never,
    model: {
      defaults: { ...common, name: blockName('include'), droppable: false, editable: false },
      init(this: any) {
        // Layers show the component's proper name: `Footer`.
        const updateName = () => {
          const tag = String(this.get('mahTag') || 'include');
          const src = tag === 'include' ? String(attrsOf(this).find((a) => a.name === 'src')?.value || '') : tag;
          const file = src.replace(/^.*\//, '').replace(/\.mah$/, '');
          this.set('name', file || blockName('include'));
        };
        updateName();
        // Dropped from Elements: show the component's content (and live slots).
        const state = getMahState(editor);
        if (state && !this.components().length) refreshInclude(this, state, editor);
        // Prop edits (including Undo/Redo and Attributes panel) re-render chrome, keeping slot content.
        this.listenTo(this, 'change:mahTag', updateName);
        this.listenTo(this, 'change:mahAttrs change:mahInner', () => {
          updateName();
          const redraw = () => {
            const st = getMahState(editor);
            if (st) refreshInclude(this, st, editor);
          };
          // What's in it goes back too: once that is done.
          if ((editor.UndoManager as any).isReplaying?.()) queueMicrotask(redraw);
          else redraw();
        });
      },
    },
    view: { ...mahView(defaultProto) },
  });

  Components.addType(T.prim, {
    isComponent: never,
    model: {
      defaults: { ...common, name: blockName('grid'), droppable: false, editable: false },
      init(this: any) {
        this.set('name', mahName(this));
        const state = getMahState(editor);
        // Dropped from Elements: draw what it compiles to.
        if (state && !this.components().length) refreshPrimitive(this, state, editor);
        this.listenTo(this, 'change:mahAttrs change:mahInner', () => {
          const st = getMahState(editor);
          if (st) refreshPrimitive(this, st, editor);
        });
      },
    },
    view: { ...mahView(defaultProto) },
  });

  Components.addType(T.slot, {
    isComponent: never,
    model: {
      defaults: {
        name: blockName('content'),
        tagName: 'div',
        draggable: false,
        droppable: `:not([data-gjs-type="${T.col}"])`,
        editable: false,
        copyable: false,
        removable: false,
        selectable: true,
        mahTag: 'content',
        mahSlot: '',
        mahAttrs: [] as MahAttr[],
      },
      init(this: any) {
        const slotName = String(this.get('mahSlot') || '');
        if (slotName) this.set('name', `${blockName('content')} · ${slotName}`);
        // Dropping real content into a slot clears any frozen fallback children.
        this.listenTo(this.components(), 'add', (added: Component) => {
          if (added?.get('mahFrozen')) return;
          const fallbacks = this.components().models.filter((c: Component) => c !== added && c.get('mahFrozen'));
          fallbacks.forEach((f: Component) => f.remove({ avoidStore: true }));
          fallbacks.length && this.set('mahExample', undefined, { avoidStore: true });
          (this as any).view?.updateSlotState?.();
        });
        this.listenTo(this.components(), 'remove reset', () => (this as any).view?.updateSlotState?.());
      },
    },
    view: {
      ...mahView(defaultProto),
      updateSlotState(this: any) {
        const live = this.model.components().models.filter((c: Component) => !c.get('mahFrozen'));
        const name = String(this.model.get('mahSlot') || '');
        this.el.classList.add('mahl-slot');
        this.el.setAttribute('data-mah-slot', name || 'default');
        live.length === 0 ? this.el.setAttribute('data-mah-empty', '') : this.el.removeAttribute('data-mah-empty');
      },
      onRender(this: any) {
        this.updateSlotState();
      },
      updateAttributes(this: any) {
        mahView(defaultProto).updateAttributes.call(this);
        this.updateSlotState();
      },
    },
  });

  const chipView = (cls: string): any => ({
    updateAttributes(this: any) {
      const { el, model } = this;
      el.setAttribute('id', model.getId());
      el.setAttribute('data-gjs-type', model.get('type'));
      el.setAttribute('contenteditable', 'false');
      if (this.__isDraggable?.()) el.setAttribute('draggable', 'true');
      el.setAttribute('class', cls);
      this.updateStatus?.();
    },
    updateClasses(this: any) {
      this.updateAttributes();
    },
    updateStyle() {},
    render(this: any) {
      this.updateAttributes();
      this.el.textContent = String(this.model.get('mahValue') || '');
      return this;
    },
  });

  Components.addType(T.directive, {
    isComponent: never,
    model: {
      defaults: { name: 'Velocity', badgable: false, draggable: true, droppable: false, editable: false, copyable: true, mahValue: '' },
      init(this: any) {
        const code = String(this.get('mahValue') || '').trim();
        code && this.set('name', code.length > 48 ? `${code.slice(0, 47)}…` : code);
      },
    },
    view: {
      ...chipView('mahl-directive'),
      events: {
        // Writing on it, as in a text: its data name, in the Design panel.
        dblclick: () => (document.querySelector('.mjf-panel .mjf-cond-var') as HTMLInputElement | null)?.select(),
      },
      render(this: any) {
        this.updateAttributes();
        const code = String(this.model.get('mahValue') || '');
        this.el.replaceChildren(Object.assign(this.el.ownerDocument.createElement('span'), { textContent: code }));
        // Opens or closes a branch, `#else` does both: an empty one shows where to drop.
        const kind = directiveKind(code);
        const line = [['if', 'elseif', 'else', 'foreach'].includes(kind) && 'open', ['elseif', 'else', 'end'].includes(kind) && 'close'].filter(Boolean).join(' ');
        this.el.setAttribute('data-mah-line', line);
        return this;
      },
    },
  });

  Components.addType(T.comment, {
    isComponent: never,
    model: { defaults: { name: 'Note', draggable: true, droppable: false, editable: false, selectable: true, mahValue: '' } },
    view: { ...chipView('mahl-comment') },
  });

  return { isMahType: (type: string) => MAH_TYPES.has(type) };
}
