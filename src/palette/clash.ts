/** Which commands share a shortcut, and whether that matters: only those that work on the same page do. */
import { CATALOG, CatalogEntry, commandInfo } from './catalog';
import { forgetKeys, keyOverrides, keysFor, normalChord, setKeys } from './keys';

/** The page a command belongs to; '' for the whole app. */
const PAGE: Record<string, string> = {
  Studio: 'studio',
  'PNG fixer': 'png',
  'Email forensics': 'forensics',
  'Final Touch': 'final',
  Review: 'review',
  Sending: 'send',
  Edit: 'email',
  View: 'email',
  Code: 'email',
  Versions: 'email',
  File: 'email',
  Export: 'email',
};
const pageOf = (id: string) => PAGE[commandInfo(id)?.category || ''] || '';

/** On one page, two of these share a key on purpose: what has the focus decides. */
const byFocus = (a: string, b: string) => /^code\./.test(a) !== /^code\./.test(b) && (/^code\./.test(a) || /^code\./.test(b));

/** With an element of the canvas in hand its command comes first (Ctrl+G groups), over one that opens the palette. */
const elementFirst = (a: string, b: string) => [[a, b], [b, a]].some(([x, y]) => commandInfo(x)?.canvas && /^palette\./.test(y));

/** Studio's own search, over the app-wide one: a page that listens for a key itself comes first there. */
const pageFirst = (a: string, b: string) => [a, b].filter((id) => commandInfo(id)?.native && pageOf(id)).length === 1 && [a, b].some((id) => /^palette\./.test(id));

/** What people gave a shortcut that has none by itself: a setting, an element, an editor's own command. */
const added = (): CatalogEntry[] =>
  Object.entries(keyOverrides()).flatMap(([id, o]) => (commandInfo(id) ? [] : [{ id, title: o.title || id, icon: 'keyboard' as const, category: 'Added by you', keys: [] }]));

/** The other commands with this shortcut, where both could answer. */
export function clashes(id: string, chord: string): CatalogEntry[] {
  const page = pageOf(id);
  return [...CATALOG, ...added()].filter((c) => {
    if (c.id === id || keysFor(c.id, c.keys).indexOf(chord) < 0 || byFocus(id, c.id) || pageFirst(id, c.id) || elementFirst(id, c.id)) return false;
    const other = pageOf(c.id);
    return !page || !other || page === other;
  });
}

/** Gives `id` the chord as its only shortcut and takes it from the others. */
export function assign(id: string, chord: string, defaults: string[] = [], title?: string) {
  takeFrom(clashes(id, chord), chord);
  setKeys(id, [chord], defaults, title);
}

const takeFrom = (others: CatalogEntry[], chord: string) =>
  others.forEach((c) => {
    if (!c.fixed) setKeys(c.id, keysFor(c.id, c.keys).filter((k) => k !== chord), c.keys, c.title);
  });

/**
 * Back to the shortcuts a command comes with, or all of them without `id`.
 * Another command may have been given one meanwhile: it loses it, so one press
 * never means two things. Returns those.
 */
export function resetKeys(id?: string, defaults: string[] = (id && commandInfo(id)?.keys) || []): CatalogEntry[] {
  const lost: CatalogEntry[] = [];
  if (id)
    defaults.map(normalChord).forEach((chord) => {
      const others = clashes(id, chord).filter((c) => !c.fixed);
      takeFrom(others, chord);
      lost.push(...others.filter((c) => !lost.some((l) => l.id === c.id)));
    });
  forgetKeys(id);
  return lost;
}
