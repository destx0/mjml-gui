/** What the version views need from the place they are shown in (a project, or Studio's folder). */
import type { UiIconName } from '../icons';
import type { CommitFileDiff, FileStatus, Repo } from '../workspace/git';

export interface VersionsNow {
  /** The project or folder: another one empties the views. */
  key: string;
  repo: Repo;
  branch: string;
  changes: FileStatus[];
}

/** Why there is nothing to version yet, and the way out of it. */
export interface VersionsMissing {
  text: string;
  button?: string;
  icon?: UiIconName;
  title?: string;
  run?: () => unknown;
}

export interface VersionsHost {
  read(): VersionsNow | null;
  missing?(): VersionsMissing | null;
  /** Edits not on disk yet are written. */
  flush(): Promise<unknown>;
  /** The files on disk are other ones now: read them again. */
  reload(): Promise<unknown>;
  /** Reads `changes` and `branch` again, then calls `changed()`. */
  refresh(): unknown;
  /** The graph is on screen (only then is the log read). */
  graphShown(): boolean;
  /** A file that can be drawn as an email. */
  isVisual(path: string): boolean;
  /** Its HTML at a version (null: as it is now); null when it isn't in it. */
  render(oid: string | null, path: string): Promise<string | null>;
  /** Opens a changed file in the editor; false: it has no editor. */
  open(path: string): unknown;
  /** The open file: where a comparison starts, and whose versions the graph shows. */
  currentPath(): string | undefined;
  /** What a version is called when nothing is typed. */
  suggest(): string;
  /** A version was saved or merged. */
  committed?(): void;
}

export interface VisualPair {
  before: { label: string; html: string | null };
  after: { label: string; html: string | null };
}

export type Side = 'ours' | 'theirs';
/** Files both branches changed: one side of each is kept. On the left ours, on the right theirs. */
export interface SideChoice {
  ours: string;
  theirs: string;
  label: string;
  done: (picks: Record<string, Side>) => void;
}

export interface DiffView {
  title: string;
  sub: string;
  diffs: CommitFileDiff[];
  path?: string;
  isVisual: (path: string) => boolean;
  pair: (path: string) => Promise<VisualPair>;
  action?: { label: string; primary?: boolean; run: (close: () => void) => void };
  choice?: SideChoice;
  /** It went, by whatever way. */
  closed?: () => void;
}

export interface PreviewView {
  title: string;
  sub: string;
  files: string[];
  path: string;
  render: (path: string) => Promise<string | null>;
  action?: { label: string; run: (close: () => void) => void };
}

export const leaf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export const LETTER: Record<string, string> = { added: 'A', modified: 'M', deleted: 'D' };
export const LETTER_TITLE: Record<string, string> = { added: 'New', modified: 'Changed', deleted: 'Deleted' };
export const LETTER_CLASS: Record<string, string> = { added: 'text-success', modified: 'text-warn', deleted: 'text-danger' };
