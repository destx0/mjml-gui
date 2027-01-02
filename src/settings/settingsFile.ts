/**
 * A settings file, read and checked as a whole: `parseSettingsFile` returns
 * everything it holds or throws, so an import never stops half way.
 */
import { isIconPackId } from '../icons';
import { LAYOUT_PREFIX, parseLayout } from '../ui/dock/store';
import { isLookId } from '../ui/looks';
import { isKnownThemeId } from '../ui/theme';
import { parseViewsState } from '../workspace/views/store';

const isOurs = (k: string) => ['mahmail', 'mah-', 'mjml-'].some((p) => k.startsWith(p));

/** Work in progress, and a broken copy put aside: never in a settings file, in or out, and no reset takes it. */
const PRIVATE = ['mahmail.code.drafts', 'mahmail.views.broken'];
/** One per file added to Studio: what wasn't saved yet when the page went away (htmlTools/studio/uploadSaves). */
const UNSAVED = 'mahmail.studio.unsaved.';
export const isPrivate = (k: string) => PRIVATE.includes(k) || k.startsWith(UNSAVED);

/** Work kept in localStorage, not a preference: only its own Clear takes it. */
const CONTENT = ['mahmail.code.pins', 'mahmail.studio.data', 'mahmail.studio.pins', 'mahmail.imageLibrary.cidMap', 'mjml-template-data'];
/** Reset takes it, and so does an import that doesn't have it. */
export const isPreference = (k: string) => isOurs(k) && !isPrivate(k) && !CONTENT.includes(k);
export { isOurs };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Those whose value means something here only in one shape. */
const CHECKS: Record<string, (v: unknown) => boolean> = {
  'mahmail.keys': (v) => isObject(v) && (v.own === undefined || isObject(v.own)),
  'mahmail.layouts': (v) => isObject(v) && v.v === 1 && Array.isArray(v.custom),
  'mahmail.views': (v) => !!parseViewsState(v),
};
/** Those that are one word, not JSON. */
const WORDS: Record<string, (v: string) => boolean> = {
  'mjml-theme': (v) => v === 'light' || v === 'dark' || v === 'system' || isKnownThemeId(v),
  'mahmail.look': isLookId,
  'mahmail.iconPack': isIconPackId,
};
const OBJECTS = [
  'mahmail.app.prefs',
  'mahmail.views.prefs',
  'mahmail.studio',
  'mahmail.studio.status',
  'mahmail.studio.tree',
  'mahmail.emulators',
  'mahmail.htmlTools',
  'mahmail.finalTouch',
  'mahmail.outlookWorker',
  'mahmail.palette',
  'mahmail.teach',
  'mahmail.design.folds',
  'mahmail.elements.recent',
  'mahmail-compat-settings',
  'mah-png-fixer',
  'mah-png-fixer-rails',
];

function isValid(key: string, text: string): boolean {
  if (CONTENT.includes(key)) return true;
  if (WORDS[key]) return WORDS[key](text);
  const check = CHECKS[key] ?? (key.startsWith(`${LAYOUT_PREFIX}.`) ? (v: unknown) => !!parseLayout(v) : OBJECTS.includes(key) || key.startsWith('mahmail.tabs.') ? isObject : null);
  // Any other: whole, when it is JSON at all.
  if (!check && !/^\s*[[{]/.test(text)) return true;
  try {
    const value = JSON.parse(text);
    return !check || check(value);
  } catch {
    return false;
  }
}

/** What a settings file holds, by key. Throws, with the reason, when any of it is broken. */
export function parseSettingsFile(text: string): Record<string, string> {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('the file is damaged (not JSON)');
  }
  if (!isObject(file) || !isObject(file.storage) || (file.app !== undefined && file.app !== 'mahmail')) throw new Error('not a mahMail settings file');
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(file.storage)) {
    if (!isOurs(k) || isPrivate(k)) continue;
    if (typeof v !== 'string' || !isValid(k, v)) throw new Error(`“${k}” in the file is damaged. Nothing was changed.`);
    out[k] = v;
  }
  // Nothing in it means every default, but only mahMail's own file can say so.
  if (!Object.keys(out).length && file.app !== 'mahmail') throw new Error('not a mahMail settings file');
  return out;
}
