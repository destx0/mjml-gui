/** Emails and components as the cards of the Projects screen show them. */
import { type LibraryContext, resolveAssets, standInImages } from '../../../library/context';
import { compileMah } from '../../../mah';
import { ensureSass } from '../../../mah/sass';
import { activeData, parseScenarios } from '../../../templating/scenarios';
import { placeholderTemplateImages } from '../../../templating/templateImages';
import { velocity } from '../../../templating/velocity';
import type { Project } from '../../workspace';

/** A project's email as a picture shows it: that project's files only, its sample data, stand-ins for missing images. */
export async function pictureHtml(project: Project, name: string, context: LibraryContext) {
  const files = await project.mahFiles();
  if (Object.keys(files).some((k) => /\.s[ac]ss$/i.test(k))) await ensureSass();
  const compiled = compileMah(project.emailPath(name), { readFile: (p) => files[p] }).html;
  const scenarios = parseScenarios(await project.readData('email', name));
  let html = compiled;
  try {
    html = scenarios ? velocity.render(compiled, activeData(scenarios)) : compiled;
  } catch {
    // Data that doesn't fit the email: the template as it is.
  }
  return standInImages(placeholderTemplateImages(resolveAssets(html, undefined, context)));
}

/** A component of the library on a page of its own, with the library's styles. */
export async function componentHtml(lib: Project, name: string, context: LibraryContext) {
  const files: Record<string, string> = await lib.mahFiles();
  const sheets = Object.keys(files).filter((f) => /\.s?css$/i.test(f) && !/(^|\/)_/.test(f));
  if (sheets.some((f) => /\.scss$/i.test(f))) await ensureSass();
  const page = 'emails/library.mah';
  files[page] = `<head>\n${sheets.map((f) => `  <link rel="stylesheet" href="../${f}">`).join('\n')}\n</head>\n<body class="email" width="600">\n  <include src="../components/${name}" />\n</body>\n`;
  return standInImages(placeholderTemplateImages(resolveAssets(compileMah(page, { readFile: (p) => files[p] }).html, undefined, context)));
}
