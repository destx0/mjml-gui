/**
 * The email's own settings: `<body>` attributes, title, preview text and dark mode. They
 * live in the open document's state, beside the canvas; a copy on the root
 * component makes each change an undo step.
 */
import type { Editor } from 'grapesjs';
import { evDarkChange, getDarkSettings, setDarkSettings } from '../../darkMode';
import { MahElement, el, getAttr, text } from '../ast';
import { applyCanvasCss } from './canvas';
import { T } from './convert';
import { hasHeadValue, headMarkup, headOf, headValue } from './head';
import { MahDocState, getMahState } from './state';

export const MAH_SETTINGS_PROP = 'mahSettings';

type HeadKind = 'title' | 'preheader';

/** Null: there is no such tag. */
const headNow = (editor: Editor, kind: HeadKind): string | null => (hasHeadValue(editor, kind) ? headValue(editor, kind) : null);

const settingsText = (editor: Editor): string =>
  JSON.stringify({ body: getMahState(editor)?.body ?? null, head: !!headOf(getMahState(editor)?.prefix ?? []), title: headNow(editor, 'title'), preheader: headNow(editor, 'preheader'), dark: getDarkSettings(editor) });

/** What the settings are now, as the undo step of the change just made (or the start, on opening). */
export function recordSettings(editor: Editor): void {
  editor.getWrapper()?.set(MAH_SETTINGS_PROP, settingsText(editor));
}

function writeHead(state: MahDocState, kind: HeadKind, value: string | null): void {
  let head = headOf(state.prefix);
  if (!head) {
    if (value === null) return;
    head = el('head', [], []);
    state.prefix.push(head, text('\n'));
  }
  const kids = head.children;
  if (kind === 'title') {
    const at = kids.findIndex((n) => n.type === 'element' && n.name === 'title');
    if (value === null) at >= 0 && kids.splice(at, 1);
    else if (at >= 0) (kids[at] as MahElement).children = [text(headMarkup(value, kind))];
    else kids.unshift(el('title', [], [text(headMarkup(value, kind))]));
  } else {
    const at = kids.findIndex((n) => n.type === 'element' && n.name === 'meta' && getAttr(n, 'name') === 'preheader');
    const attrs = [
      { name: 'name', value: 'preheader' },
      { name: 'content', value: headMarkup(value || '', kind) },
    ];
    if (value === null) at >= 0 && kids.splice(at, 1);
    else if (at >= 0) (kids[at] as MahElement).attrs = attrs;
    else kids.splice(kids.findIndex((n) => n.type === 'element' && n.name === 'title') + 1, 0, el('meta', attrs));
  }
}

/** Columns, stacking and the content width follow the body settings. */
function repaint(editor: Editor): void {
  editor
    .getWrapper()
    ?.find(`[data-gjs-type="${T.col}"]`)
    .forEach((c) => (c as any).view?.renderAttributes());
  applyCanvasCss(editor);
}

/** Write the title / preview text into `<head>` (created when missing) and save. */
export function setHeadValue(editor: Editor, kind: HeadKind, value: string): void {
  const state = getMahState(editor);
  if (!state || headValue(editor, kind) === value) return;
  writeHead(state, kind, value || null);
  recordSettings(editor);
  editor.trigger('update');
}

/** `transient`: while something is dragged; it is recorded once it is let go. */
export function setBodyAttrs(editor: Editor, values: Record<string, string | null>, { transient = false } = {}): void {
  const state = getMahState(editor);
  if (!state) return;
  const body = state.body || (state.body = []);
  Object.entries(values).forEach(([name, value]) => {
    const at = body.findIndex((a) => a.name === name);
    if (value === '') at >= 0 && body.splice(at, 1);
    else if (at >= 0) body[at] = { name, value };
    else body.push({ name, value });
  });
  if (transient) return repaint(editor);
  recordSettings(editor);
  repaint(editor);
  editor.trigger('update');
}

/** Undo and redo change the root's copy: bring the settings in line. */
export default function loadEmailSettings(editor: Editor): void {
  editor.on(`component:update:${MAH_SETTINGS_PROP}`, (cmp: any) => {
    const state = getMahState(editor);
    const saved = String(cmp.get(MAH_SETTINGS_PROP) || '');
    if (!state || cmp !== editor.getWrapper() || !saved || saved === settingsText(editor)) return;
    const { body, head, title, preheader, dark } = JSON.parse(saved);
    state.body = body;
    headNow(editor, 'title') !== title && writeHead(state, 'title', title);
    headNow(editor, 'preheader') !== preheader && writeHead(state, 'preheader', preheader);
    JSON.stringify(getDarkSettings(editor)) !== JSON.stringify(dark) && setDarkSettings(editor, dark);
    // Made only for a setting that is undone: a file without `<head>` is without it again.
    const made = headOf(state.prefix);
    if (!head && made && !made.children.length) {
      const at = state.prefix.indexOf(made);
      state.prefix.splice(at, state.prefix[at + 1]?.type === 'text' ? 2 : 1);
    }
    repaint(editor);
  });
  editor.on(evDarkChange, () => getMahState(editor) && recordSettings(editor));
}
