import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { analyze } from '../../src/forensics/analyze';
import { Bench, looksLikeSource } from '../../src/forensics/bench.svelte';
import { cloneNote, cloneOf, mahOf, widthOf } from '../../src/forensics/clone';
import { canonicalBody, duration, orgDomain } from '../../src/forensics/headers';
import { markedHtml } from '../../src/forensics/marked';
import { cmdForensics, evForensics } from '../../src/forensics/page';
import type { Forensics } from '../../src/forensics/page';
import { isMsg, unpackRtf } from '../../src/forensics/msg';
import { destination, findTrackers } from '../../src/forensics/trackers';
import { compileMahSource } from '../../src/mah/compile';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const HTML = `<!doctype html>
<html xmlns:v="urn:schemas-microsoft-com:vml"><head><meta charset="iso-8859-1"><meta http-equiv="refresh" content="0;url=https://evil.test/"><link rel="prefetch" href="https://evil.test/a">
<style>@media (max-width:480px){.a{width:100%}} @media (prefers-color-scheme: dark){.a{color:#fff}}</style></head>
<body><!--[if mso | IE]><table><tr><td><![endif]-->
<div class="mj-column-per-100 mj-outlook-group-fix" style="max-width:640px"><table width="640"><tr><td>
<img src="cid:logo@shop" width="120" height="40" alt="Shop">
<a href="https://click.shop.test/ls/click?upn=abc123">Spring sale</a>
<a href="https://www.google.com/url?q=https%3A%2F%2Fshop.test%2Fsale%3Futm_source%3Dnews&amp;sa=D">Shop now</a>
<a href="https://shop.test/about?utm_source=news">About us</a>
<img src="https://shop.test/hero.jpg" width="600" height="300">
<img src="https://u123.ct.sendgrid.net/wf/open?upn=xyz&amp;to=reader@inbox.test" width="1" height="1" style="display:none">
</td></tr></table></div><!--[if mso | IE]></td></tr></table><![endif]--></body></html>`;

const sha = async (s: string) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
const BODY = `--b1\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nSpring sale\r\n--b1\r\nContent-Type: multipart/related; boundary="b2"\r\n\r\n--b2\r\nContent-Type: text/html; charset=utf-8\r\n\r\n${HTML.replace(/\n/g, '\r\n')}\r\n--b2\r\nContent-Type: image/png; name="Logo Big.png"\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <logo@shop>\r\nContent-Disposition: inline; filename="Logo Big.png"\r\n\r\n${PNG}\r\n--b2--\r\n--b1--\r\n`;

let eml = '';
beforeAll(async () => {
  const hash = await sha(BODY);
  eml = [
    'Delivered-To: reader@inbox.test',
    'Received: by 2002:a05:6402 with SMTP id x1; Mon, 5 Oct 2026 10:02:05 +0000 (UTC)',
    'Received: from mta.shop.test (mta.shop.test. [198.51.100.7]) by mx.inbox.test with ESMTPS id q2 (version=TLS1_3 cipher=X) for <reader@inbox.test>; Mon, 05 Oct 2026 03:02:04 -0700 (PDT)',
    'Received: from app (unknown [10.0.0.2]) by mta.shop.test with ESMTP id 9; Mon, 5 Oct 2026 10:00:04 +0000',
    'Authentication-Results: mx.inbox.test; dkim=pass header.i=@shop.test header.s=s1 header.b=abc; spf=softfail (inbox.test: domain of bounce@mail.shop.test does not designate) smtp.mailfrom=bounce@mail.shop.test; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=shop.test',
    'ARC-Seal: i=1; a=rsa-sha256; cv=none; d=forwarder.test; s=arc; b=x',
    'ARC-Authentication-Results: i=1; forwarder.test; spf=pass',
    `DKIM-Signature: v=1; a=rsa-sha256; c=simple/simple; d=shop.test; s=s1; h=from:to:subject; bh=${hash}; b=zzz`,
    'X-Klaviyo-Message-ID: 01J',
    'From: "Shop" <news@shop.test>',
    'To: reader@inbox.test',
    'Reply-To: help@other.test',
    'Subject: Spring sale: 20% off!',
    'Date: Mon, 5 Oct 2026 10:00:00 +0000',
    'List-Unsubscribe: <https://shop.test/u>',
    'List-Unsubscribe-Post: List-Unsubscribe=One-Click',
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="b1"',
    '',
    BODY,
  ].join('\r\n');
});
const bytes = (s: string) => new TextEncoder().encode(s);
const report = (src = eml) => analyze('sale.eml', bytes(src));

