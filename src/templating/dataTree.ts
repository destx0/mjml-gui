/**
 * Editable tree for sample data (the Data tab): the data's real shape, like
 * browser devtools. Values edit inline (text, number, on/off switch), keys
 * rename on double-click, small type badges change the type, and a row menu
 * (⋮ or right-click) adds keys / items, duplicates, moves and deletes.
 *
 * Keys the email doesn't use are dimmed. Pure DOM, no editor dependency.
 */

export type JsonType = 'string' | 'number' | 'boolean' | 'null' | 'object' | 'array';
export type Path = (string | number)[];
type Obj = Record<string, any>;

const T = 'mjdt';

export const typeOf = (v: unknown): JsonType =>
  v === null || v === undefined ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' ? 'object' : typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'boolean' : 'string';

const IMAGE_RE = /^(https?:\/\/\S+\.(png|jpe?g|gif|webp|svg|avif)(\?\S*)?|data:image\/[\w+.-]+;base64,\S+|https?:\/\/(placehold\.co|picsum\.photos|images\.unsplash\.com)\/\S+)$/i;
const URL_RE = /^(https?:\/\/|mailto:|tel:)\S+$/i;
export const isImageUrl = (v: unknown) => typeof v === 'string' && IMAGE_RE.test(v.trim());

/** Convert a value to another type, keeping what can be kept. */
export function convert(v: any, to: JsonType): any {
  const from = typeOf(v);
  if (from === to) return v;
  switch (to) {
    case 'string':
      return from === 'null' ? '' : from === 'object' || from === 'array' ? JSON.stringify(v) : String(v);
    case 'number': {
      const n = typeof v === 'boolean' ? Number(v) : parseFloat(String(v ?? ''));
      return Number.isFinite(n) ? n : 0;
    }
    case 'boolean':
      return typeof v === 'string' ? !['', '0', 'false', 'no', 'off'].includes(v.trim().toLowerCase()) : !!v && (from !== 'array' || v.length > 0);
    case 'null':
      return null;
    case 'object':
      return from === 'array' && v.length && typeOf(v[0]) === 'object' ? { ...v[0] } : {};
    case 'array':
      return from === 'null' ? [] : [v];
  }
}

/** `['items', 0, 'name']` → `items[].name` (the form template variables use). */
export function normPath(path: Path): string {
  let out = '';
  path.forEach((seg) => {
    if (typeof seg === 'number') out += out.endsWith('[]') ? '' : '[]';
    else out += out ? `.${seg}` : seg;
  });
  return out;
}

/** Every prefix of the email's variable paths: `items`, `items[]`, `items[].name`. */
export function usedPathSet(vars: string[]): Set<string> {
  const used = new Set<string>();
  vars.forEach((v) => {
    let acc = '';
    v.split('.').forEach((part) => {
      const arr = part.endsWith('[]');
      const key = arr ? part.slice(0, -2) : part;
      acc = acc ? `${acc}.${key}` : key;
      used.add(acc);
      if (arr) used.add((acc = `${acc}[]`));
    });
  });
  return used;
}

/** Variables the email reads that the data doesn't have (list items: the first one is checked). */
export function missingPaths(vars: string[], data: Obj): string[] {
  return vars.filter((path) => {
    let node: any = data;
    for (const part of path.split('.')) {
      const arr = part.endsWith('[]');
      const key = arr ? part.slice(0, -2) : part;
      // `$orders.size()`, `$name.toUpperCase()`: a method of a list or value, not data.
      if (node != null && (typeof node !== 'object' || Array.isArray(node))) return false;
      if (node == null || !Object.prototype.hasOwnProperty.call(node, key)) return true;
      node = node[key];
      if (arr) {
        if (!Array.isArray(node)) return true;
        if (!node.length) return false; // an empty list is a real case ("no orders")
        node = node[0];
      }
    }
    return false;
  });
}

const clone = <V>(v: V): V => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

const getAt = (root: any, path: Path) => path.reduce((n, k) => (n == null ? undefined : n[k as any]), root);

