/**
 * The CLI's side of emails that aren't .mah: a folder as Studio opens it
 * (`.vm`, `.html`), or one of its files. And `mah cases`: every test case
 * rendered to a file, to see which letters a change touches.
 */
import * as fs from 'fs';
import * as path from 'path';
import { darkMetaTags, parseDarkCss } from '../darkMode';
import { CASES_DIR, parseStudioConfig, resolveEmailDataDir } from '../htmlTools/studioFolder';
import { IncludeFiles, findInclude } from '../templating/includes';
import { parseScenarios, withDerived } from '../templating/scenarios';
import { VELOCITY_SYNTAX_RE, velocity } from '../templating/velocity';
import { parseDataXml, renderCase } from '../testData/dataSet';
import { compileMah } from './compile';
import type { MahHost } from './include';

export const isEmailFile = (name: string) => /\.(vm|html?)$/i.test(name);
const DERIVED = 'derived.vm';
const SKIP = new Set(['node_modules', 'dist', 'dist-app', 'build', 'coverage', CASES_DIR]);
const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** Every file under `root` Studio would list, as `dir/name`. */
export function filesUnder(root: string, wanted: (name: string) => boolean, except?: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!e.name.startsWith('.') && !SKIP.has(e.name.toLowerCase()) && path.join(root, rel) !== except) walk(rel);
      } else if (wanted(e.name)) out.push(rel);
    }
  };
  walk('');
  return out.sort(natural);
}

const emailsUnder = (root: string, except?: string) => filesUnder(root, (n) => isEmailFile(n) && n.toLowerCase() !== DERIVED, except);

/** The folder's (or one file's) emails; [] when it has none. */
export function htmlTarget(target: string, explicitRoot?: string, except?: string): { root: string; files: string[] } {
  const abs = path.resolve(target);
  if (fs.statSync(abs).isFile()) {
    if (!isEmailFile(abs)) return { root: path.dirname(abs), files: [] };
    const root = explicitRoot ? path.resolve(explicitRoot) : path.dirname(abs);
    return { root, files: [path.relative(root, abs).split(path.sep).join('/')] };
  }
  return { root: abs, files: emailsUnder(abs, except) };
}

/** What an email's `#parse` and `#include` find in the folder. */
export function includesUnder(root: string, from: string): IncludeFiles {
  let paths: string[] | null = null;
  return (name) => {
    paths ??= filesUnder(root, (n) => /\.(vm|html?|txt|vtl|inc)$/i.test(n)).filter((p) => p !== from);
    const hit = findInclude(name, from, paths);
    return hit === undefined ? undefined : fs.readFileSync(path.join(root, hit), 'utf8');
  };
}

/* ---------- mah cases ---------- */

export interface RenderedCase {
  /** `welcome/1003.html`. */
  file: string;
  html: string;
}

const fileName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim() || 'case';
const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');

