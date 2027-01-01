/** What git tells of a project's versions, and how it is asked: for the page and for the worker git runs in. */

/** Fallback git metadata folder when the browser's FSA blocklist rejects `.git`. */
export const FALLBACK_GIT_DIR = '.mahmail-history';

export interface Author {
  name: string;
  email: string;
}

export const DEFAULT_AUTHOR: Author = { name: 'mahMail', email: 'mahmail@localhost' };
export const DEFAULT_BRANCH = 'main';

export interface Version {
  oid: string;
  message: string;
  author: string;
  timestamp: number; // ms
  parents: string[];
}

export interface BranchRef {
  name: string;
  oid: string;
  current: boolean;
  /** A server's branch (`origin/main`), as of the last push or fetch. */
  remote?: boolean;
}

/** The branch beside its server's copy, as of the last push or fetch. */
export interface Tracking {
  /** `origin/main` */
  name: string;
  /** Versions the server doesn't have. */
  ahead: number;
  /** Versions of the server that aren't here. */
  behind: number;
}

export interface GraphVersion extends Version {
  /** Branch tips pointing at this commit. */
  refs: BranchRef[];
  /** Its real parent, where `parents` says what stands under it instead (one file's versions). */
  was?: string | null;
}

export interface CommitFileDiff {
  path: string;
  state: 'added' | 'modified' | 'deleted';
  before: string | null;
  after: string | null;
  binary: boolean;
}

export type FileState = 'added' | 'modified' | 'deleted' | 'unmodified';

export interface FileStatus {
  path: string;
  state: FileState;
}

export interface MergeConflict {
  path: string;
  ours: string;
  theirs: string;
}

/** What of a folder is versioned; without it, everything (a project). Plain data: it goes to the worker. */
export interface RepoScope {
  /** Files that are versioned, by path. */
  track?: RegExp;
  /** Folders neither read nor versioned (node_modules, build output…), by name. */
  skipDir?: RegExp;
}

/** What is asked with each call: it can change in Settings. */
export interface RepoContext {
  author: Author;
  scope?: RepoScope;
}
