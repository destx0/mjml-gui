/** The look of one element, taken along to others: its class, its style, and between two of a kind its layout too. */
import type { Component, Editor } from 'grapesjs';
import { batch } from 'grapesjs';
import { parseDecls } from '../css';
import { setAttrs } from './attrs';
import { lookOf } from './blockDefaults';

type Look = { kind: string; name: string; attrs: Record<string, string | null> };
let copied: Look | null = null;

const kindOf = (c: Component) => String(c.get('mahTag') || '');
/** What goes from any element to any other. */
const ANY = ['class', 'style'];

export const copiedLook = (): Look | null => copied;
export const hasLook = (c: Component) => Object.keys(lookOf(c)).some((k) => ANY.includes(k));

export function copyLook(c: Component): void {
  copied = { kind: kindOf(c), name: c.getName(), attrs: lookOf(c) };
}

const props = (look: Record<string, string | null>) => Object.fromEntries(parseDecls(look.style || '').filter((d) => !d.velocity).map((d) => [`style:${d.prop}`, d.value]));
/** The changes that turn the look `now` into `next`: what only `now` has goes. */
const change = (now: Record<string, string | null>, next: Record<string, string | null>): Record<string, string | null> => {
  const rest = (o: Record<string, string | null>) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'style'));
  const gone = Object.fromEntries([...Object.keys(props(now)), ...Object.keys(rest(now))].map((k) => [k, '']));
  return { ...gone, ...rest(next), ...props(next) };
};
const only = (look: Record<string, string | null>, same: boolean) => (same ? look : Object.fromEntries(Object.entries(look).filter(([k]) => ANY.includes(k))));

export function pasteLook(editor: Editor, list: Component[]): void {
  const look = copied;
  if (!look) return;
  batch(() => editor.UndoManager.group(() => list.forEach((c) => {
    const same = kindOf(c) === look.kind;
    setAttrs(c, change(only(lookOf(c), same), only(look.attrs, same)));
  })));
}

/** Back to how its kind looks without anything set on it. */
export const clearLook = (editor: Editor, list: Component[]) => editor.UndoManager.group(() => list.forEach((c) => setAttrs(c, change(only(lookOf(c), false), {}))));
