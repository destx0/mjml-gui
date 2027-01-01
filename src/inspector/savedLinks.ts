/** Links kept with the project, to use again in its emails. */
import type { Editor } from 'grapesjs';
import { getLibraryActions } from '../library/context';

export interface SavedLink {
  name: string;
  url: string;
}

/** What a new project offers (edit them to suit). */
export const DEFAULT_LINKS: SavedLink[] = [
  { name: 'Unsubscribe', url: '$unsubscribeLink' },
  { name: 'View in browser', url: '$viewInBrowserLink' },
];

const saved = new WeakMap<object, SavedLink[]>();

export function normalizeLinks(raw: unknown): SavedLink[] {
  if (!Array.isArray(raw)) return DEFAULT_LINKS.map((l) => ({ ...l }));
  return raw
    .filter((l): l is Record<string, unknown> => !!l && typeof l === 'object')
    .map((l) => ({ name: String(l.name || '').trim(), url: String(l.url || '').trim() }))
    .filter((l) => l.name && l.url);
}

export const savedLinks = (editor: Editor): SavedLink[] => saved.get(editor) || DEFAULT_LINKS;

export function setSavedLinks(editor: Editor, raw: unknown): void {
  saved.set(editor, normalizeLinks(raw));
}

export async function saveLinks(editor: Editor, list: SavedLink[]): Promise<void> {
  saved.set(editor, list);
  await getLibraryActions(editor)?.saveProjectSettings?.({ links: list });
}
