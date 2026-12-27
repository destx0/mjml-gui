/**
 * Conditions and loops beside the email: a bracket along what each branch
 * shows, with its code (`#if($x)`), in the margin. In the email itself their
 * lines take no room (`canvas.ts`), so it looks as it is sent.
 *
 * The code stands for the line: click selects it, a double click writes in
 * it, right-click has its menu. Dragging the code of an `#if` moves all of it;
 * dragging a bracket, or an `#else`, moves that branch.
 */
import type { Component, Editor } from 'grapesjs';
import { evProjectSettings, projectSettings } from '../../library/projectSettings';
import { nameOfCondition } from './conditions';
import { T } from './convert';
import { directiveKind, isEmptyBranch } from './directives';
import { branchPart } from './drag/branch';
import { emailWidth } from './drag/place';
import { evMahDrag, previewOf } from './drag/session';
import { setSideMarks } from '../../canvasResize';
import { CANVAS_COVERED } from '../../ui/canvasCover';
import { depthVar } from '../../ui/depthColors';
import { directiveBlock } from './logic';
import { evMahState, isMahActive } from './state';

/* --d: the colour of its depth, from the theme (depthColors.ts). */
const CSS = `
.mah-lg { position: fixed; pointer-events: none; z-index: 4; overflow: hidden; }
.mah-lg-line {
  position: absolute; box-sizing: border-box; width: 7px; border: 1.5px solid var(--d); border-right: 0; border-radius: var(--ds-r-in, 4px) 0 0 var(--ds-r-in, 4px);
  pointer-events: auto; cursor: grab; transition: border-color .12s, box-shadow .12s;
}
/* Easier to hit than it is wide. */
.mah-lg-line::before { content: ""; position: absolute; inset: 0 -5px 0 -5px; }
.mah-lg-code {
  position: absolute; box-sizing: border-box; padding: 1px 6px; border-radius: var(--ds-r-in, 4px); background: var(--mj-code-bg); color: var(--mj-fg);
  font: 500 11px/15px var(--mj-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-variant-ligatures: none;
  overflow-wrap: anywhere; pointer-events: auto; cursor: grab; user-select: none; transition: background-color .12s, color .12s;
}
.mah-lg-code span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines, 1); overflow: hidden; }
.mah-lg-code b { font-weight: 500; color: var(--d); }
.mah-lg-code:hover { z-index: 2; max-width: 520px !important; box-shadow: 0 0 0 1px var(--d), var(--mj-elevation-sm, 0 2px 8px rgb(0 0 0 / 0.28)); }
.mah-lg-code:hover span { -webkit-line-clamp: none; }
.mah-lg-code[data-on] { background: var(--d); color: var(--mj-code-bg); }
.mah-lg-code[data-on] b { color: inherit; }
.mah-lg-line[data-on] { border-width: 2.5px; border-right: 0; }
/* Preview, an email client's view, the test data. */
html.${CANVAS_COVERED} .mah-lg { display: none; }
.mah-lg-code[data-narrow] { font-size: 10px; padding: 1px 4px; }
body[data-mah-dragging] .mah-lg * { pointer-events: none; }
/* What a press here would move, and the branch a drop goes into. */
.mah-lg-line:is([data-grab], [data-into]) { border-color: var(--mj-accent); box-shadow: -2px 0 0 var(--mj-accent); }
.mah-lg-code:is([data-grab], [data-into]) { background: var(--mj-accent); color: var(--mj-accent-fg); }
.mah-lg-code:is([data-grab], [data-into]) b { color: inherit; }
`;

/** From one bracket to the next one out. */
const STEP = 12;
/** From the email's edge to the bracket next to it. */
const GAP = 14;
/** Room for an `#if($name)`. */
const CODE = 104;
/** One line of code, with its padding. */
const LINE = 15;
const PAD = 2;

export interface Mark {
  /** The line: `#if`, `#elseif`, `#else`, `#foreach`; or one that shows nothing itself (`#set`). */
  cmp: Component;
  code: string;
  /** What it shows, between it and the next line of its own. */
  blocks: Component[];
  /** How many brackets there are inside it. */
  level: number;
  /** How many blocks are around it: its colour, the same as in the code. */
  depth: number;
  /** Has a bracket. */
  opens: boolean;
}

