import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { buildEml } from '../../src/eml';
import { cmdSendPanel, loadLibrary } from '../../src/sendPanel';

const MJML = '<mjml><mj-head><mj-title>Design subject</mj-title></mj-head><mj-body><mj-section><mj-column><mj-text>Hello</mj-text></mj-column></mj-section></mj-body></mjml>';

const FILE = buildEml('<p>From the file</p><img src="cid:logo.png">', { from: 'Shop <hello@shop.example.com>', to: 'customers@list.example.com', subject: 'Spring sale' }, new Date(0), [
  { cid: 'logo.png', filename: 'logo.png', contentType: 'image/png', data: 'iVBORw0KGgo=' },
]);

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

describe('send panel', () => {
  let editor: Editor;
  let fetchMock: jest.Mock;
  const realFetch = global.fetch;
  const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(init.body));
  const panel = () => editor.Modal.getContentEl() as HTMLElement;
  const q = <T extends HTMLElement>(sel: string) => panel().querySelector(sel) as T;
  const chips = () => Array.from(panel().querySelectorAll('.mjml-send-to .mjml-send-chip > span')).map((c) => c.textContent);

  beforeEach((done) => {
    localStorage.clear();
    fetchMock = jest.fn(async (_url: string, init?: any) =>
      init?.method === 'POST'
        ? { ok: true, status: 200, json: async () => ({ ok: true, to: JSON.parse(init.body).to }) }
        : { ok: true, status: 200, json: async () => ({ enabled: true, from: 'Test <t@mail.example.com>' }) },
    );
    (global as any).fetch = fetchMock;
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(() => {
    editor.Modal.close();
    editor.destroy();
    (global as any).fetch = realFetch;
  });

  test('sends this design to the last recipients, with recent ones a click away', async () => {
    localStorage.setItem('mahmail.sendLast', JSON.stringify(['last@example.com']));
    localStorage.setItem('mahmail.sendRecent', JSON.stringify(['last@example.com', 'old@example.com']));
    editor.setComponents(MJML);
    await editor.Commands.run(cmdSendPanel);
    await tick();

    expect(q('.mjml-send-item.is-on').textContent).toContain('This design');
    expect(q('.mjml-send-subj').textContent).toBe('Design subject');
    expect(chips()).toEqual(['last@example.com']);
    // Source by default: the email as it will go out.
    expect(q('.mjml-send-src').textContent).toContain('To: last@example.com');
    (q('.mjml-send-hint') as HTMLButtonElement).click();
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
    editor.setComponents(MJML);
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

  test('server errors show under the recipients and keep the button usable', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: any) =>
      init?.method === 'POST'
        ? { ok: false, status: 429, json: async () => ({ error: 'You can send 10 tests an hour.' }) }
        : { ok: true, status: 200, json: async () => ({ enabled: true, from: 't@mail.example.com' }) },
    );
    localStorage.setItem('mahmail.sendLast', JSON.stringify(['a@b.com']));
    editor.setComponents(MJML);
    await editor.Commands.run(cmdSendPanel);
    await tick();
    q<HTMLButtonElement>('.mjml-send-go').click();
    await tick();
    expect(q('.mjml-send-status').textContent).toBe('You can send 10 tests an hour.');
    expect(q('.mjml-send-status').dataset.state).toBe('error');
    expect(q<HTMLButtonElement>('.mjml-send-go').disabled).toBe(false);
  });
});
