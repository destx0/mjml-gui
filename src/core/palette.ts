/**
 * The command palette's registry: what each page can do, find and jump to,
 * told by the page itself (`providePlace`). A leaf module (no feature
 * imports), so any page may register and any button may open it; the palette
 * itself is src/palette.
 */
import type { UiIconName } from '../icons';

/** What the search field starts with. '' finds files; the others say what else to look through. */
export type PaletteMode = '' | '>' | '@' | ':' | '#' | '%' | '?';

/** One row: a command, a file, a section, a setting, a choice. */
export interface PaletteItem {
  /** Stable: recents, shortcuts and tests know the row by it. */
  id: string;
  title: string;
  /** After the title, quieter: a path, what it does. */
  detail?: string;
  /** Before the title when searching commands: Export, View, Theme… */
  category?: string;
  icon?: UiIconName;
  /** An icon of its own (an inbox's mark), instead of `icon`. */
  iconHtml?: string;
  /** Colours shown as the icon (themes, tints). */
  swatches?: string[];
  /** Heading this row goes under. */
  group?: string;
  /** Extra words to find it by. */
  keywords?: string;
  /** Default shortcuts (see src/palette/keys.ts), and whether the page itself already listens for them. */
  keys?: string[];
  native?: boolean;
  /** Its shortcut only counts then (which editor has the focus…). */
  keyWhen?: () => boolean;
  /** Needs the canvas or the page, not a text field, to have the focus. */
  canvas?: boolean;
  /** At the right: On, Off, 12 px, Everforest. */
  value?: string;
  /** The one in use (choices), or on (toggles). */
  checked?: boolean;
  danger?: boolean;
  /** Does it. With `keep`, the palette stays open and repaints (toggles). */
  run?: (query: string) => unknown;
  keep?: boolean;
  /** Opens a list of choices instead. */
  step?: () => PaletteStep;
  /** Its choices are found from the first list too ("Theme › Nord"). */
  deep?: boolean;
  /** While highlighted: try it (a theme). */
  preview?: () => void;
  /** What it looks like, shown beside the list once it stays highlighted; returns how to take it away. */
  peek?: (row: DOMRect, list: DOMRect) => () => void;
  /** → on the row: what else can be done with it. */
  actions?: () => PaletteItem[];
  /** Files: opens it at a line (`name:42`). */
  runAt?: (line: number) => unknown;
  /** Matched text in a line (text search): offsets of the hit within `title`. */
  hit?: [number, number];
}

/** A second list: the choices of a command. */
export interface PaletteStep {
  title: string;
  placeholder?: string;
  items: (query: string) => PaletteItem[] | Promise<PaletteItem[]>;
  /** The list is already filtered by `query`: show it as given. */
  filtered?: boolean;
  /** Said when there is nothing to choose from. */
  none?: string;
  /** Left without choosing: put back what a preview changed. */
  cancel?: () => void;
}

/** A page (or the app itself), and what the palette can do there. */
export interface Place {
  id: string;
  /** Where files, sections and commands from here rank: the page on top first. */
  priority: number;
  /** On screen now. */
  active: () => boolean;
  commands?: () => PaletteItem[];
  /** Files to open; `first`: this place's own come before the others'. */
  files?: () => PaletteItem[] | Promise<PaletteItem[]>;
  /** @ : sections, elements, headings. */
  symbols?: () => PaletteItem[] | Promise<PaletteItem[]>;
  symbolsHint?: string;
  /** # : CSS classes. */
  classes?: () => PaletteItem[] | Promise<PaletteItem[]>;
  classesHint?: string;
  /** : line number. */
  line?: { count: () => number; now: () => number; go: (line: number) => void };
  /** % : lines holding `query`. */
  text?: (query: string, alive: () => boolean) => Promise<PaletteItem[]>;
}

const places: Place[] = [];

/** Adds a place; call what it returns when the page goes. */
export function providePlace(place: Place): () => void {
  places.push(place);
  return () => {
    const i = places.indexOf(place);
    if (i >= 0) places.splice(i, 1);
  };
}

/** The places on screen, the one on top first. */
export const activePlaces = (): Place[] => places.filter((p) => p.active()).sort((a, b) => b.priority - a.priority);

/** Every command there is now; of two with one id, the top place's. */
export function availableCommands(): PaletteItem[] {
  const seen: Record<string, true> = {};
  const out: PaletteItem[] = [];
  activePlaces().forEach((p) =>
    (p.commands?.() || []).forEach((c) => {
      if (seen[c.id]) return;
      seen[c.id] = true;
      out.push(c);
    }),
  );
  return out;
}

/* ---------------- the palette itself (src/palette mounts it) ---------------- */

export interface PaletteHost {
  open: (mode?: PaletteMode, query?: string) => void;
  /** Straight into one command's choices. */
  openStep: (item: PaletteItem) => void;
  isOpen: () => boolean;
  close: () => void;
}

let host: PaletteHost | null = null;
export const setPaletteHost = (h: PaletteHost | null) => (host = h);
export const openPalette = (mode: PaletteMode = '', query = '') => host?.open(mode, query);
export const openPaletteStep = (item: PaletteItem) => host?.openStep(item);
export const hasPalette = () => !!host;
export const isPaletteOpen = () => !!host?.isOpen();
