/** The app's commands as menu items: what can't be done now isn't there, and its shortcut is shown. */
import { type MenuItem, SEP, tidy } from '../core/contextMenu';
import { type PaletteItem, availableCommands, openPalette, openPaletteStep } from '../core/palette';
import type { UiIconName } from '../icons';
import type { CommandId } from '../palette/catalog';
import { chordText, keysFor } from '../palette/keys';

/** A command (with a shorter name for the menu), a line between, a list of more, or an item. */
export type Entry = CommandId | '-' | [CommandId, string] | { sub: string; icon?: UiIconName; list: Entry[] } | MenuItem | null | false | undefined;

const itemOf = (c: PaletteItem, label = c.title): MenuItem => {
  const keys = keysFor(c.id, c.keys)[0];
  return {
    label: c.step && !/…$/.test(label) ? `${label}…` : label,
    icon: c.icon,
    hint: keys ? chordText(keys) : undefined,
    // Only what is on: an empty box beside the others says nothing.
    checked: c.checked || undefined,
    danger: c.danger,
    run: () => (c.step ? openPaletteStep(c) : c.run?.('')),
  };
};

/** Those of `list` that work now. */
export function commandItems(list: Entry[], now = availableCommands()): MenuItem[] {
  const by = new Map(now.map((c) => [c.id, c]));
  return tidy(
    list.map((e): MenuItem | null => {
      if (!e) return null;
      if (e === '-') return SEP;
      if (typeof e === 'string' || Array.isArray(e)) {
        const [id, label] = Array.isArray(e) ? e : [e];
        const c = by.get(id);
        return c ? itemOf(c, label) : null;
      }
      if (!('sub' in e)) return e;
      const items = commandItems(e.list, now);
      return items.length ? { label: e.sub, icon: e.icon, items } : null;
    }),
  );
}

/** A command's choices as a list beside it (only for lists that are there at once). */
export function choicesOf(id: CommandId, label: string, now = availableCommands()): MenuItem | null {
  const c = now.find((x) => x.id === id);
  if (!c?.step) return null;
  const got = c.step().items('');
  if (!Array.isArray(got)) return itemOf(c, label);
  let group = '';
  const items = got
    .filter((i) => i.run)
    .flatMap((i): MenuItem[] => {
      const row: MenuItem = { label: i.title, checked: i.checked || undefined, icon: i.iconHtml ? undefined : i.icon, iconHtml: i.iconHtml, run: () => i.run!('') };
      if (!i.group || i.group === group) return [row];
      group = i.group;
      return [{ label: group, heading: true }, row];
    });
  return items.length ? { label, icon: c.icon, items } : null;
}

export const ALL_COMMANDS = (): MenuItem => ({ label: 'All commands…', icon: 'more', hint: chordText(keysFor('palette.commands', ['Mod+Shift+P'])[0] || ''), run: () => openPalette('>') });
