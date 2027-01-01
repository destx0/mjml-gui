/** What the projects screen shows, set by its controller (index.ts). */
import type { RecentFile } from '../../recent';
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
  /** The files last worked on, newest first. */
  recent = $state.raw<(RecentFile & { projectName: string })[]>([]);
  error = $state('');
  /** The project being made, by name: its files and first version take a moment, longer in a synced folder. */
  creating = $state('');
  /** The project being opened from here, by id: the list stays on screen, its card says so, until the email is there. */
  leaving = $state('');
}
