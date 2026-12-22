import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { loadMahSource } from '../../src/mah/editor';
import data from '../../src/compat/caniemail-data.json';
import { analyzeSource, resolveName } from '../../src/compat/analyze';
import { breaksIn, featureBySlug, searchFeatures, setCompatData, targetsFor, verdict } from '../../src/compat/data';
import { countIssues, diagnose, groupIssues, visibleIssues } from '../../src/compat/diagnose';
import { attachCompat, hoverMarkdown } from '../../src/compat/monaco';
import { compatSettings, resetCompatSettings, setCompatSettings, toggleCompatFamily } from '../../src/compat/settings';
import { exportChecks } from '../../src/commands/exportMenu';
import { cmdCompatGuide } from '../../src/compat';
import { closeCompatGuide } from '../../src/compat/guide';

beforeAll(() => setCompatData(data as any));
beforeEach(() => resetCompatSettings());

const f = (slug: string) => featureBySlug(slug)!;
const MAH = { mah: true };
const found = (src: string) => analyzeSource(src, MAH).map((h) => `${h.slug}=${src.slice(h.start, h.end)}`);

describe('compat data: verdicts for the key inboxes', () => {
  test('tiers', () => {
    expect(verdict(f('css-unit-px')).tier).toBe('safe');
    expect(verdict(f('css-padding')).tier).toBe('partial');
    expect(verdict(f('css-border-radius')).tier).toBe('outlook');
    expect(verdict(f('css-gap')).tier).toBe('avoid');
  });

  test('breaks in a client family', () => {
    expect(breaksIn(f('css-gap'), 'outlook')).toBe(true);
    expect(breaksIn(f('css-gap'), 'yahoo')).toBe(true);
    expect(breaksIn(f('css-gap'), 'apple-mail')).toBe(false);
  });

  test('checking only Apple Mail: gap is safe there', () => {
    expect(verdict(f('css-gap'), targetsFor(['apple-mail'])).tier).toBe('safe');
  });

  test('search by property, tag, unit and pseudo-class', () => {
    expect(searchFeatures('gap')[0].slug).toBe('css-gap');
    expect(searchFeatures('<video>')[0].slug).toBe('html-video');
    expect(searchFeatures('rem')[0].slug).toBe('css-unit-rem');
    expect(resolveName(':hover')).toBe('css-pseudo-class-hover');
    expect(resolveName('display: flex')).toBe('css-display-flex');
  });
});

describe('compat analyzer', () => {
  test('CSS in <style>: selectors, properties, values, units, at-rules', () => {
    const src = '<head><style>.a:hover > b { display: flex; gap: 1rem; } @media (prefers-color-scheme: dark) { .x { color: var(--c) } }</style></head>';
    expect(found(src)).toEqual(
      expect.arrayContaining([
        'css-pseudo-class-hover=:hover',
        'css-selector-child=>',
        'css-display-flex=display: flex',
        'css-gap=gap',
        'css-unit-rem=1rem',
        'css-at-media=@media',
        'css-at-media-prefers-color-scheme=prefers-color-scheme',
        'css-variables=var',
      ]),
    );
  });

  test('HTML in text, inline styles and layout attributes', () => {
    const src = '<ul><li>a</li></ul><video src="v.mp4"></video><p style="position: absolute">x</p><btn border-radius="4px" href="#top">Go</btn><img src="a.webp">';
    expect(found(src)).toEqual(
      expect.arrayContaining(['html-lists=ul', 'html-video=video', 'css-position=position', 'css-border-radius=border-radius="4px', 'html-anchor-links=#top', 'image-webp=a.webp']),
    );
    expect(found(src)).not.toContain('image-mp4=v.mp4');
    expect(analyzeSource(src, MAH).find((h) => h.slug === 'css-border-radius')!.onAttr).toBe(true);
  });

  test('skips comments, Outlook-only blocks and the generated dark-mode CSS', () => {
    const src = [
      '<head><style>/* mahmail:dark */ @media (prefers-color-scheme: dark) { .x > div { display: grid !important; } }</style></head>',
      '<!--[if mso]><table align="center" style="display:flex"><![endif]-->',
      '<!-- <video></video> -->',
      '<btn border-radius="0px">Go</btn>',
    ].join('');
    expect(analyzeSource(src, MAH)).toEqual([]);
  });
});

