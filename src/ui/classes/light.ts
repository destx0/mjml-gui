/** Which blocks have a class, lit up on the canvas. */
import type { Component, Editor } from 'grapesjs';
import { readAttr } from '../../mah/editor/attrs';

interface Lit {
  /** Pointed at. */
  over: string | null;
  /** Clicked: stays. */
  kept: string | null;
}
const lit = new WeakMap<Editor, Lit>();
const litOf = (editor: Editor): Lit => lit.get(editor) || lit.set(editor, { over: null, kept: null }).get(editor)!;
export const keptClass = (editor: Editor): string | null => litOf(editor).kept;

const wordsOf = (c: Component) => String(readAttr(c, 'class') || '').split(/\s+/);
/** The blocks of the open email with it, those drawn by components too. */
export function blocksWith(editor: Editor, name: string): Component[] {
  const out: Component[] = [];
  editor.getWrapper()?.onAll((c) => void (c.get('mahAttrs') && wordsOf(c).includes(name) && out.push(c)));
  return out;
}

function paint(editor: Editor): void {
  const doc = editor.Canvas?.getDocument?.();
  if (!doc?.head) return;
  const { over, kept } = litOf(editor);
  const name = over ?? kept;
  let style = doc.head.querySelector<HTMLStyleElement>('style[data-mah-lit]');
  if (!name) return void style?.remove();
  if (!style) {
    style = doc.createElement('style');
    style.setAttribute('data-mah-lit', '');
    doc.head.append(style);
  }
  const color = getComputedStyle(document.documentElement).getPropertyValue('--mj-magenta').trim() || '#d699b6';
  // In the canvas only: nothing of it gets into the email.
  style.textContent = `.${CSS.escape(name)} { outline: 2px solid ${color} !important; outline-offset: 1px !important; box-shadow: 0 0 0 5px color-mix(in srgb, ${color} 30%, transparent) !important; }`;
}

export function hoverClass(editor: Editor, name: string | null): void {
  litOf(editor).over = name;
  paint(editor);
}

/** Keeps it lit until it is asked for again, Escape, or another one. */
export function keepClass(editor: Editor, name: string | null): void {
  const l = litOf(editor);
  l.kept = name;
  l.over = null;
  paint(editor);
  const first = name ? blocksWith(editor, name)[0]?.getEl() : undefined;
  const win = editor.Canvas?.getWindow?.();
  const box = first?.getBoundingClientRect();
  const seen = name && win && blocksWith(editor, name).some((c) => {
    const r = c.getEl()?.getBoundingClientRect();
    return r && r.bottom > 0 && r.top < win.innerHeight;
  });
  if (box && !seen) first!.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
}

export function mountClassLight(editor: Editor): void {
  const off = () => keptClass(editor) && keepClass(editor, null);
  const key = (e: KeyboardEvent) => e.key === 'Escape' && off();
  document.addEventListener('keydown', key);
  editor.on('canvas:frame:load frame:load', () => paint(editor));
  editor.on('destroy', () => document.removeEventListener('keydown', key));
}
