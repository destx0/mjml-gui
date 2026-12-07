/**
 * @jest-environment node
 */
import { TextDecoder, TextEncoder } from 'util';
Object.assign(globalThis, { TextEncoder, TextDecoder });

import { readText, writeFile } from '../../src/workspace/fsa';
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
    expect(await project.components()).toEqual(['Demo footer']);
    expect((await project.presets()).map((p) => p.name)).toContain('card');
    expect((await project.presets()).map((p) => p.name)).toContain('heading-1');
    expect(await project.readEmail('Welcome')).toContain('#foreach($item in $recommendations)');
    expect(await project.readEmail('Welcome')).toContain('<mj-component ref="Demo footer" />');
    const data = JSON.parse((await project.readData('email', 'Welcome')) || '{}');
    expect(data.$active).toBe('Gold member');
    expect(Object.keys(data.$scenarios || {})).toEqual(['Gold member', 'New subscriber']);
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
    expect(await project.readData('email', demo)).toContain('Gold member');
    // Existing presets and Demo footer aren't duplicated.
    expect(await project.presets()).toEqual(presetsBefore);
    expect(await project.components()).toEqual(['Demo footer']);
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
    expect(styles.map((p) => p.name)).toEqual(['heading-1', 'heading-2', 'heading-3', 'body', 'small', 'button']);
    expect(styles[0].tiers?.desktop?.['font-size']).toBe('36px');
  });

  test('an older library gets them once, keeping its presets', async () => {
    const root = memRoot();
    const ws = createWorkspace(root);
    await ws.library();
    // Simulate a library written before text styles (no meta block).
    await writeFile(root, '/_library/presets.mjml', '<mjml><mj-head><mj-attributes><mj-class name="muted" color="#777" /></mj-attributes></mj-head><mj-body></mj-body></mjml>');
    const lib = await ws.library();
    const names = (await lib.presets()).map((p) => p.name);
    expect(names[0]).toBe('muted');
    expect(names).toContain('heading-1');
    // Deleting one later doesn't bring it back.
    await lib.deletePreset('small');
    expect((await (await ws.library()).presets()).map((p) => p.name)).not.toContain('small');
  });
});