describe('who sent it', () => {
  test('what the receiving server found, and whether it is the From domain', async () => {
    const { auth, intact } = await report();
    expect(auth.checkedBy).toBe('mx.inbox.test');
    expect(auth.results.map((r) => [r.method, r.result, r.verdict, r.aligned])).toEqual([
      ['dkim', 'pass', 'pass', true],
      ['spf', 'softfail', 'soft', true],
      ['dmarc', 'pass', 'pass', true],
    ]);
    expect(auth.dmarc).toMatchObject({ verdict: 'pass', said: true });
    expect(auth.dmarc.policy).toMatch(/reject/i);
    expect(auth.arc).toEqual([expect.objectContaining({ instance: 1, domain: 'forwarder.test', chain: 'none' })]);
    expect(auth.signatures[0]).toMatchObject({ domain: 'shop.test', selector: 's1', aligned: true });
    expect(intact).toEqual([true]);
  });

  test('a changed body no longer matches its signature', async () => {
    expect((await report(eml.replace('Spring sale</a>', 'Spring sale!</a>'))).intact).toEqual([false]);
  });

  test('the body as DKIM hashes it (RFC 6376, 3.4.5)', () => {
    expect(canonicalBody('A: x\r\n\r\n C \r\nD \t E\r\n\r\n\r\n', true)).toBe(' C\r\nD E\r\n');
    expect(canonicalBody('A: x\r\n\r\n C \r\nD \t E\r\n\r\n\r\n', false)).toBe(' C \r\nD \t E\r\n');
    expect(canonicalBody('A: x\r\n\r\n', false)).toBe('\r\n');
    expect(orgDomain('mail.shop.example.co.uk')).toBe('example.co.uk');
  });

  test('the way it came, with how long each server took', async () => {
    const r = await report();
    expect(r.hops.map((h) => [h.by, h.took])).toEqual([
      ['mta.shop.test', 4],
      ['mx.inbox.test', 120],
      ['2002:a05:6402', 1],
    ]);
    expect(r.hops[1]).toMatchObject({ from: 'mta.shop.test', ip: '198.51.100.7', protocol: 'ESMTPS', tls: 'TLS 1.3' });
    expect(r.took).toBe(125);
    expect(duration(125)).toBe('2 min 5 s');
    expect(r.notes.map((n) => n.text)).toEqual(['Replies go to another domain: other.test', 'One-click unsubscribe']);
  });
});

describe('what it tracks', () => {
  test('a hidden pixel, counted links and where they go', async () => {
    const { trackers: t } = await report();
    expect(t.pixels).toHaveLength(1);
    expect(t.pixels[0]).toMatchObject({ host: 'u123.ct.sendgrid.net', why: '1 × 1' });
    expect(t.pixels[0].vendor).toMatch(/SendGrid/);
    expect(t.pixels[0].names).toBeTruthy();
    expect(t.links.map((l) => [l.text, l.to])).toEqual([
      ['Spring sale', undefined],
      ['Shop now', 'https://shop.test/sale?utm_source=news'],
    ]);
    expect(t.linkCount).toBe(3);
    expect(t.tags).toEqual([{ name: 'utm_source', value: 'news', count: 2 }]);
  });

  test('a normal email has none', () => {
    const t = findTrackers('<a href="https://a.test/x">A</a><a href="https://a.test/y?ref=https://a.test/">B</a><img src="https://a.test/logo.png" width="100"><img src="https://a.test/spacer.gif" width="1" height="1"><a href="mailto:a@b.test">M</a>', []);
    expect(t.pixels).toEqual([]);
    expect(t.links).toEqual([]);
  });

  test('nested wrappers are followed to the end', () => {
    expect(destination('https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fwww.google.com%2Furl%3Fq%3Dhttps%253A%252F%252Fshop.test%252Fa&data=1')).toBe('https://shop.test/a');
    expect(destination('https://shop.test/a?x=1')).toBeUndefined();
  });

  test('what it was built with and sent through', async () => {
    const { stack } = await report();
    expect(stack.map((s) => s.id)).toEqual(expect.arrayContaining(['mjml', 'klaviyo', 'ghost', 'dark', 'media']));
    expect(stack.map((s) => s.id)).not.toEqual(expect.arrayContaining(['vml']));
  });

  test('the parts, as nested', async () => {
    const { mail } = await report();
    const flat = (n: typeof mail.tree): unknown => (n.children.length ? [n.type, n.children.map(flat)] : n.type);
    expect(flat(mail.tree)).toEqual(['multipart/alternative', ['text/plain', ['multipart/related', ['text/html', 'image/png']]]]);
  });
});

describe('the preview', () => {
  test('reaches nothing: the policy comes first, pixels never load', async () => {
    const r = await report();
    const html = markedHtml(r.mail.html, r.trackers, { images: true, marks: true });
    expect(html).toMatch(/^<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob: https: http:;/);
    expect(html).not.toMatch(/evil\.test|sendgrid\.net\/wf/);
    expect(html).toContain('data-mah-t="p0"');
    expect(html).toContain('data-mah-t="l1"');
    expect(markedHtml(r.mail.html, r.trackers, { images: false, marks: false })).not.toMatch(/data-mah-t|https: http:|sendgrid\.net\/wf/);
  });

  test('an email that starts with a picture still gets the policy first', () => {
    const src = '<img src="https://x.test/a.png"><html><head></head><body></body></html>';
    expect(markedHtml(src, findTrackers(src, []), { images: false, marks: true })).toMatch(/^<meta http-equiv="Content-Security-Policy"/);
  });
});

