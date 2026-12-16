import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { loadMahSource } from '../../src/mah/editor';
import { buildEml } from '../../src/eml';
import { cmdSendPanel, evSendPanel, loadLibrary, parseTyped } from '../../src/sendPanel';
import type { Mock } from 'vitest';

const MAH = '<head>\n  <title>Design subject</title>\n</head>\n<body>\n  <p>Hello</p>\n</body>\n';

const FILE = buildEml('<p>From the file</p><img src="cid:logo.png">', { from: 'Shop <hello@shop.example.com>', to: 'customers@list.example.com', subject: 'Spring sale' }, new Date(0), [
  { cid: 'logo.png', filename: 'logo.png', contentType: 'image/png', data: 'iVBORw0KGgo=' },
]);

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

describe('send panel', () => {
  let editor: Editor;
  let fetchMock: Mock;
  const realFetch = global.fetch;
  const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(init.body));
  const panel = () => document.querySelector('.mjml-send') as HTMLElement;
  const q = <T extends HTMLElement>(sel: string) => panel().querySelector(sel) as T;
  const chips = () => Array.from(panel().querySelectorAll('.mjml-send-to .mjml-send-chip > span')).map((c) => c.textContent);

  beforeEach(() => new Promise<void>((done) => {
    localStorage.clear();
    fetchMock = vi.fn(async (_url: string, init?: any) =>
      init?.method === 'POST'
        ? { ok: true, status: 200, json: async () => ({ ok: true, to: JSON.parse(init.body).to }) }
        : { ok: true, status: 200, json: async () => ({ enabled: true, from: 'Test <t@mail.example.com>' }) },
    );
    (global as any).fetch = fetchMock;
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(() => {
    editor.destroy();
    expect(document.querySelector('.mjml-send')).toBeNull();
    (global as any).fetch = realFetch;
  });

  test('sends this design to the last recipients, with recent ones a click away', async () => {
    localStorage.setItem('mahmail.sendLast', JSON.stringify(['last@example.com']));
    localStorage.setItem('mahmail.sendRecent', JSON.stringify(['last@example.com', 'old@example.com']));
    loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
    await editor.Commands.run(cmdSendPanel);
    await tick();

    expect(q('.mjml-send-item.is-on').textContent).toContain('This design');
    expect(q('.mjml-send-subj').textContent).toBe('Design subject');
    expect(chips()).toEqual(['last@example.com']);
    // Source by default: the email as it will go out.
    expect(q('.mjml-send-src').textContent).toContain('To: last@example.com');
    (q('.mjml-send-person-toggle[aria-checked="false"]') as HTMLButtonElement).click();
    expect(chips()).toEqual(['last@example.com', 'old@example.com']);

    const input = q<HTMLInputElement>('.mjml-send-to input');
    input.value = 'me@example.com';
    input.dispatchEvent(new Event('input'));
    expect(q<HTMLButtonElement>('.mjml-send-go').disabled).toBe(false);
    q<HTMLButtonElement>('.mjml-send-go').click();
    await tick();
    const [body] = posts();
    expect(body.to).toEqual(['last@example.com', 'old@example.com', 'me@example.com']);
    expect(body.subject).toBe('Design subject');
    expect(body.html).toContain('Hello');
    expect(q('.mjml-send-status').textContent).toBe('Sent to 3 people');
    expect(q('.mjml-send-item.is-on').textContent).toMatch(/Sent \d\d:\d\d/);
    expect(JSON.parse(localStorage.getItem('mahmail.sendLast')!)).toEqual(['last@example.com', 'old@example.com', 'me@example.com']);
  });

  test('adds an .eml file, shows its source with this send’s changes, and sends it', async () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
    await editor.Commands.run(cmdSendPanel);
    await tick();
    expect(q<HTMLButtonElement>('.mjml-send-go').disabled).toBe(true);

    const input = q<HTMLInputElement>('.mjml-send-lib input[type=file]');
    const file = new File([FILE], 'spring.eml', { type: 'message/rfc822' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await tick(60);

    expect(q('.mjml-send-item.is-on').textContent).toContain('Spring sale');
    expect(q('.mjml-send-item.is-on').textContent).toContain('spring.eml');
    expect((await loadLibrary()).map((r) => r.name)).toContain('spring.eml');

    // The file's own recipient is offered, never prefilled.
    expect(chips()).toEqual([]);
    const hint = q<HTMLButtonElement>('.mjml-send-hint');
    expect(hint.textContent).toBe('customers@list.example.com');

    const typed = q<HTMLInputElement>('.mjml-send-to input');
    typed.value = 'qa@team.dev';
    typed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(chips()).toEqual(['qa@team.dev']);

    // Subject typed over the file's.
    const subj = q('.mjml-send-subj');
    subj.textContent = '[TEST] Spring sale';
    subj.dispatchEvent(new Event('blur'));
    expect(q('.mjml-send-subj').classList.contains('is-changed')).toBe(true);

    const src = q('.mjml-send-src');
    expect(src.querySelector('.del')!.textContent).toBe('From: Shop <hello@shop.example.com>');
    const added = Array.from(src.querySelectorAll('.add')).map((n) => n.textContent);
    expect(added).toEqual(['From: Shop <t@mail.example.com>', 'To: qa@team.dev', 'Subject: [TEST] Spring sale', 'X-Original-To: customers@list.example.com']);

    // Preview: sandboxed, cid images resolved.
    (panel().querySelector('.mjml-send-seg [data-view=preview]') as HTMLButtonElement).click();
    const frame = q<HTMLIFrameElement>('.mjml-send-frame');
    expect(frame.getAttribute('sandbox')).toBe('');
    expect(frame.srcdoc).toContain('data:image/png;base64,iVBORw0KGgo=');

    q<HTMLButtonElement>('.mjml-send-go').click();
    await tick();
    const [body] = posts();
    expect(body).toMatchObject({
      to: ['qa@team.dev'],
      subject: '[TEST] Spring sale',
      html: '<p>From the file</p><img src="cid:logo.png">',
      inline: [{ cid: 'logo.png', filename: 'logo.png', contentType: 'image/png', data: 'iVBORw0KGgo=' }],
      fromName: 'Shop',
      originalTo: ['customers@list.example.com'],
    });

    // Removing the file selects the design again.
    q<HTMLButtonElement>('.mjml-send-item.is-on .mjml-send-del').click();
    await tick();
    expect(q('.mjml-send-item.is-on').textContent).toContain('This design');
    expect((await loadLibrary()).map((r) => r.name)).not.toContain('spring.eml');
  });

  test('opens full screen, not in a modal, and closes with Esc or the close button', async () => {
    const seen: boolean[] = [];
    editor.on(evSendPanel, (open: boolean) => seen.push(open));
    loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
    await editor.Commands.run(cmdSendPanel);
    await tick();
    expect(panel().parentElement).toBe(document.body);
    expect(editor.Modal.isOpen()).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(panel()).toBeNull();
    expect(editor.Commands.isActive(cmdSendPanel)).toBe(false);

    await editor.Commands.run(cmdSendPanel);
    await tick();
    q<HTMLButtonElement>('.mjml-send-close').click();
    expect(panel()).toBeNull();
    expect(seen).toEqual([true, false, true, false]);
  });

  test('suggests remembered recipients by name or address as you type, and remembers names', async () => {
    localStorage.setItem('mahmail.sendRecent', JSON.stringify(['jane@acme.com', 'bob@corp.io', 'janet@corp.io']));
    localStorage.setItem('mahmail.sendNames', JSON.stringify({ 'bob@corp.io': 'Bob Stone' }));
    loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
    await editor.Commands.run(cmdSendPanel);
    await tick();
    const input = q<HTMLInputElement>('.mjml-send-to input');
    const opts = () => Array.from(panel().querySelectorAll('.mjml-send-opt')).map((o) => o.textContent);
    const type = (value: string) => {
      input.value = ''; // jsdom blurs on every focus(): don't commit what the last step left
      input.focus();
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const key = (k: string) => input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

    type('jan');
    expect(opts()).toEqual(['jane@acme.com', 'janet@corp.io']);
    key('ArrowDown');
    key('Enter');
    expect(chips()).toEqual(['janet@corp.io']);
    expect(q('.mjml-send-suggest').hidden).toBe(true);

    // By name; the chosen address is left out of later suggestions.
    type('bob');
    expect(opts()).toEqual(['Bob Stonebob@corp.io']);
    (panel().querySelector('.mjml-send-opt') as HTMLElement).click();
    expect(chips()).toEqual(['janet@corp.io', 'bob@corp.io']);

    // Esc closes the list, not the page.
    type('j');
    expect(opts()).toEqual(['jane@acme.com']);
    key('Escape');
    expect(q('.mjml-send-suggest').hidden).toBe(true);
    expect(panel()).toBeTruthy();

    // Forget one.
    type('jane');
    (panel().querySelector('.mjml-send-forget') as HTMLButtonElement).click();
    expect(JSON.parse(localStorage.getItem('mahmail.sendRecent')!)).not.toContain('jane@acme.com');

    // A new person typed with a name is remembered with it after the send.
    type('Ana Ruiz <ana@new.dev>');
    key('Enter');
    expect(chips()).toEqual(['janet@corp.io', 'bob@corp.io', 'ana@new.dev']);
    q<HTMLButtonElement>('.mjml-send-go').click();
    await tick();
    expect(JSON.parse(localStorage.getItem('mahmail.sendRecent')!).slice(0, 3)).toEqual(['janet@corp.io', 'bob@corp.io', 'ana@new.dev']);
    expect(JSON.parse(localStorage.getItem('mahmail.sendNames')!)).toEqual({ 'bob@corp.io': 'Bob Stone', 'ana@new.dev': 'Ana Ruiz' });
  });

  test('lists saved recipients as checkboxes to tick, untick, all/clear, add, and forget', async () => {
    localStorage.setItem('mahmail.sendLast', JSON.stringify(['alice@team.dev', 'carol@team.dev']));
    localStorage.setItem('mahmail.sendRecent', JSON.stringify(['alice@team.dev', 'bob@team.dev', 'carol@team.dev', 'dave@team.dev']));
    loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
    await editor.Commands.run(cmdSendPanel);
    await tick();

    const people = () =>
      Array.from(panel().querySelectorAll('.mjml-send-person-toggle')).map((b) => `${b.querySelector('.a')!.textContent}:${b.getAttribute('aria-checked')}`);
    expect(people()).toEqual(['alice@team.dev:true', 'bob@team.dev:false', 'carol@team.dev:true', 'dave@team.dev:false']);

    // Tick bob, untick alice: order stays steady and To chips match.
    (panel().querySelectorAll('.mjml-send-person-toggle')[1] as HTMLButtonElement).click();
    (panel().querySelectorAll('.mjml-send-person-toggle')[0] as HTMLButtonElement).click();
    expect(people()).toEqual(['alice@team.dev:false', 'bob@team.dev:true', 'carol@team.dev:true', 'dave@team.dev:false']);
    expect(chips()).toEqual(['carol@team.dev', 'bob@team.dev']);

    // All ticks everyone; Clear unticks everyone.
    (panel().querySelector('.mjml-send-people-act button') as HTMLButtonElement).click();
    expect(people()).toEqual(['alice@team.dev:true', 'bob@team.dev:true', 'carol@team.dev:true', 'dave@team.dev:true']);
    expect(chips()).toHaveLength(4);
    (panel().querySelector('.mjml-send-people-act button') as HTMLButtonElement).click();
    expect(people()).toEqual(['alice@team.dev:false', 'bob@team.dev:false', 'carol@team.dev:false', 'dave@team.dev:false']);
    expect(chips()).toEqual([]);

    // Typing a new person immediately saves them as a ticked checkbox.
    const input = q<HTMLInputElement>('.mjml-send-to input');
    input.value = 'eve@team.dev';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(people()).toEqual(['alice@team.dev:false', 'bob@team.dev:false', 'carol@team.dev:false', 'dave@team.dev:false', 'eve@team.dev:true']);
    expect(JSON.parse(localStorage.getItem('mahmail.sendRecent')!)).toContain('eve@team.dev');

    // Forgetting removes them from the checklist, To, and localStorage.
    (panel().querySelectorAll('.mjml-send-person-del')[4] as HTMLButtonElement).click();
    expect(people()).toEqual(['alice@team.dev:false', 'bob@team.dev:false', 'carol@team.dev:false', 'dave@team.dev:false']);
    expect(chips()).toEqual([]);
    expect(JSON.parse(localStorage.getItem('mahmail.sendRecent')!)).not.toContain('eve@team.dev');
  });

  test('drops several .eml files, ticks them, and sends each to every recipient', async () => {
    localStorage.setItem('mahmail.sendLast', JSON.stringify(['a@team.dev', 'b@team.dev']));
    loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
    await editor.Commands.run(cmdSendPanel);
    await tick();
    const fileOf = (subject: string, name: string) =>
      new File([buildEml(`<p>${subject}</p>`, { from: 'Shop <hello@shop.example.com>', to: 'x@list.example.com', subject }, new Date(0))], name, { type: 'message/rfc822' });
    const input = q<HTMLInputElement>('.mjml-send-lib input[type=file]');
    Object.defineProperty(input, 'files', { value: [fileOf('One', 'one.eml'), fileOf('Two', 'two.eml'), fileOf('Three', 'three.eml')], configurable: true });
    input.dispatchEvent(new Event('change'));
    await tick(60);

    const boxes = () => Array.from(panel().querySelectorAll('.mjml-send-check')).map((b) => b.getAttribute('aria-checked'));
    expect(boxes()).toEqual(['false', 'true', 'true', 'true']); // the design, then the dropped files
    expect(q('.mjml-send-sel > span').textContent).toBe('3 selected');
    expect(q('.mjml-send-go').textContent).toBe('Send 3');

    // Untick one; the one on screen doesn't change.
    const shown = q('.mjml-send-subj').textContent;
    (panel().querySelectorAll('.mjml-send-check')[3] as HTMLButtonElement).click();
    expect(q('.mjml-send-go').textContent).toBe('Send 2');
    expect(q('.mjml-send-subj').textContent).toBe(shown);

    // The second email fails on its own; the first still goes.
    let n = 0;
    fetchMock.mockImplementation(async (_url: string, init?: any) =>
      init?.method === 'POST'
        ? ++n === 2
          ? { ok: false, status: 400, json: async () => ({ error: 'An attachment could not be read.' }) }
          : { ok: true, status: 200, json: async () => ({ ok: true, to: JSON.parse(init.body).to }) }
        : { ok: true, status: 200, json: async () => ({ enabled: true, from: 't@mail.example.com' }) },
    );
    q<HTMLButtonElement>('.mjml-send-go').click();
    await tick(60);
    const calls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(calls.map(([, init]) => JSON.parse(init.body).subject)).toEqual(['Three', 'Two']);
    expect(calls.every(([, init]) => JSON.parse(init.body).to.join() === 'a@team.dev,b@team.dev')).toBe(true);
    const batchIds = calls.map(([, init]) => init.headers['X-Send-Batch']);
    expect(batchIds[0]).toBeTruthy();
    expect(batchIds[1]).toBe(batchIds[0]);
    expect(q('.mjml-send-status').textContent).toBe('Sent 1 of 2. two.eml: An attachment could not be read.');
    // Only the failed one stays ticked, to retry.
    expect(boxes()).toEqual(['false', 'false', 'true', 'false']);
    expect(panel().querySelectorAll('.mjml-send-item')[2].textContent).toContain('Not sent');

    // Retried alone, and all good: the tick stays for the next address.
    q<HTMLButtonElement>('.mjml-send-go').click();
    await tick(60);
    expect(q('.mjml-send-status').textContent).toBe('Sent to a@team.dev and b@team.dev');
    expect(boxes()).toEqual(['false', 'false', 'true', 'false']);
    expect(panel().querySelectorAll('.mjml-send-item')[2].textContent).toMatch(/Sent \d\d:\d\d/);

    q<HTMLButtonElement>('.mjml-send-sel button:last-child').click();
    expect(boxes()).toEqual(['false', 'false', 'false', 'false']);
    expect(q('.mjml-send-sel').hidden).toBe(true);

    for (const del of Array.from(panel().querySelectorAll<HTMLButtonElement>('.mjml-send-del'))) del.click();
    await tick();
    expect(await loadLibrary()).toEqual([]);
  });

  test('a limit stops the rest of a multi-email send', async () => {
    localStorage.setItem('mahmail.sendLast', JSON.stringify(['a@team.dev']));
    fetchMock.mockImplementation(async (_url: string, init?: any) =>
      init?.method === 'POST'
        ? { ok: false, status: 429, json: async () => ({ error: 'You can send 10 tests an hour.' }) }
        : { ok: true, status: 200, json: async () => ({ enabled: true, from: 't@mail.example.com' }) },
    );
    loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
    await editor.Commands.run(cmdSendPanel);
    await tick();
    const input = q<HTMLInputElement>('.mjml-send-lib input[type=file]');
    Object.defineProperty(input, 'files', { value: [new File([FILE], 'a.eml'), new File([FILE], 'b.eml')], configurable: true });
    input.dispatchEvent(new Event('change'));
    await tick(60);
    // Shift-tick a range: the design through the second file.
    const box = (i: number) => panel().querySelectorAll<HTMLButtonElement>('.mjml-send-check')[i];
    box(1).click();
    box(2).click();
    expect(q('.mjml-send-go').textContent).toBe('Send');
    box(0).click();
    box(2).dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true }));
    await tick();
    expect(q('.mjml-send-go').textContent).toBe('Send 3');
    q<HTMLButtonElement>('.mjml-send-go').click();
    await tick(60);
    expect(posts()).toHaveLength(1);
    expect(q('.mjml-send-status').textContent).toBe('Nothing sent. You can send 10 tests an hour.');
    expect(q<HTMLButtonElement>('.mjml-send-go').disabled).toBe(false);
  });

  describe('a folder on disk', () => {
    let clock = 1000;
    const emlOf = (subject: string) => buildEml(`<p>${subject}</p>`, { from: 'Shop <hello@shop.example.com>', to: 'list@example.com', subject }, new Date(0));
    type Tree = { [name: string]: string | Tree };
    const times = new Map<string, number>();
    /** A FileSystemDirectoryHandle stand-in over a mutable tree of names → contents. */
    const dirHandle = (name: string, tree: Tree, perm: { state: string }): any => {
      const handle: any = {
        kind: 'directory',
        name,
        queryPermission: async () => perm.state,
        requestPermission: vi.fn(async () => (perm.state = 'granted')),
        isSameEntry: async (other: any) => other === handle,
        values() {
          const list = Object.entries(tree).map(([n, v]) =>
            typeof v === 'string'
              ? { kind: 'file', name: n, getFile: async () => new File([v], n, { lastModified: times.get(`${name}/${n}`) ?? (times.set(`${name}/${n}`, clock++), times.get(`${name}/${n}`)) }) }
              : dirHandle(n, v, perm),
          );
          let i = 0;
          return { next: async () => (i < list.length ? { done: false, value: list[i++] } : { done: true, value: undefined }) };
        },
      };
      return handle;
    };
    const dirRows = () => Array.from(panel().querySelectorAll('.mjml-send-item.is-dir'));
    const rowText = () => dirRows().map((r) => `${r.querySelector('.s')!.textContent}|${r.querySelector('.f')!.textContent}|${r.querySelector('.mjml-send-check')!.getAttribute('aria-checked')}`);
    const headBox = () => q('.mjml-send-dir .mjml-send-check');

    afterEach(() => delete (window as any).showDirectoryPicker);

    test('lists every .eml in it to tick and send, rescans on focus, and is remembered', async () => {
      const perm = { state: 'granted' };
      const tree: Tree = { 'old.eml': emlOf('Old'), 'notes.txt': 'x', '.trash': { 'gone.eml': emlOf('Gone') }, q4: { 'new.eml': emlOf('New') } };
      times.set('Campaigns/old.eml', 1);
      const root = dirHandle('Campaigns', tree, perm);
      (window as any).showDirectoryPicker = vi.fn(async () => root);
      localStorage.setItem('mahmail.sendLast', JSON.stringify(['qa@team.dev']));
      loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
      await editor.Commands.run(cmdSendPanel);
      await tick();

      (panel().querySelectorAll('.mjml-send-add')[1] as HTMLButtonElement).click(); // Open folder
      await tick(80);
      expect(q('.mjml-send-dir .n').textContent).toBe('Campaigns');
      expect(q('.mjml-send-dir .c').textContent).toBe('2');
      // Newest first, subfolders included, nothing ticked, nothing copied into the library.
      expect(rowText()).toEqual(['New|q4/new.eml|false', 'Old|old.eml|false']);
      expect((await loadLibrary()).map((r) => r.name)).not.toEqual(expect.arrayContaining(['old.eml']));
      expect(dirRows().some((r) => r.querySelector('.mjml-send-del'))).toBe(false);

      headBox().click();
      expect(q('.mjml-send-go').textContent).toBe('Send 2');
      (dirRows()[1].querySelector('.mjml-send-check') as HTMLButtonElement).click();
      expect(headBox().getAttribute('aria-checked')).toBe('mixed');

      // A file saved while away shows up when the window gets focus; ticks are kept.
      tree['fresh.eml'] = emlOf('Fresh');
      window.dispatchEvent(new Event('focus'));
      await tick(80);
      expect(rowText()).toEqual(['Fresh|fresh.eml|false', 'New|q4/new.eml|true', 'Old|old.eml|false']);

      q<HTMLButtonElement>('.mjml-send-go').click();
      await tick(60);
      expect(posts().map((b) => b.subject)).toEqual(['New']);
      expect(dirRows()[1].textContent).toMatch(/Sent \d\d:\d\d/);

      // Open a folder email, close, and reopen: the folder and that open email come back, with what was sent from it.
      (dirRows()[1].querySelector('.mjml-send-pick') as HTMLButtonElement).click();
      await tick();
      expect(q('.mjml-send-subj').textContent).toBe('New');
      q<HTMLButtonElement>('.mjml-send-close').click();
      await editor.Commands.run(cmdSendPanel);
      await tick(80);
      expect(rowText().map((r) => r.split('|')[0])).toEqual(['Fresh', 'New', 'Old']);
      expect(dirRows()[1].textContent).toMatch(/Sent \d\d:\d\d/);
      expect(q('.mjml-send-subj').textContent).toBe('New');

      // Closing the folder only takes it off the list.
      (panel().querySelector('.mjml-send-dir button[aria-label^="Close"]') as HTMLButtonElement).click();
      await tick();
      expect(dirRows()).toHaveLength(0);
      expect(panel().querySelector('.mjml-send-dir')).toBeNull();
      expect('fresh.eml' in tree).toBe(true);
    });

    test('after a browser restart, one click reconnects the folder', async () => {
      const perm = { state: 'granted' };
      const root = dirHandle('Inbox', { 'a.eml': emlOf('A') }, perm);
      (window as any).showDirectoryPicker = vi.fn(async () => root);
      loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
      await editor.Commands.run(cmdSendPanel);
      await tick();
      (panel().querySelectorAll('.mjml-send-add')[1] as HTMLButtonElement).click();
      await tick(80);
      expect(dirRows()).toHaveLength(1);

      perm.state = 'prompt';
      q<HTMLButtonElement>('.mjml-send-close').click();
      await editor.Commands.run(cmdSendPanel);
      await tick(80);
      expect(dirRows()).toHaveLength(0);
      q<HTMLButtonElement>('.mjml-send-reconnect').click();
      await tick(80);
      expect(root.requestPermission).toHaveBeenCalled();
      expect(rowText()).toEqual(['A|a.eml|false']);
      (panel().querySelector('.mjml-send-dir button[aria-label^="Close"]') as HTMLButtonElement).click();
    });
  });

  test('parses typed recipients with or without names', () => {
    expect(parseTyped('a@b.com c@d.com; "Ana Ruiz" <ana@new.dev>, Bo <bo@x.io>')).toEqual([
      { name: '', address: 'a@b.com' },
      { name: '', address: 'c@d.com' },
      { name: 'Ana Ruiz', address: 'ana@new.dev' },
      { name: 'Bo', address: 'bo@x.io' },
    ]);
  });

  test('server errors show under the recipients and keep the button usable', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: any) =>
      init?.method === 'POST'
        ? { ok: false, status: 429, json: async () => ({ error: 'You can send 10 tests an hour.' }) }
        : { ok: true, status: 200, json: async () => ({ enabled: true, from: 't@mail.example.com' }) },
    );
    localStorage.setItem('mahmail.sendLast', JSON.stringify(['a@b.com']));
    loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
    await editor.Commands.run(cmdSendPanel);
    await tick();
    q<HTMLButtonElement>('.mjml-send-go').click();
    await tick();
    expect(q('.mjml-send-status').textContent).toBe('You can send 10 tests an hour.');
    expect(q('.mjml-send-status').dataset.state).toBe('error');
    expect(q<HTMLButtonElement>('.mjml-send-go').disabled).toBe(false);
  });
});
