/**
 * Layers, the drawer's view beside Files and Search (the outline): the open
 * email's sections, `#if`/`#foreach` and Outlook blocks as a tree
 * (outline.ts), your own sections (`<!-- #region x -->`) first among them.
 *
 * It follows the code both ways: the section the cursor is in is marked,
 * the sections on screen are tinted (like a minimap's view box), and a click
 * on a row takes the code (and the preview, when it can) there. + makes the
 * selected lines a section of your own. The fold button folds it in the
 * code. Drag a row before or after another to move the whole block (only
 * blocks that are whole: tags and #end in place).
 */
import { keep, says, wordsOf } from '../core/fuzzy';
import { SEP, setContext, tidy, titled } from '../core/contextMenu';
import { uiIcon, UiIconName } from '../icons';
import { OutlineKind, OutlineNode, flatten, pathAt } from './outline';

export interface OutlinePanelOptions {
  cls: string;
  /** The outline of the open email (null: none open, or not its HTML). */
  outline: () => OutlineNode[] | null;
  /** Go to a block: the code shows and marks it. */
  reveal: (node: OutlineNode) => void;
  /** Fold or unfold a block in the code. */
  fold: (node: OutlineNode) => void;
  /** Move `node` before or after `target`. */
  move: (node: OutlineNode, target: OutlineNode, where: 'before' | 'after') => void;
  /** + : the selected lines (or the block at the cursor) become a section of your own. */
  addSection: () => void;
}

export interface OutlinePanel {
  el: HTMLElement;
  /** Draws it again (the email changed or another opened). */
  refresh: () => void;
  /** The code's cursor moved: mark the section it is in. */
  setCursor: (offset: number) => void;
  /** The code scrolled: `start`…`end` (offsets) is on screen. */
  setView: (start: number, end: number) => void;
  focusFilter: () => void;
}

const ICON: Record<OutlineKind, UiIconName> = {
  section: 'tTable',
  head: 'code',
  style: 'palette',
  if: 'logic',
  branch: 'logic',
  loop: 'loop',
  velocity: 'logic',
  mso: 'mail',
  region: 'component',
  component: 'component',
};