test('CSS typed by hand into the generated block is checked', () => {
  const src = '<style>/* mahmail:dark {} */ @media (min-width: 480px) { .x > div { font-size: 32px !important; display:inline-flex; } }</style>';
  const hits = analyzeSource(src, MAH);
  expect(hits.map((h) => h.slug)).toEqual(['css-display-flex']);
  expect(src.slice(hits[0].start, hits[0].end)).toBe('display:inline-flex');
});

test('CSS around Velocity, unclosed rules and nested rules is read', () => {
  const flex = (src: string) => analyzeSource(src).filter((h) => h.slug === 'css-display-flex').map((h) => src.slice(h.start, h.end));
  const one = ['display:flex'];
  expect(flex('<style>.a { color: ${c}; display:flex }</style>')).toEqual(one);
  expect(flex('<style>.a { color: $!{c}; display:flex }</style>')).toEqual(one);
  expect(flex('<style>#if($a.b("x")) .a { display:flex } #end</style>')).toEqual(one);
  // Still being typed.
  expect(flex('<style>.a { display:flex')).toEqual(one);
  expect(flex('<style>.a { .b { color: red } display:flex; }</style>')).toEqual(one);
  expect(flex(`<td style="#if($x == 'a')display:flex;#end">x</td>`)).toEqual(one);
  // A `;` in a data URI doesn't end the declaration; hex colors aren't directives.
  expect(flex('<style>.a { background: url(data:image/png;base64,AA==); color: #eee; display:flex }</style>')).toEqual(one);
  expect(flex('<style>/* .a { display:flex } */</style>')).toEqual([]);
});

describe('project stylesheets (.scss)', () => {
  const loud = (src: string) => diagnose(src, { stylesheet: true }).filter((i) => i.severity !== 'hint').map((i) => `${i.severity} ${i.feature.slug} ${src.slice(i.hit.start, i.hit.end)}`);

  test('what breaks is flagged, nested too, at its place', () => {
    expect(loud('$gap: 8px;\n.a {\n  color: red;\n  &:hover { color: blue; }\n  .b { display: flex; gap: $gap; }\n}')).toEqual([
      'warning css-pseudo-class-hover :hover',
      'warning css-display-flex display: flex',
      'error css-gap gap',
    ]);
  });

  test('comments, and selectors the compiler resolves, are not', () => {
    expect(loud('// .a { display: flex; }\n.a > b:first-child { color: red; } // gap: 4px')).toEqual([]);
    // `//` in a URL is no comment.
    expect(loud('.c { background: url(https://x.com/a.png); display: flex; }')).toContain('warning css-display-flex display: flex');
  });

  test('radius and @media overrides are one step quieter', () => {
    expect(loud('.a { border-radius: 8px; }\n@media (max-width: 600px) { .a { display: flex; gap: 4px; } }')).toEqual(['warning css-gap gap']);
  });
});

test('<body> is no problem in plain HTML', () => {
  expect(diagnose('<html><body><p>x</p></body></html>').filter((i) => i.severity !== 'hint')).toEqual([]);
});

