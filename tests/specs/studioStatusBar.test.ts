/** Studio's bottom bar always has the way back to the code and the files. */
import { flushSync } from 'svelte';
import { StudioUi } from '../../src/htmlTools/studio/ui.svelte';
import StatusBar from '../../src/htmlTools/studio/view/StatusBar.svelte';
import { mountComponent } from '../../src/ui/kit/mount';

test('no file open and the drawer closed: Code and Files stay in sight', () => {
  localStorage.clear();
  const toggleDrawer = vi.fn(() => (ui.drawerOn = !ui.drawerOn));
  const ui: StudioUi = new StudioUi({ mode: 'input', left: true, drawer: true, drawerSplit: false } as any, {} as any, { toggleDrawer } as any);
  ui.empty = true;
  const bar = mountComponent(StatusBar, { ui, columns: 'auto minmax(0, 1fr)' });
  // As a size container it is as wide as its column: 0 when that is `auto`, with nothing to give it a width.
  const collapses = () => (flushSync(), document.querySelector('[data-status-bar] > div')!.classList.contains('@container/code'));
  const button = (words: string) => [...document.querySelectorAll('[data-status-bar] button')].find((b) => b.textContent!.trim() === words) as HTMLButtonElement;

  expect(collapses()).toBe(true);
  button('Files').click();
  expect(ui.drawerOn).toBe(false);
  expect(collapses()).toBe(false);
  expect(button('Code')).toBeTruthy();
  button('Files').click();
  expect(collapses()).toBe(true);
  // With a file, the code's column gives it a width.
  ui.drawerOn = false;
  ui.empty = false;
  expect(collapses()).toBe(true);
  ui.prefs.left = false;
  expect(collapses()).toBe(false);
  bar.destroy();
});

test('Sync is paused while the Inspector is open: a click turns it on anyway, closing brings back what you had', () => {
  const ui: StudioUi = new StudioUi({ mode: 'input', scrollSync: true } as any, {} as any, { scrollSync: () => ui.flipSync() } as any);
  const bar = mountComponent(StatusBar, { ui, columns: 'auto minmax(0, 1fr)' });
  const button = document.querySelector<HTMLButtonElement>('[data-st="sync"] button')!;
  const on = () => (flushSync(), button.getAttribute('aria-pressed') === 'true');
  expect(on()).toBe(true);
  ui.syncPaused = true;
  expect(on()).toBe(false);
  expect(button.title).toContain('paused');
  // The setting itself stays.
  expect(ui.prefs.scrollSync).toBe(true);
  ui.syncPaused = false;
  expect(on()).toBe(true);
  ui.syncPaused = true;
  button.click();
  expect(on()).toBe(true);
  button.click();
  expect(on()).toBe(false);
  ui.syncPaused = true;
  ui.syncPaused = false;
  expect(on()).toBe(false);
  bar.destroy();
});
