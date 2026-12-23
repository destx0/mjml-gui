/** What the projects screen shows, set by its controller (index.ts). */
import type { ProjectInfo } from '../../workspace';

export class HomeState {
  shown = $state(false);
  /** The workspace folder's name; empty before one is chosen (the welcome screen). */
  folder = $state('');
  /** A folder used before that needs permission again. */
  reopen = $state('');
  /** The shared library in place of the projects: its components, by file name, and its stylesheets' paths. */
  library = $state.raw<{ components: string[]; styles: string[] } | null>(null);
  /** Null while the folder is read. */
  projects = $state.raw<ProjectInfo[] | null>(null);
  error = $state('');
  /** A project is being made: its files and first version take a moment on a disk. */
  creating = $state(false);
}
