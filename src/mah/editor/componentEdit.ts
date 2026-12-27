/**
 * Editing a component where it is used.
 *
 * - The parts of the selected component are blocks like any other; the parts
 *   of the others are locked, so a click selects the whole component first.
 * - A change goes into the component's file. Used in more places, this one
 *   becomes a version of its own (`Card2`) and the others stay as they were.
 * - The files changed are part of the undo step (fileSteps.ts).
 */
import type { Component, Editor } from 'grapesjs';
import { componentTagFor } from '../ast';
import { showHint } from '../../ui/hint';
import { escapeQuotes } from '../attrText';
import { formatMah } from '../format';
import { PROP_RE, componentProps } from '../include';
import { isBoard, withoutMark } from '../variants';
import { getAttrs, setAttrs } from './attrs';
import { componentSourceOf } from './componentSource';
import { T, includeSlotsOf, refreshInclude, showsExample } from './convert';
import { componentTargetOf } from './extract';
import { forgetFiles, hasFileSteps, saveFiles, writeFiles } from './fileSteps';
import { MahDocState, evMahState, getMahState } from './state';

const FOLDER = 'components/';

const isUse = (c: Component | undefined): c is Component => c?.get('type') === T.include;

/** The use of a component this block is a part of; none for the email's own blocks, also those put into a component's content. */
export function ownerOf(c: Component): Component | undefined {
  let deep = 0;
  for (let p = c.parent(); p; p = p.parent()) {
    if (p.get('type') === T.slot) deep++;
    else if (isUse(p) && !deep--) return p;
  }
  return undefined;
}

const pathOf = (use: Component, state: MahDocState): string | undefined => {
  const { path } = componentTargetOf(use, state);
  return path?.startsWith(FOLDER) && path !== state.path ? path : undefined;
};

function usesOf(editor: Editor): Component[] {
  const out: Component[] = [];
  const walk = (c: Component) => {
    isUse(c) && out.push(c);
    c.components().forEach(walk);
  };
  const root = editor.getWrapper();
  root && walk(root);
  return out;
}

/** How often the project uses a component file: in the open email, and in all other emails and components. */
export function countUses(editor: Editor, state: MahDocState, path: string): number {
  const file = path.slice(FOLDER.length);
  const tag = componentTagFor(file);
  const re = new RegExp(`${tag ? `<${tag}(?=[\\s/>])|` : ''}<include\\b[^>]*\\bsrc=["'][^"']*?/?${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`, 'g');
  // Side by side they are only shown.
  let count = isBoard(state.path) ? 0 : usesOf(editor).filter((u) => !ownerOf(u) && pathOf(u, state) === path).length;
  Object.keys(state.files).forEach((p) => {
    if (p !== state.path && p.endsWith('.mah')) count += (state.files[p].match(re) || []).length;
  });
  return count;
}

/** Is the component of this use, or one it is a part of, used elsewhere too? */
function isShared(editor: Editor, state: MahDocState, use: Component): boolean {
  // Side by side with its variants: that is the component itself.
  if (isBoard(state.path) && !ownerOf(use)) return false;
  const path = pathOf(use, state);
  if (path && countUses(editor, state, path) > 1) return true;
  const owner = ownerOf(use);
  return !!owner && isShared(editor, state, owner);
}

const baseOf = (path: string) => path.replace(/\d*\.mah$/, '.mah');

/** The name of a version: the one that is like this already, else a new one. */
function versionName(state: MahDocState, path: string, src: string): string {
  const stem = path.replace(/\d*\.mah$/, '');
  let n = 2;
  while (state.files[`${stem}${n}.mah`] !== undefined && state.files[`${stem}${n}.mah`] !== src) n++;
  return `${stem}${n}.mah`;
}

/** What the Design panel tells about a component. */
export interface ComponentUseInfo {
  /** Places that use it, this one included. */
  count: number;
  /** A change makes a version of its own. */
  shared: boolean;
  /** The component it is a version of (`Card.mah` for `Card2.mah`). */
  original?: string;
}

export function useInfo(editor: Editor, use: Component): ComponentUseInfo | undefined {
  const state = getMahState(editor);
  const path = state && pathOf(use, state);
  if (!state || !path) return undefined;
  const base = baseOf(path);
  return { count: countUses(editor, state, path), shared: isShared(editor, state, use), ...(base !== path && state.files[base] !== undefined ? { original: base.slice(FOLDER.length) } : {}) };
}

/** Point a use at another component file. */
export function retarget(use: Component, path: string): void {
  const file = path.slice(FOLDER.length);
  const tag = componentTagFor(file);
  if (tag && use.get('mahTag') !== 'include') use.set('mahTag', tag);
  else {
    const src = getAttrs(use).find((a) => a.name === 'src')?.value || '';
    setAttrs(use, { src: src.replace(/[^/]*$/, file) });
  }
}

