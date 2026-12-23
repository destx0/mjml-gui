/**
 * "Insert token" in the text toolbar: Marketo tokens and the variables this
 * email already uses, so personalization isn't typed by hand (a typo there
 * silently prints as text).
 */
import type { Editor } from 'grapesjs';
import { getTemplateDataStore, getTemplateLanguage } from '.';
import { parseScenarios } from './scenarios';
import { derivedNames } from '../testData/dataSet';
import { uiIcon } from '../icons';
import { popoverMenu, PopoverItem } from '../ui/popover';

export const LEAD_FIELDS: [string, string][] = [
  ['First Name', 'there'],
  ['Last Name', ''],
  ['Email Address', ''],
  ['Company', 'your company'],
  ['Job Title', ''],
  ['City', ''],
  ['Country', ''],
];
export const SYSTEM_TOKENS = ['unsubscribeLink', 'viewAsWebpageLink', 'date'];

/** Tokens and references the email already uses, most used first. */
export function usedTokens(src: string, editor?: Editor): string[] {
  const counts = new Map<string, number>();
  const bump = (t: string) => counts.set(t, (counts.get(t) || 0) + 1);
  (src.match(/\{\{\s*[a-zA-Z]+\.[^}]+\}\}/g) || []).forEach(bump);
  getTemplateLanguage(editor)?.variables(src).forEach((path) => bump(`$${path}`));
  return Array.from(counts.keys())
    .sort((a, b) => counts.get(b)! - counts.get(a)!)
    .slice(0, 12);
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

/** The token menu's items: what the email uses, test data, Marketo lead and system tokens. */
export async function tokenMenuItems(editor: Editor, insert: (token: string) => void): Promise<PopoverItem[]> {
  let src = '';
  try {
    src = String(editor.getHtml());
  } catch {
    // empty editor
  }
  const items: PopoverItem[] = [];
  const used = usedTokens(src, editor);
  if (used.length) {
    items.push({ heading: 'In this email' });
    used.forEach((token) => items.push({ label: token, mono: true, run: () => insert(token) }));
  }
  const known = new Set(used);
  const fromData = (await scenarioPaths(editor)).map((p) => `$${p}`).filter((t) => !known.has(t));
  if (fromData.length) {
    items.push({ heading: 'Test data' });
    fromData.slice(0, 30).forEach((token) => items.push({ label: token, mono: true, run: () => insert(token) }));
  }
  items.push({ heading: 'Marketo lead' });
  LEAD_FIELDS.forEach(([field, fallback]) =>
    items.push({ label: field, key: fallback ? `default “${fallback}”` : 'empty default', run: () => insert(`{{lead.${field}:default=${fallback}}}`) }),
  );
  items.push({ heading: 'Marketo system' });
  SYSTEM_TOKENS.forEach((name) => items.push({ label: `{{system.${name}}}`, mono: true, run: () => insert(`{{system.${name}}}`) }));
  return items;
}

/** The token menu under `anchor`; `insert` gets the picked token. */
export async function openTokenMenu(editor: Editor, anchor: HTMLElement, insert: (token: string) => void) {
  popoverMenu(anchor, await tokenMenuItems(editor, insert));
}

export default function loadTokenPicker(editor: Editor) {
  const rteModule = editor.RichTextEditor as any;
  if (!getTemplateLanguage(editor) || !rteModule?.add) return;

  const action = {
    name: 'mjml-insert-token',
    icon: uiIcon('logic'),
    attributes: { title: 'Insert token' },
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
        doc.execCommand('insertText', false, text);
      };
      const anchor = (rte.actionbar?.querySelector('[title="Insert token"], [data-mj-tip="Insert token"]') || rte.actionbar) as HTMLElement | undefined;
      popoverMenu(anchor, await tokenMenuItems(editor, insert));
    },
  };

  // The toolbar exists once the editor (or the first text edit) is up.
  const register = () => {
    if (rteModule.get?.('mjml-insert-token')) return;
    rteModule.add('mjml-insert-token', action);
  };
  editor.onReady(register);
  editor.on('rte:enable', register);
}