const isDirective = (c: Component) => c.get('type') === T.directive;
const codeOf = (c: Component) => String(c.get('mahValue') || '').trim();

/** Every line of Velocity in the email but `#end`, top to bottom. */
export function logicMarks(root: Component | undefined): Mark[] {
  const out: Mark[] = [];
  /** @returns the most brackets inside each other in there. */
  const visit = (parent: Component, around: number): number => {
    const open: { marks: Mark[]; inside: number }[] = [];
    let most = 0;
    const deepest = (level: number) => {
      const last = open[open.length - 1];
      if (last) last.inside = Math.max(last.inside, level);
      else most = Math.max(most, level);
    };
    const close = () => {
      const own = open.pop();
      if (!own) return;
      own.marks.forEach((m) => (m.level = own.inside));
      deepest(own.inside + 1);
    };
    parent.components().forEach((c: Component) => {
      if (!isDirective(c)) {
        open.forEach((o) => o.marks[o.marks.length - 1].blocks.push(c));
        return deepest(visit(c, around + open.length));
      }
      const code = codeOf(c);
      const kind = directiveKind(code);
      if (kind === 'end') return close();
      const starts = kind === 'if' || kind === 'foreach' || /^#\{?(macro|define)\b/i.test(code);
      const next = (kind === 'elseif' || kind === 'else') && open.length > 0;
      const mark: Mark = { cmp: c, code, blocks: [], level: 0, depth: around + open.length - (next ? 1 : 0), opens: starts || next };
      out.push(mark);
      if (starts) open.push({ marks: [mark], inside: 0 });
      else if (next) open[open.length - 1].marks.push(mark);
    });
    // Without its `#end`: up to the last one there.
    while (open.length) close();
    return most;
  };
  root && visit(root, 0);
  return out;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export default function loadLogicMarks(editor: Editor): void {
  if (typeof document === 'undefined') return;
  let root: HTMLElement | undefined;
  let raf = 0;
  let dead = false;
  const drawn = new Map<string, { label: HTMLElement; line?: HTMLElement; code: string }>();

  const ensure = () => {
    if (root) return root;
    if (!document.head.querySelector('style[data-mah-lg]')) {
      const style = document.createElement('style');
      style.setAttribute('data-mah-lg', '');
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    root = document.createElement('div');
    root.className = 'mah-lg';
    document.body.appendChild(root);
    return root;
  };

  /** A part of a component selects the component. */
  const select = (cmp: Component) => editor.select(cmp, { useValid: true } as never);

  /** The code of an `#if` takes all of it along, anything else its own branch. */
  const grabs = (cmp: Component, bracket: boolean): { alone: boolean; lines: Component[] } => {
    const block = directiveBlock(cmp);
    const alone = (bracket || block?.opener !== cmp) && !!branchPart(cmp);
    return { alone, lines: alone ? [cmp] : (block?.branches ?? [cmp]) };
  };
  const light = (lines: Component[]) => drawn.forEach(({ label, line }, id) => [label, line].forEach((x) => x?.toggleAttribute('data-grab', lines.some((c) => c.cid === id))));

  const handle = (el: HTMLElement, cmp: Component, bracket = false) => {
    el.addEventListener('pointerenter', () => light(cmp.collection ? grabs(cmp, bracket).lines : []));
    el.addEventListener('pointerleave', () => light([]));
    el.addEventListener('click', () => select(cmp));
    el.addEventListener('dblclick', () => {
      select(cmp);
      setTimeout(() => (document.querySelector('.mjf-right .mjf-cond-var, .mjf-right .mjf-tpl-code') as HTMLInputElement | null)?.select());
    });
    // The menu is about what is selected.
    el.addEventListener('contextmenu', () => select(cmp));
    el.addEventListener('pointerdown', (down) => {
      if (down.button) return;
      const move = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 4) return;
        stop();
        if (!cmp.get('mahFrozen')) {
          light([]);
          editor.runCommand('tlb-move', { target: cmp, event: e, alone: grabs(cmp, bracket).alone });
        }
      };
      const stop = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    });
  };

  const elementsOf = (m: Mark) => {
    let made = drawn.get(m.cmp.cid);
    if (!made) {
      const label = document.createElement('div');
      label.className = 'mah-lg-code';
      label.dataset.line = m.cmp.cid;
      handle(label, m.cmp);
      made = { label, code: '' };
      drawn.set(m.cmp.cid, made);
      root!.appendChild(label);
    }
    if (m.opens && !made.line) {
      made.line = document.createElement('div');
      made.line.className = 'mah-lg-line';
      made.line.dataset.line = m.cmp.cid;
      handle(made.line, m.cmp, true);
      root!.insertBefore(made.line, root!.firstChild);
    } else if (!m.opens && made.line) {
      made.line.remove();
      made.line = undefined;
    }
    if (made.code !== m.code) {
      made.code = m.code;
      const [, word = '', rest = ''] = /^(#\{?\w+\}?)?([\s\S]*)$/.exec(m.code) || [];
      const text = document.createElement('span');
      text.append(Object.assign(document.createElement('b'), { textContent: word }));
      // Long ones go on in the next line at a method, not in the middle of a name.
      rest.replace(/\s+/g, ' ').split(/(?=\.[a-z])/i).forEach((part, i) => text.append(...(i ? [document.createElement('wbr')] : []), part));
      made.label.replaceChildren(text);
    }
    return made;
  };

  const clear = () => {
    drawn.forEach(({ label, line }) => (label.remove(), line?.remove()));
    drawn.clear();
  };

  const paint = () => {
    raf = 0;
    if (dead || !(editor as any).Components) return;
    const frame = editor.Canvas?.getFrameEl?.();
    const canvas = editor.Canvas?.getElement?.() as HTMLElement | undefined;
    const marks = isMahActive(editor) && frame?.isConnected && canvas ? logicMarks(editor.getWrapper()) : [];
    if (!marks.length || !frame || !canvas) {
      frame && canvas && setSideMarks(editor, undefined);
      return clear();
    }
    const el = ensure();
    const fr = frame.getBoundingClientRect();
    const cv = canvas.getBoundingClientRect();
    Object.assign(el.style, { left: `${cv.left}px`, top: `${cv.top}px`, width: `${cv.width}px`, height: `${cv.height}px` });
    const scale = frame.offsetWidth ? fr.width / frame.offsetWidth : 1;
    const [x0, y0] = [fr.left - cv.left, fr.top - cv.top];
    const boxOf = (c: Component): Box | undefined => {
      const node = c.getEl?.() as HTMLElement | undefined;
      if (!node?.isConnected || node.nodeType !== 1) return undefined;
      const r = node.getBoundingClientRect();
      return { left: x0 + r.left * scale, top: y0 + r.top * scale, right: x0 + r.right * scale, bottom: y0 + r.bottom * scale };
    };
    // The email's own left edge, whatever is in it: all brackets line up.
    const column = x0 + Math.max(0, fr.width - emailWidth(editor) * scale) / 2;
    const [from, to] = [Math.max(0, y0), Math.min(cv.height, y0 + fr.height)];
    const { conditions } = projectSettings(editor);
    const selected = editor.getSelectedAll() as Component[];

    const inEmail = marks.flatMap((m) => {
      const boxes = (m.opens && !isEmptyBranch(m.cmp) ? m.blocks : []).flatMap((c) => boxOf(c) || []).filter((r) => r.right > r.left && r.bottom > r.top);
      const own = boxes.length ? undefined : boxOf(m.cmp);
      if (own) boxes.push(own);
      if (!boxes.length) return [];
      const top = Math.min(...boxes.map((r) => r.top));
      const bottom = Math.max(...boxes.map((r) => r.bottom), top + (m.opens ? 12 : 0));
      return [{ m, top, bottom, left: Math.min(...boxes.map((r) => r.left)) }];
    });
    // What is wider than the column takes them along: they never run through a block.
    const edge = Math.min(column, ...inEmail.map((p) => p.left));
    const levels = Math.max(0, ...marks.map((m) => m.level));
    // Nothing moves under a pointer that is dragging.
    if (!document.body.hasAttribute('data-mah-dragging')) setSideMarks(editor, { room: GAP + levels * STEP + CODE, start: Math.max(0, Math.round((edge - x0) / scale)) });
    // Zoomed in by hand there may be no room: they are never out of sight.
    const places = inEmail.map((p) => ({ ...p, x: Math.max(edge - GAP - p.m.level * STEP, 4 + (levels - p.m.level) * STEP) }));
    const preview = previewOf(editor);
    // The innermost one it is in.
    const into = marks.filter((m) => m.opens && preview.some((c) => m.blocks.includes(c)) && !preview.includes(m.cmp)).sort((a, b) => a.level - b.level)[0];
    const seen = places.filter((p) => p.bottom > from + 4 && p.top < to - 4);
    const keep = new Set(seen.map((p) => p.m.cmp.cid));
    drawn.forEach(({ label, line }, id) => {
      if (keep.has(id)) return;
      label.remove();
      line?.remove();
      drawn.delete(id);
    });

    // The code at the top of its bracket (in view, while the bracket is), under the one before it.
    const wanted = seen.map((p) => ({ ...p, y: Math.max(p.top, from + 2) })).sort((a, b) => a.y - b.y || b.m.level - a.m.level);
    let free = 0;
    wanted.forEach(({ m, top, bottom, x, y }, i) => {
      const { label, line } = elementsOf(m);
      const on = selected.includes(m.cmp);
      label.toggleAttribute('data-on', on);
      line?.toggleAttribute('data-on', on);
      label.toggleAttribute('data-into', m === into);
      line?.toggleAttribute('data-into', m === into);
      label.toggleAttribute('data-branch', m.opens);
      const name = nameOfCondition(conditions, m.code);
      label.title = name || '';
      label.dataset.kind = directiveKind(m.code);
      [label, line].forEach((x) => x?.style.setProperty('--d', `var(${m.opens ? depthVar(m.depth) : '--mj-orange'})`));
      if (line) Object.assign(line.style, { left: `${x}px`, top: `${top + 1}px`, height: `${Math.max(8, bottom - top - 2)}px` });
      const at = Math.max(y, free);
      const next = wanted[i + 1];
      const lines = next ? Math.max(1, Math.min(4, Math.floor((next.y - at - 2 * PAD) / LINE))) : 4;
      const right = x - (m.opens ? 3 : -4);
      label.style.setProperty('--lines', String(lines));
      label.toggleAttribute('data-narrow', right < 130);
      label.style.maxWidth = `${Math.max(48, right - 2)}px`;
      label.style.top = `${at}px`;
      // As it is without the pointer on it: then it grows to the right.
      if (!label.matches(':hover')) label.style.left = `${Math.max(2, right - label.offsetWidth)}px`;
      free = at + (label.matches(':hover') ? LINE + PAD : label.offsetHeight) + 2;
    });
    // What is dragged moves things all the time.
    if (document.body.hasAttribute('data-mah-dragging')) schedule();
  };

  const schedule = () => {
    if (raf || dead) return;
    raf = requestAnimationFrame(paint);
  };

  editor.on(
    `component:update component:add component:remove component:toggled load canvas:frame:load frame:load change:device canvas:zoom canvas:coords rte:enable rte:disable ${evMahState} ${evProjectSettings} ${evMahDrag}`,
    schedule,
  );
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
  const watch = () => {
    editor.Canvas?.getWindow?.()?.addEventListener('scroll', schedule, { passive: true });
    [editor.Canvas?.getElement?.(), editor.Canvas?.getFrameEl?.(), editor.getWrapper()?.getEl()].forEach((x) => x && ro?.observe(x as Element));
    schedule();
  };
  editor.on('canvas:frame:load frame:load', watch);
  editor.onReady?.(watch);
  // Another email has a new page of its own.
  editor.on(evMahState, () => setTimeout(() => dead || watch(), 60));
  window.addEventListener('resize', schedule);
  editor.on('destroy', () => {
    dead = true;
    raf && cancelAnimationFrame(raf);
    ro?.disconnect();
    window.removeEventListener('resize', schedule);
    root?.remove();
  });
}
