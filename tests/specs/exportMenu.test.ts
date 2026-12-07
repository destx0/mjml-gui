import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdDownloadHtml, cmdDownloadMjml, cmdExportMenu } from '../../src/commands/exportMenu';

const MJML = '<mjml><mj-body><mj-section><mj-column><mj-text>Hello</mj-text></mj-column></mj-section></mj-body></mjml>';

describe('export menu', () => {
  let editor: Editor;

  let fetchMock: jest.Mock;
  const realFetch = global.fetch;

  beforeEach((done) => {
    // No send server by default.
    fetchMock = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
    (global as any).fetch = fetchMock;
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(() => {
    try {
      editor.Modal.close();
    } catch {
      // already closed
    }
    editor.destroy();
    document.querySelectorAll('.mjml-export-row').forEach((el) => el.remove());
    (global as any).fetch = realFetch;
  });

  test('offers Send test only when the server can send, and posts the email', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: any) =>
      init?.method === 'POST'
        ? { ok: true, status: 200, json: async () => ({ ok: true, to: JSON.parse(init.body).to }) }
        : { ok: true, status: 200, json: async () => ({ enabled: true, from: 't@mail.example.com' }) },
    );
    editor.setComponents(MJML);
    editor.Commands.run(cmdExportMenu);
    const contentEl = editor.Modal.getContentEl() as HTMLElement;
    await new Promise((r) => setTimeout(r, 0));
    localStorage.setItem('mahmail.sendLast', JSON.stringify(['last@example.com']));
    localStorage.setItem('mahmail.sendRecent', JSON.stringify(['last@example.com', 'old@example.com']));
    editor.Modal.close();
    editor.Commands.run(cmdExportMenu);
    await new Promise((r) => setTimeout(r, 0));
    const sendRow = contentEl.querySelector('.mjml-export-send') as HTMLElement;
    expect(sendRow.textContent).toContain('Send test');
    // Last recipients prefilled; earlier ones offered under Recent.
    const chips = () => Array.from(sendRow.querySelectorAll('.mjml-export-to .mjml-export-chip')).map((c) => c.firstChild!.textContent);
    expect(chips()).toEqual(['last@example.com']);
    expect(sendRow.querySelector('.mjml-export-recent')!.textContent).toContain('old@example.com');
    (sendRow.querySelector('.mjml-export-recent .mjml-export-chip button') as HTMLButtonElement).click();
    expect(chips()).toEqual(['last@example.com', 'old@example.com']);
    (sendRow.querySelector('.mjml-export-to .mjml-export-chip button') as HTMLButtonElement).click();
    expect(chips()).toEqual(['old@example.com']);
    // Typed addresses (several at once) become chips on send.
    (sendRow.querySelector('input') as HTMLInputElement).value = 'me@example.com, you@example.com';
    (sendRow.querySelector('.mjml-export-row button') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    const body = JSON.parse(post[1].body);
    expect(post[0]).toBe('/api/send');
    expect(body.to).toEqual(['old@example.com', 'me@example.com', 'you@example.com']);
    expect(body.html).toContain('Hello');
    expect(sendRow.querySelector('.mjml-export-desc')!.textContent).toBe('Sent to 3 people');
    expect(JSON.parse(localStorage.getItem('mahmail.sendLast')!)).toEqual(['old@example.com', 'me@example.com', 'you@example.com']);
    expect(JSON.parse(localStorage.getItem('mahmail.sendRecent')!)).toEqual(['old@example.com', 'me@example.com', 'you@example.com', 'last@example.com']);
  });

  test('registers menu and download commands', () => {
    expect(editor.Commands.get(cmdExportMenu)).toBeTruthy();
    expect(editor.Commands.get(cmdDownloadMjml)).toBeTruthy();
    expect(editor.Commands.get(cmdDownloadHtml)).toBeTruthy();
  });

  test('opens a modal with HTML / email file / MJML rows', () => {
    editor.setComponents(MJML);
    editor.Commands.run(cmdExportMenu);
    // Modal renders inside the editor element (detached in jsdom), not document.
    const contentEl = editor.Modal.getContentEl() as HTMLElement;
    const rows = Array.from(contentEl.querySelectorAll('.mjml-export-row'));
    expect(rows).toHaveLength(3);
    const text = rows.map((r) => r.textContent).join('\n');
    expect(text).toContain('MJML');
    expect(text).toContain('HTML');
    expect(text).toContain('.eml');
    // HTML: Copy + Download; the others: Download.
    expect(rows.map((r) => r.querySelectorAll('button').length)).toEqual([2, 3, 1]);
  });

  test('Outlook buttons: Windows only; there they download the .eml and say which app to open it with', () => {
    editor.setComponents(MJML);
    editor.Commands.run(cmdExportMenu);
    let row = (editor.Modal.getContentEl() as HTMLElement).querySelectorAll('.mjml-export-row')[1] as HTMLElement;
    const [outlook, classic] = Array.from(row.querySelectorAll('button')) as HTMLButtonElement[];
    expect([outlook.textContent, classic.textContent]).toEqual(['Outlook', 'Outlook Classic']);
    expect(classic.getAttribute('aria-disabled')).toBe('true');
    const run = jest.spyOn(editor.Commands, 'run');
    classic.click();
    expect(run).not.toHaveBeenCalledWith('mjml-export-eml');
    expect(row.querySelector('.mjml-export-desc')!.textContent).toMatch(/needs Windows/);
    editor.Modal.close();

    const platform = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), 'platform')!;
    Object.defineProperty(navigator, 'platform', { value: 'Win32', configurable: true });
    try {
      editor.Commands.run(cmdExportMenu);
      row = (editor.Modal.getContentEl() as HTMLElement).querySelectorAll('.mjml-export-row')[1] as HTMLElement;
      const btn = row.querySelectorAll('button')[1] as HTMLButtonElement;
      expect(btn.hasAttribute('aria-disabled')).toBe(false);
      expect(btn.title).toContain('Open with → Outlook (classic)');
      btn.click();
      expect(run).toHaveBeenCalledWith('mjml-export-eml');
      expect(row.querySelector('.mjml-export-desc')!.textContent).toBe('Downloaded — open it with Outlook (classic).');
      expect(editor.Modal.isOpen()).toBe(true);
    } finally {
      delete (navigator as any).platform;
      Object.getOwnPropertyDescriptor(navigator, 'platform') || Object.defineProperty(Object.getPrototypeOf(navigator), 'platform', platform);
    }
  });

  test('lists checks before export (no preview text, links to nowhere)', () => {
    editor.setComponents('<mjml><mj-body><mj-section><mj-column><mj-button href="#">Go</mj-button></mj-column></mj-section></mj-body></mjml>');
    editor.Commands.run(cmdExportMenu);
    const text = (editor.Modal.getContentEl() as HTMLElement).querySelector('.mjml-export-checks')!.textContent!;
    expect(text).toContain('to nowhere');
    expect(text).toContain('No preview text');
  });

  test('row Download closes the modal', async () => {
    editor.setComponents(MJML);
    editor.Commands.run(cmdExportMenu);
    const contentEl = editor.Modal.getContentEl() as HTMLElement;
    const download = contentEl.querySelectorAll('.mjml-export-row')[2].querySelector('button') as HTMLButtonElement;
    expect(editor.Modal.isOpen()).toBe(true);
    download.click();
    await Promise.resolve();
    expect(editor.Modal.isOpen()).toBe(false);
  });

  test('mjml-download-mjml returns the canvas MJML source', () => {
    editor.setComponents(MJML);
    const mjml = editor.Commands.run(cmdDownloadMjml) as string;
    expect(mjml).toContain('<mj-text>Hello</mj-text>');
  });

  test('mjml-download-html returns the compiled HTML', () => {
    editor.setComponents(MJML);
    const html = editor.Commands.run(cmdDownloadHtml) as string;
    expect(html).toContain('Hello');
    expect(html).toContain('<html');
  });
});