/** Draw every component again (only what differs). */
export function redrawAll(editor: Editor, state: MahDocState): void {
  usesOf(editor).forEach((u) => !ownerOf(u) && u.collection && refreshInclude(u, state, editor));
}

const titleOf = (path: string) => path.slice(FOLDER.length).replace(/\.mah$/, '');

async function tell(message: string, action?: string, onAction?: () => void): Promise<void> {
  const { toast } = await import('../../workspace/ui/kit');
  toast(message, { action, onAction, ms: 7000 });
}

/** A version's look for the component it came from, so everywhere it is used. */
export function useEverywhere(editor: Editor, use: Component): void {
  const state = getMahState(editor);
  const path = state && pathOf(use, state);
  if (!state || !path || state.files[baseOf(path)] === undefined || baseOf(path) === path) return;
  const base = baseOf(path);
  const alone = countUses(editor, state, path) === 1;
  editor.UndoManager.group(() => {
    saveFiles(editor, state, { [base]: withoutMark(state.files[path]), ...(alone ? { [path]: undefined } : {}) });
    retarget(use, base);
  });
  redrawAll(editor, state);
  editor.trigger(evMahState, state);
  editor.trigger('component:toggled');
}

/** Back to the component a version was made from. */
export function useOriginal(editor: Editor, use: Component): void {
  const state = getMahState(editor);
  const path = state && pathOf(use, state);
  if (!state || !path || state.files[baseOf(path)] === undefined || baseOf(path) === path) return;
  const alone = countUses(editor, state, path) === 1;
  editor.UndoManager.group(() => {
    retarget(use, baseOf(path));
    alone && saveFiles(editor, state, { [path]: undefined });
  });
  redrawAll(editor, state);
  editor.trigger(evMahState, state);
  editor.trigger('component:toggled');
}

/** On the component's own page a value that is a prop is its default. `taken`: the props whose default it became. */
function asDefaults(src: string, values: Record<string, string>): { src: string; taken: string[] } {
  // It may stand between an attribute's quotes.
  const written = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, escapeQuotes(value)]));
  const known = new Map(componentProps(src).flatMap((p) => (p.default === undefined ? [] : [[p.name, p.default] as const])));
  const taken = Object.keys(values).filter((name) => known.has(name) && !/[{}]/.test(values[name]));
  const out = src.replace(PROP_RE, (code, name: string, type: string | undefined, def: string | undefined) => (taken.includes(name) && def?.trim() === known.get(name) && written[name] !== known.get(name) ? `{{${name}${type ? `:${type}` : ''}${/\s\|/.test(code) ? ' | ' : '|'}${written[name]}}}` : code));
  return { src: out, taken };
}

const LOCKS = ['selectable', 'hoverable', 'draggable', 'droppable', 'editable', 'copyable', 'removable', 'layerable', 'highlightable'];

export function lock(c: Component, locked: boolean): void {
  if (!!c.get('mahFrozen') === locked) return;
  const own = (c as any).defaults || {};
  const next: Record<string, unknown> = { mahFrozen: locked };
  LOCKS.forEach((key) => (next[key] = locked ? false : own[key] ?? true));
  if (!locked && c.get('type') === T.el && (c.get('mahTag') === 'img' || c.get('mahInline'))) next.droppable = false;
  c.set(next as any, { avoidStore: true } as any);
  (c as any).view?.updateAttributes?.();
}

/** Lock or free the parts of a component. */
function lockParts(use: Component, locked: boolean, editor: Editor): void {
  const walk = (list: Component[]): void =>
    list.slice().forEach((c) => {
      if (c.get('mahOrigin')?.whole) return;
      const type = c.get('type');
      if (type === T.slot) {
        const kids = c.components().models as Component[];
        if (kids.length && showsExample(c, editor)) walk(kids);
        return;
      }
      lock(c, locked);
      if (type === T.include) {
        // What it is given is written in this component.
        includeSlotsOf(c).forEach((s) => {
          lock(s, locked);
          showsExample(s, editor) || walk(s.components().models);
        });
      } else if (type !== T.prim) walk(c.components().models);
    });
  walk(use.components().models);
}

interface Saved {
  use: Component;
  from: string;
  /** Another file: it became a version. */
  to: string;
  /** The file changed, not only this use. */
  changed: boolean;
}

