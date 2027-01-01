/**
 * Workspace = one folder the user picked. Each project is a subfolder with
 * its own git repo; `_library/` is the shared library (also a repo).
 *
 *   my-emails/
 *     acme-newsletters/
 *       .git/
 *       project.json        { name, createdAt }
 *       emails/Welcome.mah
 *       components/Footer.mah
 *       styles/*.css        tokens and text styles
 *       fonts.json          self-hosted web fonts
 *       assets/logo.png
 *     _library/             same layout, no emails
 */
import type { LibraryContext } from '../library/context';
import { componentTagFor } from '../mah/ast';
import { componentName } from '../mah/variants';
import { pref } from '../settings/preferences';
import { DEMO_DATA, DEMO_FONTS } from '../mah/editor/demoData';
import { WebFont, fontsFile, parseFontsFile } from '../webFonts';
import { Author, createRepo, DEFAULT_AUTHOR, FALLBACK_GIT_DIR, Repo } from './git';
import { diskOf } from './daemonFs';
import { copy, DirHandle, eachFew, exists, getFile, list, readText, readTextOr, readVersion, remove, rename, writeFile, writeVersion } from './fsa';

export const LIBRARY_ID = '_library';
export const EMAILS = 'emails';
export const COMPONENTS = 'components';
export const ASSETS = 'assets';
export const META_FILE = 'project.json';
/** The project's self-hosted web fonts (`{ "fonts": [WebFont…] }`). */
export const FONTS_FILE = 'fonts.json';
/** Emails and components keep their extension in their name (`Retirement.mah`). */
export const MAH_EXT = '.mah';
export const STYLES = 'styles';
export const isMahName = (name: string) => name.endsWith(MAH_EXT);
/** File name of an email/component name (the extension added when missing). */
const fileOf = (name: string) => (isMahName(name) ? name : `${name}${MAH_EXT}`);
/** Name without the .mah extension (sample data and display). */
export const baseName = (name: string) => (isMahName(name) ? name.slice(0, -MAH_EXT.length) : name);
/** Sample data for "Preview with data", next to its email: `Welcome.data.json`. */
export const DATA_EXT = '.data.json';
/** The stylesheet the ready-made components take their classes from. */
export const READY_MADE_STYLE = `${STYLES}/system.css`;
/** Component file names among files by project path. */
export const componentNamesIn = (files: Record<string, string>) =>
  Object.keys(files).flatMap((f) => (f.startsWith(`${COMPONENTS}/`) ? [f.slice(COMPONENTS.length + 1)] : []));
/** Only the example email's own: not among the ready-made components. */
const EXAMPLE_ONLY = new Set(['LegendItem.mah', 'PieChart.mah']);
/** The components every project starts with and Elements offers. */
export const readyMadeNames = (files: Record<string, string>) => componentNamesIn(files).filter((n) => !EXAMPLE_ONLY.has(n));
const STYLE_RE = /\.(s[ac]ss|css)$/i;
/** A stylesheet path must stay inside `styles/` (no `..`). */
const checkStylePath = (path: string) => {
  if (!path.startsWith(`${STYLES}/`) || path.split('/').includes('..') || !STYLE_RE.test(path)) throw new Error(`Not a stylesheet: ${path}`);
  return path;
};
/** Component names (`Footer.mah`) a `.mah` source uses: `<Footer>` tags and `<include src>`. */
export const mahIncludesIn = (src: string) => {
  const out = new Set<string>();
  Array.from(src.matchAll(/<include\b[^>]*\bsrc="([^"]+\.mah)"/g), (m) => out.add(m[1].slice(m[1].lastIndexOf('/') + 1)));
  Array.from(src.matchAll(/<([A-Z](?=[A-Za-z0-9]*[a-z])[A-Za-z0-9]*)(?=[\s/>])/g), (m) => out.add(`${m[1]}${MAH_EXT}`));
  return Array.from(out);
};

export interface ProjectMeta {
  name: string;
  createdAt: number;
  /** Lint settings: checks turned off and the project's own rules (compat/lintConfig.ts). */
  lint?: unknown;
  /** Saved special links (Unsubscribe, View in browser…) the link editor offers. */
  links?: unknown;
  /** Named show/hide conditions, and how new blocks look (library/projectSettings.ts). */
  conditions?: unknown;
  defaults?: unknown;
}

