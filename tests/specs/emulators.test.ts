import { CLIENT_VARIANTS } from '../../src/clientPreview/clients';
import { arrange, emulatorGroups, isEmulatorHidden, moved, onEmulators, orderEmulators, orderGroups, resetEmulators, setEmulatorsHidden, shownGroups, shownId } from '../../src/clientPreview/emulators';
import { clientList, markCurrent } from '../../src/clientPreview/ui';
import { WORKER_ADVICE, WORKER_DEFAULTS, workerArguments, workerCommands } from '../../src/clientPreview/workerHost';
import { VARIANTS } from '../../src/htmlTools/studio/types';
import { settingById } from '../../src/settings/schema';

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
    expect(emulatorGroups(VARIANTS)[1].items.map((v) => v.id)).toEqual(['outlook-mac', 'outlook-com', 'outlook-com.mac', 'outlook', 'outlook.word', 'outlook.real']);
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

  test('an open list of clients follows', () => {
    const list = clientList({ current: 'outlook-com', onPick: () => undefined });
    document.body.append(list);
    setEmulatorsHidden(CLIENT_VARIANTS, ['outlook'], true);
    const shown = Array.from(list.querySelectorAll<HTMLElement>('.mjcp-client'));
    expect(shown.map((b) => b.dataset.id)).not.toContain('outlook');
    expect(list.querySelector<HTMLElement>('.mjcp-client[aria-checked="true"]')!.dataset.id).toBe('outlook-com');
    list.remove();
  });

  test('a brand icon shows that brand’s first client', () => {
    const picked: [string, boolean][] = [];
    const list = clientList({ current: 'outlook-com', onPick: (v, keep) => (picked.push([v.id, keep]), markCurrent(list, v.id)) });
    list.querySelector<HTMLElement>('[data-group="Gmail"]')!.click();
    expect(picked).toEqual([['gmail', true]]);
    expect(list.querySelector<HTMLElement>('.mjcp-client[aria-checked="true"]')!.dataset.id).toBe('gmail');
    list.querySelector<HTMLElement>('[data-id="gmail-app"]')!.click();
    expect(picked[1]).toEqual(['gmail-app', false]);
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
