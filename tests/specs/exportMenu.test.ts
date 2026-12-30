import { flushSync } from 'svelte';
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
  <p>$greet \${lead.FirstName}, Gold perk!</p>
  #else
  <p>$greet \${lead.FirstName}, Standard</p>
  #end
</body>
`;

/** The open window's content (inside the editor's element, not the document). */
const content = (editor: Editor) => editor.Modal.getContentEl() as HTMLElement;
const rowOf = (editor: Editor, name: string) => content(editor).querySelector(`[data-export-row="${name}"]`) as HTMLElement;
const buttons = (el: ParentNode) => Array.from(el.querySelectorAll('button'));
const choice = (el: ParentNode, label: string) => Array.from(el.querySelectorAll<HTMLElement>('[role="radio"]')).find((b) => b.textContent!.trim() === label)!;
const press = (el: HTMLElement) => (el.click(), flushSync());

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
    (global as any).fetch = realFetch;
  });

  test('offers Send test only when the server can send, and opens the send panel', async () => {
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    await new Promise((r) => setTimeout(r, 0));
    expect(content(editor).querySelector('[data-send-test]')).toBeNull();
    editor.Modal.close();

    fetchMock.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ enabled: true, from: 't@mail.example.com' }) }));
    await editor.Commands.run(cmdExportMenu);
    await new Promise((r) => setTimeout(r, 0));
    const send = content(editor).querySelector('[data-send-test]') as HTMLButtonElement;
    expect(send.title).toContain('t@mail.example.com');
    send.click();
    await vi.waitFor(() => expect(document.querySelector('[data-send]')).toBeTruthy(), 5000);
    expect(editor.Modal.isOpen()).toBe(false);
  });

  test('registers menu and download commands', () => {
    expect(editor.Commands.get(cmdExportMenu)).toBeTruthy();
    expect(editor.Commands.get(cmdDownloadSource)).toBeTruthy();
    expect(editor.Commands.get(cmdDownloadHtml)).toBeTruthy();
  });

  test('Copy HTML leads, one row a file, the rest under Options', async () => {
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    const el = content(editor);
    expect(Array.from(el.querySelectorAll('[data-variant="default"]')).map((b) => b.textContent!.trim())).toEqual(['Copy HTML']);
    const rows = Array.from(el.querySelectorAll<HTMLElement>('[data-export-files] > [data-export-row]'));
    expect(rows.map((r) => r.dataset.exportRow)).toEqual(['html', 'eml', 'vm', 'review', 'mah']);
    expect(rows.map((r) => buttons(r).length)).toEqual([1, 1, 1, 1, 1]);
    expect(rowOf(editor, 'output')).toBeNull();
    const fold = el.querySelector('[data-options]') as HTMLButtonElement;
    press(fold);
    expect(rowOf(editor, 'output')).toBeTruthy();
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    press(fold);
    expect(rowOf(editor, 'output')).toBeNull();
  });

  test('Copy HTML says so once the clipboard has it, and when it can’t', async () => {
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    const copy = content(editor).querySelector('[data-copy]') as HTMLButtonElement;
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValueOnce().mockRejectedValueOnce(new Error('no'));
    copy.click();
    await vi.waitFor(() => expect(copy.textContent!.trim()).toBe('Copied'));
    expect(write.mock.calls[0][0]).toContain('Hello');
    copy.click();
    await vi.waitFor(() => expect(copy.textContent!.trim()).toBe("Couldn't copy"));
    write.mockRestore();
  });

  test('closing it takes the window’s component down', async () => {
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    const el = content(editor).querySelector('[data-export]')!;
    expect(el).toBeTruthy();
    editor.Modal.close();
    await vi.waitFor(() => expect(el.isConnected || !!content(editor)?.contains(el)).toBe(false));
  });

  test('Output: minified by default, Readable keeps the indentation (remembered)', async () => {
    localStorage.removeItem('mahmail.outputMode');
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    press(content(editor).querySelector('[data-options]') as HTMLElement);
    const output = rowOf(editor, 'output');
    expect(choice(output, 'Minified').getAttribute('aria-checked')).toBe('true');
    expect((await editor.Commands.run(cmdDownloadHtml)) as string).not.toMatch(/\n\s+</);
    press(choice(output, 'Readable'));
    expect(choice(output, 'Readable').getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('mahmail.outputMode')).toBe('readable');
    expect((await editor.Commands.run(cmdDownloadHtml)) as string).toMatch(/\n\s+</);
    press(choice(output, 'Minified'));
    expect(localStorage.getItem('mahmail.outputMode')).toBe('minified');
  });

  test('Outlook buttons: Windows only; there they download the .eml and say which app to open it with', async () => {
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    expect(rowOf(editor, 'eml').textContent).not.toContain('Outlook');
    const run = vi.spyOn(editor.Commands, 'run');
    editor.Modal.close();

    const platform = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), 'platform')!;
    Object.defineProperty(navigator, 'platform', { value: 'Win32', configurable: true });
    try {
      await editor.Commands.run(cmdExportMenu);
      const row = rowOf(editor, 'eml');
      expect(buttons(row).map((b) => b.textContent!.trim())).toEqual(['Outlook', 'Outlook Classic', 'Download']);
      const btn = buttons(row)[1];
      expect(btn.title).toContain('Open with → Outlook (classic)');
      press(btn);
      expect(run).toHaveBeenCalledWith('mjml-export-eml');
      expect(row.querySelector('[data-detail]')!.textContent).toBe('Downloaded — open it with Outlook (classic).');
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
    const more = buttons(content(editor).querySelector('[data-export-status]')!).find((b) => / more$/.test(b.textContent!));
    more && press(more);
    const list = content(editor).querySelector('[data-export-checks]')!;
    const text = list.textContent!;
    expect(text).toContain('to nowhere');
    expect(text).toContain('No preview text');
    // Not this one, in this project.
    press(list.querySelector('[data-dismiss="preheader"]') as HTMLElement);
    expect(list.textContent).not.toContain('No preview text');
    editor.Modal.close();
    await editor.Commands.run(cmdExportMenu);
    expect(content(editor).textContent).not.toContain('No preview text');
  });

  test('row Download closes the modal', async () => {
    open(MAH);
    await editor.Commands.run(cmdExportMenu);
    const download = buttons(rowOf(editor, 'mah'))[0];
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

    // EML renders using active scenario and has no raw Velocity syntax.
    const eml = (await editor.Commands.run(cmdExportEml)) as string;
    const parsed = parseEml(eml);
    const body = parsed.html;
    expect(eml).toContain('Subject: Update for Asha\r\n');
    expect(parsed.text).toContain('Hi Asha, Gold perk!');
    expect(parsed.text).not.toContain('#if(');
    expect(body).toContain('Hi Asha, Gold perk!');
    expect(body).not.toContain('#if(');
    expect(body).not.toContain('${lead.');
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
    expect(withScript).toContain('$greet ${lead.FirstName}');

    const withoutScript = (await editor.Commands.run(cmdDownloadHtml, { withScript: false })) as string;
    expect(withoutScript).toContain('Hi Ana, Standard');
    expect(withoutScript).not.toContain('#if(');
    expect(withoutScript).not.toContain('${lead.');

    // Export modal exposes the With / Without VM script segmented switch.
    await editor.Commands.run(cmdExportMenu);
    const el = content(editor);
    expect(choice(el, 'Keep Velocity').getAttribute('aria-checked')).toBe('true');
    expect(choice(el, 'Fill in values').getAttribute('aria-checked')).toBe('false');
    press(choice(el, 'Fill in values'));
    expect(choice(el, 'Fill in values').getAttribute('aria-checked')).toBe('true');
    expect(rowOf(editor, 'html').querySelector('[data-detail]')!.textContent).toContain('sample values');
  });
});
