/**
 * Studio's status bar, split along the panes above it (as the editor's is):
 * what belongs to the code sits under the code, what belongs to the
 * preview under the preview, centred on it.
 *
 * Right-click the bar: a menu shows or hides each item and moves it (drag
 * a row, or Alt+↑/↓) to another place or section. Items drag in the bar too.
 * The layout is remembered on this computer.
 */
import { uiIcon } from '../icons';

export type StatusZone = 'codeL' | 'codeR' | 'viewL' | 'viewC' | 'viewR';

export interface StatusItem {
  id: string;
  /** Its name in the menu. */
  label: string;
  el: HTMLElement;
  /** Where it goes until it is moved. */
  zone: StatusZone;
}

export interface StatusBar {
  el: HTMLElement;
  /** The open menu, if any, is closed. */
  closeMenu: () => void;
}

const ZONES: Array<{ id: StatusZone; label: string; cls: string }> = [
  { id: 'codeL', label: 'Under the code · left', cls: 'st-l' },
  { id: 'codeR', label: 'Under the code · right', cls: 'st-lr' },
  { id: 'viewL', label: 'Under the preview · left', cls: 'st-pl' },
  { id: 'viewC', label: 'Under the preview · centre', cls: 'st-c' },
  { id: 'viewR', label: 'Under the preview · right', cls: 'st-r' },
];
const KEY = 'mahmail.studio.status';
const GRIP = '<svg viewBox="0 0 16 16" aria-hidden="true"><g fill="currentColor"><circle cx="6" cy="4" r="1.1"/><circle cx="10" cy="4" r="1.1"/><circle cx="6" cy="8" r="1.1"/><circle cx="10" cy="8" r="1.1"/><circle cx="6" cy="12" r="1.1"/><circle cx="10" cy="12" r="1.1"/></g></svg>';

interface Saved {
  zones: Partial<Record<StatusZone, string[]>>;
  hidden: string[];
}
type Layout = Record<StatusZone, string[]>;

function load(): Saved {
  try {
    const s = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}') || {};
    const zones: Saved['zones'] = {};
    ZONES.forEach(({ id }) => Array.isArray(s.zones?.[id]) && (zones[id] = s.zones[id].filter((x: unknown) => typeof x === 'string')));
    return { zones, hidden: Array.isArray(s.hidden) ? s.hidden.filter((x: unknown) => typeof x === 'string') : [] };
  } catch {
    return { zones: {}, hidden: [] };
  }
}

/** What the bar can show, in order (domBuilder.ts makes them). */
export const STATUS_ITEMS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'code', label: 'Code toggle' },
  { id: 'files', label: 'Files toggle' },
  { id: 'folder', label: 'Folder' },
  { id: 'branch', label: 'Branch' },
  { id: 'messages', label: 'Messages' },
  { id: 'size', label: 'Size: input → output' },
  { id: 'compat', label: 'Compatibility' },
  { id: 'case', label: 'Test data case' },
  { id: 'client', label: 'Client and width' },
  { id: 'changes', label: 'What the client changed' },
  { id: 'problems', label: 'Problems' },
  { id: 'width', label: 'Width scrubber' },
  { id: 'sync', label: 'Scroll sync' },
  { id: 'inspect', label: 'Inspect and DevTools' },
  { id: 'zoom', label: 'Zoom' },
];

export const hiddenStatusItems = () => load().hidden;

/** Shows or hides one item, for the next time Studio opens. */
export function setStatusItem(id: string, on: boolean) {
  const saved = load();
  saved.hidden = saved.hidden.filter((x) => x !== id);
  if (!on) saved.hidden.push(id);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(saved));
  } catch {
    // private mode
  }
}

