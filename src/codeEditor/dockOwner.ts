/**
 * Whose code the code view holds. The canvas can have another email by the time
 * code is applied: only the document the code was read from may get it. Code
 * that wasn't applied when another one opens is kept as that file's draft, and
 * is back (still not applied) once the file is open again.
 */
import { Draft, keepDraft, moveDraft, takeDraft } from './dockDrafts';

export interface DockOwnerOptions {
  /** The document on the canvas (`MahDocState.doc`); null when none is. */
  open: () => string | null;
  /** The code on screen when it isn't applied, and what it was typed over. */
  edits: () => Draft | null;
}

export interface DockOwner {
  /** The document the code belongs to. */
  key: () => string | null;
  /** The code is that of the document on the canvas. */
  isOpen: () => boolean;
  /**
   * The code is read from the canvas now. From another document than before:
   * `kept` is the name of the file whose code was put away, `draft` what was
   * waiting for this one. From the same one: its unapplied code is given up.
   */
  enter: () => { kept: string | null; draft: Draft | null };
  /** A file got another name. */
  rename: (from: string, to: string) => void;
  /** Puts unapplied code away (the page closes). */
  stash: () => string | null;
}

/** A document that isn't a project's file: there is no opening it again later. */
export const isLoose = (key: string) => key.startsWith('#');
const nameOf = (key: string) => key.slice(key.lastIndexOf('/') + 1);

export function createDockOwner({ open, edits }: DockOwnerOptions): DockOwner {
  let key: string | null = null;
  const stash = () => {
    if (key === null) return null;
    const draft = edits();
    // Nothing waiting now: nor is what was put away before (a page that was hidden and came back).
    if (!draft) return takeDraft(key), null;
    keepDraft(key, draft, !isLoose(key));
    return nameOf(key);
  };
  return {
    key: () => key,
    isOpen: () => key === open(),
    enter() {
      const next = open();
      if (next === key) return { kept: null, draft: null };
      const kept = stash();
      key = next;
      return { kept, draft: next === null ? null : takeDraft(next) };
    },
    rename(from, to) {
      moveDraft(from, to);
      if (key === from) key = to;
    },
    stash,
  };
}
