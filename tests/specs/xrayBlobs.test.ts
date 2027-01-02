/** The X-ray's pictures live as `blob:` addresses: given back when the email goes. */
import { clientIds, dispose } from '../../src/xray/engine';

test('pictures are given back once, and only when nothing draws them any more', async () => {
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const host = document.createElement('div');
  host.className = 'xray-host';
  const frame = host.appendChild(document.createElement('iframe'));
  document.body.append(host);
  let drawn!: (v: unknown) => void;
  const email: any = { views: new Map([['a', new Promise((r) => (drawn = r))], ['b', Promise.reject(new Error('no'))]]), blobs: ['blob:1', 'blob:2'] };
  dispose(email);
  await new Promise((r) => setTimeout(r));
  expect(revoke).not.toHaveBeenCalled();
  drawn({ frame });
  await vi.waitFor(() => expect(revoke.mock.calls.flat()).toEqual(['blob:1', 'blob:2']));
  expect(host.isConnected).toBe(false);
  dispose(email);
  await new Promise((r) => setTimeout(r));
  expect(revoke).toHaveBeenCalledTimes(2);
  revoke.mockRestore();
});

test('dark mode without an inbox named: those whose dark mode is known', () => {
  expect(clientIds(undefined, undefined, true)).toEqual(['gmail-app.iphone', 'apple-mail.iphone']);
  expect(clientIds(undefined, ['gmail', 'yahoo'], true)).toEqual(['yahoo']);
  expect(clientIds(['gmail'], undefined, true)).toEqual(['gmail']);
  expect(clientIds(undefined)).toEqual(['gmail', 'gmail-app.iphone']);
});
