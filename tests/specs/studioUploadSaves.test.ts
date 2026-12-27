/** Files added to the browser: every edit is saved, and two Studios on one file never lose each other's. */
import { flushSync } from 'svelte';
import { loadFiles, resetMemoryFiles, saveFile } from '../../src/htmlTools/store';
import { openStudio } from '../../src/htmlTools/studio';
import { UPLOAD_SAVE_MS } from '../../src/htmlTools/studio/uploadSaves';

vi.mock('../../src/clientPreview/models', () => ({ loadModels: vi.fn(() => Promise.resolve({})) }));

type Page = ReturnType<typeof openStudio>;
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const mail = (text: string) => `<!doctype html><html><body><p>${text}</p></body></html>`;
const file = (name: string, html: string) => ({ name, type: 'text/html', text: async () => html }) as unknown as File;

describe('Studio: files added to the browser', () => {
  const pages: Page[] = [];
  const open = async () => {
    const page = openStudio({} as any);
    pages.push(page);
    await wait();
    return page;
  };
  const stored = async (name: string) => (await loadFiles()).find((f) => f.name === name)?.html;
  const banner = () => (flushSync(), document.querySelector<HTMLElement>('[data-conflict]'));
  const answer = (label: string) => Array.from(banner()!.querySelectorAll('button')).find((b) => b.textContent!.trim() === label)!.click();

  beforeAll(async () => {
    await Promise.all([import('../../src/htmlTools/tools'), import('../../src/production')]);
  });
  beforeEach(() => {
    localStorage.clear();
    resetMemoryFiles();
    (globalThis as any).fetch = vi.fn(async () => ({ ok: true, json: async () => ({ enabled: true, from: 'me@x.test' }) }));
  });
  afterEach(() => {
    pages.splice(0).forEach((p) => p.close());
    (globalThis as any).fetch = undefined;
  });

  test('an edit in one file doesn’t drop the save of another', async () => {
    const page = await open();
    await page.addFiles([file('a.html', mail('A')), file('b.html', mail('B'))]);
    page.openPath('a.html');
    page.setCode(mail('A edited'));
    page.openPath('b.html');
    page.setCode(mail('B edited'));
    await wait(UPLOAD_SAVE_MS + 150);
    expect(await stored('a.html')).toBe(mail('A edited'));
    expect(await stored('b.html')).toBe(mail('B edited'));
    expect(page.getViewState!().dirty).toBe(false);
  });

  test('flushed and closed at once: nothing typed last is lost', async () => {
    const page = await open();
    await page.addFiles([file('a.html', mail('A'))]);
    page.setCode(mail('A edited'));
    void page.flushSaves();
    page.close();
    await wait(50);
    expect(await stored('a.html')).toBe(mail('A edited'));
  });

  test.each(['pagehide', 'beforeunload'])('%s saves, and notes the text in case the storage doesn’t answer in time', async (event) => {
    const page = await open();
    await page.addFiles([file('a.html', mail('A'))]);
    const [{ id }] = await loadFiles();
    page.setCode(mail('A edited'));
    window.dispatchEvent(new Event(event));
    expect(localStorage.getItem(`mahmail.studio.unsaved.${id}`)).toContain('A edited');
    await wait(50);
    expect(await stored('a.html')).toBe(mail('A edited'));
  });

  test('text a gone page only noted is back the next time', async () => {
    await saveFile({ id: 'f1', name: 'a.html', html: mail('A'), addedAt: 1 });
    localStorage.setItem('mahmail.studio.unsaved.f1', JSON.stringify({ base: mail('A'), html: mail('A noted') }));
    await open();
    await wait(50);
    expect(await stored('a.html')).toBe(mail('A noted'));
    expect(localStorage.getItem('mahmail.studio.unsaved.f1')).toBeNull();
  });

  test('two Studios on one file: a save shows in the other', async () => {
    const one = await open();
    await one.addFiles([file('a.html', mail('A'))]);
    const two = await open();
    one.setCode(mail('from one'));
    await one.flushSaves();
    await wait();
    expect(banner()).toBeNull();
    // Typed on top of what the other wrote, not over it.
    two.setCode(mail('from one, then two'));
    await two.flushSaves();
    expect(await stored('a.html')).toBe(mail('from one, then two'));
    expect(banner()).toBeNull();
  });

  test('both edited: it asks, and neither text is written over before the answer', async () => {
    const one = await open();
    await one.addFiles([file('a.html', mail('A'))]);
    const two = await open();
    two.setCode(mail('from two'));
    one.setCode(mail('from one'));
    await one.flushSaves();
    await two.flushSaves();
    await wait();
    expect(await stored('a.html')).toBe(mail('from one'));
    expect(banner()!.textContent).toContain('a.html');
    answer('Keep mine');
    await wait(50);
    expect(await stored('a.html')).toBe(mail('from two'));
    expect(banner()).toBeNull();
  });

  test('“Use theirs” takes the other text', async () => {
    const one = await open();
    await one.addFiles([file('a.html', mail('A'))]);
    const two = await open();
    two.setCode(mail('from two'));
    one.setCode(mail('from one'));
    await one.flushSaves();
    await wait();
    answer('Use theirs');
    await two.flushSaves();
    await wait(50);
    expect(await stored('a.html')).toBe(mail('from one'));
    expect(two.getViewState!().dirty).toBe(false);
  });
});
