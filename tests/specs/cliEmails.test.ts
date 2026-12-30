/** `mah check` and `mah cases` on a folder of .vm / .html emails, and the language, table and link rules. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { compileMah } from '../../src/mah';
import { firstChange } from '../../src/mah/cliEmails';
import { runMahCli } from '../../src/mah/cli';
import { qualityIssues } from '../../src/compat/quality';

let root = '';
const put = (file: string, text: string) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};
const run = (...argv: string[]) => {
  const out: string[] = [];
  const code = runMahCli(argv, { out: (s) => out.push(s), err: (s) => out.push(s) });
  return { code, text: out.join('\n') };
};
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'mah-cli-'));
  put('hi.vm', '<html lang="en"><head><title>x</title></head><body><div lang="en" dir="ltr">Hi $name\n#parse("foot.vm")</div></body></html>');
  put('foot.vm', '<p>Bye $name</p>');
  put('hi/data.xml', '<job><l id="1"><name>Ann</name></l><l id="2"><name>Bob</name></l></job>');
  put('hi/derived.vm', '');
  put('hi/cases/old.html', '<p>');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('check: a clean folder passes, cases/ and derived.vm are not emails', () => {
  const r = run('check', root);
  expect(r.text).toMatch(/ok hi\.vm/);
  expect(r.text).toMatch(/ok foot\.vm/);
  expect(r.text).not.toMatch(/derived|old\.html|canonically/);
  expect(r.code).toBe(0);
});

test('check: broken Velocity fails; what is missing is on its line', () => {
  put('bad.vm', '<p>\n#if($a) x\n#parse("no.vm")\n<a href="https://a.com"></a></p>');
  const r = run('check', join(root, 'bad.vm'));
  expect(r.code).toBe(1);
  expect(r.text).toMatch(/error bad\.vm:2:1: .*\[velocity\/unclosed\]/);
  expect(r.text).toMatch(/warn bad\.vm:3:1: .*\[velocity\/include\]/);
  expect(r.text).toMatch(/warn bad\.vm:4:1: .*\[empty-link\]/);
});

test('cases: every case written, then only what changed is named', () => {
  const out = join(root, 'out');
  expect(run('cases', root, '--out', out).text).toMatch(/2 cases: 0 changed, 2 new/);
  expect(readFileSync(join(out, 'hi/2.html'), 'utf8')).toContain('Hi Bob\n<p>Bye Bob</p>');
  expect(run('cases', root, '--out', out, '--compare')).toMatchObject({ code: 0, text: expect.stringMatching(/2 the same/) });
  put('foot.vm', '<p>#if($name == "Bob")See you#{else}Bye#end $name</p>');
  const r = run('cases', root, '--out', out, '--compare');
  expect(r.code).toBe(1);
  expect(r.text).toMatch(/changed hi\/2\.html {2}line 2: "<p>Bye Bob<\/p>.*" → "<p>See you Bob<\/p>/);
  expect(r.text).not.toMatch(/hi\/1\.html/);
  // Compared only: what was written stays.
  expect(readFileSync(join(out, 'hi/2.html'), 'utf8')).toContain('Bye Bob');
  put('hi/data.xml', '<job><l id="1"><name>Ann</name></l><l id="3"><name>Bob</name></l></job>');
  expect(run('cases', root, '--out', out).text).toMatch(/gone {4}hi\/2\.html/);
  expect(existsSync(join(out, 'hi/2.html'))).toBe(true);
});

test('firstChange shows the place', () => {
  expect(firstChange('a\nb\nc', 'a\nB\nX\nc')).toBe('line 2 (2 lines): "b" → "B"');
});

describe('accessibility rules', () => {
  const rules = (html: string) => qualityIssues(html).map((i) => `${i.rule}:${i.level}`).filter((r) => /^(lang|dir|layout-role|empty-link|image-link)/.test(r));
  test('language, direction and layout tables', () => {
    expect(rules('<html><body><table><tr><td>x</td></tr></table></body></html>')).toEqual(['lang:warn', 'dir:info', 'layout-role:warn']);
    expect(rules('<html lang="en" dir="ltr"><body><p>x</p></body></html>')).toEqual(['lang:info', 'dir:info']);
    expect(rules('<html lang="en"><body><div lang="en" dir="ltr"><table role="none"><tr><td>x</td></tr></table><table><tr><th>Year</th></tr></table></div></body></html>')).toEqual([]);
  });
  test('links with nothing to read', () => {
    const page = (a: string) => `<html><body><div lang="en" dir="ltr">${a}</div></body></html>`;
    expect(rules(page('<a href="https://a.b"> &nbsp;</a>'))).toEqual(['empty-link:warn']);
    expect(rules(page('<a href="https://a.b"><img src="x" alt=""></a>'))).toEqual(['image-link:warn']);
    for (const ok of ['<a href="https://a.b">$name</a>', '<a href="https://a.b" aria-label="Home"></a>', '<a href="https://a.b"><img src="x" alt="Home"></a>', '<a href="https://a.b"><img src="x"></a>', '<a name="top"></a>', '<a href="https://a.b"><img src="x" alt=""> Home</a>'])
      expect(rules(page(ok)), ok).toEqual([]);
  });
  test('.mah says its language and direction by itself', () => {
    const html = (src: string) => compileMah('a.mah', { readFile: () => src }).html;
    expect(html('<body><p>x</p></body>')).toMatch(/<html[^>]* dir="ltr"[\s\S]*role="article"[^>]*lang="en"\s+dir="ltr"/);
    expect(html('<body lang="ar"><p>x</p></body>')).toMatch(/lang="ar"\s+dir="rtl"/);
    expect(html('<body lang="$lang"><p>x</p></body>')).not.toMatch(/\sdir=/);
    expect(rules(html('<body><p>x</p></body>'))).toEqual([]);
  });
});