export function createOutlinePanel(opts: OutlinePanelOptions): OutlinePanel {
  const { cls } = opts;
  const el = document.createElement('div');
  el.className = `${cls}-outline`;
  const head = document.createElement('div');
  head.className = `${cls}-outline-head`;
  const mkBtn = (icon: UiIconName, title: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `${cls}-btn ${cls}-btn-xs ${cls}-btn-icon`;
    b.innerHTML = uiIcon(icon);
    b.title = title;
    b.setAttribute('aria-label', title.replace(/\s*\(.*\)$/, ''));
    b.addEventListener('click', onClick);
    return b;
  };
  const addBtn = mkBtn('plus', 'Mark the selected lines as a section: start and end comments you name (Ctrl+Alt+R). Ctrl+Alt+PageDown / PageUp: next / previous section', () => opts.addSection());
  const filter = document.createElement('input');
  filter.type = 'search';
  filter.className = `${cls}-outline-filter`;
  filter.placeholder = 'Filter sections…';
  filter.setAttribute('aria-label', 'Filter sections');
  const list = document.createElement('div');
  list.className = `${cls}-outline-list`;
  list.setAttribute('role', 'tree');
  list.setAttribute('aria-label', 'Sections');
  // What is picked here is selected in the email: Delete and the other keys are about that.
  list.dataset.canvasKeys = '';
  const empty = document.createElement('div');
  empty.className = `${cls}-outline-empty`;
  head.append(filter, addBtn);
  el.append(head, list, empty);

  /** Folded in the list (not the code), by where they are: kind + label + depth. */
  const closed = new Set<string>();
  const keyOf = (n: OutlineNode, depth: number) => `${depth}|${n.kind}|${n.label}`;
  let nodes: OutlineNode[] = [];
  let cursor = -1;
  let view: [number, number] = [-1, -1];
  let rows = new Map<OutlineNode, HTMLElement>();
  let dragNode: OutlineNode | null = null;

  const matches = (n: OutlineNode, words: string[], loose = false): boolean => says(words, `${n.label} ${n.detail}`, loose) || n.children.some((c) => matches(c, words, loose));

  const paint = () => {
    const keepScroll = list.scrollTop;
    list.replaceChildren();
    rows = new Map();
    const q = filter.value.trim();
    const words = wordsOf(q);
    const got = opts.outline();
    nodes = got || [];
    const loose = !nodes.some((n) => matches(n, words));
    empty.hidden = nodes.length > 0;
    empty.textContent = got === null ? 'Open an email to see its sections' : 'No sections found';
    const active = new Set(pathAt(nodes, cursor));
    const walk = (list2: OutlineNode[], depth: number) => {
      for (const n of list2) {
        if (q && !matches(n, words, loose)) continue;
        const key = keyOf(n, depth);
        const open = q ? true : !closed.has(key);
        const row = document.createElement('div');
        row.className = `${cls}-ol-row`;
        row.setAttribute('role', 'treeitem');
        row.dataset.kind = n.kind;
        row.style.setProperty('--depth', String(depth));
        if (n.children.length) row.setAttribute('aria-expanded', String(open));
        if (active.has(n)) row.classList.add(active.size && Array.from(active).pop() === n ? 'is-here' : 'is-in');
        if (n.start < view[1] && n.end > view[0]) row.classList.add('is-seen');
        row.tabIndex = -1;
        row.title = `${n.label}\n${n.detail}${n.whole ? '\nDrag to move it' : '\nIts tags or #end aren’t all inside it: it can’t be moved'}`;
        const twist = document.createElement('button');
        twist.type = 'button';
        twist.className = `${cls}-ol-twist`;
        twist.tabIndex = -1;
        twist.innerHTML = n.children.length ? uiIcon('chevron') : '';
        twist.setAttribute('aria-label', open ? 'Collapse' : 'Expand');
        twist.addEventListener('click', (e) => {
          e.stopPropagation();
          closed.has(key) ? closed.delete(key) : closed.add(key);
          paint();
        });
        const icon = document.createElement('span');
        icon.className = `${cls}-ol-icon`;
        icon.innerHTML = uiIcon(ICON[n.kind]);
        const label = document.createElement('span');
        label.className = `${cls}-ol-label`;
        label.textContent = n.label;
        const detail = document.createElement('span');
        detail.className = `${cls}-ol-detail`;
        detail.textContent = n.kind === 'section' || n.kind === 'mso' || n.kind === 'style' ? n.detail : '';
        if (n.kind === 'region') row.title = `${n.label}\nYour section: from its #region comment to its #endregion${n.whole ? '\nDrag to move it' : '\nIt has no #endregion comment yet'}`;
        const fold = document.createElement('button');
        fold.type = 'button';
        fold.className = `${cls}-ol-fold`;
        fold.tabIndex = -1;
        fold.innerHTML = uiIcon('shrink');
        fold.title = 'Fold or unfold it in the code';
        fold.setAttribute('aria-label', fold.title);
        fold.addEventListener('click', (e) => {
          e.stopPropagation();
          opts.fold(n);
        });
        row.append(twist, icon, label, detail, fold);
        row.addEventListener('click', () => opts.reveal(n));
        const beside = (by: -1 | 1) => {
          const near = list2[list2.indexOf(n) + by];
          return n.whole && near?.whole ? near : null;
        };
        setContext(row, () =>
          tidy([
            titled(n.label, 'layers', n.detail ? String(n.detail).slice(0, 40) : undefined),
            { label: 'Go to it', icon: 'target', run: () => opts.reveal(n) },
            { label: 'Fold or unfold in the code', icon: 'shrink', run: () => opts.fold(n) },
            SEP,
            beside(-1) && { label: 'Move up', icon: 'arrowUp', run: () => opts.move(n, beside(-1)!, 'before') },
            beside(1) && { label: 'Move down', icon: 'move', run: () => opts.move(n, beside(1)!, 'after') },
            SEP,
            { label: 'Mark the selected lines as a section', icon: 'outline', run: () => opts.addSection() },
          ]),
        );
        row.draggable = n.whole;
        row.addEventListener('dragstart', (e) => {
          dragNode = n;
          e.dataTransfer?.setData('text/plain', n.label);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
          row.classList.add('is-dragging');
        });
        row.addEventListener('dragend', () => {
          dragNode = null;
          row.classList.remove('is-dragging');
          list.querySelectorAll('.is-drop-before, .is-drop-after, .is-drop-no').forEach((r) => r.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-no'));
        });
        row.addEventListener('dragover', (e) => {
          if (!dragNode) return;
          const inside = (n.start >= dragNode.start && n.end <= dragNode.end) || (dragNode.start >= n.start && dragNode.end <= n.end);
          list.querySelectorAll('.is-drop-before, .is-drop-after, .is-drop-no').forEach((r) => r !== row && r.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-no'));
          if (!n.whole || inside) {
            row.classList.add('is-drop-no');
            return;
          }
          e.preventDefault();
          const r = row.getBoundingClientRect();
          const after = e.clientY > r.top + r.height / 2;
          row.classList.toggle('is-drop-after', after);
          row.classList.toggle('is-drop-before', !after);
        });
        row.addEventListener('dragleave', () => row.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-no'));
        row.addEventListener('drop', (e) => {
          if (!dragNode) return;
          e.preventDefault();
          const after = row.classList.contains('is-drop-after');
          const moving = dragNode;
          row.classList.remove('is-drop-before', 'is-drop-after');
          dragNode = null;
          opts.move(moving, n, after ? 'after' : 'before');
        });
        rows.set(n, row);
        list.append(row);
        if (open) walk(n.children, depth + 1);
      }
    };
    walk(nodes, 0);
    list.scrollTop = keepScroll;
  };

  const markCursor = () => {
    const path = pathAt(nodes, cursor);
    const here = path[path.length - 1];
    rows.forEach((row, n) => {
      row.classList.toggle('is-here', n === here);
      row.classList.toggle('is-in', n !== here && path.includes(n));
    });
    // The marked row in view, unless you're working in the list.
    const row = here && rows.get(here);
    if (row && !el.matches(':hover')) {
      const r = row.getBoundingClientRect();
      const l = list.getBoundingClientRect();
      if (r.top < l.top || r.bottom > l.bottom) row.scrollIntoView({ block: 'nearest' });
    }
  };

  filter.addEventListener('input', () => paint());
  filter.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && filter.value) {
      e.stopPropagation();
      filter.value = '';
      paint();
    } else if (e.key === 'Enter') {
      const first = keep(flatten(nodes), filter.value, (n) => `${n.label} ${n.detail}`)[0];
      if (first) opts.reveal(first);
    }
  });

  return {
    el,
    refresh: paint,
    setCursor(offset) {
      cursor = offset;
      markCursor();
    },
    setView(start, end) {
      view = [start, end];
      let first: HTMLElement | null = null;
      rows.forEach((row, n) => {
        const seen = n.start < end && n.end > start;
        row.classList.toggle('is-seen', seen);
        if (seen && !first && n.headStart >= start) first = row;
      });
      // The rows on screen follow the code's scroll, unless you're working in the list.
      const row = first as HTMLElement | null;
      if (row && !el.matches(':hover') && el.offsetParent) {
        const r = row.getBoundingClientRect();
        const l = list.getBoundingClientRect();
        if (r.top < l.top || r.bottom > l.bottom) list.scrollTop += r.top - l.top - 4;
      }
    },
    focusFilter: () => filter.focus(),
  };
}
