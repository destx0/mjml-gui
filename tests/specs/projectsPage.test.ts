import { flushSync } from 'svelte';
import { describe, expect, test, vi } from 'vitest';
import { mountComponent } from '../../src/ui/kit/mount';
import HomePage from '../../src/workspace/ui/home/HomePage.svelte';
import { HomeState } from '../../src/workspace/ui/home/state.svelte';

const info = (id: string, name: string, emails: string[] = ['Welcome.mah']) => ({ id, name, emails, updatedAt: 1, library: false });

function open() {
  const home = new HomeState();
  const props = {
    home,
    onPickFolder: vi.fn(),
    onReopen: vi.fn(),
    onBrowserStorage: vi.fn(),
    onFolderMenu: vi.fn(),
    onNew: vi.fn(),
    onOpen: vi.fn(),
    onOpenLibrary: vi.fn(),
    onProjectMenu: vi.fn(),
    thumbnail: vi.fn(() => ({ html: Promise.resolve('<p>Hi</p>'), release: vi.fn() })),
    onMenu: vi.fn(),
    library: { onNew: vi.fn(), onOpen: vi.fn(), onStyle: vi.fn(), onMenu: vi.fn(), onClose: vi.fn(), thumbnail: vi.fn(() => ({ html: Promise.resolve('<p>Hi</p>'), release: vi.fn() })) },
  };
  const page = mountComponent(HomePage, props);
  const root = document.querySelector<HTMLElement>('.mjws-home')!;
  const button = (name: string) => Array.from(root.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') || b.textContent || '').includes(name))!;
  return { home, props, page, root, button };
}

describe('projects screen', () => {
  test('hidden until shown; the welcome screen before a folder is chosen', () => {
    const { home, props, page, root, button } = open();
    expect(root.hidden).toBe(true);
    home.reopen = 'Emails';
    home.shown = true;
    flushSync();
    expect(root.hidden).toBe(false);
    button('Reopen “Emails”').click();
    expect(props.onReopen).toHaveBeenCalled();
    page.destroy();
  });

  test('lists projects, searches names and emails, opens the first match with Enter', () => {
    const { home, props, page, root, button } = open();
    home.folder = 'Emails';
    home.shown = true;
    home.projects = [info('a', 'Acme'), info('n', 'Nest', ['Retirement.mah', 'Leavers.mah'])];
    flushSync();
    const names = () => Array.from(root.querySelectorAll('[data-project]')).map((c) => c.getAttribute('data-project'));
    expect(names()).toEqual(['a', 'n']);
    const search = root.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'leav';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(names()).toEqual(['n']);
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(props.onOpen).toHaveBeenCalledWith('n');
    button('More for Nest').click();
    expect(props.onProjectMenu.mock.calls[0][0].id).toBe('n');
    page.destroy();
  });

  test('no projects: the first tile makes one', () => {
    const { home, props, page, button } = open();
    home.folder = 'Emails';
    home.shown = true;
    home.projects = [];
    flushSync();
    button('No projects yet').click();
    expect(props.onNew).toHaveBeenCalled();
    page.destroy();
  });

  test('a project being made shows as a card at once; a folder being read shows it is', () => {
    const { home, page, root, button } = open();
    home.folder = 'Emails';
    home.shown = true;
    flushSync();
    expect(root.querySelector('[role="status"]')!.getAttribute('aria-label')).toBe('Reading the folder');
    home.projects = [info('a', 'Acme')];
    home.creating = 'Spring news';
    flushSync();
    expect(root.querySelector('[data-creating]')!.textContent).toContain('Spring news');
    expect(root.querySelector('[data-creating] .animate-spin')).toBeTruthy();
    expect((button('New project') as HTMLButtonElement).disabled).toBe(true);
    home.creating = '';
    flushSync();
    expect(root.querySelector('[data-creating]')).toBeNull();
    page.destroy();
  });

  test('the shared library: its components as pictures, its styles, back to the projects', () => {
    const { home, props, page, root, button } = open();
    home.folder = 'Emails';
    home.shown = true;
    home.library = { components: [], styles: ['styles/global.scss'] };
    flushSync();
    expect(root.querySelector('h1')!.textContent).toBe('Shared library');
    button('Nothing shared yet').click();
    expect(props.library.onNew).toHaveBeenCalled();
    button('global.scss').click();
    expect(props.library.onStyle).toHaveBeenCalledWith('styles/global.scss');
    home.library = { components: ['Footer.mah', 'Promo.mah'], styles: [] };
    flushSync();
    root.querySelector<HTMLElement>('[data-project="Promo.mah"]')!.click();
    expect(props.library.onOpen).toHaveBeenCalledWith('Promo.mah');
    button('Close').click();
    expect(props.library.onClose).toHaveBeenCalled();
    page.destroy();
  });
});
