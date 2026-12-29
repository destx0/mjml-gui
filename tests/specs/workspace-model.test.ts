/**
 * @vitest-environment node
 */
import { TextDecoder, TextEncoder } from 'util';
Object.assign(globalThis, { TextEncoder, TextDecoder });

import { remove } from '../../src/workspace/fsa';
import { createWorkspace, safeName, uniqueName } from '../../src/workspace/workspace';
import { memRoot } from '../helpers/memoryFsa';

/** A project with no emails or components. */
async function emptyProject() {
  const project = await createWorkspace(memRoot()).createProject('P');
  for (const n of await project.emails()) await project.deleteEmail(n);
  for (const n of await project.components()) await project.deleteComponent(n);
  return project;
}

describe('workspace', () => {
  test('names', () => {
    expect(safeName(' a/b:c ')).toBe('a b c');
    expect(uniqueName('Welcome', ['welcome', 'Welcome 2'])).toBe('Welcome 3');
  });

  test('create project: folder, .mah starter email, components, styles, data, first version', async () => {
    const root = memRoot();
    const ws = createWorkspace(root);
    const project = await ws.createProject('Acme Newsletters');
    expect(project.id).toBe('acme-newsletters');
    expect(await project.emails()).toEqual(['Welcome.mah']);
    expect(await project.components()).toEqual([
      'BulletList.mah',
      'Callout.mah',
      'CardList.mah',
      'ContentSection.mah',
      'DetailsSection.mah',
      'FeatureCard.mah',
      'Footer.mah',
      'HelpBox.mah',
      'Hero.mah',
      'IconCard.mah',
      'IconStat.mah',
      'LogoHeader.mah',
      'Masthead.mah',
      'Notes.mah',
      'Product.mah',
      'SignOff.mah',
    ]);
    // The example email is built from components too, its own.
    const src = await project.readEmail('Welcome.mah');
    expect(src).toContain('<Masthead />');
    expect(src).toContain('<Product image=');
    expect(src).not.toContain('<include');
    expect(Object.keys(await project.mahFiles())).toEqual(expect.arrayContaining(['styles/system.scss', 'styles/tokens.scss', 'styles/wren.scss']));
    const data = JSON.parse((await project.readData('email', 'Welcome.mah')) || '{}');
    expect(data.$active).toBe('Asha');
    expect(Object.keys(data.$scenarios || {})).toEqual(['Asha', 'Tom']);
    expect((await project.repo.log()).map((v) => v.message)).toEqual(['Create project']);
    const [info] = await ws.listProjects();
    expect(info).toMatchObject({ id: 'acme-newsletters', name: 'Acme Newsletters', emails: ['Welcome.mah'] });
    await ws.createProject('Acme Newsletters');
    expect((await ws.listProjects()).map((p) => p.id).sort()).toEqual(['acme-newsletters', 'acme-newsletters-2']);
  });

  test('an empty project: a blank email, every ready-made component, still a first version', async () => {
    const sass = await import('sass');
    const { registerSass, compileMah } = await import('../../src/mah');
    registerSass(sass);
    const ws = createWorkspace(memRoot());
    const project = await ws.createProject('Blank slate', { start: 'empty' });
    const demo = await ws.createProject('Demo');
    expect(project.id).toBe('blank-slate');
    expect(await project.emails()).toEqual(['Welcome.mah']);
    expect((await project.components()).length).toBeGreaterThan(10);
    // The example email has its own few besides.
    expect(await demo.components()).toEqual(expect.arrayContaining(await project.components()));
    expect((await project.repo.log()).map((v) => v.message)).toEqual(['Create project']);
    // The components' classes are linked: one dropped in looks as designed.
    const files = await project.mahFiles();
    files['emails/Welcome.mah'] = files['emails/Welcome.mah'].replace('</body>', '  <IconStat icon="cid:x" label="L" value="V" />\n</body>');
    const res = compileMah('emails/Welcome.mah', { readFile: (p) => files[p] });
    expect(res.diagnostics).toEqual([]);
    expect(res.html).toMatch(/font-size:24px[^>]*>V</);
  });

  test('the example email: compiles clean, with its pictures and sample data; a name in use gets a number', async () => {
    const sass = await import('sass');
    const { registerSass, compileMah } = await import('../../src/mah');
    registerSass(sass);
    const ws = createWorkspace(memRoot());
    const project = await ws.createProject('New project');
    expect(await project.assets()).toContain('assets/hero.png');
    expect(await project.readData('email', 'Welcome.mah')).toContain('deliveryDay');
    const files = await project.mahFiles();
    const res = compileMah('emails/Welcome.mah', { readFile: (p) => files[p] });
    expect(res.diagnostics).toEqual([]);
    expect(res.html).toContain('Morning Song');
    await ws.createProject('New project');
    expect((await ws.listProjects()).map((p) => p.name).sort()).toEqual(['New project', 'New project 2']);
  });

  test('ready-made components one at a time: with their styles, existing files kept', async () => {
    const project = await emptyProject();
    await project.writeStylesheet('styles/tokens.scss', '// mine');
    expect(await project.addReadyMade(['Hero.mah'])).toEqual(['Hero.mah']);
    expect(await project.components()).toEqual(['Hero.mah']);
    expect(await project.stylesheets()).toContain('styles/system.scss');
    expect(await project.readStylesheet('styles/tokens.scss')).toBe('// mine\n');
    expect(await project.addReadyMade(['Hero.mah'])).toEqual([]);
  });

  test('the demo email: its data, existing files kept', async () => {
    const project = await createWorkspace(memRoot()).createProject('P');
    const footer = '<box>\n  <p>Mine</p>\n</box>\n';
    await project.writeComponent('Footer.mah', footer);
    const demo = await project.createMahDemo();
    expect(demo).toBe('Retirement.mah');
    expect(await project.readData('email', demo)).toContain('Registered + FAD');
    // It uses some that aren't offered as ready-made.
    expect(await project.components()).toEqual(expect.arrayContaining(['PieChart.mah', 'LegendItem.mah']));
    expect(await project.readComponent('Footer.mah')).toBe(footer);
  });

  test('blank .mah email: basic stylesheet once, compiles clean', async () => {
    const sass = await import('sass');
    const { registerSass, compileMah } = await import('../../src/mah');
    registerSass(sass);
    const root = memRoot();
    const project = await createWorkspace(root).createProject('P');
    // A project without stylesheets or emails yet.
    await remove(root, `/${project.id}/styles`, true);
    for (const n of await project.emails()) await project.deleteEmail(n);
    for (const n of await project.components()) await project.deleteComponent(n);
    const name = await project.createMahEmail('Launch');
    expect(name).toBe('Launch.mah');
    expect(await project.createMahEmail('Launch')).toBe('Launch 2.mah');
    const files = await project.mahFiles();
    expect(Object.keys(files).sort()).toEqual(['emails/Launch 2.mah', 'emails/Launch.mah', 'styles/basic.scss']);
    const res = compileMah('emails/Launch.mah', { readFile: (p) => files[p] });
    expect(res.diagnostics).toEqual([]);
    expect(res.html).toContain('<title>Launch</title>');
    // Nothing to delete first; what comes in is styled.
    expect(files['emails/Launch.mah']).toMatch(/<body[^>]*>\s*<\/body>/);
    const filled = compileMah('emails/Launch.mah', { readFile: (p) => (p === 'emails/Launch.mah' ? files[p].replace('</body>', '<h1>A</h1></body>') : files[p]) });
    expect(filled.html).toMatch(/<h1 style="[^"]*font-size:28px/);
    // A project's own styles are kept.
    const again = await createWorkspace(memRoot()).createProject('Q');
    const before = (await again.mahFiles())['styles/system.scss'];
    const x = await again.createMahEmail('X');
    expect(await again.readEmail(x)).toContain('href="../styles/system.scss"');
    expect((await again.mahFiles())['styles/system.scss']).toBe(before);
  });

  test('emails: create, rename, duplicate, delete', async () => {
    const project = await emptyProject();
    expect(await project.createMahEmail('Welcome')).toBe('Welcome.mah');
    expect(await project.createMahEmail('Welcome')).toBe('Welcome 2.mah');
    await project.writeData('email', 'Welcome 2.mah', '{}');
    expect(await project.renameEmail('Welcome 2.mah', 'Promo')).toBe('Promo.mah');
    expect(await project.readData('email', 'Promo.mah')).toBe('{}');
    expect(await project.duplicateEmail('Promo.mah')).toBe('Promo copy.mah');
    await project.deleteEmail('Welcome.mah');
    expect((await project.emails()).sort()).toEqual(['Promo copy.mah', 'Promo.mah']);
  });

  test('components: create, rename updates references, usages', async () => {
    const project = await emptyProject();
    const name = await project.createMahComponent('Card');
    expect(name).toBe('Card.mah');
    await project.writeEmail('Welcome.mah', '<body>\n  <Card />\n  <include src="../components/Card.mah" />\n</body>\n');
    expect(await project.usages(name)).toEqual(['Welcome.mah']);
    expect(await project.renameComponent('Card.mah', 'Hero')).toBe('Hero.mah');
    const src = await project.readEmail('Welcome.mah');
    expect(src).toContain('<Hero />');
    expect(src).toContain('src="../components/Hero.mah"');
  });

  test('a new component gets a name its tag can have; files that are there keep theirs', async () => {
    const project = await emptyProject();
    await project.writeComponent('Old name.mah', '<box></box>\n');
    expect(await project.createMahComponent('My Button')).toBe('MyButton.mah');
    expect(await project.createMahComponent('my button')).toBe('MyButton2.mah');
    expect(await project.createMahComponent('Größe.mah')).toBe('Grosse.mah');
    expect(await project.components()).toEqual(expect.arrayContaining(['Old name.mah', 'MyButton.mah']));
  });

  test('library is created once and is a repo', async () => {
    const ws = createWorkspace(memRoot());
    const lib = await ws.library();
    expect(await lib.repo.isRepo()).toBe(true);
    await ws.library();
    expect((await lib.repo.log())).toHaveLength(1);
    expect(await ws.listProjects()).toEqual([]);
  });

  test('createProject and library succeed when browser FSA blocks .git', async () => {
    const ws = createWorkspace(memRoot({ blockDotGit: true }));
    const project = await ws.createProject('aaa');
    expect(await project.repo.isRepo()).toBe(true);
    expect(await project.repo.status()).toEqual([]);
    expect((await project.repo.log()).map((v) => v.message)).toEqual(['Create project']);

    const lib = await ws.library();
    expect(await lib.repo.isRepo()).toBe(true);
    expect(await lib.repo.status()).toEqual([]);
    expect((await lib.repo.log()).map((v) => v.message)).toEqual(['Create library']);
  });
});
