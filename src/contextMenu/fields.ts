/** What a field of the Design panel can do beyond Cut, Copy and Paste: nothing until the email editor is there. */
import type { MenuAt, MenuItem } from '../core/contextMenu';

let items: (at: MenuAt) => MenuItem[] = () => [];
export const emailFieldItems = (at: MenuAt): MenuItem[] => items(at);

/** Returns what takes them away again. */
export function provideFieldItems(next: (at: MenuAt) => MenuItem[]): () => void {
  items = next;
  return () => void (items === next && (items = () => []));
}
