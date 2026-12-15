/**
 * @jest-environment node
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { inlineImages, collectEmails, parseArgs } = require('../../tools/outlook-render-cli.js');

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001', 'hex');

describe('outlook-render CLI', () => {
  let root: string;
  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-olr-'));
    fs.mkdirSync(path.join(root, 'emails'));
    fs.mkdirSync(path.join(root, 'assets'));
    fs.writeFileSync(path.join(root, 'assets', 'logo.png'), PNG);
    fs.writeFileSync(path.join(root, 'assets', 'hero.jpg'), PNG);
    fs.writeFileSync(path.join(root, 'emails', 'a.mah'), '');
    fs.writeFileSync(path.join(root, 'emails', 'b.html'), '');
    fs.writeFileSync(path.join(root, 'emails', 'notes.txt'), '');
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  test('finds the emails of a project, and single files', () => {
    expect(collectEmails([root]).map((e: any) => e.rel)).toEqual(['emails/a.mah', 'emails/b.html']);
    const one = collectEmails([path.join(root, 'emails', 'b.html')]);
    expect(one).toEqual([{ file: path.join(root, 'emails', 'b.html'), root, rel: 'emails/b.html' }]);
  });

  test('project images travel as parts; a missing cid gets a placeholder', () => {
    const html = '<img src="assets/logo.png"><td background="./assets/hero.jpg"><div style="background:url(assets/logo.png)"></div><img src="cid:hero"><img src="cid:ghost" width="120" height="30"><img src="assets/none.png">';
    const out = inlineImages(html, root);
    expect(out.html).toBe('<img src="cid:logo"><td background="cid:hero"><div style="background:url(cid:logo)"></div><img src="cid:hero"><img src="cid:ghost" width="120" height="30"><img src="assets/none.png">');
    expect(out.inline.map((p: any) => [p.cid, p.contentType])).toEqual([
      ['logo', 'image/png'],
      ['hero', 'image/jpeg'],
      ['ghost', 'image/png'],
    ]);
    expect(Buffer.from(out.inline[0].data, 'base64')).toEqual(PNG);
  });

  test('flags', () => {
    const { targets, o } = parseArgs(['x', '--mode', 'outlook', '--worker', 'http://127.0.0.1:1', '--fresh', '-j', '2']);
    expect(targets).toEqual(['x']);
    expect(o).toMatchObject({ mode: 'outlook', worker: 'http://127.0.0.1:1', fresh: true, concurrency: 2 });
    expect(parseArgs(['x']).o).toMatchObject({ mode: 'word', server: '' });
    expect(parseArgs(['x', '--wine']).o).toMatchObject({ mode: 'outlook', server: 'http://127.0.0.1:24817' });
    expect(parseArgs(['x', '--server', 'http://h:1', '--mode', 'word']).o).toMatchObject({ mode: 'word', server: 'http://h:1' });
  });

  test('--wine: renders through the server farm, as many at once as it has slots', async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-olr-out-'));
    const html = path.join(root, 'emails', 'b.html');
    fs.writeFileSync(html, '<p>Hi <img src="cid:logo"></p>');
    const calls: string[] = [];
    const fetchImpl = jest.fn(async (url: string, init?: any) => {
      calls.push(url);
      if (url.endsWith('/status')) return { json: async () => ({ app: 'mahmail-wine', online: true, engines: { word: true, outlook: true }, maxSlots: 4 }) };
      const body = JSON.parse(init.body);
      expect(body).toMatchObject({ mode: 'outlook', width: 820 });
      expect(body.inline.map((p: any) => p.cid)).toEqual(['logo']);
      const h: Record<string, string> = { 'content-type': 'image/png', 'x-outlook-slot': '2' };
      return { ok: true, arrayBuffer: async () => PNG, headers: { get: (n: string) => h[n] || null } };
    });
    const lines: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { runOutlookRender } = require('../../tools/outlook-render-cli.js');
    const code = await runOutlookRender([html, '--wine', '--out', out], { compile: () => ({ html: '', errors: [] }), io: { out: (s: string) => lines.push(s), err: (s: string) => lines.push(s) }, fetchImpl });
    try {
      expect(code).toBe(0);
      expect(calls).toEqual(['http://127.0.0.1:24817/api/outlook-render/status', 'http://127.0.0.1:24817/api/outlook-render']);
      expect(fs.readFileSync(path.join(out, 'b.png'))).toEqual(PNG);
      expect(lines.join('\n')).toMatch(/slot 2/);
      expect(lines[lines.length - 1]).toMatch(/1 rendered .*\(outlook, Wine\)/);
    } finally {
      fs.writeFileSync(html, '');
      fs.rmSync(out, { recursive: true, force: true });
    }
  });

  test('--wine: says why when the server can’t render', async () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { runOutlookRender } = require('../../tools/outlook-render-cli.js');
    const errs: string[] = [];
    const fetchImpl = async () => ({ json: async () => ({ app: 'mahmail-wine', online: false, reason: 'Office isn’t set up under Wine yet' }) });
    const code = await runOutlookRender([root, '--wine'], { compile: () => ({ html: '', errors: [] }), io: { out: () => undefined, err: (s: string) => errs.push(s) }, fetchImpl });
    expect(code).toBe(1);
    expect(errs[0]).toMatch(/can't render on http:\/\/127.0.0.1:24817: Office isn’t set up/);
  });
});

describe('Windows worker, one file', () => {
  const text = fs.readFileSync(path.resolve(__dirname, '../../tools/windows-outlook-worker/mahmail-outlook-worker.bat'), 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n');

  test('ASCII only: Windows PowerShell 5.1 reads it as ANSI', () => {
    expect(/[^\t\n\x20-\x7e]/.test(text)).toBe(false);
  });

  test('a batch part that PowerShell reads as a comment, then the script', () => {
    // cmd: line 1 is a label (never run); PowerShell: it opens a block comment.
    expect(lines[0]).toMatch(/^<# :/);
    const end = lines.findIndex((l) => l.includes('#>'));
    expect(lines[end]).toMatch(/^: .*#>$/);
    const batch = lines.slice(1, end);
    // The batch part re-runs this same file with PowerShell, passing the arguments on…
    expect(batch.join('\n')).toMatch(/MAHMAIL_WORKER_FILE=%~f0/);
    expect(batch.find((l) => l.startsWith('powershell.exe'))).toMatch(/\[scriptblock\]::Create\(\[IO\.File\]::ReadAllText\(\$env:MAHMAIL_WORKER_FILE\)\)\) %\*"$/);
    // …and leaves before cmd reaches the PowerShell lines.
    expect(batch[batch.length - 1]).toMatch(/^exit \/b /);
    // No other block comment closes early inside the batch part.
    expect(batch.some((l) => l.includes('#>'))).toBe(false);
    expect(lines.slice(end + 1).join('\n')).toMatch(/\nparam\(\n/);
  });
});