export default function loadComponentEdit(editor: Editor) {
  const um = editor.UndoManager as any;
  let open = new Set<Component>();
  /** Open since the last look for changes. */
  let looked = new Set<Component>();
  let busy = false;
  let due = false;
  let settling = false;
  let gone = false;

  const quietly = (fn: () => void) => {
    const was = busy;
    busy = true;
    try {
      um.skip(fn);
    } finally {
      busy = was;
    }
  };

  const depth = (c: Component) => {
    let n = 0;
    for (let p = c.parent(); p; p = p.parent()) n++;
    return n;
  };

  /** Free the parts of what is selected, lock the others. */
  const follow = (again = false, more = false) => {
    const state = getMahState(editor);
    if (!state || gone) return void (open = new Set());
    const next = new Set<Component>();
    (editor.getSelectedAll() as Component[]).forEach((c) => {
      if (isUse(c)) next.add(c);
      for (let o = ownerOf(c); o; o = ownerOf(o)) next.add(o);
    });
    next.forEach((u) => pathOf(u, state) || next.delete(u));
    more && open.forEach((u) => next.add(u));
    const changed = Array.from(new Set([...open, ...next])).filter((u) => again || open.has(u) !== next.has(u));
    open = next;
    next.forEach((u) => looked.add(u));
    if (!changed.length) return;
    quietly(() => changed.sort((a, b) => depth(a) - depth(b)).forEach((u) => u.parent() && lockParts(u, !next.has(u), editor)));
  };

  /** Component files whose every use, all in this email, changed the same way at once (Replace all): no need for versions. */
  const changedTogether = (uses: Component[], state: MahDocState): Set<string> => {
    const made = new Map<string, string[]>();
    uses.forEach((u) => {
      const path = u.collection && !ownerOf(u) ? pathOf(u, state) : undefined;
      path && made.set(path, [...(made.get(path) || []), componentSourceOf(u, path, editor).src]);
    });
    return new Set(Array.from(made).flatMap(([path, srcs]) => (srcs.length > 1 && new Set(srcs).size === 1 && countUses(editor, state, path) === srcs.length ? [path] : [])));
  };

  const save = (use: Component, state: MahDocState, together: Set<string>): Saved | undefined => {
    const path = pathOf(use, state);
    if (!path || !use.collection) return undefined;
    const { src: drawn, props } = componentSourceOf(use, path, editor);
    const old = state.files[path];
    const { src, taken } = isBoard(state.path) && !ownerOf(use) ? asDefaults(drawn, { ...Object.fromEntries(getAttrs(use).map((a) => [a.name, a.value ?? ''])), ...props }) : { src: drawn, taken: [] as string[] };
    taken.forEach((name) => delete props[name]);
    // It has no default: here it is only shown.
    const [example] = isBoard(state.path) && !ownerOf(use) ? Object.keys(props) : [];
    example && showHint(`${example} is filled in where the component is used: here it is an example`, { ms: 3500 });
    const changed = src !== formatMah(old);
    if (!changed && !Object.keys(props).length && !taken.length) return undefined;
    let to = path;
    um.extend(() => {
      if (changed) {
        if (!together.has(path) && isShared(editor, state, use)) to = versionName(state, path, src);
        saveFiles(editor, state, { [to]: src });
        to !== path && retarget(use, to);
      }
      const attrs = getAttrs(use).filter((a) => !taken.includes(a.name));
      taken.length && use.set('mahAttrs', attrs);
      Object.keys(props).length && use.set('mahAttrs', [...attrs.map((a) => (a.name in props ? { ...a, value: props[a.name] } : a)), ...Object.keys(props).filter((n) => !attrs.some((a) => a.name === n)).map((name) => ({ name, value: props[name] }))]);
    });
    return { use, from: path, to, changed };
  };

  const look = () => {
    due = false;
    const state = getMahState(editor);
    const list = Array.from(looked);
    looked = new Set(open);
    if (!state || gone || busy || !list.length) return;
    busy = true;
    try {
      // From the inside out: a component in a component changes the outer one.
      const together = changedTogether(list, state);
      const saved = list.sort((a, b) => depth(b) - depth(a)).flatMap((u) => save(u, state, together) || []);
      if (saved.length) quietly(() => redrawAll(editor, state));
      if (saved.some((x) => x.changed)) editor.trigger(evMahState, state);
      const version = saved.filter((x) => x.to !== x.from).pop();
      version &&
        void tell(`This ${titleOf(version.from)} is now a variant of its own, ${titleOf(version.to)}. The others stay as they were.`, 'Change them all', () => version.use.collection && useEverywhere(editor, version.use));
    } finally {
      busy = false;
    }
    follow(true);
  };

  const soon = () => {
    if (busy || due || !looked.size || um.isReplaying()) return;
    due = true;
    queueMicrotask(look);
  };

  // On the way to another selection nothing is selected for a moment: lock once that is over.
  editor.on('component:toggled', () => {
    follow(false, true);
    if (settling) return;
    settling = true;
    queueMicrotask(() => {
      settling = false;
      follow();
    });
  });
  editor.on('destroy', () => (gone = true));
  editor.on('component:add component:remove component:update', soon);
  editor.on('undo redo', () => {
    const state = getMahState(editor);
    if (!state) return;
    const wrote = writeFiles(editor, state);
    quietly(() => redrawAll(editor, state));
    follow(true);
    wrote && editor.trigger(evMahState, state);
  });
  // Another email: what was changed in the last one is done.
  editor.on(evMahState, (state?: MahDocState) => {
    if (state && hasFileSteps(state)) return;
    open = new Set();
    looked = new Set();
    forgetFiles(editor, state);
  });
}
