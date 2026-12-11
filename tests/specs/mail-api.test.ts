/**
 * @jest-environment node
 */
import { EventEmitter } from 'events';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createMailApi, recipientAllowed, buildMessage, createLimiter, parseEnv, parseRecipients } = require('../../tools/mail-api.js');

const cfg = { key: 're_test', from: 'Test <t@mail.example.com>', allowed: ['*'], hourly: 2, daily: 3, maxTo: 3 };

describe('mail-api rules', () => {
  test('recipient allowlist', () => {
    expect(recipientAllowed('a@b.com', ['*'])).toBe(true);
    expect(recipientAllowed('not-an-email', ['*'])).toBe(false);
    expect(recipientAllowed('Me@Corp.com', ['me@corp.com'])).toBe(true);
    expect(recipientAllowed('x@team.corp.com', ['@corp.com'])).toBe(true);
    expect(recipientAllowed('x@evilcorp.com', ['@corp.com'])).toBe(false);
    expect(recipientAllowed('x@corp.com', [])).toBe(false);
  });

  test('buildMessage shapes Resend payload with inline images', () => {
    const { message } = buildMessage(
      { to: 'a@b.com', subject: 'Hi\r\nBcc: x@y.z', html: '<img src="cid:logo">', inline: [{ cid: 'logo', filename: 'logo.png', contentType: 'image/png', data: 'iVBO\nRw0=' }] },
      cfg,
    );
    expect(message).toEqual({
      from: cfg.from,
      to: ['a@b.com'],
      subject: 'Hi Bcc: x@y.z',
      html: '<img src="cid:logo">',
      attachments: [{ filename: 'logo.png', content: 'iVBORw0=', content_type: 'image/png', content_id: 'logo' }],
    });
    expect(buildMessage({ to: 'a@b.com', html: ' ' }, cfg).error).toBeTruthy();
    expect(buildMessage({ to: 'bad', html: '<p>x</p>' }, cfg).error).toBeTruthy();
  });

  test('buildMessage passes an .eml file through: text, reply-to, sender name, attachments, original To', () => {
    const { message } = buildMessage(
      {
        to: ['a@b.com'],
        subject: 'S',
        text: 'plain',
        replyTo: ['support@shop.com', 'nope'],
        fromName: 'Shop "Inc"\r\nBcc: x',
        originalTo: ['customers@list.com', 'bad'],
        attachments: [{ filename: 'r.pdf', contentType: 'application/pdf', data: 'JVBE' }],
      },
      cfg,
    );
    expect(message).toEqual({
      from: '"Shop IncBcc: x" <t@mail.example.com>',
      to: ['a@b.com'],
      subject: 'S',
      text: 'plain',
      reply_to: ['support@shop.com'],
      headers: { 'X-Original-To': 'customers@list.com' },
      attachments: [{ filename: 'r.pdf', content: 'JVBE', content_type: 'application/pdf' }],
    });
    expect(buildMessage({ to: 'a@b.com', html: 'x', attachments: [{ filename: 'x', data: '***' }] }, cfg).error).toMatch(/attachment/);
  });

  test('multiple recipients', () => {
    expect(parseRecipients('a@b.com, c@d.com;A@B.com  e@f.com')).toEqual(['a@b.com', 'c@d.com', 'e@f.com']);
    expect(parseRecipients(['a@b.com', 'c@d.com'])).toEqual(['a@b.com', 'c@d.com']);
    expect(buildMessage({ to: ['a@b.com', 'c@d.com'], html: '<p>x</p>' }, cfg).message.to).toEqual(['a@b.com', 'c@d.com']);
    expect(buildMessage({ to: 'a@b.com,c@d.com,e@f.com,g@h.com', html: '<p>x</p>' }, cfg).error).toMatch(/Up to 3/);
    expect(buildMessage({ to: [], html: '<p>x</p>' }, cfg).error).toMatch(/at least one/);
    expect(buildMessage({ to: 'a@b.com, oops', html: '<p>x</p>' }, cfg).error).toMatch(/oops/);
    const only = { ...cfg, allowed: ['@corp.com'] };
    expect(buildMessage({ to: 'a@corp.com, x@gmail.com', html: '<p>x</p>' }, only).error).toMatch(/x@gmail.com/);
  });

  test('limiter: per person per hour, and per day overall', () => {
    let t = 0;
    const lim = createLimiter(() => t);
    lim.record('a');
    lim.record('a');
    expect(lim.check('a', cfg)).toMatch(/an hour/);
    expect(lim.check('b', cfg)).toBeNull();
    lim.record('b');
    expect(lim.check('c', cfg)).toMatch(/today/);
    expect(lim.check('d', { ...cfg, daily: 5 }, 3)).toMatch(/Only 2 more/);
    t += 864e5;
    expect(lim.check('a', cfg)).toBeNull();
  });

  test('limiter: a multi-email batch counts once an hour, every recipient counts for the day', () => {
    let t = 0;
    const lim = createLimiter(() => t);
    const roomy = { ...cfg, hourly: 2, daily: 100 };
    lim.record('a', 1, 'b1');
    lim.record('a', 1, 'b1');
    lim.record('a', 1, 'b1');
    expect(lim.check('a', roomy)).toBeNull(); // one hourly send used
    expect(lim.check('a', roomy, 1, 'b1')).toBeNull();
    lim.record('a');
    expect(lim.check('a', roomy)).toMatch(/an hour/);
    expect(lim.check('a', roomy, 1, 'b1')).toBeNull(); // the batch can finish
    expect(lim.check('a', roomy, 1, 'b2')).toMatch(/an hour/); // a new one can't start
    expect(lim.check('b', roomy, 1, 'b1')).toBeNull(); // ids are per person
    expect(lim.check('c', { ...roomy, daily: 5 }, 2, 'b1')).toMatch(/Only 1 more/);
    t += 11 * 60e3; // batches expire
    expect(lim.check('a', roomy, 1, 'b1')).toMatch(/an hour/);
  });

  test('parseEnv', () => {
    expect(parseEnv('# c\nA=1\nexport B="two words"\nC = \'x\'\nbad line')).toEqual({ A: '1', B: 'two words', C: 'x' });
  });
});

