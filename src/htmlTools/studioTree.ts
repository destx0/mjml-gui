/**
 * Studio's file tree as `@pierre/trees` paths. Every email is a row at its own
 * level, with test data or without; one with data opens to its XML,
 * derived.vm and cases.
 *
 *   bad-bps.vm.html/
 *     APS-B001B.xml             22
 *     derived.vm                9 to check
 *     cases/
 *       APS-B001-Case1
 *       APS-B001B-Case2         previewing
 *   promo-1.vm
 *
 * An email alone in a folder of its name (bad-bps/bad-bps.vm.html, where its
 * data is kept on disk) shows without that folder.
 * Folder files keep their sub-folders; uploads go under "Added here/" when a
 * folder is open too. Pure (no DOM), so it's unit-tested on its own.
 */

export interface TreeDoc {
  id: string;
  name: string;
  /** Sub-folder inside the opened folder ('' at its root). */
  dir: string;
  kind: 'upload' | 'folder';
}

export interface TreeDocData {
  /** The XML's file name ("APS-B001B.xml"). */
  xmlName: string;
  /** Case labels, in order (none while the XML is empty or broken). */
  cases: string[];
}

export type EmailType = 'vm' | 'html';

export type TreeEntry =
  | { kind: 'doc'; id: string }
  | { kind: 'xml'; id: string }
  | { kind: 'derived'; id: string }
  | { kind: 'cases'; id: string }
  | { kind: 'case'; id: string; index: number }
  /** Files named alike with -1, -2… (a script's test cases), grouped. */
  | { kind: 'series'; count: number }
  /** The image library (last in the tree), its CID map, and its images. */
  | { kind: 'images' }
  | { kind: 'cidmap' }
  | { kind: 'image'; name: string }
  /** A folder on disk; `holds`: its emails are all Velocity, or all HTML. */
  | { kind: 'dir'; holds?: EmailType };

export interface StudioTree {
  /** Paths in display order; folders end with "/". */
  paths: string[];
  entries: Map<string, TreeEntry>;
  /** Doc id → its email file's path. */
  docPath: Map<string, string>;
  /** Doc id → its XML's path, derived.vm's path, and each case's path (by index). */
  xmlPath: Map<string, string>;
  derivedPath: Map<string, string>;
  casePaths: Map<string, string[]>;
  /** The image library's folder (when shown), optional cid-map.json, and each image's path by name (lower case). */
  imagesPath: string | null;
  cidMapPath: string | null;
  imagePaths: Map<string, string>;
  /** Path → display rank, for the tree's sort. */
  rank: Map<string, number>;
}

export const UPLOADS_DIR = 'Added here';
export const DERIVED_NAME = 'derived.vm';
export const IMAGES_DIR = 'Image library';
export const CID_MAP_FILE = 'cid-map.json';
const CASES_DIR = 'cases';

/** "promo-12.vm" → { stem: "promo", ext: ".vm" }: one of a numbered series (-1, _2, " 3"). */
export const seriesOf = (name: string) => {
  const m = /^(.*?[^\s_-])[\s_-](\d+)((?:\.[A-Za-z0-9]+)*)$/.exec(name);
  return m ? { stem: m[1], ext: m[3].toLowerCase() } : null;
};

