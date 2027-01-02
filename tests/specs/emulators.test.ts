import { flushSync } from 'svelte';
import { CLIENT_VARIANTS } from '../../src/clientPreview/clients';
import { arrange, emulatorGroups, isEmulatorHidden, moved, onEmulators, orderEmulators, orderGroups, resetEmulators, setEmulatorsHidden, shownGroups, shownId } from '../../src/clientPreview/emulators';
import Clients from '../../src/clientPreview/view/Clients.svelte';
import { WORKER_ADVICE, WORKER_DEFAULTS, workerArguments, workerCommands } from '../../src/clientPreview/workerHost';
import { VARIANTS } from '../../src/htmlTools/studio/types';
import { settingById } from '../../src/settings/schema';
import { mountComponent } from '../../src/ui/kit/mount';

const ids = (list: { id: string }[]) => list.map((v) => v.id);

describe('emulators: order and visibility', () => {
  beforeEach(() => {
    localStorage.clear();
    resetEmulators();
  });

  test('as they come, until somebody changes it', () => {
    expect(ids(arrange(CLIENT_VARIANTS))).toEqual(ids([...CLIENT_VARIANTS]));
    expect(ids(arrange(VARIANTS))).toEqual(ids(VARIANTS));
  });

  test('families and their clients in the chosen order, in the editor and in Studio', () => {
    orderGroups(['Gmail', 'Outlook', 'Apple Mail', 'Yahoo', 'AOL']);
    orderEmulators(['gmail-app', 'gmail', 'gmail.mac', 'gmail-app.iphone', 'gmail-app-other']);
    expect(ids(arrange(CLIENT_VARIANTS)).slice(0, 3)).toEqual(['gmail-app', 'gmail', 'gmail.mac']);
    expect(ids(arrange(VARIANTS)).slice(0, 2)).toEqual(['gmail-app', 'gmail']);
    // One the order doesn't know stays beside its neighbour.
    orderEmulators(['outlook-mac', 'outlook-com', 'outlook']);
    expect(emulatorGroups(VARIANTS)[1].items.map((v) => v.id)).toEqual(['outlook-mac', 'outlook-com', 'outlook-com.pane', 'outlook-com.mac', 'outlook-com.wide', 'outlook', 'outlook.word', 'outlook.real']);
  });

  test('hidden ones leave every list; the last one can’t go', () => {
    const seen = vi.fn();
    const off = onEmulators(seen);
    expect(setEmulatorsHidden(VARIANTS, ids(VARIANTS.filter((v) => v.group === 'AOL')), true)).toBe(true);
    expect(seen).toHaveBeenCalledTimes(1);
    off();
    expect(shownGroups(VARIANTS)).not.toContain('AOL');
    expect(isEmulatorHidden('aol')).toBe(true);
    expect(shownId(VARIANTS, 'aol')).toBe('outlook');
    expect(setEmulatorsHidden(VARIANTS, ids(VARIANTS), true)).toBe(false);
    expect(arrange(VARIANTS).length).toBeGreaterThan(0);
    setEmulatorsHidden(VARIANTS, ['aol'], false);
    expect(ids(arrange(VARIANTS))).toContain('aol');
  });

  /** The ids listed, and the one checked. */
  const listed = () => Array.from(document.querySelectorAll<HTMLElement>('[data-id]'), (b) => b.dataset.id);
  const checked = () => document.querySelector<HTMLElement>('[data-id][aria-checked="true"]')?.dataset.id;

  test('an open list of clients follows', () => {
    const list = mountComponent(Clients, { current: 'outlook-com', onpick: () => undefined });
    expect(listed()).toContain('outlook');
    setEmulatorsHidden(CLIENT_VARIANTS, ['outlook'], true);
    flushSync();
    expect(listed()).not.toContain('outlook');
    expect(checked()).toBe('outlook-com');
    list.destroy();
  });

  test('a brand icon shows that brand’s first client', () => {
    const picked: [string, boolean][] = [];
    const onpick = (v: { id: string }, keep: boolean) => void picked.push([v.id, keep]);
    const click = (sel: string) => (document.querySelector<HTMLElement>(sel)!.click(), flushSync());
    const list = mountComponent(Clients, { current: 'outlook-com', onpick });
    click('[data-group="Outlook"]');
    expect(picked).toEqual([]);
    click('[data-group="Gmail"]');
    expect(picked).toEqual([['gmail', true]]);
    list.destroy();
    const gmail = mountComponent(Clients, { current: 'gmail', onpick });
    expect(checked()).toBe('gmail');
    click('[data-id="gmail-app"]');
    expect(picked[1]).toEqual(['gmail-app', false]);
    gmail.destroy();
  });

  test('Studio’s first client is chosen from the ones shown', () => {
    setEmulatorsHidden(VARIANTS, ['outlook'], true);
    const s = settingById('studio.client');
    expect(s.section).toBe('emulators');
    const values = s.control.kind === 'choice' ? s.control.options.map((o) => o.value) : [];
    expect(values).not.toContain('outlook');
    expect(s.get()).toBe('outlook-com');
  });

  test('moving by keyboard stops at the ends', () => {
    expect(moved(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moved(['a', 'b', 'c'], 'a', 99)).toEqual(['b', 'c', 'a']);
  });
});

describe('the Outlook worker by hand', () => {
  test('commands carry only what was changed', () => {
    expect(workerArguments(WORKER_DEFAULTS)).toBe('');
    expect(workerArguments({ ...WORKER_DEFAULTS, port: 24917, outlook: false })).toBe('-Port 24917 -NoOutlook');
    const c = workerCommands({ ...WORKER_DEFAULTS, port: 24917 }, 'https://mahmail.pugg.in');
    expect(c.paste).toContain("DownloadString('https://mahmail.pugg.in/outlook-worker/mahmail-outlook-worker.bat'))) -Port 24917\"");
    // Pasted in PowerShell too: nothing in it may be a variable there.
    expect(c.paste).not.toContain('$');
    expect(c.stop).toContain('-LocalPort 24917');
  });

  test('every reason the server gives has advice', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const source = require('fs').readFileSync('tools/outlook-worker-host.js', 'utf8') as string;
    const reasons = Array.from(source.matchAll(/(?:id: |\? |: |\[)'([a-z]+(?:-[a-z]+)?)'(?:,| :| \}|;)/g), (m) => m[1]).filter((id) => /^(no-word|no-powershell|port|locked|policy|antivirus|compiler|missing|window|stopped)/.test(id));
    expect(reasons.length).toBeGreaterThan(8);
    reasons.forEach((id) => expect(WORKER_ADVICE[id], id).toBeTruthy());
  });
});