describe('checks on a code editor', () => {
  /** The little of Monaco the checks use. */
  const fake = () => {
    const markers = new Map<any, Record<string, any[]>>();
    const subs: Record<string, (() => void)[]> = { content: [], model: [] };
    const on = (key: string) => (fn: () => void) => (subs[key].push(fn), { dispose: () => undefined });
    const mk = (text: string, lang: string) => ({
      text,
      getValue: () => text,
      getLanguageId: () => lang,
      getPositionAt: (o: number) => ({ lineNumber: text.slice(0, o).split('\n').length, column: o - text.lastIndexOf('\n', o - 1) }),
    });
    let model = mk('', 'html');
    const monaco = {
      MarkerSeverity: { Error: 8, Warning: 4, Hint: 1 },
      Uri: { parse: (s: string) => s },
      languages: { registerHoverProvider: vi.fn() },
      editor: { setModelMarkers: (m: any, owner: string, list: any[]) => markers.set(m, { ...markers.get(m), [owner]: list }) },
    };
    const ed = { getModel: () => model, onDidChangeModelContent: on('content'), onDidChangeModel: on('model') };
    const show = (text: string, lang = 'html') => {
      model = mk(text, lang);
      subs.model.forEach((fn) => fn());
    };
    return { monaco, ed, show, shown: () => Object.values(markers.get(model) || {}).flat().map((m) => `${m.startLineNumber}: ${m.message}`) };
  };
  const settle = () => new Promise((r) => setTimeout(r, 20));

  test('follow the file on screen; test data is not checked; Off hides them', async () => {
    const { monaco, ed, show, shown } = fake();
    const stub = { runCommand: () => undefined, getModel: () => ({ get: () => undefined }) } as unknown as Editor;
    const checks = attachCompat(stub, monaco, ed, { format: (m) => (m.getLanguageId() === 'html' ? 'html' : null) });
    show('<p>a</p>\n<div style="display:flex">b</div>');
    await settle();
    expect(shown()).toEqual(['2: Fails in Outlook Windows']);
    show('<a style="display:flex">b</a>', 'xml');
    await settle();
    expect(shown()).toEqual([]);
    expect(checks.issues()).toEqual([]);
    show('<div style="display:flex">b</div>');
    await settle();
    expect(shown()).toHaveLength(1);
    setCompatSettings({ level: 'off' });
    await settle();
    expect(shown()).toEqual([]);
    checks.dispose();
    setCompatSettings({ level: 'all' });
    // Studio: links and images on their line, too.
    const withLinks = attachCompat(stub, monaco, ed, { format: () => 'html', links: true });
    show('<p>a</p>\n<a href="http://a.com">b</a>\n<!-- mah-ignore-next-line alt-missing -->\n<img src="a.png">');
    await settle();
    expect(shown()).toEqual(['2: http:// link: browsers warn, spam filters score it down']);
    withLinks.dispose();
    expect(shown()).toEqual([]);
    // Hovers for .mah, HTML and stylesheets.
    expect(monaco.languages.registerHoverProvider.mock.calls.map((c: any[]) => c[0])).toEqual(['mah', 'html', 'css', 'scss']);
  });
});

