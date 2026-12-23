/**
 * Read `<head>` metadata (`title` / `preheader`) from the open `.mah` state.
 * Leaf helper shared by `inspector/emailSettings.ts` and `mah/editor/inspector.ts`.
 */
import type { Editor } from 'grapesjs';
import { MahElement, MahNode, el, getAttr, text } from '../ast';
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
  // Its quotes are entities in the source.
  return meta ? String(getAttr(meta, 'content') || '').replace(/&quot;/g, '"') : '';
}

/** Whether the tag is there at all, with a text or not. */
export const hasHeadValue = (editor: Editor, kind: 'title' | 'preheader'): boolean =>
  !!headOf(getMahState(editor)?.prefix || [])?.children.some(
    (n) => n.type === 'element' && (kind === 'title' ? n.name === 'title' : n.name === 'meta' && getAttr(n, 'name') === 'preheader'),
  );

const isStylesheet = (n: MahNode): n is MahElement => n.type === 'element' && n.name === 'link' && /stylesheet/i.test(String(getAttr(n, 'rel') || ''));

/** Whether the open email brings styles: a linked stylesheet or a `<style>`. (Without any, the canvas shows the project's, the email has none.) */
export const hasStyles = (editor: Editor): boolean =>
  !!headOf(getMahState(editor)?.prefix || [])?.children.some((n) => (n.type === 'element' && n.name === 'style') || isStylesheet(n));

/**
 * Link a project stylesheet (`styles/system.scss`) from the open email, before the ones it links (its own
 * styles keep winning). False when it does already.
 */
export function linkStylesheet(editor: Editor, path: string): boolean {
  const state = getMahState(editor);
  // Components have no head: they take every stylesheet of the project.
  if (!state?.body) return false;
  const href = `${'../'.repeat(state.path.split('/').length - 1)}${path}`;
  let head = headOf(state.prefix);
  if (!head) {
    head = el('head', [], []);
    state.prefix.push(head, text('\n'));
  }
  const kids = head.children;
  if (kids.some((n) => isStylesheet(n) && getAttr(n, 'href') === href)) return false;
  const first = kids.findIndex(isStylesheet);
  const link = el('link', [{ name: 'rel', value: 'stylesheet' }, { name: 'href', value: href }]);
  if (first < 0) kids.push(link);
  else kids.splice(first, 0, link, text('\n  '));
  editor.trigger('update');
  return true;
}
