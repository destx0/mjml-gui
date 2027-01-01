/**
 * What was tried in the Inspector and isn't sent yet: per problem (or email)
 * and round, the code as it is now and how it differs. The files stay as they
 * are; the agent gets the differences.
 */
import { SvelteMap } from 'svelte/reactivity';
import type { Edit } from './types';

export interface Version {
  code: string;
  /** Elements taken out, by their key in `base`. */
  gone: ReadonlySet<string>;
  changes: Edit[];
}
export interface Draft extends Version {
  base: string;
  past: Version[];
  future: Version[];
}
export const drafts = new SvelteMap<string, Draft>();
export const draftKey = (id: string, round: number, t: number, problem?: string) => `${id}/${round}/${t}/${problem ?? ''}`;
export const triedIn = (key: string): Edit[] => drafts.get(key)?.changes ?? [];
