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

  test('create project: folder, starter email, presets, first version', async () => {
    const root = memRoot();
    const ws = createWorkspace(root);
    const project = await ws.createProject('Acme Newsletters');
    expect(project.id).toBe('acme-newsletters');
    expect(await project.emails()).toEqual(['Welcome']);
    expect((await project.repo.log()).map((v) => v.message)).toEqual(['Create project']);
    const [info] = await ws.listProjects();
    expect(info).toMatchObject({ id: 'acme-newsletters', name: 'Acme Newsletters', emails: ['Welcome'] });
    await ws.createProject('Acme Newsletters');
    expect((await ws.listProjects()).map((p) => p.id).sort()).toEqual(['acme-newsletters', 'acme-newsletters-2']);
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
    expect(await project.presets()).toEqual([{ name: 'muted', attrs: { color: '#777' } }]);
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
});
