/**
 * Read `<head>` metadata (`title` / `preheader`) from the open `.mah` state.
 * Leaf helper shared by `inspector/emailSettings.ts` and `mah/editor/inspector.ts`.
 */
import type { Editor } from 'grapesjs';
import { MahElement, MahNode, getAttr } from '../ast';
import { getMahState } from './state';

export const headOf = (prefix: MahNode[]): MahElement | undefined =>
  prefix.find((n): n is MahElement => n.type === 'element' && n.name === 'head');

export function headValue(editor: Editor, kind: 'title' | 'preheader'): string {
  const head = headOf(getMahState(editor)?.prefix || []);
  if (!head) return '';
  if (kind === 'title') {
    const t = head.children.find((n): n is MahElement => n.type === 'element' && n.name === 'title');
    return t ? t.children.map((c) => (c.type === 'text' ? c.value : '')).join('') : '';
  }
  const meta = head.children.find(
    (n): n is MahElement => n.type === 'element' && n.name === 'meta' && getAttr(n, 'name') === 'preheader',
  );
  return meta ? String(getAttr(meta, 'content') || '') : '';
}