describe('compat diagnostics', () => {
  const src = '<style>.a { gap: 8px; border-radius: 4px }</style><btn border-radius="4px">Go</btn><box font-family="Mulish, Arial">Hi</box>';

  test('severity by verdict; layout attributes one step quieter; web fonts on hover only', () => {
    const issues = diagnose(src, { webFonts: ['Mulish'], mah: true });
    const sev = (slug: string, onAttr = false) => issues.find((i) => i.feature.slug === slug && !!i.hit.onAttr === onAttr)?.severity;
    expect(sev('css-gap')).toBe('error');
    expect(sev('css-border-radius')).toBe('warning');
    expect(sev('css-border-radius', true)).toBe('hint');
    expect(sev('css-at-font-face', true)).toBe('hint');
    // The line says only where it fails; the rest is in the hover.
    expect(issues.find((i) => i.feature.slug === 'css-gap')!.message).toBe('Fails in Outlook Windows, Yahoo');
    expect(issues.find((i) => i.feature.slug === 'css-border-radius' && !i.hit.onAttr)!.message).toBe('Fails in Outlook Windows');
  });

  test('levels and the "breaks in" filter', () => {
    const issues = diagnose(src, { mah: true });
    expect(visibleIssues(issues, 'off')).toEqual([]);
    expect(visibleIssues(issues, 'errors').every((i) => i.severity === 'error')).toBe(true);
    expect(countIssues(visibleIssues(issues, 'all'))).toMatchObject({ errors: 1, warnings: 1, hints: 0 });
    // Only Apple Mail: nothing breaks.
    expect(visibleIssues(diagnose(src, { families: ['apple-mail'], mah: true }), 'all')).toEqual([]);
    // Only Outlook: gap and border-radius both fail in classic Outlook.
    const outlook = groupIssues(visibleIssues(diagnose(src, { families: ['outlook'], mah: true }), 'all'));
    expect(outlook.map((g) => g.feature.slug).sort()).toEqual(['css-border-radius', 'css-gap']);
  });

  test('hover: verdict, one line per outcome with the catch, what to use, the page link', () => {
    const [main, instead, open] = hoverMarkdown({ slug: 'css-gap', start: 0, end: 3, evidence: 'gap' })!;
    expect(main).toMatch(/<strong>Avoid<\/strong>/);
    expect(main).toMatch(/<td>Outlook Windows, Yahoo<\/td>/);
    // Partly: the note text, without its "Partial." lead-in or a #1 reference.
    expect(main).toMatch(/Gmail, Outlook iOS, Android, Outlook\.com <span style="color:#[0-9a-f]+;">· Supports column-gap for flexbox\.<\/span>/);
    expect(main).not.toMatch(/#1|Partial\./);
    expect(instead).toMatch(/Instead.*Nested tables/);
    expect(open).toMatch(/^\[Open in Compatibility\]\(command:mahmail\.compatGuide\?/);
    expect([main, instead, open].join('')).not.toMatch(/caniemail/i);
    // Safe: one line.
    const safe = hoverMarkdown({ slug: 'css-unit-px', start: 0, end: 3, evidence: 'px' })!;
    expect(safe).toHaveLength(1);
    expect(safe[0]).toMatch(/Works in all your inboxes/);
  });

  test('settings: at least one client stays on, persisted', () => {
    setCompatSettings({ families: ['outlook'] });
    toggleCompatFamily('outlook');
    expect(compatSettings().families).toEqual(['outlook']);
    toggleCompatFamily('gmail');
    expect(compatSettings().families).toEqual(['outlook', 'gmail']);
    expect(JSON.parse(localStorage.getItem('mahmail-compat-settings')!).families).toEqual(['outlook', 'gmail']);
  });
});

describe('compat in the editor', () => {
  let editor: Editor;
  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));
  const open = (src: string) => loadMahSource(editor, { path: 'emails/T.mah', src, files: {} });
  afterEach(async () => {
    closeCompatGuide();
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  test('export checks list features that fail in many inboxes', async () => {
    open('<body>\n  <p style="gap: 8px">Hi</p>\n</body>\n');
    const check = (await exportChecks(editor)).find((c) => /inboxes/.test(c.text));
    expect(check).toMatchObject({ level: 'warn', text: '1 feature that fails in many inboxes' });
    expect(check!.action!.label).toBe('Details');
    setCompatSettings({ level: 'off' });
    expect((await exportChecks(editor)).find((c) => /inboxes/.test(c.text))).toBeUndefined();
  });

  test('the guide opens on a feature and lists this email', async () => {
    open('<body>\n  <p style="gap: 8px">Hi</p>\n</body>\n');
    editor.runCommand(cmdCompatGuide, { slug: 'css-gap' });
    await new Promise((resolve) => setTimeout(resolve));
    const guide = document.querySelector('[data-page="compat"]')!;
    expect(guide).toBeTruthy();
    expect(guide.querySelector('[role="option"][aria-selected="true"]')!.getAttribute('data-slug')).toBe('css-gap');
    expect(guide.querySelector('[data-detail]')!.textContent).toMatch(/In this email \(1\)/);
    expect(guide.querySelector('[role="radiogroup"], [role="group"][aria-label="Show"]')!.textContent).toMatch(/This email \(1\)/);
    expect(guide.getAttribute('aria-label')).toBe('Compatibility');
    expect(guide.querySelector('header h1')!.textContent).toBe('Compatibility');
  });
});
