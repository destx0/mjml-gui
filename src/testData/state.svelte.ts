/** What the test data panel shows, set by its controller (controller.ts). */
import type { CaseRow } from './dataSet';

export interface CoverState {
  total: number;
  /** The branches no case reaches, as written. */
  missed: string[];
}

export class TestDataState {
  /** Nothing to show data for (no file open). */
  empty = $state(true);
  cases = $state.raw<{ name: string; title?: string }[]>([]);
  active = $state(0);
  /** The XML file the cases came from; '' when they were written by hand. */
  source = $state('');
  /** The `#set` lines run before the email, for every case. */
  derived = $state('');
  /** What they come out as for this case. */
  rows = $state.raw<CaseRow[]>([]);
  derivedError = $state('');
  /** Why there are no cases. */
  problem = $state('');
  /** How many of them are still guesses. */
  guesses = $state(0);
  /** This case's own values. */
  values = $state.raw<Record<string, unknown>>({});
  /** The same, with a sample for everything the email reads and they lack. */
  filled = $state.raw<Record<string, unknown>>({});
  /** Goes up when another case or file is shown (the tree folds again). */
  shown = $state(0);
  /** Goes up when the email reads other variables (unused ones are dimmed). */
  usage = $state(0);
  /** What the email reads and the XML doesn't give (written by hand: a sample shows instead). */
  missing = $state.raw<string[]>([]);
  cover = $state.raw<CoverState | null>(null);
  /** Something takes a moment: its name. */
  busy = $state<'' | 'cover' | 'eml'>('');
  message = $state<{ text: string; error: boolean } | null>(null);
}

/** The email drawn with the data, on or off. */
export class PreviewSwitch {
  on = $state(false);
  constructor(readonly toggle: () => void) {}
}
