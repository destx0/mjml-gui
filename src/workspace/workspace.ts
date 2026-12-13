/**
 * Workspace = one folder the user picked. Each project is a subfolder with
 * its own git repo; `_library/` is the shared library (also a repo).
 *
 *   my-emails/
 *     acme-newsletters/
 *       .git/
 *       project.json        { name, createdAt }
 *       emails/Welcome.mjml
 *       components/Pricing card.mjml
 *       presets.mjml        <mj-class> definitions (+ text style meta)
 *       assets/logo.png
 *     _library/             same layout, no emails
 */
import { componentFile, LibraryContext, parseComponentFile, parseBrandColors, parsePresetMeta, parsePresetsFile, Preset, presetsFile, presetsMeta, presetsToClasses, listPresets } from '../library/context';
import { STARTER_TEXT_STYLES } from './starterStyles';
import { componentTagFor } from '../mah/ast';
import { DEMO_BRAND_COLORS, DEMO_DATA, DEMO_EMAIL, DEMO_FONTS, DEMO_FOOTER, DEMO_FOOTER_NAME, DEMO_PRESETS } from './demoEmail';
import { WebFont, fontsFile, parseFontsFile } from '../webFonts';
import { Author, createRepo, FALLBACK_GIT_DIR, Repo } from './git';
import { copy, DirHandle, exists, getFile, list, readText, readTextOr, remove, rename, writeFile } from './fsa';

export const LIBRARY_ID = '_library';
export const EMAILS = 'emails';
export const COMPONENTS = 'components';
export const ASSETS = 'assets';
export const PRESETS_FILE = 'presets.mjml';
export const META_FILE = 'project.json';
/** The project's self-hosted web fonts (`{ "fonts": [WebFont…] }`). */
export const FONTS_FILE = 'fonts.json';
const EXT = '.mjml';
/** .mah files keep their extension in their name (`Retirement.mah`); MJML names have none. */
export const MAH_EXT = '.mah';
export const STYLES = 'styles';
export const isMahName = (name: string) => name.endsWith(MAH_EXT);
/** File name of an email/component name. */
const fileOf = (name: string) => (isMahName(name) ? name : `${name}${EXT}`);
/** Name without the .mah extension (sample data and display). */
export const baseName = (name: string) => (isMahName(name) ? name.slice(0, -MAH_EXT.length) : name);
/** Sample data for "Preview with data", next to its email: `Welcome.data.json`. */
export const DATA_EXT = '.data.json';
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
}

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

export const STARTER_EMAIL = `<mjml>
  <mj-head>
    <mj-title>New email</mj-title>
  </mj-head>
  <mj-body background-color="#f4f5f7">
    <mj-section padding="32px 24px 8px">
      <mj-column>
        <mj-text font-size="28px" font-weight="700" line-height="36px" color="#1f2d3d">Hello there</mj-text>
        <mj-text font-size="16px" line-height="24px" color="#5b6b7b">Start writing your email. Drag elements in from Elements, or select anything to edit it in Design.</mj-text>
        <mj-button background-color="#1f2d3d" border-radius="6px" href="#" align="left">Call to action</mj-button>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>
`;

export const STARTER_LIBRARY_STYLE = `// Shared library global styles — available across every project in this workspace.
// Link as ../library/styles/global.scss (or ../styles/global.scss if not overridden locally),
// or import from a project stylesheet with: @use '../library/styles/global' as *;

$brand-ink: #1f2d3d !default;
$brand-muted: #5b6b7b !default;
$brand-surface: #f4f5f7 !default;
$brand-accent: #0d99ff !default;
`;

/** Pick a name that isn't taken: "Name", "Name 2", "Name 3"… */
export function uniqueName(name: string, taken: string[], sep = ' ') {
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  const base = sep === ' ' ? name.replace(/\s+\d+$/, '') : name;
  for (let i = 2; ; i++) if (!lower.has(`${base}${sep}${i}`.toLowerCase())) return `${base}${sep}${i}`;
}

