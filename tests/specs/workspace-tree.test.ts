/**
 * @vitest-environment node
 */
import { TextDecoder, TextEncoder } from 'util';
Object.assign(globalThis, { TextEncoder, TextDecoder });

import { createWorkspace } from '../../src/workspace/workspace';
import {
  activeTreePath,
  buildWorkspaceTreeData,
  canRenameTreePath,
  compareTreePaths,
  renameTargetName,
} from '../../src/workspace/ui/treeModel';
import { memRoot } from '../helpers/memoryFsa';

describe('workspace treeModel (paths of the tree)', () => {
  const emailPath = (n: string) => (n.endsWith('.mah') ? `emails/${n}` : `emails/${n}.mjml`);
  const componentPath = (n: string) => (n.endsWith('.mah') ? `components/${n}` : `components/${n}.mjml`);

  test('builds canonical paths for project emails, components, styles, and shared library', () => {
    const data = buildWorkspaceTreeData({
      isLibrary: false,
      emails: ['Welcome.mah'],
      components: ['Footer.mah'],
      styles: ['styles/system.css', 'styles/global.css', 'styles/brand/_vars.css'],
      libraryComponents: ['SharedHeader.mah'],
      libraryStyles: ['styles/global.css', 'styles/tokens.css'],
      changes: [{ path: 'styles/system.css', state: 'modified' }],
      libraryChanges: [{ path: 'styles/global.css', state: 'added' }],
      emailPath,
      componentPath,
    });

    expect(data.paths).toEqual(
      expect.arrayContaining([
        'emails/',
        'emails/Welcome.mah',
        'components/',
        'components/Footer.mah',
        'styles/',
        'styles/system.css',
        'styles/global.css',
        'styles/brand/',
        'styles/brand/_vars.css',
        'library/',
        'library/styles/',
        'library/styles/global.css',
        'library/styles/tokens.css',
        'library/components/',
        'library/components/SharedHeader.mah',
      ]),
    );
    expect(data.overriddenStylePaths.has('styles/global.css')).toBe(true);
    expect(data.overriddenStylePaths.has('styles/system.css')).toBe(false);
    expect([...data.gitStatus]).toEqual([
      ['styles/system.css', 'modified'],
      ['library/styles/global.css', 'added'],
    ]);
    expect(data.entries.get('library/styles/global.css')).toEqual({
      kind: 'stylesheet',
      stylePath: 'styles/global.css',
      path: 'library/styles/global.css',
      scope: 'library',
    });
  });

  test('exposes styles/ and components/ (no emails/ or nested library/) when inside _library', () => {
    const data = buildWorkspaceTreeData({
      isLibrary: true,
      emails: [],
      components: ['Banner.mah'],
      styles: ['styles/global.css'],
      libraryComponents: [],
      libraryStyles: [],
      changes: [],
      emailPath,
      componentPath,
    });

    expect(data.paths).toContain('components/Banner.mah');
    expect(data.paths).toContain('styles/global.css');
    expect(data.paths).not.toContain('emails/');
    expect(data.paths).not.toContain('library/');
    expect(data.entries.get('styles/global.css')).toMatchObject({ scope: 'library' });
  });

  test('orders root folders emails → components → styles → library, and library styles before components', () => {
    expect(['styles/', 'library/', 'components/', 'emails/'].sort(compareTreePaths)).toEqual(['emails/', 'components/', 'styles/', 'library/']);
    // Whole paths, at any depth; folders before files, numbers as numbers.
    expect(['styles/a.css', 'components/Z.mah', 'library/', 'emails/B.mah', 'emails/'].sort(compareTreePaths)).toEqual(['emails/', 'emails/B.mah', 'components/Z.mah', 'styles/a.css', 'library/']);
    expect(['library/components/', 'library/styles/'].sort(compareTreePaths)).toEqual(['library/styles/', 'library/components/']);
    expect(['styles/a10.css', 'styles/a2.css', 'styles/b/x.css'].sort(compareTreePaths)).toEqual(['styles/b/x.css', 'styles/a2.css', 'styles/a10.css']);
  });

  test('resolves activeTreePath for open email, project stylesheet, and shared library stylesheet', () => {
    expect(
      activeTreePath({
        isLibrary: false,
        file: { kind: 'email', name: 'Welcome.mah' },
        emailPath,
        componentPath,
        openStylesheet: null,
      }),
    ).toBe('emails/Welcome.mah');

    expect(
      activeTreePath({
        isLibrary: false,
        file: { kind: 'email', name: 'Welcome.mah' },
        emailPath,
        componentPath,
        openStylesheet: { path: 'styles/global.css', scope: 'library' },
      }),
    ).toBe('library/styles/global.css');

    expect(
      activeTreePath({
        isLibrary: true,
        file: null,
        emailPath,
        componentPath,
        openStylesheet: { path: 'styles/global.css', scope: 'library' },
      }),
    ).toBe('styles/global.css');
  });

  test('enforces inline rename rules and extracts target names cleanly', () => {
    const data = buildWorkspaceTreeData({
      isLibrary: false,
      emails: ['Welcome.mah'],
      components: ['Footer.mah'],
      styles: ['styles/system.css'],
      libraryComponents: ['Shared.mah'],
      libraryStyles: ['styles/global.css'],
      changes: [],
      emailPath,
      componentPath,
    });

    expect(canRenameTreePath('emails/', data.entries, false)).toBe(false);
    expect(canRenameTreePath('emails/Welcome.mah', data.entries, false)).toBe(true);
    expect(canRenameTreePath('styles/system.css', data.entries, false)).toBe(true);
    expect(canRenameTreePath('library/styles/global.css', data.entries, false)).toBe(true);
    expect(canRenameTreePath('library/components/Shared.mah', data.entries, false)).toBe(false);

    expect(renameTargetName(data.entries.get('library/styles/global.css')!, 'library/styles/brand.css')).toBe('styles/brand.css');
    expect(renameTargetName(data.entries.get('emails/Welcome.mah')!, 'emails/Launch.mah')).toBe('Launch.mah');
  });
});

describe('workspace shared library stylesheets & renameStylesheet', () => {
  test('new shared library seeds styles/global.css and supports copy & rename', async () => {
    const ws = createWorkspace(memRoot());
    const lib = await ws.library();
    expect(await lib.stylesheets()).toContain('styles/global.css');
    expect(await lib.readStylesheet('styles/global.css')).toContain('--brand-ink');

    const project = await ws.createProject('Brand A');
    await project.copyStylesheetFrom(lib, 'styles/global.css');
    expect(await project.stylesheets()).toContain('styles/global.css');

    await project.writeEmail('Welcome.mah', '<head><link rel="stylesheet" href="../styles/global.css"></head><body><p>Hi</p></body>\n');
    const renamed = await project.renameStylesheet('styles/global.css', 'theme');
    expect(renamed).toBe('styles/theme.css');
    expect(await project.stylesheets()).toContain('styles/theme.css');
    expect(await project.stylesheets()).not.toContain('styles/global.css');
    expect(await project.readEmail('Welcome.mah')).toContain('../styles/theme.css');
  });
});
