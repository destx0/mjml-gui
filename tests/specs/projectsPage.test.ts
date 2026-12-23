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
});
