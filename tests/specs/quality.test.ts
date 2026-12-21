import { compileMahSource } from '../../src/mah';
import { qualityIssues } from '../../src/compat/quality';
import { normalizeLint, runCustomRules, visibleText } from '../../src/compat/lintConfig';
import { buildLink, parseLink } from '../../src/inspector/links';

const compile = (body: string, head = '<title>T</title>') =>
  compileMahSource(`<head>${head}</head><body>${body}</body>`, { path: 'emails/e.mah', host: { readFile: () => undefined } }).html;
const rules = (html: string) => qualityIssues(html).map((i) => i.rule);

describe('quality checks', () => {
  test('a clean email has none', () => {
    const html = compile('<h1>Hello</h1><p>Your statement for this month is ready, with every payment and fee listed in one place for you.</p><p><a href="https://example.com/statement">See your statement</a></p>');
    expect(qualityIssues(html)).toEqual([]);
  });

  test('contrast: grey on white fails, and on its own fill it is measured there', () => {
    const html = compile('<p style="color:#aaaaaa">Light grey text that is hard to read</p><box style="background-color:#222222"><p style="color:#ffffff">White on dark is fine</p></box>');
    const issue = qualityIssues(html).find((i) => i.rule === 'contrast');
    expect(issue?.detail).toContain('#aaaaaa on #ffffff');
    expect(issue?.detail).not.toContain('#ffffff on #222222');
  });

  test('headings, small text, alt file names, vague links', () => {
    const html = compile(
      '<h1>A</h1><h3>B</h3><p style="font-size:11px">Small print</p><img src="https://x/a.png" alt="IMG_1234.jpg" width="100"><p><a href="https://x.com">click here</a></p>',
    );
    expect(rules(html)).toEqual(expect.arrayContaining(['headings', 'small-text', 'alt-filename', 'vague-link']));
  });

  test('links: mailto, local, shortener, mismatch, anchors, noopener', () => {
    const html = compile(
      '<p><a href="mailto:nobody">a</a> <a href="http://localhost:3000/x">b</a> <a href="/relative">c</a> <a href="https://bit.ly/x">d</a> <a href="https://evil.example">www.mybank.com</a> <a href="#nowhere">e</a> <a href="https://x.com" target="_blank">f</a> <a href="mailto:${email}">g</a> <a href="${link}">h</a></p>',
    );
    const ids = rules(html);
    expect(ids).toEqual(expect.arrayContaining(['link-mailto', 'link-local', 'link-shortener', 'link-mismatch', 'link-anchor', 'link-noopener']));
    const local = qualityIssues(html).find((i) => i.rule === 'link-local')!;
    expect(local.text).toMatch(/^2 /);
    expect(qualityIssues(html).find((i) => i.rule === 'link-mailto')!.text).toMatch(/^1 /);
  });

  test('mostly images; no title', () => {
    const html = compile('<img src="https://x/a.png" alt="A" width="600"><img src="https://x/b.png" alt="B" width="600">', '');
    expect(rules(html)).toEqual(expect.arrayContaining(['image-ratio', 'title']));
  });

  test('nested background images', () => {
    const html = compile('<section style="background-image:url(https://x/a.png)"><box style="background-image:url(https://x/b.png)"><p>x</p></box></section>');
    expect(rules(html)).toContain('nested-vml');
  });

  test('preview text length', () => {
    const html = compile('<p>Hello there, this is enough text to not be image heavy at all.</p>', `<title>T</title><meta name="preheader" content="${'x'.repeat(180)}">`);
    expect(rules(html)).toContain('preheader-length');
  });
});

describe('project rules', () => {
  test('normalize drops bad entries; patterns run per scope', () => {
    const cfg = normalizeLint({ off: ['small-text', 3], custom: [{ pattern: 'lorem ipsum', message: 'Placeholder text' }, { message: 'no pattern' }] });
    expect(cfg.off).toEqual(['small-text']);
    expect(cfg.custom).toHaveLength(1);
    const html = compile('<p>Lorem ipsum dolor</p>');
    const hits = runCustomRules(cfg.custom, { text: visibleText(html), html, source: '' });
    expect(hits[0].count).toBe(1);
    expect(hits[0].samples).toEqual(['Lorem ipsum']);
  });
});

describe('link editor', () => {
  test('parses and builds every kind', () => {
    expect(parseLink('mailto:a@b.co?subject=Hi%20there')).toEqual({ kind: 'email', value: 'a@b.co', subject: 'Hi there', body: undefined });
    expect(buildLink({ kind: 'email', value: 'a@b.co', subject: 'Hi there' })).toBe('mailto:a@b.co?subject=Hi%20there');
    expect(buildLink({ kind: 'phone', value: '+44 (20) 7946 0000' })).toBe('tel:+442079460000');
    expect(parseLink('sms:+447700?body=Yes')).toMatchObject({ kind: 'sms', value: '+447700', body: 'Yes' });
    expect(parseLink('#fees')).toEqual({ kind: 'anchor', value: 'fees' });
    const saved = [{ name: 'Unsubscribe', url: '{{system.unsubscribeLink}}' }];
    expect(parseLink('{{system.unsubscribeLink}}', saved)).toEqual({ kind: 'saved', value: 'Unsubscribe' });
    expect(buildLink({ kind: 'saved', value: 'Unsubscribe' }, saved)).toBe('{{system.unsubscribeLink}}');
  });
});
