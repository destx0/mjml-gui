// @vitest-environment node
import fs from 'node:fs/promises';
import path from 'node:path';
import { type TestDaemon, startTestDaemon } from '../helpers/daemon';

let d: TestDaemon;
beforeEach(async () => void (d = await startTestDaemon()));
afterEach(() => d.stop());
const API = '/api/daemon/settings';
const all = async () => (await d.call('GET', API)).json.values;

it('keeps settings in a file, and tells every page what was new', async () => {
  const l = await d.listen();
  expect(await all()).toEqual({});
  await d.call('POST', API, { set: { 'mahmail.look': 'paper', 'mjml-theme': 'nord' } }, { 'X-Mahmail-Client': 'one' });
  expect(await l.next((n) => n.type === 'settings')).toMatchObject({ values: { 'mahmail.look': 'paper', 'mjml-theme': 'nord' }, by: { client: 'one' } });
  await d.call('POST', API, { set: { 'mahmail.look': 'paper', 'mjml-theme': null } });
  expect(await l.next((n) => n.type === 'settings' && n.values['mjml-theme'] === null)).toMatchObject({ values: { 'mjml-theme': null } });
  expect(l.news.filter((n) => n.type === 'settings').pop().values).toEqual({ 'mjml-theme': null });
  expect(await all()).toEqual({ 'mahmail.look': 'paper', 'mjml-theme': null });
  const file = path.join(d.top, 'data/settings.json');
  if (process.platform !== 'win32') expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
  await fs.writeFile(file, '{ broken');
  expect(await all()).toEqual({});
  expect(await fs.readFile(`${file}.broken`, 'utf8')).toBe('{ broken');
  l.stop();
});

it('takes only settings of the app, and only from the owner', async () => {
  for (const set of [{ other: 'x' }, { __proto__x: 'x' }, { 'mahmail.look': 1 }, { 'mahmail.look': { a: 1 } }]) expect((await d.call('POST', API, { set })).status).toBe(400);
  const { secret } = d.daemon.grant({ role: 'editor', actor: 'guest' });
  const as = { 'X-Mahmail-Session': secret };
  expect((await d.call('GET', API, undefined, as)).status).toBe(403);
  expect((await d.call('POST', API, { set: { 'mahmail.look': 'x' } }, as)).status).toBe(403);
  expect(await all()).toEqual({});
});