describe('cloning', () => {
  test('without trackers, its pictures as files', async () => {
    const c = cloneOf(await report());
    expect(c.stem).toBe('spring-sale-20-off');
    expect(c.images.map((f) => [f.name, f.type])).toEqual([['logo-big.png', 'image/png']]);
    expect(c.html).toContain('src="cid:logo-big"');
    expect(c.html).toContain('charset="utf-8"');
    expect(c.html).toContain('href="https://shop.test/sale?utm_source=news"');
    expect(c.html).not.toMatch(/wf\/open|google\.com\/url/);
    expect(cloneNote(c)).toBe('one tracking pixel removed, one link goes straight to its page, one link still goes through its counter');
  });

  test('as .mah it compiles to the same email, as wide', async () => {
    const c = cloneOf(await report());
    expect(widthOf(c.html)).toBe(640);
    const src = mahOf(c.html);
    expect(src).toContain('<body width="640">');
    const out = compileMahSource(src, { path: 'emails/a.mah', host: { readFile: () => undefined, exists: () => false } as any });
    expect(out.diagnostics.filter((d) => d.level === 'error')).toEqual([]);
    expect(out.html).toContain('max-width:640px');
    expect(out.html).toContain('<!--[if mso | IE]><table><tr><td><![endif]-->');
    expect(out.html).toContain('prefers-color-scheme: dark');
  });
});

describe('files', () => {
  test('not an email: said so', async () => {
    await expect(analyze('a.eml', bytes('hello there'))).rejects.toThrow(/isn’t an email/);
    const bench = new Bench();
    await bench.addFiles([new File(['hello'], 'a.eml')]);
    expect(bench.cur).toBeNull();
    expect(bench.message).toMatchObject({ bad: true, text: expect.stringContaining('a.eml') });
  });

  test('a source pasted from “Show original”', async () => {
    expect(looksLikeSource(eml)).toBe(true);
    expect(looksLikeSource('Dear reader: hello\nand: bye\nx: y\nz')).toBe(false);
    const bench = new Bench();
    await bench.addSource(eml);
    expect(bench.cur!.mail.subject).toBe('Spring sale: 20% off!');
  });

  test('Outlook’s packed RTF (the example of MS-OXRTFCP)', () => {
    const packed = '2d0000002b0000004c5a4675f1c5c7a703000a00726370673132354232 0af32068656c090020627705b06c647d0a800fa0'.replace(/\s/g, '').match(/../g)!.map((h) => parseInt(h, 16));
    expect(unpackRtf(Uint8Array.from(packed))).toContain('{\\rtf1\\ansi\\ansicpg1252\\pard hello world}');
    expect(isMsg(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toBe(true);
    expect(isMsg(bytes(eml))).toBe(false);
  });
});

describe('the page', () => {
  const setup = async () => {
    const { default: loadForensics } = await import('../../src/forensics/page');
    const commands = new Map<string, any>();
    const active = new Set<string>();
    const on = new Map<string, (() => void)[]>();
    const events: unknown[] = [];
    const editor: any = {
      Commands: { add: (id: string, c: any) => commands.set(id, c), isActive: (id: string) => active.has(id) },
      runCommand: (id: string, o?: any) => (active.add(id), commands.get(id)?.run(editor, null, o)),
      stopCommand: (id: string) => active.delete(id) && commands.get(id)?.stop(editor),
      on: (e: string, f: () => void) => on.set(e, [...(on.get(e) || []), f]),
      trigger: (e: string, v: unknown) => e === evForensics && events.push(v),
    };
    loadForensics(editor);
    return { editor, events, destroy: () => on.get('destroy')?.forEach((f) => f()) };
  };
  afterEach(() => document.body.replaceChildren());

  test('shows the report, and Escape closes it', async () => {
    const { editor, events, destroy } = await setup();
    const page = editor.runCommand(cmdForensics) as Forensics;
    await page.addFiles([new File([eml], 'sale.eml')]);
    await vi.waitFor(() => expect(document.querySelector('[data-page="forensics"] [data-report-tab="summary"]')).toBeTruthy());
    const text = document.querySelector('[data-page="forensics"]')!.textContent!;
    expect(text).toContain('Spring sale: 20% off!');
    expect(text).toContain('MJML');
    const frame = document.querySelector('iframe')!;
    expect(frame.getAttribute('sandbox')).toBe('allow-same-origin');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('[data-page="forensics"]')).toBeNull();
    expect(events).toEqual([true, false]);
    destroy();
  });

  test('an email dropped anywhere opens it; other files are left alone', async () => {
    const { events, destroy } = await setup();
    const drop = (file: File) => {
      const ev: any = new Event('drop', { bubbles: true, cancelable: true });
      ev.dataTransfer = { files: [file], types: ['Files'] };
      document.body.dispatchEvent(ev);
      return ev.defaultPrevented as boolean;
    };
    expect(drop(new File(['x'], 'a.png'))).toBe(false);
    expect(events).toEqual([]);
    expect(drop(new File([eml], 'sale.eml'))).toBe(true);
    expect(events).toEqual([true]);
    destroy();
  });
});