describe('mail-api handler', () => {
  const env = { RESEND_API_KEY: 're_test', MAIL_FROM: 't@mail.example.com', ALLOWED_RECIPIENTS: '*' };

  const call = (handle: any, { method = 'POST', body = undefined as any, headers = {} as any } = {}) =>
    new Promise<{ status: number; data: any }>((resolve) => {
      const req: any = new EventEmitter();
      Object.assign(req, { method, url: '/api/send', socket: { remoteAddress: '1.2.3.4' }, destroy() {} });
      req.headers = { host: 'app.test', origin: 'https://app.test', 'content-type': 'application/json', ...headers };
      let status = 0;
      const res: any = {
        headersSent: false,
        writeHead(s: number) {
          status = s;
          this.headersSent = true;
        },
        end(text = '') {
          resolve({ status, data: text ? JSON.parse(text) : null });
        },
      };
      expect(handle(req, res)).toBe(true);
      process.nextTick(() => {
        body !== undefined && req.emit('data', Buffer.from(JSON.stringify(body)));
        req.emit('end');
      });
    });

  test('ignores other paths', () => {
    const handle = createMailApi({ env, fetchImpl: jest.fn(), log: () => {} });
    expect(handle({ url: '/index.html', method: 'GET' }, {})).toBe(false);
  });

  test('status, send and errors; key never leaves the server', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: 'em_1' }) }));
    const handle = createMailApi({ env, fetchImpl, log: () => {} });

    const status = await call(handle, { method: 'GET' });
    expect(status).toEqual({ status: 200, data: { enabled: true, from: 't@mail.example.com' } });
    expect(JSON.stringify(status.data)).not.toContain('re_test');

    const ok = await call(handle, { body: { to: 'a@b.com', html: '<p>hi</p>' } });
    expect(ok).toEqual({ status: 200, data: { ok: true, id: 'em_1', to: ['a@b.com'] } });
    const [url, init] = (fetchImpl.mock.calls[0] as any[]);
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers.Authorization).toBe('Bearer re_test');

    expect((await call(handle, { body: { to: 'a@b.com', html: '<p>hi</p>' }, headers: { origin: 'https://evil.test' } })).status).toBe(403);
    expect((await call(handle, { body: { to: 'nope', html: '<p>hi</p>' } })).status).toBe(400);
  });

  test('disabled without a key', async () => {
    const handle = createMailApi({ env: { ...env, RESEND_API_KEY: '' }, fetchImpl: jest.fn(), log: () => {} });
    expect((await call(handle, { method: 'GET' })).data.enabled).toBe(false);
    expect((await call(handle, { body: { to: 'a@b.com', html: 'x' } })).status).toBe(503);
  });
});
