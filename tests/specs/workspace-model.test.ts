/**
 * @jest-environment node
 */
import { TextDecoder, TextEncoder } from 'util';
Object.assign(globalThis, { TextEncoder, TextDecoder });

import { readText } from '../../src/workspace/fsa';
import { createWorkspace, safeName, uniqueName } from '../../src/workspace/workspace';
import { memRoot } from '../helpers/memoryFsa';

describe('workspace', () => {
  test('names', () => {
    expect(safeName(' a/b:c ')).toBe('a b c');
    expect(uniqueName('Welcome', ['welcome', 'Welcome 2'])).toBe('Welcome 3');
  });

  test('create project: folder, demo starter email, footer component, presets, data, first version', async () => {
    const root = memRoot();
    const ws = createWorkspace(root);
    const project = await ws.createProject('Acme Newsletters');
    expect(project.id).toBe('acme-newsletters');
    expect(await project.emails()).toEqual(['Welcome']);
    expect(await project.components()).toEqual(['Nest footer']);
    expect((await project.presets()).map((p) => p.name)).toContain('option-card');
    expect((await project.presets()).map((p) => p.name)).toContain('fs-18');
    expect(await project.readEmail('Welcome')).toContain('ifMemberInFad.equalsIgnoreCase("true")');
    expect(await project.readEmail('Welcome')).toContain('<mj-component ref="Nest footer" />');
    const data = JSON.parse((await project.readData('email', 'Welcome')) || '{}');
    expect(data.$active).toBe('Registered + FAD');
    expect(Object.keys(data.$scenarios || {})).toEqual(['Registered + FAD', 'Registered + Standard', 'Unregistered + Standard', 'Unregistered + Zero Pot']);
    expect((await project.repo.log()).map((v) => v.message)).toEqual(['Create project']);
    const [info] = await ws.listProjects();
    expect(info).toMatchObject({ id: 'acme-newsletters', name: 'Acme Newsletters', emails: ['Welcome'] });
    await ws.createProject('Acme Newsletters');
    expect((await ws.listProjects()).map((p) => p.id).sort()).toEqual(['acme-newsletters', 'acme-newsletters-2']);
  });

  test('blank email vs demo email creation', async () => {
    const project = await createWorkspace(memRoot()).createProject('P');
    const blank = await project.createEmail('Blank');
    expect(await project.readEmail(blank)).not.toContain('#foreach');
    expect(await project.readData('email', blank)).toBeNull();
    const presetsBefore = await project.presets();
    const demo = await project.createDemoEmail('Showcase');
    expect(await project.readEmail(demo)).toContain('<mj-icon-card');
    expect(await project.readData('email', demo)).toContain('Registered + FAD');
    // Existing presets and the footer aren't duplicated.
    expect(await project.presets()).toEqual(presetsBefore);
    expect(await project.components()).toEqual(['Nest footer']);
  });

  test('emails: create, rename, duplicate, delete', async () => {
    const project = await createWorkspace(memRoot()).createProject('P');
    expect(await project.createEmail('Welcome')).toBe('Welcome 2');
    expect(await project.renameEmail('Welcome 2', 'Promo')).toBe('Promo');
    expect(await project.duplicateEmail('Promo')).toBe('Promo copy');
    await project.deleteEmail('Welcome');
    expect((await project.emails()).sort()).toEqual(['Promo', 'Promo copy']);
  });

  test('components: create, rename updates references, usages, context', async () => {
    const project = await createWorkspace(memRoot()).createProject('P');
    const name = await project.createComponent('Card', 'content', '<mj-text>Card</mj-text>');
    await project.writeEmail('Welcome', '<mjml><mj-body><mj-section><mj-column><mj-component ref="Card"></mj-component></mj-column></mj-section></mj-body></mjml>');
    expect(await project.usages(name)).toEqual(['Welcome']);
    await project.renameComponent('Card', 'Hero card');
    expect(await project.readEmail('Welcome')).toContain('ref="Hero card"');
    const ctx = await project.libraryContext();
    expect(ctx.components!['Hero card']).toMatchObject({ level: 'content', body: '<mj-text>Card</mj-text>' });
  });

  test('presets saved as mj-class', async () => {
    const root = memRoot();
    const project = await createWorkspace(root).createProject('P');
    await project.savePreset({ name: 'muted', attrs: { color: '#888' } });
    await project.savePreset({ name: 'muted', attrs: { color: '#777' } });
    const muted = (await project.presets()).filter((p) => p.name === 'muted');
    expect(muted).toEqual([{ name: 'muted', attrs: { color: '#777' } }]);
    expect(await readText(root, '/p/presets.mjml')).toContain('<mj-class name="muted" color="#777" />');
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

describe('library text styles', () => {
  test('a new library starts with the starter text styles', async () => {
    const ws = createWorkspace(memRoot());
    const lib = await ws.library();
    const styles = (await lib.presets()).filter((p) => p.kind === 'text');
    expect(styles.map((p) => p.name)).toEqual(['fs-32', 'fs-24', 'fs-20', 'fs-20-25', 'fs-18', 'fs-12', 'cta']);
    expect(styles[0].mode).toBe('desktop-first');
    expect(styles[0].attrs['font-size']).toBe('32px');
    expect(styles[0].tiers?.mobile?.['font-size']).toBe('24px');
  });
});
