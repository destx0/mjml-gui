/** What the Design panel's settings are filed under: one icon each on its rail. */
import type { UiIconName } from '../icons';

export interface Category {
  id: string;
  label: string;
  /** Under its icon on the rail. */
  short?: string;
  icon: UiIconName;
}

/** A block's, in the order they stand. `content` takes the block's own icon. */
export const BLOCK_CATEGORIES = [
  { id: 'content', label: 'Content', icon: 'blocks' },
  { id: 'size', label: 'Size & spacing', short: 'Size', icon: 'layout' },
  { id: 'type', label: 'Text', icon: 'tText' },
  { id: 'look', label: 'Fill & border', short: 'Fill', icon: 'palette' },
  { id: 'show', label: 'When it shows', short: 'Shows', icon: 'eye' },
  { id: 'code', label: 'Class & attributes', short: 'Class', icon: 'code' },
] as const satisfies readonly Category[];

/** The whole email's, with nothing selected. */
export const EMAIL_CATEGORIES = [
  { id: 'inbox', label: 'Inbox', icon: 'mail' },
  { id: 'body', label: 'Email body', short: 'Body', icon: 'tBody' },
  { id: 'text', label: 'Text', icon: 'tText' },
  { id: 'dark', label: 'Dark mode', short: 'Dark', icon: 'moon' },
  { id: 'delivery', label: 'Delivery', icon: 'send' },
] as const satisfies readonly Category[];

export type BlockCategory = (typeof BLOCK_CATEGORIES)[number]['id'];
export type EmailCategory = (typeof EMAIL_CATEGORIES)[number]['id'];

const ALL: readonly Category[] = [...BLOCK_CATEGORIES, ...EMAIL_CATEGORIES];
export const categoryOf = (id: string): Category | undefined => ALL.find((c) => c.id === id);
/** Where a category stands among the others. */
export const categoryRank = (id: string): number => ALL.findIndex((c) => c.id === id);