/** What a new project starts with. */
export type ProjectStart = 'demo' | 'empty';

export interface ProjectInfo {
  id: string;
  name: string;
  emails: string[];
  updatedAt: number;
  library: boolean;
}

/** A file/folder name from a display name (keeps spaces, drops path chars). */
export const safeName = (name: string) =>
  name
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80) || 'Untitled';

const slug = (name: string) =>
  safeName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'project';

export const STARTER_LIBRARY_STYLE = `/* Shared library styles, for every project in this workspace.
   Link as ../library/styles/global.css (or ../styles/global.css if not overridden locally),
   or start a project stylesheet with: @import "../library/styles/global.css"; */

:root {
  --brand-ink: #1f2d3d;
  --brand-muted: #5b6b7b;
  --brand-surface: #f4f5f7;
  --brand-accent: #0d99ff;
}
`;

/** Pick a name that isn't taken: "Name", "Name 2", "Name 3"… */
export function uniqueName(name: string, taken: string[], sep = ' ') {
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  const base = sep === ' ' ? name.replace(/\s+\d+$/, '') : name;
  for (let i = 2; ; i++) if (!lower.has(`${base}${sep}${i}`.toLowerCase())) return `${base}${sep}${i}`;
}

export function createProject(root: DirHandle, id: string, getAuthor: () => Author = () => DEFAULT_AUTHOR) {
  const dir = `/${id}`;
  const p = (...parts: string[]) => [dir, ...parts].join('/');
  const repo: Repo = createRepo(root, dir, () => ({ author: getAuthor() }));
  const assetUrls = new Map<string, string>();
  /** Every address a picture had here, to its path. */
  const assetPaths = new Map<string, string>();
  const setAssetUrl = (path: string, url: string) => {
    assetUrls.set(path, url);
    assetPaths.set(url, path);
  };
  /** The app's server has the folder: whole folders in one call. */
  const disk = diskOf(root);
  /** The files below `folder` with these endings, by path in the project; null where each folder has to be asked. */
  const scanned = async (folder: string, ext?: string[]) => {
    if (!disk) return null;
    const files = await disk.scan(p(folder), { ext, max: 20000 }).catch((err) => (err?.code === 'ENOENT' ? [] : Promise.reject(err)));
    return files.map((f) => ({ ...f, path: f.path.slice(id.length + 1) }));
  };

  const names = async (folder: string) => {
    try {
      return (await list(root, p(folder)))
        .filter((e) => e.kind === 'file' && e.name.endsWith(MAH_EXT))
        .map((e) => e.name);
    } catch {
      return [];
    }
  };

  const project = {
    id,
    dir,
    repo,
    isLibrary: id === LIBRARY_ID,

    async meta(): Promise<ProjectMeta> {
      try {
        return { name: id, createdAt: 0, ...JSON.parse((await readTextOr(root, p(META_FILE))) || '{}') };
      } catch {
        return { name: id, createdAt: 0 };
      }
    },
    async setMeta(patch: Partial<ProjectMeta>) {
      const next = { ...(await project.meta()), ...patch };
      await writeFile(root, p(META_FILE), `${JSON.stringify(next, null, 2)}\n`);
      return next;
    },

    /** Path of an email/component file inside the project (for git + VS Code). */
    emailPath: (name: string) => `${EMAILS}/${fileOf(name)}`,
    componentPath: (name: string) => `${COMPONENTS}/${fileOf(name)}`,

    /* ---------------- emails ---------------- */
    emails: () => names(EMAILS),
    readEmail: (name: string) => readText(root, p(EMAILS, fileOf(name))),
    writeEmail: (name: string, src: string) => writeFile(root, p(EMAILS, fileOf(name)), src),
    async renameEmail(from: string, to: string) {
      const others = (await project.emails()).filter((n) => n !== from).map(baseName);
      const finalName = `${uniqueName(safeName(baseName(to)), others)}${MAH_EXT}`;
      await rename(root, p(EMAILS, fileOf(from)), p(EMAILS, fileOf(finalName)));
      const data = (n: string) => p(project.dataPath('email', n));
      if (await exists(root, data(from))) await rename(root, data(from), data(finalName));
      return finalName;
    },
    async duplicateEmail(name: string) {
      const src = await project.readEmail(name);
      const base = uniqueName(`${baseName(name)} copy`, (await project.emails()).map(baseName));
      const copy = `${base}${MAH_EXT}`;
      await project.writeEmail(copy, src);
      const data = await project.readData('email', name);
      data != null && (await project.writeData('email', copy, data));
      return copy;
    },
    async deleteEmail(name: string) {
      await remove(root, p(EMAILS, fileOf(name)));
      if (await exists(root, p(project.dataPath('email', name)))) await remove(root, p(project.dataPath('email', name)));
    },

    /** A file's text and version, and what this page last wrote there itself. */
    readVersion: async (path: string) => {
      const found = await readVersion(root, p(path));
      return found && { ...found, own: !!found.rev && found.rev === disk?.ownRev(p(path)) };
    },
    /** Writes over that version only (see `writeVersion`). */
    writeVersion: (path: string, text: string, rev?: string) => writeVersion(root, p(path), text, rev),
    /** Writes a file over what this page last read of it: changed since by someone else, it throws `ECONFLICT`. */
    writeSeen: (path: string, text: string) => writeVersion(root, p(path), text, disk?.seenRev(p(path))),

    /* ---------------- sample data (template preview) ---------------- */
    dataPath: (kind: 'email' | 'component', name: string) => `${kind === 'email' ? EMAILS : COMPONENTS}/${baseName(name)}${DATA_EXT}`,
    readData: (kind: 'email' | 'component', name: string) => readTextOr(root, p(project.dataPath(kind, name))),
    writeData: (kind: 'email' | 'component', name: string, text: string) => writeFile(root, p(project.dataPath(kind, name)), text),

    /* ---------------- components ---------------- */
    components: () => names(COMPONENTS),
    readComponent: (name: string) => readText(root, p(COMPONENTS, fileOf(name))),
    writeComponent: (name: string, src: string) => writeFile(root, p(COMPONENTS, fileOf(name)), src),
    async createMahComponent(name: string, src = '<box>\n  <p>New component</p>\n  <content />\n</box>\n') {
      // A name its tag can have: without one it has no variants.
      const base = uniqueName(componentName(baseName(name)), (await project.components()).map(baseName), '');
      const finalName = `${base}${MAH_EXT}`;
      await project.writeComponent(finalName, src);
      return finalName;
    },
    deleteComponent: (name: string) => remove(root, p(COMPONENTS, fileOf(name))),
    /** Rename and update every reference in the project's emails and components. */
    async renameComponent(from: string, to: string) {
      const others = (await project.components()).filter((n) => n !== from).map(baseName);
      const finalName = `${uniqueName(safeName(baseName(to)), others)}${MAH_EXT}`;
      if (finalName === from) return from;
      await rename(root, p(COMPONENTS, fileOf(from)), p(COMPONENTS, fileOf(finalName)));
      const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(<include\\b[^>]*\\bsrc="[^"]*?/?)${esc}(")`, 'g');
      const fromTag = componentTagFor(from);
      const toTag = fromTag ? componentTagFor(finalName) : null;
      const update = async (folder: string, n: string) => {
        const path = p(folder, fileOf(n));
        const src = await readText(root, path);
        let next = src.replace(re, `$1${finalName.replace(/\$/g, '$$$$')}$2`);
        // `<Old …>` / `</Old>` → `<New …>`, or the include form when the new name can't be a tag.
        if (fromTag) {
          const tagRe = new RegExp(`<(/?)${fromTag}(?=[\\s/>])`, 'g');
          next = toTag
            ? next.replace(tagRe, `<$1${toTag}`)
            : next.replace(tagRe, (_m, slash: string) => (slash ? '</include' : `<include src="${folder === COMPONENTS ? '' : '../components/'}${finalName}"`));
        }
        next !== src && (await writeFile(root, path, next));
      };
      for (const n of await project.emails()) await update(EMAILS, n);
      for (const n of await project.components()) await update(COMPONENTS, n);
      return finalName;
    },
    /** Which emails use a component. */
    async usages(name: string) {
      const out: string[] = [];
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const tag = componentTagFor(name);
      const mahRe = new RegExp(`<include\\b[^>]*\\bsrc="[^"]*?/?${esc}"${tag ? `|<${tag}(?=[\\s/>])` : ''}`);
      for (const n of await project.emails()) {
        const src = await project.readEmail(n);
        if (mahRe.test(src)) out.push(n);
      }
      return out;
    },

    /* ---------------- .mah ---------------- */
    /** Text files a .mah document may read (components, stylesheets, emails), by project path. */
    async mahFiles(): Promise<Record<string, string>> {
      const out: Record<string, string> = {};
      if (disk) {
        const wanted = [EMAILS, COMPONENTS, STYLES].map((folder) => scanned(folder, folder === STYLES ? ['.css', '.scss', '.sass'] : [MAH_EXT]));
        const paths = (await Promise.all(wanted)).flat().map((f) => f!.path).filter((f) => f.startsWith(`${STYLES}/`) || f.split('/').length === 2);
        for (const f of await disk.readTexts(paths.map((path) => p(path)))) {
          const path = f.path.slice(id.length + 1);
          // Too big to come with the others.
          if (f.text !== undefined || f.code === 'ETOOBIG') out[path] = f.text ?? (await readText(root, p(path)));
        }
        return out;
      }
      const read = async (folder: string, keep: (n: string) => boolean) => {
        let entries: { kind: string; name: string }[] = [];
        try {
          entries = await list(root, p(folder));
        } catch {
          return;
        }
        for (const e of entries) {
          if (e.kind === 'directory' && folder === STYLES) await read(`${folder}/${e.name}`, keep);
          else if (e.kind === 'file' && keep(e.name)) out[`${folder}/${e.name}`] = await readText(root, p(folder, e.name));
        }
      };
      await read(EMAILS, isMahName);
      await read(COMPONENTS, isMahName);
      await read(STYLES, (n) => /\.(s[ac]ss|css)$/i.test(n));
      return out;
    },
    /** A blank .mah email, linking `styles/basic.css` (added when missing). */
    async createMahEmail(name: string, src?: string) {
      const { STARTER_BASIC, starterEmail } = await import('../mah/editor/starter');
      // The ready-made components bring their own classes: linked too, before the basics.
      const system = src === undefined && (await exists(root, p(READY_MADE_STYLE)));
      if (src === undefined && !(await exists(root, p('styles/basic.css')))) await writeFile(root, p('styles/basic.css'), STARTER_BASIC);
      const base = uniqueName(safeName(baseName(name)), (await project.emails()).map(baseName));
      const finalName = `${base}${MAH_EXT}`;
      await project.writeEmail(finalName, src ?? starterEmail(base, { width: pref('newEmailWidth'), stackAt: pref('newEmailStackAt'), lang: pref('newEmailLang').trim(), preheader: pref('newEmailPreheader'), styles: system ? [READY_MADE_STYLE] : [] }));
      return finalName;
    },
    /**
     * The ready-made components (`names`, with the ones they use; all of them
     * by default) and the stylesheets they need. Existing files are kept.
     * Resolves with the component names added.
     */
    async addReadyMade(names?: string[]): Promise<string[]> {
      const { MAH_DEMO_FILES } = await import('../mah/editor/demoFiles');
      const source = (name: string) => MAH_DEMO_FILES[`${COMPONENTS}/${name}`];
      const wanted = new Set(names ?? readyMadeNames(MAH_DEMO_FILES));
      // A Set visits what is added while it is walked.
      for (const name of wanted) mahIncludesIn(source(name) || '').forEach((n) => wanted.add(n));
      const added = new Set<string>();
      const component = (path: string) => (path.startsWith(`${COMPONENTS}/`) ? path.slice(COMPONENTS.length + 1) : '');
      const files = Object.entries(MAH_DEMO_FILES).filter(([path]) => (component(path) ? wanted.has(component(path)) : path.startsWith(`${STYLES}/`)));
      await eachFew(files, async ([path, text]) => {
        if (await exists(root, p(path))) return;
        await writeFile(root, p(path), text);
        if (component(path)) added.add(component(path));
      });
      return files.map(([path]) => component(path)).filter((name) => added.has(name));
    },
    /** The email a new project starts with: its components, styles, pictures and sample data (existing files are kept). */
    async createWelcome(wanted = 'Welcome') {
      const { WELCOME_FILES, WELCOME_IMAGES, WELCOME_DATA } = await import('../mah/editor/welcomeFiles');
      const files: [string, string | Blob][] = [
        ...Object.entries(WELCOME_FILES).filter(([path]) => !path.startsWith(`${EMAILS}/`)),
        ...Object.entries(WELCOME_IMAGES).map(([path, data]): [string, Blob] => [path, new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' })]),
      ];
      await eachFew(files, async ([path, data]) => {
        if (!(await exists(root, p(path)))) await writeFile(root, p(path), data);
      });
      const finalName = `${uniqueName(safeName(wanted), (await project.emails()).map(baseName))}${MAH_EXT}`;
      await project.writeEmail(finalName, WELCOME_FILES['emails/Welcome.mah']);
      await project.writeData('email', finalName, WELCOME_DATA);
      return finalName;
    },
    /** The Nest retirement email in .mah, with its components and styles (existing files are kept). */
    async createMahDemo(wanted = 'Retirement') {
      const { MAH_DEMO_FILES } = await import('../mah/editor/demoFiles');
      await project.addReadyMade(componentNamesIn(MAH_DEMO_FILES));
      const name = uniqueName(safeName(wanted), (await project.emails()).map(baseName));
      const finalName = `${name}${MAH_EXT}`;
      await project.writeEmail(finalName, MAH_DEMO_FILES['emails/Retirement.mah']);
      await project.writeData('email', finalName, DEMO_DATA);
      return finalName;
    },
    /* ---------------- stylesheets (styles/) ---------------- */
    /** Every stylesheet of the project by project path (`styles/system.css`, `styles/brand/x.css`…), sorted. */
    async stylesheets(): Promise<string[]> {
      const all = await scanned(STYLES, ['.css', '.scss', '.sass']);
      if (all) return all.map((f) => f.path).sort();
      const out: string[] = [];
      const walk = async (folder: string) => {
        let entries: { kind: string; name: string }[] = [];
        try {
          entries = await list(root, p(folder));
        } catch {
          return;
        }
        for (const e of entries) {
          if (e.kind === 'directory') await walk(`${folder}/${e.name}`);
          else if (STYLE_RE.test(e.name)) out.push(`${folder}/${e.name}`);
        }
      };
      await walk(STYLES);
      return out.sort();
    },
    readStylesheet: async (path: string) => readText(root, p(checkStylePath(path))),
    writeStylesheet: async (path: string, text: string) => writeFile(root, p(checkStylePath(path)), text.endsWith('\n') ? text : `${text}\n`),
    /** A new stylesheet in `styles/` (`.css`); resolves with its path. */
    async createStylesheet(name: string, text = '') {
      const raw = name.replace(/\\/g, '/').replace(/^styles\//i, '').trim();
      const parts = raw
        .split('/')
        .map((s) => s.trim())
        .filter((s) => s && s !== '.' && s !== '..')
        .map((s) => safeName(s).replace(/\s+/g, '-'));
      const leaf = parts.pop() || 'styles';
      const dir = parts.length ? `${STYLES}/${parts.join('/')}` : STYLES;
      const stem = leaf.replace(/\.(s[ac]ss|css)$/i, '') || 'styles';
      const prefix = `${dir}/`;
      const taken = (await project.stylesheets())
        .filter((s) => s.startsWith(prefix) && !s.slice(prefix.length).includes('/'))
        .map((s) => s.slice(prefix.length).replace(/\.(s[ac]ss|css)$/i, ''));
      const path = `${dir}/${uniqueName(stem, taken, '-')}.css`;
      await project.writeStylesheet(path, text || `/* ${stem} */\n`);
      return path;
    },
    /** Rename a stylesheet inside `styles/`, updating direct `<link href>` references in emails. */
    async renameStylesheet(from: string, to: string) {
      checkStylePath(from);
      const fromSlash = from.lastIndexOf('/');
      const fromDir = from.slice(0, fromSlash);
      const fromExt = /\.(s[ac]ss|css)$/i.exec(from)?.[0] || '.css';
      const raw = to.replace(/\\/g, '/').trim();
      const hasSlash = raw.includes('/');
      const cleaned = (hasSlash ? raw.replace(/^styles\//i, '') : raw)
        .split('/')
        .map((s) => s.trim())
        .filter((s) => s && s !== '.' && s !== '..')
        .map((s) => safeName(s).replace(/\s+/g, '-'));
      const leaf = cleaned.pop();
      if (!leaf) return from;
      const dir = hasSlash ? (cleaned.length ? `${STYLES}/${cleaned.join('/')}` : STYLES) : fromDir;
      const ext = /\.(s[ac]ss|css)$/i.exec(leaf)?.[0] || fromExt;
      const stem = leaf.replace(/\.(s[ac]ss|css)$/i, '') || 'styles';
      const prefix = `${dir}/`;
      const others = (await project.stylesheets())
        .filter((s) => s !== from && s.startsWith(prefix) && !s.slice(prefix.length).includes('/'))
        .map((s) => s.slice(prefix.length).replace(/\.(s[ac]ss|css)$/i, ''));
      const finalPath = `${dir}/${uniqueName(stem, others, '-')}${ext}`;
      checkStylePath(finalPath);
      if (finalPath === from) return from;
      await rename(root, p(from), p(finalPath));
      const oldRel = from.slice(STYLES.length + 1);
      const newRel = finalPath.slice(STYLES.length + 1);
      const esc = oldRel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(<link\\b[^>]*\\bhref="[^"]*?styles/)${esc}(")`, 'g');
      for (const n of await project.emails()) {
        const src = await project.readEmail(n);
        const next = src.replace(re, `$1${newRel.replace(/\$/g, '$$$$')}$2`);
        if (next !== src) await project.writeEmail(n, next);
      }
      return finalPath;
    },
    /** Copy a stylesheet from another project (e.g. shared library ↔ project). */
    async copyStylesheetFrom(from: { readStylesheet(path: string): Promise<string> }, path: string) {
      checkStylePath(path);
      const src = await from.readStylesheet(path);
      await project.writeStylesheet(path, src);
      return path;
    },
    deleteStylesheet: async (path: string) => remove(root, p(checkStylePath(path))),
    /** Emails and components that link a stylesheet (directly by `<link href>`). */
    async stylesheetUsages(path: string) {
      const file = path.slice(path.lastIndexOf('/') + 1);
      const out: string[] = [];
      for (const n of await project.emails()) {
        if (new RegExp(`<link\\b[^>]*href="[^"]*${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(await project.readEmail(n))) out.push(n);
      }
      return out;
    },

    /* ---------------- .mah components between projects (library) ---------------- */
    /**
     * Copy a `.mah` component and the components it includes from `from` into
     * this project. Existing files are kept unless `replace` names them.
     * Resolves with the names copied.
     */
    async copyMahComponentFrom(from: { readComponent(name: string): Promise<string> }, name: string, replace: string[] = []) {
      const own = new Set(await project.components());
      const queue = [name];
      const seen = new Set<string>();
      const copied: string[] = [];
      while (queue.length) {
        const next = queue.shift()!;
        if (seen.has(next)) continue;
        seen.add(next);
        if (own.has(next) && !replace.includes(next)) continue;
        const src = await from.readComponent(next).catch(() => null);
        if (src == null) continue;
        await project.writeComponent(next, src);
        copied.push(next);
        queue.push(...mahIncludesIn(src));
      }
      return copied;
    },

    /* ---------------- web fonts ---------------- */
    /**
     * The project's web fonts (`fonts.json`). Projects from before the file
     * existed get the demo's fonts their emails use.
     */
    async webFonts(): Promise<WebFont[]> {
      const text = await readTextOr(root, p(FONTS_FILE));
      if (text != null) return parseFontsFile(text);
      const sources: string[] = [];
      for (const n of await project.emails()) sources.push((await readTextOr(root, p(EMAILS, fileOf(n)))) || '');
      const all = sources.join('\n').toLowerCase();
      return DEMO_FONTS.filter((f) => all.includes(f.family.toLowerCase()));
    },
    async writeWebFonts(fonts: WebFont[]) {
      await writeFile(root, p(FONTS_FILE), fontsFile(fonts));
    },

    /* ---------------- assets ---------------- */
    async assets() {
      try {
        return (await list(root, p(ASSETS))).filter((e) => e.kind === 'file').map((e) => `${ASSETS}/${e.name}`);
      } catch {
        return [];
      }
    },
    /** Store an image; returns its project-relative path (`assets/name.png`). */
    async addAsset(file: File) {
      const existing = (await project.assets()).map((a) => a.slice(ASSETS.length + 1));
      const dot = file.name.lastIndexOf('.');
      const stem = safeName(dot > 0 ? file.name.slice(0, dot) : file.name);
      const ext = dot > 0 ? file.name.slice(dot).toLowerCase() : '';
      const taken = existing.map((n) => n.replace(/\.[^.]+$/, ''));
      const name = `${uniqueName(stem, taken)}${ext}`;
      const path = `${ASSETS}/${name}`;
      if (disk) setAssetUrl(path, disk.url(p(path), (await disk.write(p(path), file)).rev));
      else {
        await writeFile(root, p(path), file);
        setAssetUrl(path, URL.createObjectURL(file));
      }
      return path;
    },
    /** An address for every asset (the canvas resolves `assets/…` with these): the server's own, or a blob of the file. */
    async loadAssetUrls() {
      const all = await scanned(ASSETS);
      if (all) {
        const files = all.filter((f) => f.path.split('/').length === 2);
        const there = new Set(files.map((f) => f.path));
        for (const path of [...assetUrls.keys()]) there.has(path) || assetUrls.delete(path);
        for (const f of files) setAssetUrl(f.path, disk!.url(p(f.path), f.rev));
        return assetUrls;
      }
      for (const path of await project.assets()) {
        if (assetUrls.has(path)) continue;
        const file = await (await getFile(root, p(path))).getFile();
        setAssetUrl(path, URL.createObjectURL(file));
      }
      return assetUrls;
    },
    assetUrl: (path: string) => assetUrls.get(path),
    /** The picture an address of ours shows. */
    assetPathOf: (url: string) => assetPaths.get(url),
    releaseAssets() {
      if (!disk) assetUrls.forEach((url) => URL.revokeObjectURL(url));
      assetUrls.clear();
      assetPaths.clear();
    },

    /** Asset URLs and web fonts of this project, for the canvas and export. */
    async libraryContext(): Promise<LibraryContext> {
      await project.loadAssetUrls();
      return {
        assetUrl: (path) => assetUrls.get(path),
        assets: () => Array.from(assetUrls.keys()),
        webFonts: await project.webFonts(),
      };
    },

    /** Latest modification among the project's files (for "edited 2h ago"). */
    async updatedAt() {
      let latest = 0;
      if (disk) {
        const all = (await Promise.all([EMAILS, COMPONENTS, STYLES].map((folder) => scanned(folder)))).flat();
        return all.reduce((most, f) => Math.max(most, f!.mtime), 0);
      }
      for (const folder of [EMAILS, COMPONENTS, STYLES]) {
        try {
          for (const e of await list(root, p(folder))) {
            if (e.kind !== 'file') continue;
            const f = await (await getFile(root, p(folder, e.name))).getFile();
            latest = Math.max(latest, f.lastModified);
          }
        } catch {
          // folder missing
        }
      }
      return latest;
    },
  };
  return project;
}

export type Project = ReturnType<typeof createProject>;

export function createWorkspace(root: DirHandle, getAuthor?: () => Author) {
  const open = (id: string) => createProject(root, id, getAuthor);

  /** Being deleted, still on disk while it can be undone: not a project any more for anyone who asks. */
  const leaving = new Set<string>();

  const ws = {
    root,
    name: root.name,

    /** The project folders: those with project.json or emails/. */
    async projectIds(): Promise<string[]> {
      const folders = (await list(root)).filter((e) => e.kind === 'directory' && !e.name.startsWith('.') && e.name !== LIBRARY_ID && !leaving.has(e.name));
      const found = await Promise.all(folders.map(async ({ name }) => !!((await exists(root, `${name}/${META_FILE}`)) || (await exists(root, `${name}/${EMAILS}`)))));
      return folders.filter((_, i) => found[i]).map((e) => e.name);
    },

    /** What the projects screen shows of one. */
    async projectInfo(id: string): Promise<ProjectInfo> {
      const project = open(id);
      const [meta, emails, updatedAt] = await Promise.all([project.meta(), project.emails(), project.updatedAt()]);
      return { id, name: meta.name, emails, updatedAt, library: false };
    },

    async listProjects(): Promise<ProjectInfo[]> {
      const out = await Promise.all((await ws.projectIds()).map(ws.projectInfo));
      return out.sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
    },

    project: open,

    /** A project folder (project.json or emails/) — so an address never creates one. */
    async hasProject(id: string) {
      if (!id || id.startsWith('.') || /[\\/]/.test(id) || leaving.has(id)) return false;
      if (id === LIBRARY_ID) return true;
      return !!((await exists(root, `${id}/${META_FILE}`)) || (await exists(root, `${id}/${EMAILS}`)));
    },

    /**
     * A new project folder, with the ready-made components and their styles.
     * `demo` (the default) starts with a finished example email, `empty` with a
     * blank one. A name already in use gets a number. `onFolder` gets the
     * folder's name before anything is in it.
     */
    async createProject(name: string, opts: { start?: ProjectStart; onFolder?: (id: string) => void } = {}) {
      const taken = (await list(root)).map((e) => e.name);
      const id = uniqueName(slug(name), taken, '-');
      const project = open(id);
      opts.onFolder?.(id);
      const names = await Promise.all(taken.filter((n) => !n.startsWith('.')).map(async (n) => (await open(n).meta().catch(() => null))?.name || n));
      await project.setMeta({ name: uniqueName(safeName(name), names), createdAt: Date.now() });
      await project.addReadyMade();
      await ((opts.start ?? 'demo') === 'demo' ? project.createWelcome() : project.createMahEmail('Welcome'));
      // OS clutter (and fallback history dir when `.git` is blocked) never becomes a "change" to save.
      await writeFile(root, `/${id}/.gitignore`, `.DS_Store\nThumbs.db\ndesktop.ini\n${FALLBACK_GIT_DIR}/\n`);
      // History is a bonus: a folder that refuses it still makes a project (opening it tries again).
      try {
        await project.repo.init('Create project');
      } catch (err) {
        console.warn('[mahMail] project history could not be started', err);
      }
      return project;
    },

    async duplicateProject(id: string, onFolder?: (id: string) => void) {
      const src = open(id);
      const meta = await src.meta();
      const taken = (await list(root)).map((e) => e.name);
      const newId = uniqueName(`${id}-copy`, taken, '-');
      onFolder?.(newId);
      await copy(root, `/${id}`, `/${newId}`);
      const copyProject = open(newId);
      await copyProject.setMeta({ name: `${meta.name} copy` });
      return copyProject;
    },

    async deleteProject(id: string) {
      if (!id || id === LIBRARY_ID) throw new Error('Not a project');
      await remove(root, `/${id}`, true);
      leaving.delete(id);
    },

    /** Hides a project until `deleteProject`, or until it is wanted after all. */
    setLeaving(id: string, on: boolean) {
      if (!id || id === LIBRARY_ID) throw new Error('Not a project');
      on ? leaving.add(id) : leaving.delete(id);
    },

    /** The shared library (created on first use). */
    async library() {
      const lib = open(LIBRARY_ID);
      if (!(await exists(root, `/${LIBRARY_ID}/${META_FILE}`))) {
        await lib.setMeta({ name: 'Library', createdAt: Date.now() });
        await lib.writeStylesheet(`${STYLES}/global.css`, STARTER_LIBRARY_STYLE);
        await lib.repo.init('Create library');
      } else if (!(await lib.repo.isRepo())) {
        // Heal a library whose initial git init failed.
        await lib.repo.init('Create library');
      }
      return lib;
    },
  };
  return ws;
}

export type Workspace = ReturnType<typeof createWorkspace>;
