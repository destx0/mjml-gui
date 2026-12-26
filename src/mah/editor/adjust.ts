/**
 * Adjust after doing: right after something was duplicated, grouped or
 * inserted, a small bar at the bottom of the canvas has its numbers (how many
 * copies, the padding of the box, the columns of a row). They change what was
 * just done, in the same step for Undo. It goes when one moves on; F9 brings it
 * back as long as nothing else was changed.
 */
import type { Component, Editor } from 'grapesjs';
import type { Binding } from '../../inspector/binding';
import { type Field, numberField } from '../../inspector/fields';
import { pref } from '../../settings/preferences';
import { showHint } from '../../ui/hint';
import { setAttrs } from './attrs';
import { createMahBinding } from './binding';
import { T } from './convert';
import { imageSizeBinding, virtualBinding } from './designRows';
import { colsOf } from './drag/fit';
import { isSpacer, kindOf } from './drag/kinds';
import { floatingBar } from './drag/stage';
import { drawnSpacing } from './inspector';
import { isMahActive } from './state';

/** Something was made that has numbers to adjust: (what it is called, the blocks it made). */
export const evMahDone = 'mah:done';

/** How long the bar waits for someone to use it. */
const WAIT_MS = 7000;
const MAX_COPIES = 30;

interface Deed {
  /** "Duplicated", "Grouped", "Added". */
  title: string;
  fields: () => { label: string; field: Field }[];
  alive: () => boolean;
}