export function createProject(root: DirHandle, id: string, getAuthor?: () => Author) {
  const dir = `/${id}`;
  const p = (...parts: string[]) => [dir, ...parts].join('/');
  const repo: Repo = createRepo(root, dir, getAuthor);
  const assetUrls = new Map<string, string>();

  const names = async (folder: string) => {
    try {
      return (await list(root, p(folder)))
        .filter((e) => e.kind === 'file' && (e.name.endsWith(EXT) || e.name.endsWith(MAH_EXT)))
        .map((e) => (e.name.endsWith(EXT) ? e.name.slice(0, -EXT.length) : e.name));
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
    async createEmail(name: string, src = STARTER_EMAIL) {
      // Base names are unique across formats (sample data is keyed by them).
      const finalName = uniqueName(safeName(name), (await project.emails()).map(baseName));
      await project.writeEmail(finalName, src);
      return finalName;
    },
    /** The demo email, with its sample data, footer component and presets (added when missing). */
    async createDemoEmail(name = 'Demo') {
      const own = await project.presets();
      const missing = DEMO_PRESETS.filter((d) => !own.some((o) => o.name === d.name));
      // The Nest palette joins the project's brand colors.
      const colors = await project.brandColors();
      const brand = [...colors, ...DEMO_BRAND_COLORS.filter((c) => !colors.some((x) => x.toLowerCase() === c.toLowerCase()))];
      (missing.length || brand.length !== colors.length) && (await project.writePresets([...own, ...missing], brand));
      if (!(await project.components()).includes(DEMO_FOOTER_NAME)) await project.createComponent(DEMO_FOOTER_NAME, 'section', DEMO_FOOTER);
      // The demo's brand fonts join the project's fonts.json.
      const fonts = await project.webFonts();
      const addFonts = DEMO_FONTS.filter((d) => !fonts.some((f) => f.family === d.family));
      addFonts.length && (await project.writeWebFonts([...fonts, ...addFonts]));
      const finalName = await project.createEmail(name, DEMO_EMAIL);
      await project.writeData('email', finalName, DEMO_DATA);
      return finalName;
    },
    async renameEmail(from: string, to: string) {
      const wanted = isMahName(from) && !isMahName(to) ? `${safeName(to)}${MAH_EXT}` : safeName(to);
      const others = (await project.emails()).filter((n) => n !== from).map(baseName);
      const finalName = isMahName(wanted) ? `${uniqueName(baseName(wanted), others)}${MAH_EXT}` : uniqueName(wanted, others);
      await rename(root, p(EMAILS, fileOf(from)), p(EMAILS, fileOf(finalName)));
      const data = (n: string) => p(project.dataPath('email', n));
      if (await exists(root, data(from))) await rename(root, data(from), data(finalName));
      return finalName;
    },
    async duplicateEmail(name: string) {
      const src = await project.readEmail(name);
      const base = uniqueName(`${baseName(name)} copy`, (await project.emails()).map(baseName));
      const copy = isMahName(name) ? `${base}${MAH_EXT}` : base;
      await project.writeEmail(copy, src);
      const data = await project.readData('email', name);
      data != null && (await project.writeData('email', copy, data));
      return copy;
    },
    async deleteEmail(name: string) {
      await remove(root, p(EMAILS, fileOf(name)));
      if (await exists(root, p(project.dataPath('email', name)))) await remove(root, p(project.dataPath('email', name)));
    },

    /* ---------------- sample data (template preview) ---------------- */
    dataPath: (kind: 'email' | 'component', name: string) => `${kind === 'email' ? EMAILS : COMPONENTS}/${baseName(name)}${DATA_EXT}`,
    readData: (kind: 'email' | 'component', name: string) => readTextOr(root, p(project.dataPath(kind, name))),
    writeData: (kind: 'email' | 'component', name: string, text: string) => writeFile(root, p(project.dataPath(kind, name)), text),

    /* ---------------- components ---------------- */
    components: () => names(COMPONENTS),
    readComponent: (name: string) => readText(root, p(COMPONENTS, fileOf(name))),
    writeComponent: (name: string, src: string) => writeFile(root, p(COMPONENTS, fileOf(name)), src),
    async createComponent(name: string, level: 'section' | 'content', fragment: string) {
      const finalName = uniqueName(safeName(name), (await project.components()).map(baseName));
      await project.writeComponent(finalName, componentFile(finalName, level, fragment));
      return finalName;
    },
    async createMahComponent(name: string, src = '<box>\n  <p>New component</p>\n  <content />\n</box>\n') {
      const base = uniqueName(safeName(baseName(name)), (await project.components()).map(baseName));
      const finalName = `${base}${MAH_EXT}`;
      await project.writeComponent(finalName, src);
      return finalName;
    },
    deleteComponent: (name: string) => remove(root, p(COMPONENTS, fileOf(name))),
    /** Rename and update every reference in the project's emails and components. */
    async renameComponent(from: string, to: string) {
      const others = (await project.components()).filter((n) => n !== from).map(baseName);
      const finalName = isMahName(from) ? `${uniqueName(safeName(baseName(to)), others)}${MAH_EXT}` : uniqueName(safeName(to), others);
      if (finalName === from) return from;
      await rename(root, p(COMPONENTS, fileOf(from)), p(COMPONENTS, fileOf(finalName)));
      const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = isMahName(from)
        ? new RegExp(`(<include\\b[^>]*\\bsrc="[^"]*?/?)${esc}(")`, 'g')
        : new RegExp(`(<mj-component\\b[^>]*\\bref=")${esc}(")`, 'g');
      const fromTag = isMahName(from) ? componentTagFor(from) : null;
      const toTag = fromTag ? componentTagFor(finalName) : null;
      const update = async (folder: string, n: string) => {
        if (isMahName(from) !== isMahName(n)) return;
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
      const tag = isMahName(name) ? componentTagFor(name) : null;
      const mahRe = new RegExp(`<include\\b[^>]*\\bsrc="[^"]*?/?${esc}"${tag ? `|<${tag}(?=[\\s/>])` : ''}`);
      for (const n of await project.emails()) {
        const src = await project.readEmail(n);
        if (isMahName(name) ? mahRe.test(src) : src.includes(`ref="${name}"`)) out.push(n);
      }
      return out;
    },

    /* ---------------- .mah ---------------- */
    /** Text files a .mah document may read (components, stylesheets, emails), by project path. */
    async mahFiles(): Promise<Record<string, string>> {
      const out: Record<string, string> = {};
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
    /** A blank .mah email, linking `styles/basic.scss` (added when missing). */
    async createMahEmail(name: string, src?: string) {
      const { STARTER_BASIC, starterEmail } = await import('../mah/editor/starter');
      if (src === undefined && !(await exists(root, p('styles/basic.scss')))) await writeFile(root, p('styles/basic.scss'), STARTER_BASIC);
      const base = uniqueName(safeName(baseName(name)), (await project.emails()).map(baseName));
      const finalName = `${base}${MAH_EXT}`;
      await project.writeEmail(finalName, src ?? starterEmail(base));
      return finalName;
    },
    /** The Nest retirement email in .mah, with its components and styles (existing files are kept). */
    async createMahDemo(wanted = 'Retirement') {
      const { MAH_DEMO_FILES } = await import('../mah/editor/demoFiles');
      for (const [path, text] of Object.entries(MAH_DEMO_FILES)) {
        if (path.startsWith(`${EMAILS}/`)) continue;
        if (!(await exists(root, p(path)))) await writeFile(root, p(path), text);
      }
      const name = uniqueName(safeName(wanted), (await project.emails()).map(baseName));
      const finalName = `${name}${MAH_EXT}`;
      await project.writeEmail(finalName, MAH_DEMO_FILES['emails/Retirement.mah']);
      await project.writeData('email', finalName, DEMO_DATA);
      return finalName;
    },
    /* ---------------- stylesheets (styles/) ---------------- */
    /** Every stylesheet of the project by project path (`styles/system.scss`, `styles/brand/_x.scss`…), sorted. */
    async stylesheets(): Promise<string[]> {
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
    /** A new stylesheet in `styles/` (`.scss` unless the name says `.css`/`.sass`); resolves with its path. */
    async createStylesheet(name: string, text = '') {
      const raw = name.replace(/\\/g, '/').replace(/^styles\//i, '').trim();
      const parts = raw
        .split('/')
        .map((s) => s.trim())
        .filter((s) => s && s !== '.' && s !== '..')
        .map((s) => safeName(s).replace(/\s+/g, '-'));
      const leaf = parts.pop() || 'styles';
      const dir = parts.length ? `${STYLES}/${parts.join('/')}` : STYLES;
      const ext = /\.(s[ac]ss|css)$/i.exec(leaf)?.[0] || '.scss';
      const stem = leaf.replace(/\.(s[ac]ss|css)$/i, '') || 'styles';
      const prefix = `${dir}/`;
      const taken = (await project.stylesheets())
        .filter((s) => s.startsWith(prefix) && !s.slice(prefix.length).includes('/'))
        .map((s) => s.slice(prefix.length).replace(/\.(s[ac]ss|css)$/i, ''));
      const path = `${dir}/${uniqueName(stem, taken, '-')}${ext}`;
      await project.writeStylesheet(path, text || `// ${stem}\n`);
      return path;
    },
    /** Rename a stylesheet inside `styles/`, updating direct `<link href>` references in emails. */
    async renameStylesheet(from: string, to: string) {
      checkStylePath(from);
      const fromSlash = from.lastIndexOf('/');
      const fromDir = from.slice(0, fromSlash);
      const fromExt = /\.(s[ac]ss|css)$/i.exec(from)?.[0] || '.scss';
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
      for (const n of (await project.emails()).filter(isMahName)) {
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
      for (const n of (await project.emails()).filter(isMahName)) {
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

    /** True when the project still has legacy `.mjml` emails or components. */
    async hasLegacyMjml() {
      if (project.isLibrary) return false;
      const emails = await project.emails();
      const comps = await project.components();
      return emails.some((n) => !isMahName(n)) || comps.some((n) => !isMahName(n));
    },
    /** One-way import of a single MJML email into `.mah`. */
    async importMjmlEmail(name: string, mjml: string) {
      const { importMjmlToMah } = await import('../mah/importMjml');
      const presets = await project.presets();
      const hasSystem = await exists(root, p('styles/system.scss'));
      const comps = await project.components();
      const componentMap: Record<string, string> = {};
      comps.forEach((c) => (componentMap[baseName(c)] = `../components/${baseName(c)}${MAH_EXT}`));
      const res = importMjmlToMah(mjml, {
        presets: hasSystem ? presets : [],
        stylesheetHref: hasSystem ? '../styles/system.scss' : undefined,
        componentMap,
      });
      const finalName = await project.createMahEmail(name, res.mah);
      return { name: finalName, warnings: res.warnings };
    },
    /** One-way import of an entire legacy MJML project (presets, components, emails) to `.mah`. */
    async importMjmlProject() {
      const legacyEmails = (await project.emails()).filter((n) => !isMahName(n));
      const legacyComps = (await project.components()).filter((n) => !isMahName(n));
      if (!legacyEmails.length && !legacyComps.length) {
        return { emails: 0, components: 0, warnings: [] as string[], renamed: {} as Record<string, string> };
      }
      // Snapshot any uncommitted MJML work in History before converting.
      try {
        if ((await project.repo.status()).length) await project.repo.commitAll('Before MJML import');
      } catch {
        // Repo not initialized or read-only: proceed with conversion.
      }
      const { importMjmlToMah, presetsToScss } = await import('../mah/importMjml');
      const presets = await project.presets();
      const brandColors = await project.brandColors();
      const warnings: string[] = [];
      const renamed: Record<string, string> = {};

      let hasSystem = Boolean(await exists(root, p('styles/system.scss')));
      if (!hasSystem && (presets.length || brandColors.length)) {
        const { tokensScss, systemScss } = presetsToScss(presets, brandColors);
        if (!(await exists(root, p('styles/tokens.scss')))) await writeFile(root, p('styles/tokens.scss'), tokensScss);
        await writeFile(root, p('styles/system.scss'), systemScss);
        hasSystem = true;
      }

      const compToComp: Record<string, string> = {};
      const emailToComp: Record<string, string> = {};
      const allComps = await project.components();
      allComps.forEach((c) => {
        const base = baseName(c);
        compToComp[base] = `./${base}${MAH_EXT}`;
        emailToComp[base] = `../components/${base}${MAH_EXT}`;
      });

      for (const name of legacyComps) {
        const src = await project.readComponent(name);
        const res = importMjmlToMah(src, { presets: hasSystem ? presets : [], componentMap: compToComp, isComponent: true });
        res.warnings.forEach((w) => warnings.push(`${name}: ${w}`));
        const mahName = `${name}${MAH_EXT}`;
        await project.writeComponent(mahName, res.mah);
        await remove(root, p(COMPONENTS, `${name}${EXT}`));
        renamed[`component:${name}`] = mahName;
      }

      for (const name of legacyEmails) {
        const src = await project.readEmail(name);
        const res = importMjmlToMah(src, {
          presets: hasSystem ? presets : [],
          stylesheetHref: hasSystem ? '../styles/system.scss' : undefined,
          componentMap: emailToComp,
        });
        res.warnings.forEach((w) => warnings.push(`${name}: ${w}`));
        const mahName = `${name}${MAH_EXT}`;
        await project.writeEmail(mahName, res.mah);
        await remove(root, p(EMAILS, `${name}${EXT}`));
        renamed[`email:${name}`] = mahName;
      }

      try {
        await project.repo.commitAll('Import MJML project to .mah');
      } catch {
        // Non-fatal if git is unavailable.
      }
      return { emails: legacyEmails.length, components: legacyComps.length, warnings, renamed };
    },

    /* ---------------- presets ---------------- */
    async presets(): Promise<Preset[]> {
      const src = (await readTextOr(root, p(PRESETS_FILE))) || '';
      return listPresets(parsePresetsFile(src), undefined, parsePresetMeta(src) || {});
    },
    async writePresets(presets: Preset[], brandColors?: string[]) {
      // Brand colors live in the same file: keep them unless given.
      const colors = brandColors ?? (await project.brandColors());
      await writeFile(root, p(PRESETS_FILE), presetsFile(presetsToClasses(presets), presetsMeta(presets), colors));
    },
    async brandColors(): Promise<string[]> {
      return parseBrandColors((await readTextOr(root, p(PRESETS_FILE))) || '');
    },
    async writeBrandColors(colors: string[]) {
      await project.writePresets(await project.presets(), colors);
    },
    async savePreset(preset: Preset) {
      const all = await project.presets();
      const at = all.findIndex((x) => x.name === preset.name);
      at >= 0 ? (all[at] = preset) : all.push(preset);
      await project.writePresets(all);
    },
    async deletePreset(name: string) {
      await project.writePresets((await project.presets()).filter((x) => x.name !== name));
    },

    /* ---------------- web fonts ---------------- */
    /**
     * The project's web fonts (`fonts.json`). Projects from before the file
     * existed get the demo's fonts they use (those were app-wide then).
     */
    async webFonts(): Promise<WebFont[]> {
      const text = await readTextOr(root, p(FONTS_FILE));
      if (text != null) return parseFontsFile(text);
      const sources = [(await readTextOr(root, p(PRESETS_FILE))) || ''];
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
      await writeFile(root, p(ASSETS, name), file);
      const path = `${ASSETS}/${name}`;
      assetUrls.set(path, URL.createObjectURL(file));
      return path;
    },
    /** Blob URLs for every asset (the canvas resolves `assets/…` with these). */
    async loadAssetUrls() {
      for (const path of await project.assets()) {
        if (assetUrls.has(path)) continue;
        const file = await (await getFile(root, p(path))).getFile();
        assetUrls.set(path, URL.createObjectURL(file));
      }
      return assetUrls;
    },
    assetUrl: (path: string) => assetUrls.get(path),
    releaseAssets() {
      assetUrls.forEach((url) => URL.revokeObjectURL(url));
      assetUrls.clear();
    },

    /** Everything an email of this project may reference, for the compiler. */
    async libraryContext(): Promise<LibraryContext> {
      const components: LibraryContext['components'] = {};
      for (const name of await project.components()) {
        if (isMahName(name)) continue; // .mah components are read by the .mah compiler
        try {
          components[name] = parseComponentFile(name, await project.readComponent(name));
        } catch {
          // unreadable component: references show as missing
        }
      }
      await project.loadAssetUrls();
      const presets = await project.presets();
      return {
        presets: presetsToClasses(presets),
        presetMeta: presetsMeta(presets),
        components,
        assetUrl: (path) => assetUrls.get(path),
        brandColors: await project.brandColors(),
        webFonts: await project.webFonts(),
      };
    },

    /** Latest modification among the project's files (for "edited 2h ago"). */
    async updatedAt() {
      let latest = 0;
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

  const ws = {
    root,
    name: root.name,

    async listProjects(): Promise<ProjectInfo[]> {
      const out: ProjectInfo[] = [];
      for (const entry of await list(root)) {
        if (entry.kind !== 'directory' || entry.name.startsWith('.') || entry.name === LIBRARY_ID) continue;
        // A project is a folder with project.json or emails/.
        if (!(await exists(root, `${entry.name}/${META_FILE}`)) && !(await exists(root, `${entry.name}/${EMAILS}`))) continue;
        const project = open(entry.name);
        out.push({
          id: entry.name,
          name: (await project.meta()).name,
          emails: await project.emails(),
          updatedAt: await project.updatedAt(),
          library: false,
        });
      }
      return out.sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
    },

    project: open,

    /** A project folder (project.json or emails/) — so an address never creates one. */
    async hasProject(id: string) {
      if (!id || id.startsWith('.') || /[\\/]/.test(id)) return false;
      if (id === LIBRARY_ID) return true;
      return !!((await exists(root, `${id}/${META_FILE}`)) || (await exists(root, `${id}/${EMAILS}`)));
    },

    async createProject(name: string) {
      const taken = (await list(root)).map((e) => e.name);
      const id = uniqueName(slug(name), taken, '-');
      const project = open(id);
      await project.setMeta({ name: safeName(name), createdAt: Date.now() });
      await writeFile(root, `/${id}/${PRESETS_FILE}`, presetsFile(''));
      // New projects start in .mah: the Nest email, its components and stylesheets.
      await project.createMahDemo('Welcome');
      // OS clutter (and fallback history dir when `.git` is blocked) never becomes a "change" to save.
      await writeFile(root, `/${id}/.gitignore`, `.DS_Store\nThumbs.db\ndesktop.ini\n${FALLBACK_GIT_DIR}/\n`);
      await project.repo.init('Create project');
      return project;
    },

    async duplicateProject(id: string) {
      const src = open(id);
      const meta = await src.meta();
      const taken = (await list(root)).map((e) => e.name);
      const newId = uniqueName(`${id}-copy`, taken, '-');
      await copy(root, `/${id}`, `/${newId}`);
      const copyProject = open(newId);
      await copyProject.setMeta({ name: `${meta.name} copy` });
      return copyProject;
    },

    async deleteProject(id: string) {
      if (!id || id === LIBRARY_ID) throw new Error('Not a project');
      await remove(root, `/${id}`, true);
    },

    /** The shared library (created on first use). */
    async library() {
      const lib = open(LIBRARY_ID);
      if (!(await exists(root, `/${LIBRARY_ID}/${META_FILE}`))) {
        await lib.setMeta({ name: 'Library', createdAt: Date.now() });
        await lib.writePresets(STARTER_TEXT_STYLES);
        await lib.writeStylesheet(`${STYLES}/global.scss`, STARTER_LIBRARY_STYLE);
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