/** Two cases of one name: "Gold", "Gold (2)". */
function named(base: string, list: { label: string; html: string }[]): RenderedCase[] {
  const used = new Set<string>();
  return list.map(({ label, html }) => {
    let name = fileName(label);
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${fileName(label)} (${k})`;
    used.add(name.toLowerCase());
    return { file: `${base}/${name}.html`, html };
  });
}

/** Every case of a Studio email (its XML and derived.vm); null when it has no test data. */
export function studioCases(root: string, rel: string): RenderedCase[] | null {
  const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
  const name = rel.slice(dir ? dir.length + 1 : 0);
  const config = parseStudioConfig(read(path.join(root, 'studio.json')));
  const state = config?.emails?.[rel];
  const all = emailsUnder(root).map((p) => ({ id: p, dir: p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '' }));
  const dataDir = path.join(root, resolveEmailDataDir({ id: rel, name, dir }, all, state?.dataDir));
  if (!fs.existsSync(dataDir) || !fs.statSync(dataDir).isDirectory()) return null;
  const files = fs.readdirSync(dataDir).sort(natural);
  const xml = files.find((f) => f.toLowerCase() === state?.xmlFile?.toLowerCase()) ?? files.find((f) => /\.xml$/i.test(f));
  if (!xml) return null;
  const derived = files.find((f) => f.toLowerCase() === DERIVED);
  const template = read(path.join(root, rel));
  const prelude = derived ? read(path.join(dataDir, derived)) : '';
  const set = parseDataXml(read(path.join(dataDir, xml)), xml);
  const includes = includesUnder(root, rel);
  return named(rel.replace(/(\.vm)?\.html?$|\.vm$/i, ''), set.cases.map((c) => ({ label: c.label, html: VELOCITY_SYNTAX_RE.test(template) ? renderCase(template, c, prelude, includes) : template })));
}

/** Every scenario of a .mah email (its `.data.json`); null when it has none. */
export function mahCases(root: string, rel: string, host: MahHost, dataExt: string): RenderedCase[] | null {
  const scenarios = parseScenarios(read(path.join(root, `${rel.replace(/\.mah$/i, '')}${dataExt}`)));
  if (!scenarios?.list.length) return null;
  const res = compileMah(rel, host);
  const error = res.diagnostics.find((d) => d.level === 'error');
  if (error) throw new Error(`${error.file || rel}${error.line ? `:${error.line}` : ''}: ${error.message}`);
  const html = darkMetaTags(res.html, parseDarkCss(host.readFile(rel) || ''));
  return named(path.basename(rel, '.mah'), scenarios.list.map((s) => ({ label: s.name, html: velocity.render(html, withDerived(scenarios, s.data), includesUnder(root, rel)) })));
}

/** Where two renders part: how many lines differ (by place), and the first. */
export function firstChange(before: string, after: string): string {
  const [a, b] = [before.split('\n'), after.split('\n')];
  let top = 0;
  while (top < a.length && top < b.length && a[top] === b[top]) top++;
  let end = 0;
  while (end < a.length - top && end < b.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const lines = Math.max(a.length, b.length) - top - end;
  // From just before where the two part.
  const [x, y] = [(a[top] ?? '').trim(), (b[top] ?? '').trim()];
  let col = 0;
  while (col < x.length && x[col] === y[col]) col++;
  const from = col > 24 ? col - 16 : 0;
  const short = (s: string) => `${from ? '…' : ''}${s.slice(from, from + 60)}${s.length > from + 60 ? '…' : ''}`;
  return `line ${top + 1}${lines > 1 ? ` (${lines} lines)` : ''}: "${short(x)}" → "${short(y)}"`;
}

export interface CasesReport {
  same: number;
  added: string[];
  changed: { file: string; what: string }[];
  /** In the folder from before, and no case makes them now. */
  gone: string[];
}

/** Compares with what is in `outDir`, and unless `compareOnly` writes the new and changed ones there. */
export function compareCases(outDir: string, cases: RenderedCase[], compareOnly: boolean): CasesReport {
  const report: CasesReport = { same: 0, added: [], changed: [], gone: [] };
  const dirs = new Set(cases.map((c) => path.dirname(c.file)));
  const now = new Set(cases.map((c) => c.file.toLowerCase()));
  for (const dir of dirs) {
    const abs = path.join(outDir, dir);
    if (!fs.existsSync(abs)) continue;
    fs.readdirSync(abs).filter((f) => f.endsWith('.html') && !now.has(`${dir}/${f}`.toLowerCase())).sort(natural).forEach((f) => report.gone.push(`${dir}/${f}`));
  }
  for (const c of cases) {
    const abs = path.join(outDir, c.file);
    const before = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
    if (before === c.html) {
      report.same++;
      continue;
    }
    if (before === null) report.added.push(c.file);
    else report.changed.push({ file: c.file, what: firstChange(before, c.html) });
    if (compareOnly) continue;
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, c.html, 'utf8');
  }
  return report;
}