/** A key not taken yet: `key`, `key2`… */
function freeKey(obj: Obj, base = 'key') {
  if (!Object.prototype.hasOwnProperty.call(obj, base)) return base;
  for (let i = 2; ; i++) if (!Object.prototype.hasOwnProperty.call(obj, `${base}${i}`)) return `${base}${i}`;
}

/** Rename a key in place, keeping the order of keys. */
function renameKey(obj: Obj, from: string, to: string): Obj {
  const out: Obj = {};
  Object.keys(obj).forEach((k) => (out[k === from ? to : k] = obj[k]));
  return out;
}

/** Short label for a folded object (its first text value): `Trail shoes`. */
function summary(v: any): string {
  if (Array.isArray(v)) return v.length ? `${v.length} item${v.length === 1 ? '' : 's'}` : 'empty';
  const first = Object.values(v || {}).find((x) => typeof x === 'string' && x.trim() && !URL_RE.test(x));
  return typeof first === 'string' ? first : '';
}

const CSS = `
.${T} { flex: 1; min-height: 0; overflow: auto; padding: 6px 0 10px; font: 12px/18px var(--mj-font); color: var(--mj-fg); outline: none; }
.${T}-row { position: relative; display: flex; align-items: center; gap: 4px; min-height: 26px; padding: 0 4px 0 calc(6px + var(--d, 0) * 14px); }
.${T}-row:hover, .${T}-row.is-menu { background: var(--mj-hover); }
.${T}-row.is-unused .${T}-key { opacity: .5; }
.${T}-tw { flex: none; display: inline-grid; place-items: center; width: 16px; height: 16px; padding: 0; border: 0; border-radius: 3px; background: none; color: var(--mj-fg-3); cursor: pointer; }
.${T}-tw:hover { color: var(--mj-fg); }
.${T}-tw svg { width: 10px; height: 10px; transition: transform .12s; }
.${T}-row[aria-expanded="true"] > .${T}-tw svg { transform: rotate(90deg); }
.${T}-sp { flex: none; width: 16px; }
/* Indent + key = a constant width: values line up at every depth. */
.${T}-key { flex: none; width: max(56px, calc(38% - var(--d, 0) * 14px)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 4px 0 0; color: var(--mj-fg-2); cursor: default; user-select: none; }
.${T}-row.is-group > .${T}-key { width: auto; max-width: 70%; }
.${T}-key.is-index { color: var(--mj-fg-3); font-family: var(--mj-mono, ui-monospace, monospace); font-size: 11px; min-width: 14px; }
.${T}-key-in, .${T}-v { min-width: 0; height: 22px; padding: 0 6px; border: 0; border-radius: 4px; outline: none; background: transparent; color: inherit; font: inherit; }
.${T}-key-in { flex: none; width: max(56px, calc(38% - var(--d, 0) * 14px)); background: var(--mj-input, var(--mj-bg-2)); box-shadow: inset 0 0 0 1px var(--mj-accent); }
.${T}-v { flex: 1; width: 0; text-overflow: ellipsis; }
.${T}-v:hover { background: var(--mj-input, var(--mj-bg-2)); }
.${T}-v:focus { background: var(--mj-input, var(--mj-bg-2)); box-shadow: inset 0 0 0 1px var(--mj-accent); text-overflow: clip; }
.${T}-v.is-num { color: var(--mj-orange, #e69875); font-family: var(--mj-mono, ui-monospace, monospace); font-size: 12px; }
.${T}-v.is-empty::placeholder { color: var(--mj-fg-3); font-style: italic; }
/* A sample: nobody gave it a value. */
.${T}-v::placeholder { color: var(--mj-fg-3); opacity: 1; }
.${T}-row.is-sample :is(.${T}-sw, .${T}-thumb) { opacity: .55; }
.${T}-sum { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 6px; color: var(--mj-fg-3); cursor: pointer; }
.${T}-null { flex: 1; padding: 0 6px; color: var(--mj-fg-3); font-style: italic; }
.${T}-sw { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 22px; margin-right: auto; padding: 0 6px; border: 0; border-radius: 4px; background: none; color: var(--mj-fg-2); font: inherit; cursor: pointer; }
.${T}-sw:hover { background: var(--mj-input, var(--mj-bg-2)); }
.${T}-sw i { position: relative; width: 24px; height: 14px; border-radius: 7px; background: var(--mj-bg-3, var(--mj-line-2)); transition: background .12s; }
.${T}-sw i::after { content: ''; position: absolute; top: 2px; left: 2px; width: 10px; height: 10px; border-radius: 50%; background: var(--mj-fg-2); transition: transform .12s, background .12s; }
.${T}-sw[aria-checked="true"] i { background: var(--mj-accent); }
.${T}-sw[aria-checked="true"] i::after { transform: translateX(10px); background: var(--mj-accent-fg, #fff); }
.${T}-thumb { flex: none; width: 18px; height: 18px; border-radius: 3px; object-fit: cover; background: var(--mj-bg-2); box-shadow: 0 0 0 1px var(--mj-line); }
.${T}-badge { flex: none; min-width: 26px; height: 18px; padding: 0 4px; border: 0; border-radius: 4px; background: none; color: var(--mj-fg-3);
  font: 11px/18px var(--mj-mono, ui-monospace, monospace); text-align: center; cursor: pointer; }
.${T}-badge:hover { background: var(--mj-bg-2); color: var(--mj-fg); }
.${T}-more { flex: none; display: inline-grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 4px; background: none; color: var(--mj-fg-3); cursor: pointer; opacity: 0; }
.${T}-row:hover .${T}-more, .${T}-more:focus-visible, .${T}-row.is-menu .${T}-more { opacity: 1; }
.${T}-more:hover { background: var(--mj-bg-2); color: var(--mj-fg); }
.${T}-more svg { width: 14px; height: 14px; }
.${T}-add { display: flex; align-items: center; gap: 4px; height: 24px; margin-left: calc(26px + var(--d, 0) * 14px); padding: 0 6px; border: 0; border-radius: 4px; background: none;
  color: var(--mj-fg-3); font: inherit; font-size: 12px; cursor: pointer; }
.${T}-add:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${T}-empty { padding: 12px 14px; color: var(--mj-fg-3); }
.${T}-row button:focus-visible, .${T}-add:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${T}-flash { animation: ${T}-flash .7s ease-out; }
@keyframes ${T}-flash { from { background: var(--mj-accent-soft); } }

.${T}-menu { position: fixed; z-index: 10000; min-width: 168px; padding: 4px; border-radius: 8px; background: var(--mj-bg); color: var(--mj-fg);
  box-shadow: 0 0 0 1px var(--mj-line-2, rgba(255,255,255,.1)), 0 10px 28px rgba(0,0,0,.32); font: 12px/16px var(--mj-font); }
.${T}-menu button { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; height: 26px; padding: 0 8px; border: 0; border-radius: 5px;
  background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.${T}-menu button:hover, .${T}-menu button:focus { background: var(--mj-hover); outline: none; }
.${T}-menu button.is-danger { color: var(--mj-danger); }
.${T}-menu button[aria-checked="true"]::after { content: '✓'; color: var(--mj-accent); }
.${T}-menu kbd { color: var(--mj-fg-3); font: 11px var(--mj-mono, monospace); }
.${T}-menu hr { height: 1px; margin: 4px 2px; border: 0; background: var(--mj-line); }
.${T}-menu-label { padding: 4px 8px 2px; color: var(--mj-fg-3); font-size: 11px; }
`;