export function createStatusBar(cls: string, items: StatusItem[]): StatusBar {
  const mk = (tag: string, className: string) => {
    const n = document.createElement(tag);
    n.className = className;
    return n;
  };
  const el = mk('footer', `${cls}-status`);
  el.setAttribute('aria-label', 'Status bar (right-click to arrange)');
  const codeSec = mk('div', `${cls}-st-code`);
  const viewSec = mk('div', `${cls}-st-view`);
  const zoneEl = {} as Record<StatusZone, HTMLElement>;
  ZONES.forEach(({ id, cls: c }) => {
    zoneEl[id] = mk('div', `${cls}-${c} ${cls}-st-zone`);
    zoneEl[id].dataset.zone = id;
    (id.startsWith('code') ? codeSec : viewSec).append(zoneEl[id]);
  });
  const caret = mk('i', `${cls}-st-caret`);
  caret.hidden = true;
  el.append(codeSec, viewSec, caret);

  const byId = new Map(items.map((it) => [it.id, it]));
  const wrap = new Map<string, HTMLElement>();
  items.forEach((it) => {
    const w = mk('div', `${cls}-st-item`);
    w.dataset.st = it.id;
    w.draggable = true;
    w.append(it.el);
    wrap.set(it.id, w);
  });

  let saved = load();
  const hidden = () => new Set(saved.hidden);
  const layout = (): Layout => {
    const out: Layout = { codeL: [], codeR: [], viewL: [], viewC: [], viewR: [] };
    const placed = new Set<string>();
    ZONES.forEach(({ id: z }) =>
      (saved.zones[z] || []).forEach((id) => {
        if (byId.has(id) && !placed.has(id)) out[z].push(id), placed.add(id);
      }),
    );
    // Items it hasn't seen yet (new ones) go where they belong.
    items.forEach((it) => !placed.has(it.id) && out[it.zone].push(it.id));
    return out;
  };
  const store = () => {
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(saved));
    } catch {
      // private mode
    }
  };
  const paint = () => {
    const l = layout();
    const off = hidden();
    ZONES.forEach(({ id: z }) => zoneEl[z].replaceChildren(...l[z].map((id) => wrap.get(id)!)));
    wrap.forEach((w, id) => (w.hidden = off.has(id)));
    paintMenu();
  };
  /** Moves `id` to `zone`, at `index` among that zone's other items. */
  const move = (id: string, zone: StatusZone, index: number) => {
    const l = layout();
    ZONES.forEach(({ id: z }) => (l[z] = l[z].filter((x) => x !== id)));
    l[zone].splice(Math.max(0, Math.min(index, l[zone].length)), 0, id);
    saved = { ...saved, zones: l };
    store();
    paint();
  };
  const toggle = (id: string) => {
    const off = hidden();
    off.has(id) ? off.delete(id) : off.add(id);
    saved = { ...saved, hidden: Array.from(off) };
    store();
    paint();
  };
  const reset = () => {
    saved = { zones: {}, hidden: [] };
    store();
    paint();
  };
  /** Alt+↑/↓ in the menu: one place on, into the next section at its end. */
  const step = (id: string, dir: -1 | 1) => {
    const l = layout();
    const zi = ZONES.findIndex(({ id: z }) => l[z].includes(id));
    const z = ZONES[zi].id;
    const at = l[z].indexOf(id);
    const to = at + dir;
    if (to >= 0 && to < l[z].length) return move(id, z, to);
    const next = ZONES[zi + dir];
    if (next) move(id, next.id, dir > 0 ? 0 : l[next.id].length);
  };

  /* ---------- dragging (in the bar: across; in the menu: down) ---------- */

  let dragId = '';
  const shown = (n: Element) => n.getClientRects().length > 0;
  /** Where a drop at `pos` lands in `zone`: the index among its other items, and the item it goes before. */
  const dropAt = (zone: StatusZone, pos: number, axis: 'x' | 'y', nodeOf: (id: string) => Element | undefined) => {
    const others = layout()[zone].filter((x) => x !== dragId);
    for (let i = 0; i < others.length; i++) {
      const n = nodeOf(others[i]);
      if (!n || !shown(n)) continue;
      const r = n.getBoundingClientRect();
      if (pos < (axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2)) return { index: i, before: n };
    }
    return { index: others.length, before: null as Element | null };
  };
  const startDrag = (e: DragEvent, id: string) => {
    dragId = id;
    e.dataTransfer?.setData('text/plain', id);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    el.classList.add('is-arranging');
    menu?.classList.add('is-arranging');
    wrap.get(id)?.classList.add('is-dragging');
  };
  const endDrag = () => {
    wrap.get(dragId)?.classList.remove('is-dragging');
    dragId = '';
    caret.hidden = true;
    el.classList.remove('is-arranging');
    menu?.classList.remove('is-arranging');
    menu?.querySelectorAll('.is-drop').forEach((n) => n.classList.remove('is-drop', 'is-drop-end'));
  };
  wrap.forEach((w, id) => {
    w.addEventListener('dragstart', (e) => startDrag(e, id));
    w.addEventListener('dragend', endDrag);
  });
  ZONES.forEach(({ id: z }) => {
    const zEl = zoneEl[z];
    zEl.addEventListener('dragover', (e) => {
      if (!dragId) return;
      e.preventDefault();
      const { before } = dropAt(z, e.clientX, 'x', (id) => wrap.get(id));
      const bar = el.getBoundingClientRect();
      const zr = zEl.getBoundingClientRect();
      const r = before?.getBoundingClientRect();
      const lastShown = Array.from(zEl.children).reverse().find((n) => shown(n) && (n as HTMLElement).dataset.st !== dragId);
      const x = r ? r.left - 4 : lastShown ? lastShown.getBoundingClientRect().right + 3 : zr.left + zr.width / 2;
      caret.style.left = `${Math.round(x - bar.left)}px`;
      caret.hidden = false;
    });
    zEl.addEventListener('drop', (e) => {
      if (!dragId) return;
      e.preventDefault();
      const id = dragId;
      const { index } = dropAt(z, e.clientX, 'x', (x) => wrap.get(x));
      endDrag();
      move(id, z, index);
    });
  });

  /* ---------- the menu (right-click) ---------- */

  let menu: HTMLElement | null = null;
  let menuCleanup = () => {};
  const closeMenu = () => {
    menu?.remove();
    menu = null;
    menuCleanup();
    menuCleanup = () => {};
  };
  function paintMenu() {
    if (!menu) return;
    const list = menu.querySelector(`.${cls}-stm-list`) as HTMLElement;
    const focusedId = (document.activeElement as HTMLElement | null)?.dataset?.st;
    const l = layout();
    const off = hidden();
    list.replaceChildren();
    ZONES.forEach(({ id: z, label }) => {
      const sec = mk('div', `${cls}-stm-sec`);
      sec.dataset.zone = z;
      sec.append(Object.assign(mk('div', `${cls}-stm-head`), { textContent: label }));
      if (!l[z].length) sec.append(Object.assign(mk('div', `${cls}-stm-empty`), { textContent: 'Drop here' }));
      l[z].forEach((id) => {
        const row = mk('button', `${cls}-stm-row`) as HTMLButtonElement;
        row.type = 'button';
        row.dataset.st = id;
        row.draggable = true;
        row.setAttribute('role', 'menuitemcheckbox');
        row.setAttribute('aria-checked', String(!off.has(id)));
        row.title = 'Click: show or hide · drag (or Alt+↑/↓): move';
        row.innerHTML = `<span class="${cls}-stm-grip">${GRIP}</span><span class="${cls}-stm-label"></span><span class="${cls}-stm-check">${uiIcon('check')}</span>`;
        (row.querySelector(`.${cls}-stm-label`) as HTMLElement).textContent = byId.get(id)!.label;
        row.addEventListener('click', () => toggle(id));
        row.addEventListener('keydown', (e) => {
          if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
          e.preventDefault();
          step(id, e.key === 'ArrowUp' ? -1 : 1);
        });
        row.addEventListener('dragstart', (e) => startDrag(e, id));
        row.addEventListener('dragend', endDrag);
        sec.append(row);
      });
      sec.addEventListener('dragover', (e) => {
        if (!dragId) return;
        e.preventDefault();
        menu?.querySelectorAll('.is-drop').forEach((n) => n.classList.remove('is-drop', 'is-drop-end'));
        const { before } = dropAt(z, e.clientY, 'y', (x) => sec.querySelector(`[data-st="${x}"]`) || undefined);
        if (before) before.classList.add('is-drop');
        else sec.classList.add('is-drop', 'is-drop-end');
      });
      sec.addEventListener('drop', (e) => {
        if (!dragId) return;
        e.preventDefault();
        const id = dragId;
        const { index } = dropAt(z, e.clientY, 'y', (x) => sec.querySelector(`[data-st="${x}"]`) || undefined);
        endDrag();
        move(id, z, index);
      });
      list.append(sec);
    });
    if (focusedId) (list.querySelector(`[data-st="${focusedId}"]`) as HTMLElement | null)?.focus();
  }
  const openMenu = (x: number, y: number) => {
    closeMenu();
    menu = mk('div', `${cls}-stmenu`);
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Status bar items');
    const list = mk('div', `${cls}-stm-list`);
    const foot = mk('div', `${cls}-stm-foot`);
    const resetBtn = mk('button', `${cls}-stm-reset`) as HTMLButtonElement;
    resetBtn.type = 'button';
    resetBtn.textContent = 'Reset';
    resetBtn.title = 'Every item back in its place, all shown';
    resetBtn.addEventListener('click', () => reset());
    foot.append(Object.assign(mk('span', `${cls}-stm-hint`), { textContent: 'Drag to move · click to hide' }), resetBtn);
    menu.append(list, foot);
    // In the Studio root (its theme), else the page.
    (el.closest(`.${cls}`) || document.body).append(menu);
    paintMenu();
    const w = menu.offsetWidth;
    menu.style.left = `${Math.max(8, Math.min(x - 12, innerWidth - w - 8))}px`;
    // Opens upward, over the bar.
    menu.style.bottom = `${Math.max(8, innerHeight - y + 6)}px`;
    // Focus for the keyboard, without a ring when opened by mouse.
    (menu.querySelector(`.${cls}-stm-row`) as HTMLElement | null)?.focus({ focusVisible: false } as FocusOptions);
    const onDown = (e: Event) => menu && !menu.contains(e.target as Node) && closeMenu();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      closeMenu();
    };
    setTimeout(() => {
      document.addEventListener('pointerdown', onDown, true);
      document.addEventListener('keydown', onKey, true);
    });
    menuCleanup = () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  };
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openMenu(e.clientX, e.clientY);
  });

  paint();
  return { el, closeMenu };
}
