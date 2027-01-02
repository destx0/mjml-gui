/**
 * What the palette lists for a query: commands, files, sections, classes,
 * text or a command's choices, ranked, grouped and marked. Pure (no DOM), so
 * it is tested on its own.
 */
import type { PaletteItem, PaletteMode } from '../core/palette';
import { Fields, match, wordsOf } from '../core/fuzzy';

export interface Row {
  item: PaletteItem;
  marks: [number, number][];
  /** The heading above it, when it starts a group. */
  heading?: string;
  /** Said at the right: its category, when the list isn't grouped by it. */
  note?: string;
  /** Found inside a command ("Theme › Nord"): the command's name. */
  parent?: string;
}

export const MODES: { mode: PaletteMode; label: string; placeholder: string; keys?: string }[] = [
  { mode: '', label: 'Files', placeholder: 'Go to a file, or type > for commands' },
  { mode: '>', label: 'Commands', placeholder: 'Run a command or change a setting' },
  { mode: '@', label: 'Sections', placeholder: 'Go to a section or element' },
  { mode: ':', label: 'Line', placeholder: 'Line number' },
  { mode: '#', label: 'Classes', placeholder: 'Find a CSS class' },
  { mode: '%', label: 'Text', placeholder: 'Search the text of every file' },
  { mode: '?', label: 'Help', placeholder: 'What can I type here?' },
];

/** "> save" → commands, "save". */
export function splitMode(text: string): { mode: PaletteMode; query: string } {
  const first = text.charAt(0) as PaletteMode;
  const known = !!first && MODES.some((m) => m.mode === first);
  return known ? { mode: first, query: text.slice(1).replace(/^\s+/, '') } : { mode: '', query: text };
}

/** "welcome:42" → "welcome", line 42. */
export function splitLine(query: string): { query: string; line: number } {
  const m = /^(.*?):(\d*)$/.exec(query);
  return m && m[1].trim() ? { query: m[1], line: Number(m[2]) || 0 } : { query, line: 0 };
}

interface Scored {
  row: Row;
  score: number;
  at: number;
  slip?: boolean;
}

/** Slips are forgiven only when nothing is written as typed. */
const sure = (list: Scored[]): Scored[] => (list.some((s) => !s.slip) ? list.filter((s) => !s.slip) : list);

const byScore = (a: Scored, b: Scored) => b.score - a.score || a.at - b.at;

const fieldsOf = (i: PaletteItem, category = i.category): Fields => ({ title: i.title, category, detail: i.detail, keywords: i.keywords });

/** The items matching `query`, best first; `bonus` lifts some of them. */
export function rank(items: PaletteItem[], query: string, bonus: (i: PaletteItem, at: number) => number = () => 0): Scored[] {
  const words = wordsOf(query);
  const out: Scored[] = [];
  items.forEach((item, at) => {
    const m = match(words, fieldsOf(item));
    if (m) out.push({ row: { item, marks: m.marks }, score: m.score + bonus(item, at), at, slip: m.slip });
  });
  return words.length ? sure(out).sort(byScore) : out;
}

/** Headings over a list already in group order. */
function headed(rows: Row[], groupOf: (r: Row) => string): Row[] {
  let last = '';
  return rows.map((r) => {
    const g = groupOf(r);
    const heading = g && g !== last ? g : undefined;
    if (g) last = g;
    return { ...r, heading };
  });
}

/** Same group together, groups in the order they first come. */
export function grouped(items: PaletteItem[], groupOf: (i: PaletteItem) => string): PaletteItem[] {
  const order: string[] = [];
  const by: Record<string, PaletteItem[]> = {};
  items.forEach((i) => {
    const g = groupOf(i);
    if (!by[g]) {
      by[g] = [];
      order.push(g);
    }
    by[g].push(i);
  });
  return order.reduce<PaletteItem[]>((all, g) => all.concat(by[g]), []);
}

/** The items with these ids, in this order. */
const pick = (items: PaletteItem[], ids: string[]) => ids.flatMap((id) => items.find((i) => i.id === id) ?? []);

export interface CommandList {
  commands: PaletteItem[];
  recent: string[];
  /** Starred: a group of their own on top, in the order they were starred. */
  favs?: string[];
  /** The choices of a `deep` command (null: not known yet). */
  choices: (c: PaletteItem) => PaletteItem[] | null;
}

/** What most people come for, wherever they are: offered until their own recent ones take over. */
const COMMON = ['rv.fix', 'rv.fine', 'rv.settle', 'rv.send', 'rv.switch', 'edit.insert', 'view.preview', 'view.client', 'export.menu', 'go.send', 'version.save', 'studio.add', 'studio.client', 'studio.format', 'png.add', 'project.new', 'project.open', 'app.theme'];
const FIRST = 6;