export default function loadAdjust(editor: Editor): void {
  const um = editor.UndoManager;
  let last: { deed: Deed; step: unknown } | undefined;
  let close: (() => void) | undefined;

  /** The step Undo would take back now. */
  const stepNow = (): unknown => {
    const stack = um.getStack() as unknown as { pointer: number; [i: number]: { get: (k: string) => unknown } };
    return stack[stack.pointer]?.get('magicFusionIndex');
  };
  /** Changes made here belong to what was just done. */
  const within = (b: Binding): Binding => virtualBinding(b, (attr) => b.get(attr).value, (values, opts) => um.extend(() => b.set(values, opts)));
  const own = (c: Component) => within(createMahBinding(editor, c));
  const count = (c: Component, read: () => number, write: (n: number) => void) =>
    virtualBinding(createMahBinding(editor, c), () => String(read()), (values) => {
      const n = Math.round(parseFloat(Object.values(values)[0]));
      n > 0 && n !== read() && um.extend(() => write(n));
    });

  /* ---------- the numbers of each kind ---------- */

  const spacing = (c: Component) => {
    const b = own(c);
    return numberField(b, { attr: 'style:padding', icon: 'padH', min: 0, title: 'Padding', placeholder: '0', drawn: () => drawnSpacing(c, 'padding')?.top || '', whole: (v) => b.set({ 'style:padding': v }) });
  };
  const corners = (c: Component) => {
    const b = own(c);
    return numberField(b, { attr: 'style:border-radius', icon: 'radius', min: 0, title: 'Corner radius', placeholder: '0', whole: (v) => b.set({ 'style:border-radius': v }) });
  };
  const gap = (row: Component) => numberField(own(row), { attr: 'gap', icon: 'gap', min: 0, title: 'Space between the columns', placeholder: '0' });

  const columns = (row: Component) =>
    numberField(
      count(row, () => colsOf(row).length, (n) => {
        for (let have = colsOf(row).length; have < n; have++) row.components().add({ type: T.col, tagName: 'td', mahTag: 'col', mahAttrs: [], components: [] } as any);
        const cols = colsOf(row);
        const keep = cols[n - 1];
        cols.slice(n).forEach((extra) => {
          extra.components().models.slice().forEach((k: Component) => k.move(keep, { at: keep.components().length }));
          extra.remove();
        });
        colsOf(row).forEach((c) => setAttrs(c, { width: `${Math.round(10000 / n) / 100}%` }));
      }),
      { attr: 'mah:columns', icon: 'rowCols', unit: '', min: 1, max: 6, title: 'How many columns' },
    );

  const fieldsOf = (c: Component): { label: string; field: Field }[] => {
    const kind = kindOf(c);
    if (isSpacer(c)) {
      const b = own(c);
      return [{ label: 'Height', field: numberField(b, { attr: 'style:height', icon: 'tSpacer', min: 1, title: 'How much space', values: (v) => ({ 'style:height': v, 'style:line-height': v }) }) }];
    }
    if (kind === 'image') return [{ label: 'Width', field: numberField(within(imageSizeBinding(editor, c, createMahBinding(editor, c))), { attr: 'width', icon: 'width', unit: '', min: 1, placeholder: 'auto', title: 'Width: the height follows' }) }];
    if (kind === 'row') return [{ label: 'Columns', field: columns(c) }, { label: 'Gap', field: gap(c) }];
    if (kind === 'box' || kind === 'section') return [{ label: 'Padding', field: spacing(c) }, ...(kind === 'box' ? [{ label: 'Corners', field: corners(c) }] : [])];
    if (kind === 'button') return [{ label: 'Corners', field: corners(c) }];
    return [];
  };

  /* ---------- the bar ---------- */

  function show(deed: Deed, focus = false) {
    close?.();
    const fields = deed.fields();
    if (!fields.length) return;
    const bar = document.createElement('div');
    bar.className = 'mah-drag-label mah-adjust';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', `${deed.title}: adjust it`);
    bar.appendChild(document.createElement('span')).textContent = deed.title;
    fields.forEach(({ label, field }) => {
      const row = bar.appendChild(document.createElement('label'));
      const name = row.appendChild(document.createElement('span'));
      name.textContent = label;
      field.scrubBy?.(name);
      row.appendChild(field.el);
    });
    const remove = floatingBar(editor, bar);
    const wins = [window, editor.Canvas.getWindow()].filter(Boolean) as Window[];
    const inside = (e: Event) => e.target instanceof Node && bar.contains(e.target);
    const away = (e: Event) => inside(e) || close?.();
    const key = (e: KeyboardEvent) => {
      if (inside(e)) {
        if (e.key !== 'Escape' && e.key !== 'F9') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        return close?.();
      }
      // A modifier on its own is the start of a shortcut, maybe the one for this.
      if (!['Control', 'Shift', 'Alt', 'Meta', 'F9'].includes(e.key)) close?.();
    };
    wins.forEach((w) => (w.addEventListener('pointerdown', away, true), w.addEventListener('keydown', key, true)));
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => (bar.matches(':hover') || bar.contains(document.activeElement) ? wait() : close?.()), WAIT_MS);
    };
    wait();
    const update = () => fields.forEach(({ field }) => field.update());
    editor.on('component:update', update);
    close = () => {
      close = undefined;
      clearTimeout(timer);
      editor.off('component:update', update);
      wins.forEach((w) => (w.removeEventListener('pointerdown', away, true), w.removeEventListener('keydown', key, true)));
      remove();
    };
    if (focus) {
      const input = bar.querySelector('input');
      input?.focus();
      input?.select();
    }
  }

  const did = (deed: Deed) => {
    last = undefined;
    // What follows from it (a look, a file of a component) comes first.
    setTimeout(() => {
      if (!isMahActive(editor) || !deed.alive()) return;
      last = { deed, step: stepNow() };
      // After a drop, its other results are asked first.
      if (pref('adjustBar') && !document.querySelector('.mah-drag-label[data-live]:not(.mah-adjust)')) show(deed);
    });
  };

  editor.on(evMahDone, (title: string, made: Component) => {
    // Its numbers are read when the bar opens; some kinds have none.
    if (made?.collection && fieldsOf(made).length) did({ title, fields: () => fieldsOf(made), alive: () => !!made.collection });
  });
  editor.on('block:drag:stop', (cmp: Component | Component[] | undefined) => {
    const made = Array.isArray(cmp) ? (cmp.length === 1 ? cmp[0] : undefined) : cmp;
    made && editor.trigger(evMahDone, 'Added', made);
  });

  /* ---------- copies ---------- */

  let pasted: Component[] | undefined;
  editor.on('component:paste', (c: Component) => pasted?.push(c));
  editor.on('command:run:before:tlb-clone', () => void (pasted = []));
  editor.on('command:run:tlb-clone', () => {
    const firsts = (pasted || []).filter((c) => c.collection);
    pasted = undefined;
    if (!firsts.length) return;
    /** Of each block that was duplicated, its copies. */
    const sets = firsts.map((c) => [c]);
    const change = (n: number) =>
      sets.forEach((set) => {
        while (set.length > Math.min(n, MAX_COPIES)) set.pop()!.remove();
        while (set.length < Math.min(n, MAX_COPIES)) {
          const end = set[set.length - 1];
          set.push(end.parent()!.components().add(set[0].clone() as any, { at: end.index() + 1 }) as unknown as Component);
        }
      });
    did({
      title: 'Duplicated',
      fields: () => [{ label: 'Copies', field: numberField(count(firsts[0], () => sets[0].length, change), { attr: 'mah:copies', icon: 'duplicate', unit: '', min: 1, max: MAX_COPIES, title: 'How many copies' }) }],
      alive: () => sets.every((set) => set.every((c) => c.collection)),
    });
  });

  editor.on('undo redo', () => close?.());
  editor.on('destroy', () => close?.());

  editor.Commands.add('mah:adjust', () => {
    if (last && last.deed.alive() && last.step === stepNow()) return show(last.deed, true);
    showHint('Nothing to adjust: duplicate, group or insert something first', { ms: 2600 });
  });
}
