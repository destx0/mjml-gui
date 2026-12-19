/**
 * Sticky header over Studio's code: the `#if`/`#else`/`#foreach`, Outlook
 * blocks and sections you are inside at the top of the view, one row each
 * (from the outline), so 400 lines deep you still know which condition
 * you're in. Click a row to go to it.
 *
 * Our own, not Monaco's sticky scroll: that one pins source lines, which
 * with word wrap (on by default) show only their first piece.
 */
import { OutlineNode, pathAt } from './outline';

export interface StickyHeaderOptions {
  cls: string;
  /** Where it sits (the input editor's box). */
  host: HTMLElement;
  outline: () => OutlineNode[] | null;
  topLine: () => number;
  lineOf: (offset: number) => number;
  offsetOf: (line: number) => number;
  reveal: (node: OutlineNode) => void;
}

const MAX = 5;
const LOGIC = new Set(['if', 'branch', 'loop', 'velocity', 'mso']);
const squash = (s: string) => s.replace(/[ \t\n\r\f]+/g, ' ').trim();

export function createStickyHeader(o: StickyHeaderOptions) {
  const el = document.createElement('div');
  el.className = `${o.cls}-sticky`;
  el.hidden = true;
  o.host.append(el);
  let shown = '';

  const paint = () => {
    const nodes = o.outline();
    const top = o.topLine();
    if (!nodes || !nodes.length || top <= 1) {
      el.hidden = true;
      shown = '';
      return;
    }
    // The blocks that began above the top line and are still open there.
    const first = Math.floor(top);
    let path = pathAt(nodes, o.offsetOf(first + 1)).filter((n) => o.lineOf(n.headStart) < first + 1);
    if (path.length > MAX) {
      // Conditions and loops first (innermost), then the innermost sections.
      const keep = new Set<OutlineNode>();
      for (const n of [...path].reverse()) if (keep.size < MAX && LOGIC.has(n.kind)) keep.add(n);
      for (const n of [...path].reverse()) if (keep.size < MAX) keep.add(n);
      path = path.filter((n) => keep.has(n));
    }
    const sig = path.map((n) => `${n.headStart}:${n.label}`).join('|');
    if (sig === shown) return;
    shown = sig;
    el.replaceChildren();
    el.hidden = !path.length;
    path.forEach((n, i) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `${o.cls}-sticky-row`;
      row.dataset.kind = n.kind;
      row.style.setProperty('--depth', String(i));
      const text = LOGIC.has(n.kind) ? squash(n.label) : n.label;
      row.innerHTML = `<span class="${o.cls}-sticky-line">${o.lineOf(n.headStart)}</span><span class="${o.cls}-sticky-text"></span><span class="${o.cls}-sticky-detail"></span>`;
      (row.querySelector(`.${o.cls}-sticky-text`) as HTMLElement).textContent = text;
      (row.querySelector(`.${o.cls}-sticky-detail`) as HTMLElement).textContent = LOGIC.has(n.kind) ? '' : n.detail;
      row.title = `${text}\nGo to it`;
      row.addEventListener('click', () => o.reveal(n));
      el.append(row);
    });
    if (path.length) {
      const fade = document.createElement('i');
      fade.className = `${o.cls}-sticky-shadow`;
      el.append(fade);
    }
  };
  return { el, paint, reset: () => ((shown = ''), paint()) };
}
