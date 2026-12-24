/**
 * The files last worked on, newest first, for "Continue" on the projects
 * screen. Kept in this browser, apart for each workspace folder.
 */
import type { OpenFile } from './session';

export interface RecentFile extends OpenFile {
  project: string;
  at: number;
}

const KEY = 'mjml-recent-files';
const MAX = 12;

type Store = Record<string, RecentFile[]>;

function load(): Store {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

export const recentFiles = (folder: string): RecentFile[] => (Array.isArray(load()[folder]) ? load()[folder] : []);

export function rememberFile(folder: string, project: string, file: OpenFile) {
  const all = load();
  const rest = recentFiles(folder).filter((r) => !(r.project === project && r.kind === file.kind && r.name === file.name));
  all[folder] = [{ project, kind: file.kind, name: file.name, at: Date.now() }, ...rest].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Full or blocked: nothing to continue with, no harm.
  }
}