/** "bad-bps.vm.html" → "bad-bps". */
export const stemOf = (name: string) => name.replace(/(\.(html?|vm|txt))+$/i, '') || name;
/** "promo.vm" and "promo.vm.html" are Velocity, "promo.html" is HTML. */
const typeOf = (name: string): EmailType | null => (/\.vm(\.html?)?$/i.test(name) ? 'vm' : /\.html?$/i.test(name) ? 'html' : null);
/** A folder named for a type is of that type, whatever is in it. */
const NAMED: Record<string, EmailType> = { vm: 'vm', velocity: 'vm', html: 'html', htm: 'html' };
/** A path segment can't hold "/". */
const seg = (s: string) => s.replace(/\//g, '∕').trim() || '—';
const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/**
 * `images`: the image library's names, shown last as "Image library/" when
 * `show` (it has images, or an email uses cid: images).
 */
export function buildStudioTree(
  docs: TreeDoc[],
  dataOf: (id: string) => TreeDocData | null,
  hasFolder: boolean,
  images: { names: string[]; show: boolean; showMap?: boolean } = { names: [], show: false },
): StudioTree {
  const paths: string[] = [];
  const entries = new Map<string, TreeEntry>();
  const docPath = new Map<string, string>();
  const xmlPath = new Map<string, string>();
  const derivedPath = new Map<string, string>();
  const casePaths = new Map<string, string[]>();
  const add = (path: string, entry: TreeEntry) => {
    if (entries.has(path)) return;
    paths.push(path);
    entries.set(path, entry);
  };
  const dirsAdded = new Set<string>();
  const addDirs = (base: string) => {
    let acc = '';
    base
      .split('/')
      .filter(Boolean)
      .forEach((part) => {
        acc += `${part}/`;
        if (!dirsAdded.has(acc)) {
          dirsAdded.add(acc);
          add(acc, { kind: 'dir' });
        }
      });
  };

  const folderDocs = docs.filter((d) => d.kind === 'folder');
  const uploads = docs.filter((d) => d.kind === 'upload');
  const clean = (dir: string) => dir.replace(/\/+$/, '');
  /** Where it shows: beside its folder rather than in it, when that folder is only its own. */
  const shownDir = new Map<string, string>();
  folderDocs.forEach((d) => {
    const dir = clean(d.dir);
    const parent = dir.slice(0, Math.max(0, dir.lastIndexOf('/')));
    const own =
      !!dir &&
      dir.slice(dir.lastIndexOf('/') + 1).toLowerCase() === stemOf(d.name).toLowerCase() &&
      !folderDocs.some((o) => o !== d && (`${clean(o.dir)}/`.startsWith(`${dir}/`) || (clean(o.dir) === parent && o.name.toLowerCase() === d.name.toLowerCase())));
    shownDir.set(d.id, own ? parent : dir);
  });
  const dirOf = (d: TreeDoc) => shownDir.get(d.id) ?? '';
  // Folders first (as on disk), then files by name.
  const ordered = [
    ...folderDocs.slice().sort((a, b) => natural(dirOf(a), dirOf(b)) || natural(a.name, b.name)),
    ...uploads.slice().sort((a, b) => natural(a.name, b.name)),
  ];
  // Names taken in each folder: a series' folder must not clash with a real one.
  const taken = new Map<string, Set<string>>();
  const takenIn = (base: string) => taken.get(base) || taken.set(base, new Set()).get(base)!;
  const baseOf = (d: TreeDoc) => (d.kind === 'upload' ? (hasFolder ? `${UPLOADS_DIR}/` : '') : dirOf(d) ? `${dirOf(d)}/` : '');
  ordered.forEach((d) => {
    const base = baseOf(d);
    // Sub-folder names and file names already used at this level.
    const parts = base.split('/').filter(Boolean);
    for (let i = 0; i < parts.length; i++) takenIn(parts.slice(0, i).map((p) => `${p}/`).join('')).add(parts[i].toLowerCase());
    takenIn(base).add(d.name.toLowerCase());
  });

  // Numbered series (promo-1.vm, promo-2.vm…): two or more in one folder group under their stem.
  const seriesKey = (d: TreeDoc) => {
    const s = seriesOf(d.name);
    return s ? `${baseOf(d)}\u0000${s.stem.toLowerCase()}\u0000${s.ext}` : null;
  };
  const seriesCount = new Map<string, number>();
  ordered.forEach((d) => {
    const k = seriesKey(d);
    if (k) seriesCount.set(k, (seriesCount.get(k) || 0) + 1);
  });
  const seriesDir = new Map<string, string>();
  ordered.forEach((d) => {
    const k = seriesKey(d);
    if (!k || (seriesCount.get(k) || 0) < 2 || seriesDir.has(k)) return;
    const base = baseOf(d);
    const names = takenIn(base);
    const stem = seg(seriesOf(d.name)!.stem);
    let name = stem;
    for (let i = 2; names.has(name.toLowerCase()); i++) name = `${stem} (${i})`;
    names.add(name.toLowerCase());
    seriesDir.set(k, `${base}${name}/`);
  });
  if (seriesDir.size) {
    // Names inside a series folder start fresh.
    ordered.forEach((d) => {
      const k = seriesKey(d);
      const dir = k && seriesDir.get(k);
      if (dir) takenIn(dir).add(d.name.toLowerCase());
    });
  }

  ordered.forEach((d) => {
    const k = seriesKey(d);
    const series = k ? seriesDir.get(k) : undefined;
    let base = baseOf(d);
    const data = dataOf(d.id);
    addDirs(base);
    if (series) {
      if (!entries.has(series)) add(series, { kind: 'series', count: seriesCount.get(k!)! });
      base = series;
    }
    const g = `${base}${seg(d.name)}${data ? '/' : ''}`;
    add(g, { kind: 'doc', id: d.id });
    docPath.set(d.id, g);
    if (!data) return;
    let xml = seg(data.xmlName || 'test-data.xml');
    if (xml === DERIVED_NAME) xml = `data-${xml}`;
    add(`${g}${xml}`, { kind: 'xml', id: d.id });
    xmlPath.set(d.id, `${g}${xml}`);
    add(`${g}${DERIVED_NAME}`, { kind: 'derived', id: d.id });
    derivedPath.set(d.id, `${g}${DERIVED_NAME}`);
    if (data.cases.length) {
      const c = `${g}${CASES_DIR}/`;
      add(c, { kind: 'cases', id: d.id });
      const used = new Set<string>();
      const list: string[] = [];
      data.cases.forEach((label, index) => {
        let name = seg(label);
        for (let k = 2; used.has(name.toLowerCase()); k++) name = `${seg(label)} (${k})`;
        used.add(name.toLowerCase());
        add(`${c}${name}`, { kind: 'case', id: d.id, index });
        list.push(`${c}${name}`);
      });
      casePaths.set(d.id, list);
    }
  });

  // What each folder holds, in its sub-folders too.
  const held = new Map<string, Set<EmailType | null>>();
  ordered.forEach((d) => {
    let acc = '';
    baseOf(d)
      .split('/')
      .filter(Boolean)
      .forEach((part) => {
        acc += `${part}/`;
        held.set(acc, (held.get(acc) ?? new Set()).add(typeOf(d.name)));
      });
  });
  held.forEach((types, path) => {
    const entry = entries.get(path);
    if (entry?.kind !== 'dir' || path === `${UPLOADS_DIR}/`) return;
    const holds = NAMED[path.slice(0, -1).split('/').pop()!.toLowerCase()] ?? (types.size === 1 ? [...types][0] : null);
    if (holds) entry.holds = holds;
  });

  // The image library, after everything else.
  let imagesPath: string | null = null;
  let cidMapPath: string | null = null;
  const imagePaths = new Map<string, string>();
  if (images.show || images.names.length || images.showMap) {
    let dir = `${IMAGES_DIR}/`;
    for (let n = 2; entries.has(dir); n++) dir = `${IMAGES_DIR} ${n}/`;
    imagesPath = dir;
    add(dir, { kind: 'images' });
    if (images.showMap) {
      cidMapPath = `${dir}${CID_MAP_FILE}`;
      add(cidMapPath, { kind: 'cidmap' });
    }
    images.names
      .slice()
      .sort(natural)
      .forEach((name) => {
        const p = `${dir}${seg(name)}`;
        if (entries.has(p)) return;
        add(p, { kind: 'image', name });
        imagePaths.set(name.toLowerCase(), p);
      });
  }

  // Display order: as built (uploads' folder, then the image library, last).
  const rank = new Map<string, number>();
  paths.forEach((p, i) => rank.set(p, i));
  if (hasFolder && rank.has(`${UPLOADS_DIR}/`)) rank.set(`${UPLOADS_DIR}/`, paths.length);
  if (imagesPath) rank.set(imagesPath, paths.length + 1);
  return { paths, entries, docPath, xmlPath, derivedPath, casePaths, imagesPath, cidMapPath, imagePaths, rank };
}

/** The tree's sort: the order `buildStudioTree` chose (folders may come without their "/"). */
export function compareByRank(rank: Map<string, number>) {
  const at = (p: string) => rank.get(p) ?? rank.get(`${p}/`) ?? rank.get(p.replace(/\/$/, '')) ?? Number.MAX_SAFE_INTEGER;
  return (a: { path: string; basename: string }, b: { path: string; basename: string }) => at(a.path) - at(b.path) || natural(a.basename, b.basename);
}

/** Entry for a path as the tree hands it back (folders may lack the "/"). */
export const entryAt = (t: StudioTree, path: string) => t.entries.get(path) ?? t.entries.get(`${path}/`) ?? null;
