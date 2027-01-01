// The daemon itself is in daemonSettings.test.ts; here the browser's side, over a server of a few lines.
import { setDaemon, sendNews } from '../../src/core/daemon';
import { appPreferences } from '../../src/settings/preferences';
import { settingsOnDisk } from '../../src/settings/onDisk';

const g = globalThis as any;
// Writes are noticed on the prototype, as in a browser: tests/setup.js has a plain object, and happy-dom's own keeps a method it gave once.
class Storage {
  #m = new Map<string, string>();
  getItem = (k: string) => this.#m.get(k) ?? null;
  key = (i: number) => [...this.#m.keys()][i] ?? null;
  clear = () => this.#m.clear();
  get length() {
    return this.#m.size;
  }
  setItem(k: string, v: string) {
    this.#m.set(k, String(v));
  }
  removeItem(k: string) {
    this.#m.delete(k);
  }
}
const was = { Storage: g.Storage, localStorage: g.localStorage };
beforeAll(() => void Object.assign(g, { Storage, localStorage: new Storage() }));
afterAll(() => void Object.assign(g, was));
const realFetch = g.fetch;
let disk: Record<string, string | null>;
let sent: Record<string, string | null>[];
let down = false;
let end: () => void = () => undefined;
const meet = async () => (end = await settingsOnDisk());
const wait = (ms = 480) => new Promise((r) => setTimeout(r, ms));
/** As a reload: the page forgets, storage stays. */
const reload = async () => (end(), meet());

beforeEach(() => {
  localStorage.clear();
  disk = {};
  sent = [];
  down = false;
  setDaemon({ version: '1', boot: 'b', session: 's', platform: 'linux', role: 'owner', actor: 'owner' });
  g.fetch = vi.fn(async (_url: string, init: any) => {
    if (down) throw new TypeError('Failed to fetch');
    if (init.method !== 'POST') return Response.json({ values: disk });
    const { set } = JSON.parse(init.body);
    sent.push(set);
    Object.assign(disk, set);
    return Response.json({});
  });
});
afterEach(() => {
  end();
  end = () => undefined;
  setDaemon(null);
  g.fetch = realFetch;
});

it('the first browser gives its settings, the next one gets them', async () => {
  localStorage.setItem('mahmail.look', 'paper');
  localStorage.setItem('mahmail.views', '{}');
  localStorage.setItem('mahmail.code.drafts', '{"a":1}');
  localStorage.setItem('someone-else', 'x');
  await meet();
  await wait();
  // Open tabs, unsaved work and what isn't ours stay here.
  expect(disk).toMatchObject({ 'mahmail.look': 'paper' });
  for (const k of ['mahmail.views', 'mahmail.code.drafts', 'someone-else', 'mah.settings.synced']) expect(disk).not.toHaveProperty(k);
  end();
  localStorage.clear();
  localStorage.setItem('mahmail.look', 'swiss');
  localStorage.setItem('mahmail.keys', '{"own":{}}');
  await meet();
  expect(localStorage.getItem('mahmail.look')).toBe('paper');
  await wait();
  expect(disk['mahmail.keys']).toBe('{"own":{}}');
});

it('sends what changes, once, and only that', async () => {
  await meet();
  await wait();
  sent = [];
  localStorage.setItem('mjml-left-side-w', '200');
  localStorage.setItem('mjml-left-side-w', '240');
  localStorage.setItem('mahmail.palette', '[]');
  await wait();
  expect(sent).toEqual([{ 'mjml-left-side-w': '240' }]);
  localStorage.setItem('mjml-left-side-w', '240');
  await wait();
  expect(sent).toHaveLength(1);
  // Gone for good: no other browser brings it back.
  localStorage.removeItem('mjml-left-side-w');
  await wait();
  expect(disk['mjml-left-side-w']).toBe(null);
});

it('another browser’s change shows at once, and isn’t sent back', async () => {
  await meet();
  await wait();
  sent = [];
  const shown: unknown[] = [];
  const off = appPreferences.subscribe((p) => shown.push(p.editorLigatures));
  const next = { ...appPreferences.get(), editorLigatures: !appPreferences.get().editorLigatures };
  sendNews({ type: 'settings', values: { 'mahmail.app.prefs': JSON.stringify(next) }, by: { client: 'another', actor: 'owner' } });
  expect(shown).toContain(next.editorLigatures);
  await wait();
  expect(sent).toEqual([]);
  off();
});

it('what was changed while the server was off is kept, and sent when it is back', async () => {
  localStorage.setItem('mahmail.look', 'paper');
  await meet();
  await wait();
  end();
  localStorage.setItem('mahmail.look', 'swiss');
  await meet();
  expect(localStorage.getItem('mahmail.look')).toBe('swiss');
  await wait();
  expect(disk['mahmail.look']).toBe('swiss');
  down = true;
  localStorage.setItem('mahmail.look', 'linear');
  await wait();
  down = false;
  await reload();
  await wait();
  expect([disk['mahmail.look'], localStorage.getItem('mahmail.look')]).toEqual(['linear', 'linear']);
  // Changed elsewhere, untouched here: the file's.
  end();
  disk['mahmail.look'] = 'glass';
  await meet();
  expect(localStorage.getItem('mahmail.look')).toBe('glass');
});

it('without a server nothing is different', async () => {
  setDaemon(null);
  await meet();
  localStorage.setItem('mahmail.look', 'paper');
  await wait();
  expect(g.fetch).not.toHaveBeenCalled();
});
