/**
 * @vitest-environment node
 * The agents' endpoint: who may ask, both kinds of MCP client, which files it reads. The browser is a stand-in.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createXrayApi, readEmail, TOOLS } = require('../../tools/xray-api.js');

const asked: any[] = [];
let forget = false;
const open = async () => ({
  run: async (js: string) => {
    if (js.startsWith('typeof')) return true;
    const ask = JSON.parse(js.slice(5, -1));
    asked.push(ask);
    if (forget && !ask.input) return { need: ask.id };
    if (ask.args.item === 'nothing') return { error: 'No such thing.' };
    return { text: `${ask.id} · head\n\nbody`, data: { ok: 1 }, ...(ask.tool === 'xray' ? { picture: { width: 10, height: 10 } } : {}) };
  },
  shot: async () => Buffer.from('png'),
  close: async () => undefined,
  isGone: () => false,
});

let dir: string;
let server: http.Server;
let port: number;
const api = createXrayApi({ open, version: '9.9.9' });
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
    expect(tools.map((t: any) => t.name)).toEqual(['email_map', 'email_xray', 'email_gap', 'email_inspect', 'email_find', 'email_compare', 'email_check']);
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
      expect(t.annotations.readOnlyHint).toBe(true);
      for (const r of t.inputSchema.required ?? []) expect(t.inputSchema.properties).toHaveProperty(r);
    }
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
