/**
 * Code that was typed but not applied when another file was opened, kept until
 * that file is open again. In memory, and in this browser too, so a reload
 * doesn't lose it.
 */
export interface Draft {
  text: string;
  /** The email's source it was typed over: another one by now is a conflict. */
  base: string;
}

const KEY = 'mahmail.code.drafts';
const MAX = 20;
const drafts = new Map<string, Draft>();

const isDraft = (d: any): d is Draft => typeof d?.text === 'string' && typeof d?.base === 'string';

const stored = (): [string, Draft][] => {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) || '[]');
    return (Array.isArray(raw) ? raw : []).filter((e): e is [string, Draft] => typeof e?.[0] === 'string' && isDraft(e[1]));
  } catch {
    return [];
  }
};
const store = (list: [string, Draft][]) => {
  try {
    if (list.length) globalThis.localStorage?.setItem(KEY, JSON.stringify(list.slice(-MAX)));
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    // full or private: it stays in memory
  }
};

/** `lasting`: also after a reload. */
export function keepDraft(key: string, draft: Draft, lasting = true): void {
  drafts.set(key, draft);
  if (lasting) store([...stored().filter(([k]) => k !== key), [key, draft]]);
}

/** Is there code waiting for this file? It stays kept. */
export const hasDraft = (key: string): boolean => drafts.has(key) || stored().some(([k]) => k === key);

/** The draft of a file, which is no longer kept then. */
export function takeDraft(key: string): Draft | null {
  const all = stored();
  const draft = drafts.get(key) ?? all.find(([k]) => k === key)?.[1] ?? null;
  drafts.delete(key);
  if (all.some(([k]) => k === key)) store(all.filter(([k]) => k !== key));
  return draft;
}

/** The file has another name now. */
export function moveDraft(from: string, to: string): void {
  const draft = takeDraft(from);
  draft && keepDraft(to, draft);
}
