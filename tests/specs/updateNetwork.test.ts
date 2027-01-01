// @vitest-environment node
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';

const { downloadAsThisPc, proxyIn } = createRequire(import.meta.url)('../../tools/update.js');

const listen = (s: net.Server) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as net.AddressInfo).port)));

it('reads the proxy Windows has', () => {
  const reg = (on: string, server: string) => `\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings\r\n    ProxyEnable    REG_DWORD    ${on}\r\n    ProxyServer    REG_SZ    ${server}\r\n`;
  const at = 'https://mahmail.pugg.in/x';
  expect(proxyIn(reg('0x1', 'proxy.office:8080'), at)).toBe('http://proxy.office:8080');
  expect(proxyIn(reg('0x1', 'http=a:80;https=b:81'), at)).toBe('http://b:81');
  expect(proxyIn(reg('0x1', 'http=a:80'), at)).toBe('');
  expect(proxyIn(reg('0x0', 'proxy.office:8080'), at)).toBe('');
  expect(proxyIn('', at)).toBe('');
});

it('downloads through a proxy, follows a redirect, and says what went wrong', async () => {
  const seen: [string | undefined, string | undefined][] = [];
  const proxy = http.createServer((req, res) => {
    seen.push([req.url, req.headers['proxy-authorization']]);
    if (req.url === 'http://mahmail.test/a') return res.writeHead(302, { Location: '/b' }).end();
    if (req.url === 'http://mahmail.test/b') return res.end('the file');
    res.writeHead(407).end();
  });
  // A tunnel it refuses: no download over an https address.
  proxy.on('connect', (_req, socket) => socket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n'));
  const via = `http://me:p%40ss@127.0.0.1:${await listen(proxy)}`;
  expect(String(await downloadAsThisPc('http://mahmail.test/a', via))).toBe('the file');
  expect(seen).toEqual(['http://mahmail.test/a', 'http://mahmail.test/b'].map((u) => [u, `Basic ${Buffer.from('me:p@ss').toString('base64')}`]));
  await expect(downloadAsThisPc('http://mahmail.test/c', via)).rejects.toThrow('407');
  await expect(downloadAsThisPc('https://mahmail.test/a', via)).rejects.toThrow('the proxy answered 407');
  proxy.close();
});