const ICON = {
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>',
};

function ensureStyles() {
  if (typeof document === 'undefined' || document.getElementById(`${T}-css`)) return;
  const style = document.createElement('style');
  style.id = `${T}-css`;
  style.textContent = CSS;
  document.head.appendChild(style);
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  cls && (node.className = cls);
  text != null && (node.textContent = text);
  return node;
}

type MenuItem = { label: string; run: () => void; danger?: boolean; checked?: boolean; kbd?: string } | 'sep' | { heading: string };

let openMenu: (() => void) | null = null;

function popMenu(anchor: { x: number; y: number } | HTMLElement, items: MenuItem[], onClose?: () => void) {
  openMenu?.();
  const menu = h('div', `${T}-menu`);
  menu.setAttribute('role', 'menu');
  items.forEach((item) => {
    if (item === 'sep') return menu.appendChild(h('hr'));
    if ('heading' in item) return menu.appendChild(h('div', `${T}-menu-label`, item.heading));
    const b = h('button', item.danger ? 'is-danger' : '');
    b.type = 'button';
    b.setAttribute('role', item.checked != null ? 'menuitemradio' : 'menuitem');
    item.checked != null && b.setAttribute('aria-checked', String(item.checked));
    b.append(h('span', '', item.label));
    item.kbd && b.append(h('kbd', '', item.kbd));
    b.addEventListener('click', () => {
      close();
      item.run();
    });
    menu.appendChild(b);
  });
  document.body.appendChild(menu);
  const r = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
  const w = menu.offsetWidth;
  const ht = menu.offsetHeight;
  const left = anchor instanceof HTMLElement ? r.right - w : r.left;
  menu.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`;
  menu.style.top = `${r.bottom + ht + 8 > innerHeight ? Math.max(8, r.top - ht - 4) : r.bottom + 4}px`;
  const buttons = () => Array.from(menu.querySelectorAll('button'));
  buttons()[0]?.focus();
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const all = buttons();
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
    }
  };
  const onDown = (e: MouseEvent) => !menu.contains(e.target as Node) && close();
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('mousedown', onDown, true);
  function close() {
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('mousedown', onDown, true);
    menu.remove();
    openMenu = null;
    onClose?.();
  }
  openMenu = close;
}

const BADGE: Record<JsonType, string> = { string: 'abc', number: '123', boolean: 'on', null: 'null', object: '{}', array: '[]' };
const TYPE_LABEL: Record<JsonType, string> = { string: 'Text', number: 'Number', boolean: 'On / off', null: 'Empty (null)', object: 'Group { }', array: 'List [ ]' };

export interface DataTreeOptions {
  /** Called on every edit with the whole data (the tree keeps its own copy). */
  onChange(data: Obj): void;
  /** Paths the email reads (see usedPathSet); null: don't dim anything. */
  used?: () => Set<string> | null;
  /** Groups at the top start open (default). Data with many of them (from XML) starts folded. */
  startOpen?: () => boolean;
  /** Every value is text (XML): no types to choose. */
  textOnly?: () => boolean;
  /** Nobody gave this one a value: it is shown as a placeholder. */
  sample?: (path: Path) => boolean;
}

export function createDataTree(opts: DataTreeOptions) {
  ensureStyles();
  const root = h('div', T);
  root.setAttribute('role', 'tree');
  root.setAttribute('aria-label', 'Sample data');
  let data: Obj = {};
  /** Expanded rows by path key; top-level groups start open. */
  const open = new Set<string>();
  const seen = new Set<string>();
  let pendingFocus: { path: Path; part: 'key' | 'value' } | null = null;

  const pk = (path: Path) => JSON.stringify(path);
  const isSample = (path: Path) => !!opts.sample?.(path);
  /** A sample written over is a value like any other. */
  const paintSamples = () =>
    root.querySelectorAll<HTMLElement>(`.${T}-row.is-sample`).forEach((r) => {
      if (!isSample(JSON.parse(r.dataset.path!))) r.classList.remove('is-sample');
    });
  const emit = () => {
    opts.onChange(clone(data));
    paintSamples();
  };

  /** Replace the value at `path` (path [] = the whole data). */
  const setAt = (path: Path, value: any) => {
    if (!path.length) data = value;
    else getAt(data, path.slice(0, -1))[path[path.length - 1]] = value;
  };
  const removeAt = (path: Path) => {
    const parent = getAt(data, path.slice(0, -1));
    const k = path[path.length - 1];
    Array.isArray(parent) ? parent.splice(k as number, 1) : delete parent[k];
  };
  const commit = (focus?: typeof pendingFocus) => {
    pendingFocus = focus || null;
    render();
    emit();
  };

  /* ---------------- structural edits ---------------- */
  function addKey(path: Path) {
    const obj = getAt(data, path);
    const key = freeKey(obj);
    obj[key] = '';
    open.add(pk(path));
    commit({ path: [...path, key], part: 'key' });
  }
  function addItem(path: Path) {
    const arr = getAt(data, path) as any[];
    // A new item has the shape of the last one (its values to edit).
    arr.push(arr.length ? clone(arr[arr.length - 1]) : '');
    open.add(pk(path));
    const itemPath = [...path, arr.length - 1];
    typeOf(arr[arr.length - 1]) === 'object' && open.add(pk(itemPath));
    commit({ path: itemPath, part: 'value' });
  }
  function duplicate(path: Path) {
    const parentPath = path.slice(0, -1);
    const parent = getAt(data, parentPath);
    const k = path[path.length - 1];
    if (Array.isArray(parent)) {
      parent.splice((k as number) + 1, 0, clone(parent[k as number]));
      return commit({ path: [...parentPath, (k as number) + 1], part: 'value' });
    }
    const key = freeKey(parent, `${k}`.replace(/\d+$/, '') || 'key');
    const next: Obj = {};
    Object.keys(parent).forEach((x) => {
      next[x] = parent[x];
      if (x === k) next[key] = clone(parent[x]);
    });
    setAt(parentPath, next);
    commit({ path: [...parentPath, key], part: 'key' });
  }
  function move(path: Path, by: -1 | 1) {
    const arr = getAt(data, path.slice(0, -1)) as any[];
    const i = path[path.length - 1] as number;
    const j = i + by;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    const moved = pk([...path.slice(0, -1), i]);
    const other = pk([...path.slice(0, -1), j]);
    const wasOpen = open.has(moved);
    open.has(other) ? open.add(moved) : open.delete(moved);
    wasOpen ? open.add(other) : open.delete(other);
    commit({ path: [...path.slice(0, -1), j], part: 'value' });
  }
  function remove(path: Path) {
    removeAt(path);
    commit();
  }
  function changeType(path: Path, to: JsonType) {
    const v = convert(getAt(data, path), to);
    setAt(path, v);
    (to === 'object' || to === 'array') && open.add(pk(path));
    commit({ path, part: 'value' });
  }

  function rowMenu(path: Path, at: { x: number; y: number } | HTMLElement, row: HTMLElement) {
    const v = getAt(data, path);
    const t = typeOf(v);
    const k = path[path.length - 1];
    const inList = typeof k === 'number';
    const items: MenuItem[] = [];
    const sample = isSample(path);
    t === 'object' && items.push({ label: 'Add key', run: () => addKey(path) });
    t === 'array' && items.push({ label: 'Add item', run: () => addItem(path) });
    !inList && !sample && items.push({ label: 'Rename', kbd: 'F2', run: () => ((pendingFocus = { path, part: 'key' }), render()) });
    items.push({ label: 'Duplicate', run: () => duplicate(path) });
    if (inList) {
      const len = getAt(data, path.slice(0, -1)).length;
      k > 0 && items.push({ label: 'Move up', run: () => move(path, -1) });
      k < len - 1 && items.push({ label: 'Move down', run: () => move(path, 1) });
    }
    if (!opts.textOnly?.()) items.push('sep', { heading: 'Type' });
    if (!opts.textOnly?.()) (Object.keys(TYPE_LABEL) as JsonType[]).forEach((type) => items.push({ label: TYPE_LABEL[type], checked: type === t, run: () => changeType(path, type) }));
    if (!sample) items.push('sep', { label: 'Delete', danger: true, kbd: 'Del', run: () => remove(path) });
    row.classList.add('is-menu');
    popMenu(at, items, () => row.classList.remove('is-menu'));
  }

  function typeMenu(path: Path, anchor: HTMLElement) {
    const t = typeOf(getAt(data, path));
    popMenu(
      anchor,
      (Object.keys(TYPE_LABEL) as JsonType[]).map((type) => ({ label: TYPE_LABEL[type], checked: type === t, run: () => changeType(path, type) })),
    );
  }

  /* ---------------- rows ---------------- */
  function keyEditor(path: Path, keyEl: HTMLElement) {
    const parentPath = path.slice(0, -1);
    const from = String(path[path.length - 1]);
    const input = h('input', `${T}-key-in`);
    input.value = from;
    input.setAttribute('aria-label', 'Key');
    let done = false;
    const finish = (keep: boolean) => {
      if (done) return;
      done = true;
      const to = input.value.trim();
      const parent = getAt(data, parentPath);
      if (!keep || !to || to === from) return render();
      if (Object.prototype.hasOwnProperty.call(parent, to) || /^(__proto__|constructor|prototype)$/.test(to)) {
        input.title = `“${to}” is already a key here`;
        return render();
      }
      const wasOpen = open.has(pk(path));
      setAt(parentPath, renameKey(parent, from, to));
      wasOpen && open.add(pk([...parentPath, to]));
      commit({ path: [...parentPath, to], part: 'value' });
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') (e.preventDefault(), finish(true));
      if (e.key === 'Escape') (e.preventDefault(), finish(false));
    });
    input.addEventListener('blur', () => finish(true));
    keyEl.replaceWith(input);
    input.focus();
    input.select();
  }

  function valueCell(path: Path, v: any, row: HTMLElement, badge: HTMLButtonElement) {
    const t = typeOf(v);
    if (t === 'boolean') {
      const sw = h('button', `${T}-sw`);
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      const paint = (on: boolean) => {
        sw.setAttribute('aria-checked', String(on));
        sw.textContent = '';
        sw.append(h('i'), h('span', '', on ? 'true' : 'false'));
      };
      paint(v);
      sw.addEventListener('click', () => {
        const next = !getAt(data, path);
        setAt(path, next);
        paint(next);
        emit();
      });
      return [sw];
    }
    if (t === 'null') {
      const n = h('span', `${T}-null`, 'null');
      n.title = 'Empty value. Change its type to fill it.';
      return [n];
    }
    if (t === 'object' || t === 'array') {
      const s = h('span', `${T}-sum`, t === 'array' ? summary(v) : open.has(pk(path)) ? '' : summary(v));
      s.addEventListener('click', () => toggle(path));
      return [s];
    }
    // text / number
    const input = h('input', `${T}-v${t === 'number' ? ' is-num' : ''}`);
    const sample = isSample(path);
    if (sample) {
      input.placeholder = String(v);
      input.title = `Sample: ${v}`;
    } else input.value = input.title = String(v);
    input.spellcheck = false;
    input.setAttribute('aria-label', `Value of ${normPath(path) || 'data'}`);
    if (t === 'number') input.inputMode = 'decimal';
    else if (!v && !sample) (input.placeholder = 'empty'), input.classList.add('is-empty');
    const out: HTMLElement[] = [];
    let thumb: HTMLImageElement | null = null;
    const makeThumb = (src: string) => {
      const img = h('img', `${T}-thumb`);
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.src = src.trim();
      return img;
    };
    const textBadge = (val: string) => (isImageUrl(val) ? 'img' : URL_RE.test(val.trim()) ? 'url' : 'abc');
    /** Text that turns into an image URL gets a thumbnail (and the badge says so). */
    const paintThumb = (val: string) => {
      badge.textContent = textBadge(val);
      if (!isImageUrl(val)) return thumb && (thumb.remove(), (thumb = null));
      if (thumb) thumb.src = val.trim();
      else input.before((thumb = makeThumb(val)));
    };
    if (t === 'string') {
      badge.textContent = textBadge(v);
      isImageUrl(v) && out.push((thumb = makeThumb(v)));
    }
    out.push(input);
    input.addEventListener('input', () => {
      if (t === 'number') {
        const n = Number(input.value.trim().replace(',', '.'));
        if (input.value.trim() === '' || !Number.isFinite(n)) return input.setAttribute('aria-invalid', 'true');
        input.removeAttribute('aria-invalid');
        setAt(path, n);
      } else {
        setAt(path, input.value);
        input.title = input.value;
        input.classList.toggle('is-empty', !input.value);
        paintThumb(input.value);
      }
      emit();
    });
    input.addEventListener('blur', () => {
      // A number left half-typed goes back to the last good one.
      if (t === 'number') {
        input.value = isSample(path) ? '' : String(getAt(data, path));
        input.removeAttribute('aria-invalid');
      }
    });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        focusNext(row);
      } else if (e.key === 'Escape') input.blur();
    });
    return out;
  }

  /** Enter in a value: on to the next value below (quick filling). */
  function focusNext(row: HTMLElement) {
    let next = row.nextElementSibling as HTMLElement | null;
    while (next && !next.querySelector(`.${T}-v`)) next = next.nextElementSibling as HTMLElement | null;
    const input = next?.querySelector<HTMLInputElement>(`.${T}-v`);
    input ? (input.focus(), input.select()) : (row.querySelector('input') as HTMLInputElement | null)?.blur();
  }

  function toggle(path: Path) {
    const key = pk(path);
    open.has(key) ? open.delete(key) : open.add(key);
    pendingFocus = null;
    render();
    root.querySelector<HTMLElement>(`[data-path='${CSS_ESC(key)}'] .${T}-tw`)?.focus();
  }

  function row(path: Path, v: any, depth: number, used: Set<string> | null) {
    const t = typeOf(v);
    const key = path[path.length - 1];
    const node = h('div', `${T}-row`);
    node.setAttribute('role', 'treeitem');
    node.setAttribute('aria-level', String(depth + 1));
    node.dataset.path = pk(path);
    node.style.setProperty('--d', String(depth));
    const container = t === 'object' || t === 'array';
    const isOpen = container && (!!words.length || open.has(pk(path)));
    if (container) {
      node.classList.add('is-group');
      node.setAttribute('aria-expanded', String(isOpen));
      const tw = h('button', `${T}-tw`);
      tw.type = 'button';
      tw.setAttribute('aria-label', isOpen ? 'Collapse' : 'Expand');
      tw.innerHTML = ICON.chevron;
      tw.addEventListener('click', () => toggle(path));
      node.appendChild(tw);
    } else node.appendChild(h('span', `${T}-sp`));

    const keyEl = h('span', `${T}-key${typeof key === 'number' ? ' is-index' : ''}`, String(key));
    if (typeof key === 'string') {
      keyEl.title = isSample(path) ? normPath(path) : `${normPath(path)} — double-click to rename`;
      keyEl.addEventListener('dblclick', () => isSample(path) || keyEditor(path, keyEl));
    } else if (container) keyEl.addEventListener('click', () => toggle(path));
    node.appendChild(keyEl);
    if (used && used.size && !used.has(normPath(path))) {
      node.classList.add('is-unused');
      keyEl.title = `${normPath(path)} — not used in this email`;
    }

    const sample = isSample(path);
    if (sample) node.classList.add('is-sample');
    const fixed = typeof key !== 'string' || sample;

    const badge = h('button', `${T}-badge`);
    badge.type = 'button';
    badge.textContent = t === 'array' ? `[${v.length}]` : t === 'object' ? `{${Object.keys(v).length}}` : BADGE[t];
    if (opts.textOnly?.()) {
      badge.disabled = true;
      badge.title = TYPE_LABEL[t];
    } else {
      badge.title = `${TYPE_LABEL[t]} — click to change the type`;
      badge.addEventListener('click', () => typeMenu(path, badge));
    }

    node.append(...valueCell(path, v, node, badge), badge);
    const more = h('button', `${T}-more`);
    more.type = 'button';
    more.title = 'More';
    more.setAttribute('aria-label', `More for ${normPath(path)}`);
    more.innerHTML = ICON.more;
    more.addEventListener('click', () => rowMenu(path, more, node));
    node.appendChild(more);
    node.addEventListener('contextmenu', (e) => {
      // Writing in it: the text's own menu.
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      e.preventDefault();
      rowMenu(path, { x: e.clientX, y: e.clientY }, node);
    });
    node.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'F2' && !fixed) (e.preventDefault(), keyEditor(path, keyEl));
      else if (e.key === 'Delete' && !sample) (e.preventDefault(), remove(path));
      else if (container && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && isOpen !== (e.key === 'ArrowRight')) (e.preventDefault(), toggle(path));
    });
    return node;
  }

  function addButton(label: string, depth: number, run: () => void) {
    const b = h('button', `${T}-add`, `+ ${label}`);
    b.type = 'button';
    b.style.setProperty('--d', String(depth));
    b.addEventListener('click', run);
    return b;
  }

  /** Search words: only keys and values with all of them (and the groups they're in) show. */
  let words: string[] = [];
  const says = (path: Path, v: any) => {
    const text = `${normPath(path)} ${v !== null && typeof v === 'object' ? '' : v}`.toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const found = (path: Path, v: any): boolean => says(path, v) || (v !== null && typeof v === 'object' && Object.keys(v).some((k) => found([...path, Array.isArray(v) ? Number(k) : k], v[k])));

  function walk(out: HTMLElement[], parent: any, parentPath: Path, depth: number, used: Set<string> | null) {
    const entries: [string | number, any][] = Array.isArray(parent) ? parent.map((v, i) => [i, v]) : Object.entries(parent);
    entries.forEach(([k, v]) => {
      const path = [...parentPath, k];
      const key = pk(path);
      // Top-level groups and lists start open, the first time they're seen.
      if (!seen.has(key)) {
        seen.add(key);
        depth === 0 && (opts.startOpen?.() ?? true) && (typeOf(v) === 'object' || typeOf(v) === 'array') && open.add(key);
      }
      if (words.length && !found(path, v)) return;
      out.push(row(path, v, depth, used));
      if ((typeOf(v) === 'object' || typeOf(v) === 'array') && (words.length || open.has(key))) walk(out, v, path, depth + 1, used);
    });
    words.length || out.push(Array.isArray(parent) ? addButton('item', depth, () => addItem(parentPath)) : addButton('key', depth, () => addKey(parentPath)));
  }

  function render() {
    openMenu?.();
    const y = root.scrollTop;
    const used = opts.used?.() ?? null;
    const rows: HTMLElement[] = [];
    walk(rows, data, [], 0, used);
    root.textContent = '';
    root.append(...rows);
    if (!Object.keys(data).length) root.prepend(h('div', `${T}-empty`, 'This email has no variables yet.'));
    else if (!rows.length) root.prepend(h('div', `${T}-empty`, 'No key or value with that.'));
    root.scrollTop = y;
    if (pendingFocus) {
      const target = root.querySelector<HTMLElement>(`[data-path='${CSS_ESC(pk(pendingFocus.path))}']`);
      if (target) {
        target.scrollIntoView?.({ block: 'nearest' });
        target.classList.add(`${T}-flash`);
        if (pendingFocus.part === 'key') {
          const keyEl = target.querySelector<HTMLElement>(`.${T}-key`);
          keyEl && keyEditor(pendingFocus.path, keyEl);
        } else (target.querySelector<HTMLElement>(`.${T}-v, .${T}-sw, .${T}-tw`) || target)?.focus();
      }
      pendingFocus = null;
    }
  }

  return {
    el: root,
    /** Show new data (another scenario, email, or Add missing); `fresh` resets folding. */
    set(next: Obj, fresh = false) {
      data = clone(next && typeof next === 'object' && !Array.isArray(next) ? next : {});
      if (fresh) {
        open.clear();
        seen.clear();
      }
      render();
    },
    get: () => clone(data),
    /** Show only the keys and values with these words ('' = everything). */
    filter(query: string) {
      words = query.toLowerCase().split(/\s+/).filter(Boolean);
      render();
    },
    /** Re-dim after the email changed (variables used). */
    refresh: () => !root.contains(document.activeElement) && render(),
  };
}

/** Attribute selector value: JSON paths hold quotes. */
const CSS_ESC = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export type DataTree = ReturnType<typeof createDataTree>;
