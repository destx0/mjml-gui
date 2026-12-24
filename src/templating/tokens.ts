/**
 * "Add variable": the Velocity variables this email uses and its test data
 * has, and new ones, so a name isn't typed by hand (a typo there silently
 * prints as text). In the text toolbar, the right-click menu, the fields of
 * the Design panel, and while typing `$`.
 */
import type { Editor } from 'grapesjs';
import { getTemplateDataStore, getTemplateLanguage } from '.';
import { parseScenarios } from './scenarios';
import { derivedNames } from '../testData/dataSet';
import { cmdAddVariable } from '../core/contracts';
import { type PaletteItem, openPaletteStep } from '../core/palette';
import { uiIcon } from '../icons';
import { templateSource } from '../mah/editor/source';
import { popoverMenu, PopoverItem } from '../ui/popover';

/** A name Velocity reads as a variable: `firstName`, `lead.city`. */
const NAME = /^[a-zA-Z_]\w*(\.[a-zA-Z_]\w*)*$/;

/** `$firstName`, `${firstName}`, `firstName` as typed → `firstName`; '' when it can't be a variable. */
export function variableName(typed: string): string {
  const name = typed.trim().replace(/^\$!?\{?/, '').replace(/\}$/, '');
  return NAME.test(name) ? name : '';
}

/** Variables the email already uses. */
export function usedVariables(src: string, editor?: Editor): string[] {
  return (getTemplateLanguage(editor)?.variables(src) || []).map((path) => `$${path}`).filter((v) => !v.includes('[]')).slice(0, 12);
}

/** Leaf paths of sample data (`lead.FirstName`, `items`…): lists stop at the list itself. */
export function dataPaths(data: unknown, prefix = '', out: string[] = []): string[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return out;
  Object.keys(data as object).forEach((key) => {
    if (!/^[a-zA-Z_][\w-]*$/.test(key)) return;
    const path = prefix ? `${prefix}.${key}` : key;
    const v = (data as Record<string, unknown>)[key];
    if (v && typeof v === 'object' && !Array.isArray(v)) dataPaths(v, path, out);
    else out.push(path);
  });
  return out;
}

/** Variable paths in every Data tab scenario of the open email (first seen order). */
export async function scenarioPaths(editor?: Editor): Promise<string[]> {
  const saved = await getTemplateDataStore(editor)
    .load()
    .catch(() => null);
  const scenarios = parseScenarios(saved);
  if (!scenarios) return [];
  const seen = new Set<string>();
  derivedNames(scenarios.derived ?? '').forEach((n) => seen.add(n));
  scenarios.list.forEach(({ data }) => dataPaths(data).forEach((p) => seen.add(p)));
  return Array.from(seen);
}

/** What can be inserted: what the email uses, then the rest of its test data. */
export async function variableMenuItems(editor: Editor, insert: (text: string) => void): Promise<PopoverItem[]> {
  const items: PopoverItem[] = [];
  const add = (heading: string, list: string[]) => {
    if (list.length) items.push({ heading }, ...list.map((name): PopoverItem => ({ label: name, mono: true, run: () => insert(name) })));
  };
  const used = usedVariables(templateSource(editor), editor);
  add('In this email', used);
  add('Test data', (await scenarioPaths(editor)).map((p) => `$${p}`).filter((v) => !used.includes(v)).slice(0, 30));
  return items;
}

/** Adds `name` to the test data (if it isn't there), and puts it in. */
/** `$name` as it has to be before `next`: in braces when a letter there would read as part of the name. */
export const beforeText = (text: string, next: string) => (/^[\w-]|^\.[a-z]/i.test(next) ? text.replace(/^(\$!?)([a-z][\w.-]*)$/i, '$1{$2}') : text);

/** Puts `text` where the caret is, in place of what is selected. */
export function insertVariable(doc: Document, text: string): void {
  const range = doc.getSelection()?.rangeCount ? doc.getSelection()!.getRangeAt(0) : null;
  const next = range?.endContainer.nodeType === 3 ? (range.endContainer.nodeValue || '').slice(range.endOffset) : '';
  doc.execCommand('insertText', false, beforeText(text, next));
}

export function addVariable(editor: Editor, name: string, insert: (text: string) => void): void {
  insert(`$${name}`);
  editor.runCommand(cmdAddVariable, { name, force: true });
}

/** The row that makes what is typed a new variable; null when it can't be one, or is there already. */
export function newVariableRow(editor: Editor, typed: string, insert: (text: string) => void, known: string[] = []): PaletteItem | null {
  const name = variableName(typed);
  if (!name || known.includes(`$${name}`)) return null;
  return { id: 'variable:new', title: `New variable $${name}`, detail: 'also added to the test data', icon: 'plus', run: () => addVariable(editor, name, insert) };
}

/** Asks for a new variable's name. */
export function askNewVariable(editor: Editor, insert: (text: string) => void): void {
  openPaletteStep({
    id: 'variable:ask',
    title: 'New variable',
    step: () => ({
      title: 'New variable',
      placeholder: 'Its name, like firstName or lead.city',
      filtered: true,
      items: (typed) => {
        const row = newVariableRow(editor, typed, insert);
        if (row) return [row];
        return typed.trim() ? [{ id: 'variable:bad', title: 'Letters, digits and _ only, starting with a letter; a dot for a value inside another', icon: 'info' }] : [];
      },
    }),
  });
}

/** The variables menu under `anchor`; `insert` gets what was picked. */
export async function openVariableMenu(editor: Editor, anchor: HTMLElement | undefined, insert: (text: string) => void) {
  const known = await variableMenuItems(editor, insert);
  popoverMenu(anchor, [{ label: 'New variable…', icon: 'plus', run: () => askNewVariable(editor, insert) }, ...known]);
}

export default function loadVariablePicker(editor: Editor) {
  const rteModule = editor.RichTextEditor as any;
  if (!getTemplateLanguage(editor) || !rteModule?.add) return;

  const action = {
    name: 'mah-add-variable',
    icon: uiIcon('logic'),
    attributes: { title: 'Add variable' },
    result: async (rte: any) => {
      const doc: Document = rte.doc;
      const sel = doc.getSelection();
      const range = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      const insert = (text: string) => {
        rte.el.focus();
        const current = doc.getSelection();
        if (range && current) {
          current.removeAllRanges();
          current.addRange(range);
        }
        insertVariable(doc, text);
      };
      const anchor = (rte.actionbar?.querySelector('[title="Add variable"], [data-mj-tip="Add variable"]') || rte.actionbar) as HTMLElement | undefined;
      await openVariableMenu(editor, anchor, insert);
    },
  };

  // The toolbar exists once the editor (or the first text edit) is up.
  const register = () => {
    if (rteModule.get?.('mah-add-variable')) return;
    rteModule.add('mah-add-variable', action);
  };
  editor.onReady(register);
  editor.on('rte:enable', register);
}
