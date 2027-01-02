/**
 * @vitest-environment node
 * The agents' endpoint: who may ask, both kinds of MCP client, which files it reads. The browser is a stand-in.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createXrayApi, readEmail, TOOLS, INSTRUCTIONS } = require('../../tools/xray-api.js');

const asked: any[] = [];
let forget = false;
let busy = 0;
let most = 0;
let slow = 0;
let hang = '';
let opened = 0;
const newPage = async () => (opened++, {
  run: async (js: string) => {
    if (js.startsWith('typeof')) return true;
    const ask = JSON.parse(js.slice(5, -1));
    asked.push(ask);
    if (forget && !ask.input) return { need: ask.id };
    if (hang && ask.input?.source.includes(hang)) throw new Error("The hidden browser didn't answer in 45 seconds.");
    most = Math.max(most, ++busy);
    if (slow) await new Promise((ok) => setTimeout(ok, slow));
    busy--;
    if (ask.tool === 'minify' || ask.tool === 'format') return { html: ask.input.source.trim(), before: 20, after: 10, steps: [], notes: [] };
    if (ask.args.item === 'nothing') return { error: 'No such thing.' };
    return { text: `${ask.id} · head\n\nbody`, data: { ok: 1 }, ...(ask.tool === 'xray' ? { picture: { width: 10, height: 10 } } : {}) };
  },
  shot: async () => Buffer.from('png'),
  close: async () => undefined,
});
const open = async () => ({ page: newPage, close: async () => undefined, isGone: () => false });

let dir: string;
let server: http.Server;
let port: number;
const api = createXrayApi({ open, pages: 3, version: '9.9.9' });
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mahmail-xray-test-'));
  fs.writeFileSync(path.join(dir, 'a.html'), '<p>Hi</p><img src="logo.png"><img src="cid:mark@x"><img src="../../etc/passwd">');
  fs.writeFileSync(path.join(dir, 'logo.png'), 'LOGO');
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'assets', 'mark.png'), 'MARK');
  fs.writeFileSync(path.join(dir, '.env'), 'SECRET=1');
  fs.symlinkSync(path.join(dir, '.env'), path.join(dir, 'link.html'));
  server = http.createServer((req, res) => void (api(req, res) || res.writeHead(404).end()));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  port = (server.address() as any).port;
});
afterAll(async () => {
  await api.shutdown();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  asked.length = 0;
  [busy, most, slow, hang] = [0, 0, 0, ''];
  forget = false;
});

const send = (url: string, body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
  new Promise<{ status: number; body: any }>((ok, no) => {
    const req = http.request({ port, host: '127.0.0.1', path: url, method, headers: { 'Content-Type': 'application/json', ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c)).on('end', () => ok({ status: res.statusCode!, body: text ? JSON.parse(text) : null }));
    });
    req.on('error', no);
    req.end(method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
  });
const rpc = (method: string, params: any = {}, headers = {}) => send('/mcp', { jsonrpc: '2.0', id: 1, method, params }, headers);

describe('who may ask', () => {
  test('only this computer: no tunnel, no other name, no page of another site', async () => {
    for (const headers of [{ 'cf-ray': 'x' }, { 'cf-connecting-ip': '1.2.3.4' }, { 'x-forwarded-for': '1.2.3.4' }, { Host: 'mahmail.pugg.in' }, { Host: 'evil.test:24817' }, { Origin: 'https://evil.test' }, { Origin: 'null' }] as Record<string, string>[]) {
      expect((await rpc('tools/list', {}, headers)).status, JSON.stringify(headers)).toBe(403);
      expect((await send('/api/xray/map', { html: '<p>x' }, headers)).status).toBe(403);
      expect((await send('/api/xray', null, headers, 'GET')).status).toBe(403);
    }
    expect((await rpc('tools/list', {}, { Origin: 'http://localhost:6274' })).status).toBe(200);
    expect(asked).toEqual([]);
  });

  test('a form of another site can’t send it, and nothing streams', async () => {
    expect((await send('/mcp', '{}', { 'Content-Type': 'text/plain' })).status).toBe(415);
    expect((await send('/mcp', null, {}, 'GET')).status).toBe(405);
    expect((await send('/mcp', '{no')).body.error.code).toBe(-32700);
    expect((await send('/mcpx', {})).status).toBe(404);
  });
});

describe('MCP', () => {
  test('a client with a handshake', async () => {
    const hello = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    expect(hello.body.result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mahmail', version: '9.9.9' } });
    expect((await rpc('initialize', { protocolVersion: '1999-01-01' })).body.result.protocolVersion).toBe('2025-11-25');
    expect(await send('/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' })).toEqual({ status: 202, body: null });
    const { tools } = (await rpc('tools/list', {}, { 'MCP-Protocol-Version': '2025-06-18' })).body.result;
    expect(tools.map((t: any) => t.name)).toEqual(['email_map', 'email_xray', 'email_gap', 'email_inspect', 'email_find', 'email_compare', 'email_check', 'email_batch', 'email_minify', 'email_format', 'email_review_create', 'email_review_read', 'email_review_tasks', 'email_review_update', 'email_review_clear']);
    expect((await rpc('nope')).body.error.code).toBe(-32601);
    expect((await rpc('tools/call', { name: 'nope' })).body.error.code).toBe(-32602);
  });

  test('one without (2026-07-28): the version comes with every request', async () => {
    const _meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' };
    const h = { 'MCP-Protocol-Version': '2026-07-28' };
    const found = await rpc('server/discover', { _meta }, h);
    expect(found.body.result).toMatchObject({ resultType: 'complete', supportedVersions: expect.arrayContaining(['2026-07-28']), ttlMs: expect.any(Number), cacheScope: 'public' });
    expect(found.body.result._meta['io.modelcontextprotocol/serverInfo'].name).toBe('mahmail');
    expect(await rpc('tools/list', { _meta })).toMatchObject({ status: 400, body: { error: { code: -32020 } } });
    expect(await rpc('tools/list', { _meta }, { ...h, 'Mcp-Method': 'tools/call' })).toMatchObject({ status: 400, body: { error: { code: -32020 } } });
    const old = { 'io.modelcontextprotocol/protocolVersion': '1900-01-01' };
    expect(await rpc('tools/list', { _meta: old }, { 'MCP-Protocol-Version': '1900-01-01' })).toMatchObject({ status: 400, body: { error: { code: -32022 } } });
    expect((await rpc('nope', { _meta }, h)).status).toBe(404);
  });

  test('a call: text, a picture, and errors the agent can read', async () => {
    const call = (name: string, args: any) => rpc('tools/call', { name, arguments: args });
    const { content } = (await call('email_xray', { path: path.join(dir, 'a.html') })).body.result;
    expect(content).toEqual([{ type: 'text', text: expect.stringContaining('body') }, { type: 'image', mimeType: 'image/png', data: Buffer.from('png').toString('base64') }]);
    expect((await call('email_inspect', { html: '<p>x', item: 'nothing' })).body.result).toEqual({ content: [{ type: 'text', text: 'No such thing.' }], isError: true });
    expect((await call('email_map', {})).body.result).toMatchObject({ isError: true });
  });

  test('every tool says what it needs, in JSON Schema', () => {
    for (const t of TOOLS) {
      expect(t.inputSchema.type).toBe('object');
      expect(t.annotations.readOnlyHint, t.name).toBe(!/minify|format|clear/.test(t.name));
      for (const r of t.inputSchema.required ?? []) expect(t.inputSchema.properties).toHaveProperty(r);
    }
  });
});

describe('the same file again', () => {
  const map = async (args: any) => (await send('/api/xray/map', args)).body.text as string;
  test('other data is another email; an edit is said', async () => {
    const file = path.join(dir, 'd.vm');
    const [one, two] = ['one', 'two'].map((n) => path.join(dir, `${n}.json`));
    fs.writeFileSync(file, '<p>$a</p>');
    fs.writeFileSync(one, '{"a":1}');
    fs.writeFileSync(two, '{"a":2}');
    expect(await map({ path: file, data: one })).not.toContain('changed since');
    expect(await map({ path: file, data: two })).not.toContain('changed since');
    fs.writeFileSync(one, '{"a":3}');
    expect(await map({ path: file, data: one })).toContain('The file or its data changed since');
  });

  test('a file that is not UTF-8 is read right, and not written over', async () => {
    const save = (name: string, bytes: Buffer) => (fs.writeFileSync(path.join(dir, name), bytes), path.join(dir, name));
    const old = save('old.html', Buffer.from('<meta charset="iso-8859-1"><p>Caf\xe9</p>', 'latin1'));
    expect(readEmail({ path: old })).toMatchObject({ source: expect.stringContaining('Café'), charset: 'iso-8859-1' });
    expect(readEmail({ path: save('win.html', Buffer.from('<meta charset="utf-8"><p>\x80 5</p>', 'latin1')) })).toMatchObject({ source: expect.stringContaining('€ 5'), charset: 'windows-1252' });
    expect(readEmail({ path: save('u16.html', Buffer.from('\ufeff<p>Hi</p>', 'utf16le')) })).toMatchObject({ source: '<p>Hi</p>', charset: 'utf-16le' });
    expect(readEmail({ path: save('utf8.html', Buffer.from('\ufeff<p>Café</p>')) })).toEqual(expect.not.objectContaining({ charset: expect.anything() }));
    expect((await send('/api/xray/minify', { path: old, overwrite: true })).body.error).toContain('not UTF-8');
  });
});

describe('what it costs an agent to know the tools', () => {
  test('short descriptions: they are in every conversation', () => {
    expect(JSON.stringify(TOOLS).length).toBeLessThan(29000);
    for (const t of TOOLS) expect(t.description.length, t.name).toBeLessThan(420);
    expect(INSTRUCTIONS.length).toBeLessThan(2000);
  });

  test('skills, each with its name and when to use it, and only tools there are', async () => {
    const { body } = await send('/api/xray/skills', null, {}, 'GET');
    expect(Object.keys(body).sort()).toEqual(['email-compare', 'email-data', 'email-fix', 'email-group', 'email-minify', 'email-review', 'email-xray', 'mahmail', 'mahmail-setup']);
    for (const [name, text] of Object.entries<string>(body)) {
      expect(text).toMatch(new RegExp(`^---\\nname: ${name}\\ndescription: .{60,400}\\n---\\n`));
      expect(text.length).toBeLessThan(3000);
      expect(text).not.toContain('{{local}}');
      // A skill that is named in another is there.
      for (const [, other] of text.matchAll(/skill `([\w-]+)`/g)) expect(Object.keys(body), other).toContain(other);
      for (const [tool] of text.matchAll(/email_\w+/g)) expect(TOOLS.map((t: any) => t.name), tool).toContain(tool);
    }
    expect((await send('/api/xray/skills', null, { 'cf-ray': 'x' }, 'GET')).status).toBe(403);
  });
});

describe('the mahmail skill', () => {
  test('its example is an email that compiles without a word', async () => {
    const { compileMah } = await import('../../src/mah/compile');
    const text = fs.readFileSync(path.join(__dirname, '../../tools/skills/mahmail/SKILL.md'), 'utf8');
    const [email, notice] = [...text.matchAll(/```html\n([\s\S]*?)```/g)].map((m) => m[1]);
    const files: Record<string, string> = { 'emails/A.mah': email, 'components/Notice.mah': notice, 'styles/main.css': '.card { padding: 24px; }' };
    const res = compileMah('emails/A.mah', { readFile: (p) => files[p] });
    expect(res.diagnostics).toEqual([]);
    expect(res.html).toContain('#if($isMember)');
    expect(res.html).toContain('Your points');
    expect(res.html).not.toContain('Shown when');
  });
});

describe('side by side', () => {
  const html = (n: number) => ({ html: `<p>${n}</p>` });

  test('calls that come together run together, on no more pages than there may be', async () => {
    slow = 30;
    const all = await Promise.all([1, 2, 3, 4, 5, 6, 7].map((n) => send('/api/xray/map', html(n))));
    expect(all.map((a) => a.status)).toEqual(Array(7).fill(200));
    expect(new Set(all.map((a) => a.body.id)).size).toBe(7);
    expect(most).toBe(3);
    expect(opened).toBeLessThanOrEqual(3);
  });

  test('a page that hangs takes only its own call with it', async () => {
    slow = 10;
    hang = 'stuck';
    const all = await Promise.all([send('/api/xray/map', { html: 'stuck' }), ...[11, 12, 13, 14].map((n) => send('/api/xray/map', html(n)))]);
    expect(all.map((a) => a.status)).toEqual([422, 200, 200, 200, 200]);
    hang = '';
    expect((await send('/api/xray/map', { html: 'stuck' })).status).toBe(200);
  });

  test('a batch: shared and own values, answers in order, one failure left alone', async () => {
    const file = path.join(dir, 'a.html');
    const calls = [{ tool: 'email_xray', section: 'S1' }, { tool: 'email_inspect', item: 'nothing' }, { tool: 'map', html: '<p>own' }, { tool: 'email_minify' }];
    const { result } = (await rpc('tools/call', { name: 'email_batch', arguments: { path: file, case: '2', dark: true, calls } })).body;
    expect(result.isError).toBeUndefined();
    expect(result.content.map((c: any) => c.type)).toEqual(['text', 'image', 'text', 'text', 'text']);
    expect(result.content[0].text).toContain('1 of 4: email_xray (section S1)');
    expect(result.content[2].text).toContain('NOT DONE: No such thing.');
    expect(result.content[4].text).toContain('No tool "email_minify" in a batch');
    const own = asked.find((a) => a.tool === 'map');
    expect(own.input).toMatchObject({ source: '<p>own' });
    expect(own.args).toEqual({ dark: true, html: '<p>own' });
    expect(asked.find((a) => a.tool === 'xray').args).toMatchObject({ path: file, case: '2', section: 'S1' });
    expect((await send('/api/xray/batch', { calls: Array(17).fill({ tool: 'map' }) })).status).toBe(422);
  });
});

describe('minify and format', () => {
  const at = (name: string) => path.join(dir, name);
  const post = (tool: string, body: any) => send(`/api/xray/${tool}`, body);

  test('the steps of the user’s own settings, unless others are named', async () => {
    expect((await post('minify', { html: ' <p>x</p> ' })).body).toMatchObject({ code: '<p>x</p>' });
    expect(asked[0].args.steps).toEqual(['mso', 'brackets', 'velocity', 'links', 'chars', 'unused', 'markers', 'minify']);
    await post('minify', { html: '<p>x', steps: ['minify'] });
    expect(asked[1].args.steps).toEqual(['minify']);
    expect((await post('minify', { html: '<p>x', steps: ['nope'] })).body.error).toContain('nope');
  });

  test('writes only where it is told, and replaces only when it is told', async () => {
    fs.writeFileSync(at('m.vm'), '  <p>m</p>  ');
    await post('minify', { path: at('m.vm') });
    expect(fs.readFileSync(at('m.vm'), 'utf8')).toBe('  <p>m</p>  ');
    expect((await post('minify', { path: at('m.vm'), save_to: at('m.min.vm') })).body.text).toContain('saved as');
    expect(fs.readFileSync(at('m.min.vm'), 'utf8')).toBe('<p>m</p>');
    expect((await post('minify', { path: at('m.vm'), save_to: at('m.min.vm') })).body.error).toContain('there already');
    expect((await post('format', { path: at('m.vm'), overwrite: true })).status).toBe(200);
    expect(fs.readFileSync(at('m.vm'), 'utf8')).toBe('<p>m</p>');
    for (const save_to of [at('x.js'), at('.env'), 'x.html', at('none/x.html')]) expect((await post('minify', { path: at('m.vm'), save_to, overwrite: true })).status, save_to).toBe(422);
    expect((await post('minify', { path: at('m.vm'), save_to: at('link.html'), overwrite: true })).status).toBe(422);
    expect(fs.readFileSync(at('.env'), 'utf8')).toBe('SECRET=1');
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  test('a .mah email is formatted as .mah and minified as .html', async () => {
    fs.writeFileSync(at('n.mah'), ' <p>n</p> ');
    expect((await post('minify', { path: at('n.mah'), overwrite: true })).status).toBe(422);
    expect((await post('format', { path: at('n.mah'), save_to: at('n.html') })).status).toBe(422);
    expect((await post('format', { path: at('n.mah'), overwrite: true })).status).toBe(200);
    expect(fs.readFileSync(at('n.mah'), 'utf8')).toBe('<p>n</p>');
  });

  test('many files into a folder; one that fails is said', async () => {
    fs.mkdirSync(at('out'));
    fs.mkdirSync(at('sub'));
    for (const f of ['p.html', 'q.html', 'sub/p.html']) fs.writeFileSync(at(f), ` ${f} `);
    fs.writeFileSync(at('latin.html'), Buffer.from([0x3c, 0x70, 0x3e, 0xe9]));
    const r = (await post('minify', { paths: ['p.html', 'q.html', 'sub/p.html', 'none.html', 'latin.html'].map(at), save_to: at('out') })).body;
    expect(r.data.map((d: any) => !!d.error)).toEqual([false, false, true, true, true]);
    expect(r.text).toContain('2 of 5 done');
    expect(fs.readdirSync(at('out')).sort()).toEqual(['p.html', 'q.html']);
    expect((await post('minify', { paths: [at('p.html')], save_to: at('out/z.html') })).body.text).toContain('has to be a folder');
  });
});

describe('emails', () => {
  test('by id later, a changed file said so, and sent again when the page forgot it', async () => {
    const file = path.join(dir, 'b.html');
    fs.writeFileSync(file, '<p>one</p>');
    const one = (await send('/api/xray/map', { path: file })).body;
    expect(asked[0].input.source).toBe('<p>one</p>');
    await send('/api/xray/map', { id: one.id });
    expect(asked[1].input).toBeUndefined();
    forget = true;
    expect((await send('/api/xray/map', { id: one.id })).body.text).toContain('body');
    expect(asked[3].input.source).toBe('<p>one</p>');
    fs.writeFileSync(file, '<p>two</p>');
    const two = (await send('/api/xray/map', { path: file })).body;
    expect(two.id).not.toBe(one.id);
    expect(two.text).toContain(`changed since ${one.id}`);
    expect((await send('/api/xray/compare', { path: file, before: one.id })).status).toBe(200);
    expect(await send('/api/xray/map', { id: 'e0' })).toMatchObject({ status: 422, body: { error: expect.stringContaining('give its path again') } });
  });

  test('only files an email is made of', () => {
    for (const p of ['a.html', path.join(dir, '.env'), path.join(dir, 'link.html'), path.join(dir, 'none.html'), '/etc/passwd', dir]) expect(() => readEmail({ path: p }), p).toThrow();
    expect(() => readEmail({ path: path.join(dir, 'a.html'), data: path.join(dir, '.env') })).toThrow(/data/);
    expect(() => readEmail({ html: '  ' })).toThrow(/which email/);
  });

  test('its pictures come along, and nothing else it points at', () => {
    const { images } = readEmail({ path: path.join(dir, 'a.html') });
    expect(images).toEqual({ 'logo.png': `data:image/png;base64,${Buffer.from('LOGO').toString('base64')}`, 'cid:mark@x': `data:image/png;base64,${Buffer.from('MARK').toString('base64')}` });
  });

  test('a .mah email brings its project', () => {
    const file = path.resolve('examples/little-wren/emails', fs.readdirSync('examples/little-wren/emails').find((f) => f.endsWith('.mah'))!);
    const input = readEmail({ path: file });
    expect(input).toMatchObject({ kind: 'mah', name: expect.stringMatching(/^emails\//) });
    expect(Object.keys(input.files).some((f) => f.startsWith('styles/'))).toBe(true);
  });
});
