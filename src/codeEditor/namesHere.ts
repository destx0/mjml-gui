/** What F2 renames at the cursor of an editor. */
import type { ProjectName } from './nameUses';

const namesHere = new WeakMap<object, () => ProjectName | null>();
export const nameHere = (ed: object): ProjectName | null => namesHere.get(ed)?.() ?? null;
/** `null`: its editor is gone. */
export const setNamesHere = (ed: object, get: (() => ProjectName | null) | null) => void (get ? namesHere.set(ed, get) : namesHere.delete(ed));
