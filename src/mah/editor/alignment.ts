/**
 * The alignment of a section, box or column reaches everything in it: texts
 * take it over by themselves, but a button, a narrower box or row is placed by
 * its own `align`, so it is written on those that had no other.
 */
import type { Component, Editor } from 'grapesjs';
import { batch } from 'grapesjs';
import type { Binding } from '../../inspector/binding';
import { readAttr, setAttrs } from './attrs';
import { createMahBinding } from './binding';
import { T } from './convert';
import { virtualBinding } from './designRows';

const TEXT = 'style:text-align';
const holds = (c: Component) => c.get('type') === T.box || c.get('type') === T.col;
const narrow = (c: Component) => {
  const width = readAttr(c, 'width');
  return !!width && width !== '100%';
};

function placedIn(c: Component): Component[] {
  return c.components().models.flatMap((k: Component): Component[] => {
    if (k.get('mahFrozen')) return [];
    const type = k.get('type');
    if (type === T.btn) return [k];
    const own = (type === T.row || type === T.box) && narrow(k) ? [k] : [];
    return own.concat(holds(k) && readAttr(k, TEXT) ? [] : placedIn(k));
  });
}

export function alignBinding(editor: Editor, cmp: Component): Binding {
  const b = createMahBinding(editor, cmp);
  // The `align` of a box as wide as its place does half of this.
  const full = () => cmp.get('type') === T.box && !narrow(cmp);
  const now = () => b.get(TEXT).value || (full() && readAttr(cmp, 'align')) || '';
  return virtualBinding(b, now, (values) => {
    const next = Object.values(values)[0] || '';
    const was = now() || 'left';
    batch(() =>
      editor.UndoManager.group(() => {
        const follow = placedIn(cmp).filter((c) => (readAttr(c, 'align') || 'left') === was || !readAttr(c, 'align'));
        b.set({ [TEXT]: next, ...(full() ? { align: '' } : {}) });
        follow.forEach((c) => setAttrs(c, { align: next === 'justify' ? '' : next }));
      }),
    );
  });
}
