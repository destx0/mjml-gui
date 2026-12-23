import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { loadMahSource } from '../../src/mah/editor';
import { cmdExportEml } from '../../src/commands/exportEml';
import { cmdDownloadHtml, cmdDownloadSource, cmdDownloadVm, cmdExportMenu } from '../../src/commands/exportMenu';
import { setTemplateDataStore } from '../../src/templating';
import { cmdSendPanel } from '../../src/send/page';
import { parseEml } from '../../src/emlParse';
import type { Mock } from 'vitest';

const MAH = '<body>\n  <p>Hello</p>\n</body>\n';
const VM_MAH = `<head>
  <title>Update for $lead.FirstName</title>
</head>
<body>
  #set($greet = "Hi")
  #if($lead.Tier == "Gold")
  <p>$greet {{lead.First Name:default=friend}}, Gold perk!</p>
  #else
  <p>$greet {{lead.First Name:default=friend}}, Standard</p>
  #end
</body>
`;

describe('export menu', () => {
  let editor: Editor;
  const open = (src: string) => loadMahSource(editor, { path: 'emails/T.mah', src, files: {} });

  let fetchMock: Mock;
  const realFetch = global.fetch;

  beforeEach(() => new Promise<void>((done) => {
    // No send server by default.
    fetchMock = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
    (global as any).fetch = fetchMock;
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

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

  test('offers Send test only when the server can send, and opens the send panel', async () => {
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    await new Promise((r) => setTimeout(r, 0));
    expect((editor.Modal.getContentEl() as HTMLElement).querySelector('.mjml-export-send')).toBeNull();
    editor.Modal.close();

    fetchMock.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ enabled: true, from: 't@mail.example.com' }) }));
    await editor.Commands.run(cmdExportMenu);
    await new Promise((r) => setTimeout(r, 0));
    const sendRow = (editor.Modal.getContentEl() as HTMLElement).querySelector('.mjml-export-send') as HTMLElement;
    expect(sendRow.textContent).toContain('Send test');
    (sendRow.querySelector('button') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(document.querySelector('[data-send]')).toBeTruthy(), 5000);
    expect(editor.Modal.isOpen()).toBe(false);
  });

  test('registers menu and download commands', () => {
    expect(editor.Commands.get(cmdExportMenu)).toBeTruthy();
    expect(editor.Commands.get(cmdDownloadSource)).toBeTruthy();
    expect(editor.Commands.get(cmdDownloadHtml)).toBeTruthy();
  });

  test('opens a modal with HTML / email file / Velocity template / .mah rows', async () => {
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    // Modal renders inside the editor element (detached in jsdom), not document.
    const contentEl = editor.Modal.getContentEl() as HTMLElement;
    const rows = Array.from(contentEl.querySelectorAll('.mjml-export-row'));
    expect(rows).toHaveLength(5);
    const text = rows.map((r) => r.textContent).join('\n');
    expect(text).toContain('Output');
    expect(text).toContain('.mah');
    expect(text).toContain('HTML');
    expect(text).toContain('.eml');
    expect(text).toContain('.vm');
    // Output: its switch sits next to the row; HTML: Copy + Download; email file: Outlook ×2 + Download; the others: Download.
    expect(rows.map((r) => r.querySelectorAll('button').length)).toEqual([0, 2, 3, 1, 1]);
  });

  test('Output: minified by default, Readable keeps the indentation (remembered)', async () => {
    localStorage.removeItem('mahmail.outputMode');
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    const contentEl = editor.Modal.getContentEl() as HTMLElement;
    const minified = contentEl.querySelector('[data-output="minified"]') as HTMLButtonElement;
    const readable = contentEl.querySelector('[data-output="readable"]') as HTMLButtonElement;
    expect(minified.getAttribute('aria-pressed')).toBe('true');
    expect((await editor.Commands.run(cmdDownloadHtml)) as string).not.toMatch(/\n\s+</);
    readable.click();
    expect(readable.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('mahmail.outputMode')).toBe('readable');
    expect((await editor.Commands.run(cmdDownloadHtml)) as string).toMatch(/\n\s+</);
    minified.click();
    expect(localStorage.getItem('mahmail.outputMode')).toBe('minified');
  });

  test('Outlook buttons: Windows only; there they download the .eml and say which app to open it with', async () => {
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    let row = (editor.Modal.getContentEl() as HTMLElement).querySelectorAll('.mjml-export-row')[2] as HTMLElement;
    const [outlook, classic] = Array.from(row.querySelectorAll('button')) as HTMLButtonElement[];
    expect([outlook.textContent, classic.textContent]).toEqual(['Outlook', 'Outlook Classic']);
    expect(classic.getAttribute('aria-disabled')).toBe('true');
    const run = vi.spyOn(editor.Commands, 'run');
    classic.click();
    expect(run).not.toHaveBeenCalledWith('mjml-export-eml');
    expect(row.querySelector('.mjml-export-desc')!.textContent).toMatch(/needs Windows/);
    editor.Modal.close();

    const platform = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), 'platform')!;
    Object.defineProperty(navigator, 'platform', { value: 'Win32', configurable: true });
    try {
      await editor.Commands.run(cmdExportMenu);
      row = (editor.Modal.getContentEl() as HTMLElement).querySelectorAll('.mjml-export-row')[2] as HTMLElement;
      const btn = row.querySelectorAll('button')[1] as HTMLButtonElement;
      expect(btn.hasAttribute('aria-disabled')).toBe(false);
      expect(btn.title).toContain('Open with → Outlook (classic)');
      btn.click();
      expect(run).toHaveBeenCalledWith('mjml-export-eml');
      expect(row.querySelector('.mjml-export-desc')!.textContent).toBe('Downloaded — open it with Outlook (classic).');
      expect(editor.Modal.isOpen()).toBe(true);
      // Let the .eml export finish before the editor goes away.
      await run.mock.results[run.mock.calls.findIndex((c) => c[0] === 'mjml-export-eml')]?.value;
    } finally {
      delete (navigator as any).platform;
      Object.getOwnPropertyDescriptor(navigator, 'platform') || Object.defineProperty(Object.getPrototypeOf(navigator), 'platform', platform);
    }
  });

  test('lists checks before export (no preview text, links to nowhere)', async () => {
    open('<body>\n  <btn href="#">Go</btn>\n</body>\n');
    await editor.Commands.run(cmdExportMenu);
    const text = (editor.Modal.getContentEl() as HTMLElement).querySelector('.mjml-export-checks')!.textContent!;
    expect(text).toContain('to nowhere');
    expect(text).toContain('No preview text');
  });

  test('row Download closes the modal', async () => {
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    const contentEl = editor.Modal.getContentEl() as HTMLElement;
    const download = contentEl.querySelectorAll('.mjml-export-row')[4].querySelector('button') as HTMLButtonElement;
    expect(editor.Modal.isOpen()).toBe(true);
    download.click();
    await Promise.resolve();
    expect(editor.Modal.isOpen()).toBe(false);
  });

  test('download source returns the open .mah source', () => {
    open(MAH);
    expect(editor.Commands.run(cmdDownloadSource)).toBe(MAH);
  });

  test('download HTML returns the compiled HTML', async () => {
    open(MAH);
    const html = (await editor.Commands.run(cmdDownloadHtml)) as string;
    expect(html).toContain('Hello');
    expect(html).toContain('<html');
  });

  test('download .vm returns the compiled template with Velocity kept (for Java)', async () => {
    open('<body>\n  <p>Hi ${lead.FirstName}</p>\n</body>\n');
    const vm = (await editor.Commands.run(cmdDownloadVm)) as string;
    expect(vm).toContain('<html');
    expect(vm).toContain('${lead.FirstName}');
  });

  test('EML and Send test strip VM syntax using saved scenario or placeholder values', async () => {
    let saved: string | null = JSON.stringify({
      $active: 'Gold',
      $scenarios: { Gold: { lead: { FirstName: 'Asha', Tier: 'Gold' } } },
    });
    setTemplateDataStore({ load: async () => saved, save: async (t) => void (saved = t), key: () => 'test-vm' }, editor);
    open(VM_MAH);

    // EML renders using active scenario and has no raw Velocity/Marketo syntax.
    const eml = (await editor.Commands.run(cmdExportEml)) as string;
    const parsed = parseEml(eml);
    const body = parsed.html;
    expect(eml).toContain('Subject: Update for Asha\r\n');
    expect(parsed.text).toContain('Hi Asha, Gold perk!');
    expect(parsed.text).not.toContain('#if(');
    expect(body).toContain('Hi Asha, Gold perk!');
    expect(body).not.toContain('#if(');
    expect(body).not.toContain('{{lead.');
    expect(body).not.toContain('$greet');

    // Without saved data, falls back to scaffolded placeholder values.
    saved = null;
    fetchMock.mockImplementation(async (_url: string, init?: any) =>
      init?.method === 'POST'
        ? { ok: true, status: 200, json: async () => ({ ok: true, to: JSON.parse(init.body).to }) }
        : { ok: true, status: 200, json: async () => ({ enabled: true, from: 't@mail.example.com' }) },
    );
    await editor.Commands.run(cmdSendPanel);
    await new Promise((r) => setTimeout(r, 150));
    const panel = document.querySelector('[data-send]') as HTMLElement;
    const typed = panel.querySelector('[data-to] input') as HTMLInputElement;
    typed.value = 'me@example.com';
    typed.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r));
    (panel.querySelector('[data-go]') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 20));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    const payload = JSON.parse(post[1].body);
    expect(payload.subject).toBe('Update for Ana');
    expect(payload.html).toContain('Hi Ana, Standard');
    expect(payload.html).not.toContain('#if(');
    expect(payload.html).not.toContain('$lead.');
    expect(payload.text).toContain('Hi Ana, Standard');
  });

  test('HTML export offers With VM script and Without VM script modes', async () => {
    setTemplateDataStore({ load: async () => null, save: async () => {}, key: () => 'test-html-vm' }, editor);
    open(VM_MAH);

    const withScript = (await editor.Commands.run(cmdDownloadHtml, { withScript: true })) as string;
    expect(withScript).toContain('#if($lead.Tier == "Gold")');
    expect(withScript).toContain('{{lead.First Name:default=friend}}');

    const withoutScript = (await editor.Commands.run(cmdDownloadHtml, { withScript: false })) as string;
    expect(withoutScript).toContain('Hi Ana, Standard');
    expect(withoutScript).not.toContain('#if(');
    expect(withoutScript).not.toContain('{{lead.');

    // Export modal exposes the With / Without VM script segmented switch.
    await editor.Commands.run(cmdExportMenu);
    const contentEl = editor.Modal.getContentEl() as HTMLElement;
    const withBtn = contentEl.querySelector('[data-vm-mode="with"]') as HTMLButtonElement;
    const withoutBtn = contentEl.querySelector('[data-vm-mode="without"]') as HTMLButtonElement;
    expect(withBtn.getAttribute('aria-pressed')).toBe('true');
    expect(withoutBtn.getAttribute('aria-pressed')).toBe('false');
    withoutBtn.click();
    expect(withoutBtn.getAttribute('aria-pressed')).toBe('true');
    expect(withoutBtn.closest('.mjml-export-group')!.querySelector('.mjml-export-desc')!.textContent).toContain('placeholder');
  });
});
