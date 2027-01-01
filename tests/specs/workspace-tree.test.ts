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
      styles: ['styles/system.scss', 'styles/global.scss', 'styles/brand/_vars.scss'],
      libraryComponents: ['SharedHeader.mah'],
      libraryStyles: ['styles/global.scss', 'styles/tokens.scss'],
      changes: [{ path: 'styles/system.scss', state: 'modified' }],
      libraryChanges: [{ path: 'styles/global.scss', state: 'added' }],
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
        'styles/system.scss',
        'styles/global.scss',
        'styles/brand/',
        'styles/brand/_vars.scss',
        'library/',
        'library/styles/',
        'library/styles/global.scss',
        'library/styles/tokens.scss',
        'library/components/',
        'library/components/SharedHeader.mah',
      ]),
    );
    expect(data.overriddenStylePaths.has('styles/global.scss')).toBe(true);
    expect(data.overriddenStylePaths.has('styles/system.scss')).toBe(false);
    expect([...data.gitStatus]).toEqual([
      ['styles/system.scss', 'modified'],
      ['library/styles/global.scss', 'added'],
    ]);
    expect(data.entries.get('library/styles/global.scss')).toEqual({
      kind: 'stylesheet',
      stylePath: 'styles/global.scss',
      path: 'library/styles/global.scss',
      scope: 'library',
    });
  });

  test('exposes styles/ and components/ (no emails/ or nested library/) when inside _library', () => {
    const data = buildWorkspaceTreeData({
      isLibrary: true,
      emails: [],
      components: ['Banner.mah'],
      styles: ['styles/global.scss'],
      libraryComponents: [],
      libraryStyles: [],
      changes: [],
      emailPath,
      componentPath,
    });

    expect(data.paths).toContain('components/Banner.mah');
    expect(data.paths).toContain('styles/global.scss');
    expect(data.paths).not.toContain('emails/');
    expect(data.paths).not.toContain('library/');
    expect(data.entries.get('styles/global.scss')).toMatchObject({ scope: 'library' });
  });

  test('orders root folders emails → components → styles → library, and library styles before components', () => {
    expect(['styles/', 'library/', 'components/', 'emails/'].sort(compareTreePaths)).toEqual(['emails/', 'components/', 'styles/', 'library/']);
    // Whole paths, at any depth; folders before files, numbers as numbers.
    expect(['styles/a.scss', 'components/Z.mah', 'library/', 'emails/B.mah', 'emails/'].sort(compareTreePaths)).toEqual(['emails/', 'emails/B.mah', 'components/Z.mah', 'styles/a.scss', 'library/']);
    expect(['library/components/', 'library/styles/'].sort(compareTreePaths)).toEqual(['library/styles/', 'library/components/']);
    expect(['styles/a10.scss', 'styles/a2.scss', 'styles/b/x.scss'].sort(compareTreePaths)).toEqual(['styles/b/x.scss', 'styles/a2.scss', 'styles/a10.scss']);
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
        openStylesheet: { path: 'styles/global.scss', scope: 'library' },
      }),
    ).toBe('library/styles/global.scss');

    expect(
      activeTreePath({
        isLibrary: true,
        file: null,
        emailPath,
        componentPath,
        openStylesheet: { path: 'styles/global.scss', scope: 'library' },
      }),
    ).toBe('styles/global.scss');
  });

  test('enforces inline rename rules and extracts target names cleanly', () => {
    const data = buildWorkspaceTreeData({
      isLibrary: false,
      emails: ['Welcome.mah'],
      components: ['Footer.mah'],
      styles: ['styles/system.scss'],
      libraryComponents: ['Shared.mah'],
      libraryStyles: ['styles/global.scss'],
      changes: [],
      emailPath,
      componentPath,
    });

    expect(canRenameTreePath('emails/', data.entries, false)).toBe(false);
    expect(canRenameTreePath('emails/Welcome.mah', data.entries, false)).toBe(true);
    expect(canRenameTreePath('styles/system.scss', data.entries, false)).toBe(true);
    expect(canRenameTreePath('library/styles/global.scss', data.entries, false)).toBe(true);
    expect(canRenameTreePath('library/components/Shared.mah', data.entries, false)).toBe(false);

    expect(renameTargetName(data.entries.get('library/styles/global.scss')!, 'library/styles/brand.scss')).toBe('styles/brand.scss');
    expect(renameTargetName(data.entries.get('emails/Welcome.mah')!, 'emails/Launch.mah')).toBe('Launch.mah');
  });
});

describe('workspace shared library stylesheets & renameStylesheet', () => {
  test('new shared library seeds styles/global.scss and supports copy & rename', async () => {
    const ws = createWorkspace(memRoot());
    const lib = await ws.library();
    expect(await lib.stylesheets()).toContain('styles/global.scss');
    expect(await lib.readStylesheet('styles/global.scss')).toContain('$brand-ink');

    const project = await ws.createProject('Brand A');
    await project.copyStylesheetFrom(lib, 'styles/global.scss');
    expect(await project.stylesheets()).toContain('styles/global.scss');

    await project.writeEmail('Welcome.mah', '<head><link rel="stylesheet" href="../styles/global.scss"></head><body><p>Hi</p></body>\n');
    const renamed = await project.renameStylesheet('styles/global.scss', 'theme');
    expect(renamed).toBe('styles/theme.scss');
    expect(await project.stylesheets()).toContain('styles/theme.scss');
    expect(await project.stylesheets()).not.toContain('styles/global.scss');
    expect(await project.readEmail('Welcome.mah')).toContain('../styles/theme.scss');
  });
});
