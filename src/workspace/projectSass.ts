/** A project's Sass files turned into CSS, and the emails that link them. */
import type { Project } from './workspace';
import { sassToCss } from '../mah/fromSass';
import { isSassPath } from '../mah/styles';

const textsOf = async (project: Project): Promise<Record<string, string>> => Object.fromEntries(await Promise.all((await project.stylesheets()).map(async (path) => [path, await project.readStylesheet(path)])));

/** `library`: the shared one, which goes along. `problems`: why nothing was changed. */
export async function onProject(project: Project, library: Project | null): Promise<{ files: number; problems: string[] }> {
  const LIB = 'library/';
  const own = await textsOf(project);
  const shared = library ? await textsOf(library) : {};
  const all = { ...Object.fromEntries(Object.entries(shared).map(([path, text]) => [LIB + path, text])), ...own };
  if (!Object.keys(own).some(isSassPath)) return { files: 0, problems: [] };
  const { files, moved, problems } = sassToCss(all);
  if (problems.length) return { files: 0, problems };
  const home = (path: string): [Project, string] => (library && path.startsWith(LIB) ? [library, path.slice(LIB.length)] : [project, path]);
  // The way back: what isn't in a version yet goes in one, or nothing is touched.
  for (const repo of new Set([...Object.keys(files), ...Object.keys(moved)].map((path) => home(path)[0].repo))) await repo.commitAll('Before the Sass styles became CSS');
  // What is new first: stopped halfway, nothing is lost.
  for (const [path, text] of Object.entries(files)) {
    const [where, at] = home(path);
    await where.writeStylesheet(at, text);
  }
  const names = Object.entries(moved).map(([from, to]): [string, string] => [home(from)[1], home(to)[1]]);
  const links = (src: string) => names.reduce((s, [from, to]) => s.replace(new RegExp(`(<link\\b[^>]*\\bhref\\s*=\\s*["'][^"']*)${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=["'])`, 'gi'), (_m, before: string) => before + to), src);
  for (const name of await project.emails()) {
    const src = await project.readEmail(name);
    const next = links(src);
    if (next !== src) await project.writeEmail(name, next);
  }
  for (const from of Object.keys(moved)) {
    const [where, at] = home(from);
    await where.deleteStylesheet(at);
  }
  return { files: Object.keys(files).length, problems: [] };
}