/** `>`: nothing typed, the recent ones, the common ones and then every group; else the best matches, choices included. */
export function commandRows(query: string, { commands, recent, favs = [], choices }: CommandList): Row[] {
  if (!wordsOf(query).length) {
    const starred = pick(commands, favs);
    const used = pick(commands, recent).filter((c) => !starred.includes(c));
    const common = COMMON.map((id) => commands.filter((c) => c.id === id && used.indexOf(c) < 0 && !starred.includes(c))[0])
      .filter(Boolean)
      .slice(0, Math.max(0, FIRST - used.length));
    const first = starred.concat(used, common);
    const rest = grouped(
      commands.filter((c) => first.indexOf(c) < 0),
      (c) => c.group || c.category || '',
    );
    return headed(
      first.map((item): Row => ({ item, marks: [], note: item.category })).concat(rest.map((item): Row => ({ item, marks: [] }))),
      (r) => (starred.includes(r.item) ? 'Favourites' : used.indexOf(r.item) >= 0 ? 'Recently used' : common.indexOf(r.item) >= 0 ? 'Common' : r.item.group || r.item.category || ''),
    );
  }
  return commandMatches(query, { commands, recent, favs, choices }).map((s) => s.row);
}

export function commandMatches(query: string, { commands, recent, favs = [], choices }: CommandList): Scored[] {
  const lift = (i: PaletteItem) => {
    const at = recent.indexOf(i.id);
    return (at < 0 ? 0 : Math.max(2, 9 - at)) + (favs.includes(i.id) ? 10 : 0);
  };
  const own = rank(commands, query, lift);
  own.forEach((s) => (s.row.note = s.row.item.category));
  let inside: Scored[] = [];
  const words = wordsOf(query);
  commands.forEach((c, n) => {
    if (!c.deep) return;
    (choices(c) || []).forEach((item, at) => {
      const m = match(words, fieldsOf(item, `${c.title} ${c.category || ''}`));
      if (m) inside.push({ row: { item, marks: m.marks, parent: c.title }, score: m.score - 7, at: 10000 + n * 1000 + at, slip: m.slip });
    });
  });
  // The command itself comes before what is inside it.
  inside = inside.filter((s) => s.score > 20);
  return sure(own.concat(inside)).sort(byScore);
}

export interface FileList extends CommandList {
  files: PaletteItem[];
  /** Files of the page on top get a head start. */
  here: string;
}

/** Nothing typed or a name: files, then the best few commands. */
export function fileRows(text: string, { files, here, ...cmds }: FileList): Row[] {
  const { query } = splitLine(text);
  if (!wordsOf(query).length) {
    // Starred commands are a keystroke away from here too.
    const starred = pick(files.concat(cmds.commands), cmds.favs ?? []);
    const used = pick(files, cmds.recent).filter((f) => !f.checked && !starred.includes(f));
    const rest = grouped(files.filter((f) => used.indexOf(f) < 0 && !starred.includes(f)), (f) => f.group || '');
    return headed(starred.concat(used, rest).map((item): Row => ({ item, marks: [], note: starred.includes(item) ? item.group || item.category : undefined })), (r) => (starred.includes(r.item) ? 'Favourites' : used.indexOf(r.item) >= 0 ? 'Recently opened' : r.item.group || ''));
  }
  const found = rank(files, query, (f) => (f.group === here ? 10 : 0) + (cmds.recent.indexOf(f.id) >= 0 ? 6 : 0) + (cmds.favs?.includes(f.id) ? 10 : 0) - (f.checked ? 8 : 0));
  const commands = commandMatches(query, cmds)
    .filter((s) => s.score > 40)
    .slice(0, found.length ? 6 : 30);
  const fileList = found.map((s): Row => ({ ...s.row, note: s.row.item.group }));
  const cmdList = commands.map((s): Row => s.row);
  // A command named so while files only half match goes first; what is inside a command never does.
  const first = commands.length && (!found.length || (!commands[0].row.parent && commands[0].score > found[0].score + 14));
  const sets: [string, Row[]][] = first ? [['Commands', cmdList], ['Files', fileList]] : [['Files', fileList], ['Commands', cmdList]];
  return sets.reduce<Row[]>((all, [name, rows]) => all.concat(rows.map((r, i) => ({ ...r, heading: i ? undefined : name }))), []);
}

/** Sections, classes and a command's choices: in their own order until something is typed. */
export function plainRows(query: string, items: PaletteItem[], filtered = false): Row[] {
  if (filtered || !wordsOf(query).length) return headed(items.map((item): Row => ({ item, marks: item.hit ? [item.hit] : [] })), (r) => r.item.group || '');
  return rank(items, query).map((s) => ({ ...s.row, note: s.row.item.group }));
}
