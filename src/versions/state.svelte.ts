/** What the version views show, set by their controller (controller.ts). */
import type { CommitFileDiff, FileStatus, GraphVersion } from '../workspace/git';
import type { VersionsMissing } from './types';

export class VersionsState {
  /** There is a repository. */
  on = $state(false);
  missing = $state.raw<VersionsMissing | null>(null);
  branch = $state('');
  /** Files that differ from the last version. */
  changes = $state.raw<FileStatus[]>([]);
  /** The next version's description, as typed so far. */
  message = $state('');
  saving = $state(false);
  /** The history is mahMail's own (the browser can't use `.git` in this folder). */
  own = $state(false);

  commits = $state.raw<GraphVersion[]>([]);
  head = $state<string | null>(null);
  /** The log was read at least once. */
  loaded = $state(false);
  /** Every branch in the graph, or only the current one. */
  all = $state(true);
  /** The version folded open; null: the uncommitted changes, '': none. */
  selected = $state<string | null>(null);
  /** The files each version changed (null: being read). */
  files = $state.raw<Record<string, CommitFileDiff[] | null>>({});
}
