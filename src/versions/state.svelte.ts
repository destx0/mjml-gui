/** What the version views show, set by their controller (controller.ts). */
import type { CommitFileDiff, FileStatus, GraphVersion, Tracking } from '../workspace/git';
import type { VersionsMissing } from './types';

/** The versions the graph shows: of every branch, of this one, or those that changed one file. */
export type GraphScope = 'all' | 'one' | 'file';

export class VersionsState {
  /** There is a repository. */
  on = $state(false);
  missing = $state.raw<VersionsMissing | null>(null);
  branch = $state('');
  /** Files that differ from the last version. */
  changes = $state.raw<FileStatus[]>([]);
  /** Changed files left out of the next version. */
  left = $state.raw<ReadonlySet<string>>(new Set());
  /** The next version's description, as typed so far. */
  message = $state('');
  saving = $state(false);
  /** The history is mahMail's own (the browser can't use `.git` in this folder). */
  own = $state(false);

  commits = $state.raw<GraphVersion[]>([]);
  head = $state<string | null>(null);
  /** The log was read at least once. */
  loaded = $state(false);
  scope = $state<GraphScope>('all');
  /** The file whose versions the graph shows (`scope: 'file'`). */
  path = $state<string | null>(null);
  /** The file open in the editor. */
  open = $state<string | null>(null);
  /** The branch beside its server's copy; null: it has none. */
  tracking = $state.raw<Tracking | null>(null);
  /** The version folded open; null: the uncommitted changes, '': none. */
  selected = $state<string | null>(null);
  /** The files each version changed (null: being read). */
  files = $state.raw<Record<string, CommitFileDiff[] | null>>({});
}
