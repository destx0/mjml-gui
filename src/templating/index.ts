/**
 * Template language support (Velocity today). State is scoped per editor
 * instance via WeakMap (with a fallback slot for standalone calls/tests).
 */
import type { Editor } from 'grapesjs';
import { TemplateLanguage } from './types';
import { velocity } from './velocity';

export * from './types';

export const LANGUAGES: Record<string, TemplateLanguage> = { velocity };

/**
 * Where sample data for "Preview with data" lives. The workspace stores it
 * next to the email; on its own the editor keeps it in this browser.
 */
/** The open email's test data was saved. */
export const evTemplateData = 'template:data';

export interface TemplateDataStore {
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
  /** Changes when the data belongs to another email (reload then). */
  key(): string;
}

const LOCAL_KEY = 'mjml-template-data';
const localStore: TemplateDataStore = {
  async load() {
    try {
      return localStorage.getItem(LOCAL_KEY);
    } catch {
      return null;
    }
  },
  async save(text) {
    try {
      localStorage.setItem(LOCAL_KEY, text);
    } catch {}
  },
  key: () => 'local',
};

interface EditorTemplateState {
  language?: TemplateLanguage | null;
  store?: TemplateDataStore;
}

let defaultLanguage: TemplateLanguage | null = null;
let defaultStore: TemplateDataStore = localStore;
const editorStates = new WeakMap<Editor, EditorTemplateState>();
const stateOf = (editor: Editor): EditorTemplateState => {
  let st = editorStates.get(editor);
  if (!st) {
    st = {};
    editorStates.set(editor, st);
  }
  return st;
};

export const getTemplateLanguage = (editor?: Editor): TemplateLanguage | null => {
  if (editor) {
    const st = editorStates.get(editor);
    if (st && st.language !== undefined) return st.language;
  }
  return defaultLanguage;
};

export function setTemplateLanguage(lang: TemplateLanguage | string | null | false, editor?: Editor) {
  const resolved = typeof lang === 'string' ? LANGUAGES[lang] || null : lang || null;
  if (editor) stateOf(editor).language = resolved;
  else defaultLanguage = resolved;
}

/** Register another language (e.g. Handlebars) so `templateLanguage: 'id'` can pick it. */
export function registerTemplateLanguage(lang: TemplateLanguage) {
  LANGUAGES[lang.id] = lang;
}

export const getTemplateDataStore = (editor?: Editor): TemplateDataStore => {
  if (editor) {
    const st = editorStates.get(editor);
    if (st?.store) return st.store;
  }
  return defaultStore;
};

export function setTemplateDataStore(next: TemplateDataStore | null, editor?: Editor) {
  const resolved = next || localStore;
  if (editor) stateOf(editor).store = resolved;
  else defaultStore = resolved;
}
