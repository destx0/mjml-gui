/**
 * Template language support (Velocity today). One language is active per
 * page; the editor plugin sets it from its `templateLanguage` option.
 */
import { TemplateLanguage } from './types';
import { velocity } from './velocity';

export * from './types';

export const LANGUAGES: Record<string, TemplateLanguage> = { velocity };

let current: TemplateLanguage | null = null;

export const getTemplateLanguage = () => current;

export function setTemplateLanguage(lang: TemplateLanguage | string | null | false) {
  current = typeof lang === 'string' ? LANGUAGES[lang] || null : lang || null;
}

/** Register another language (e.g. Handlebars) so `templateLanguage: 'id'` can pick it. */
export function registerTemplateLanguage(lang: TemplateLanguage) {
  LANGUAGES[lang.id] = lang;
}

/**
 * Where sample data for "Preview with data" lives. The workspace stores it
 * next to the email; on its own the editor keeps it in this browser.
 */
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

let store: TemplateDataStore = localStore;
export const getTemplateDataStore = () => store;
export function setTemplateDataStore(next: TemplateDataStore | null) {
  store = next || localStore;
}
