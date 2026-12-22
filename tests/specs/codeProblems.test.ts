/**
 * Code view problems: .mah names its layers after the tag, Compatibility
 * reads .mah as the compiler does, ignore comments silence rules, and the
 * default .mah files open without a problem.
 */
import grapesjs, { Editor } from 'grapesjs';
import { readdirSync, readFileSync } from 'fs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import data from '../../src/compat/caniemail-data.json';
import { analyzeSource } from '../../src/compat/analyze';
import { setCompatData } from '../../src/compat/data';
import { diagnose } from '../../src/compat/diagnose';
import { ignoreNextLineComment, ignoreRules, ruleOfMarker } from '../../src/codeEditor/ignore';
import { mapErrors } from '../../src/codeEditor/diagnostics';
import { openProblemsList, closeProblemsList } from '../../src/codeEditor/problemsList';
import type { Problem } from '../../src/codeEditor/errorLens';
import { compileMah, registerSass } from '../../src/mah';
import { closeMah, compileOpenMah, loadMahSource, mahErrors } from '../../src/mah/editor';
import { MAH_DEMO_FILES } from '../../src/mah/editor/demoFiles';
import { starterEmail, STARTER_BASIC } from '../../src/mah/editor/starter';

registerSass(sass);
beforeAll(() => setCompatData(data as any));

const ROOT = 'examples/nest-retirement';
const files: Record<string, string> = {};
['emails', 'components', 'styles'].forEach((dir) =>
  readdirSync(`${ROOT}/${dir}`).forEach((f) => {
    files[`${dir}/${f}`] = readFileSync(`${ROOT}/${dir}/${f}`, 'utf8');
  }),
);

describe('Compatibility on .mah', () => {
  test('layout tags, <body> settings and local stylesheets are what the compiler rewrites: not reported', () => {
    const src = '<head><link rel="stylesheet" href="../styles/a.scss"></head>\n<body width="600" stack-at="480px">\n<section align="center"><row gap="8px"><col width="50%"><p>Hi</p></col></row></section>\n<header>x</header>\n</body>';
    expect(diagnose(src, { mah: true }).filter((i) => i.severity !== 'hint').map((i) => i.feature.slug)).toEqual([]);
    // The same as plain HTML is what the inbox would get.
    expect(analyzeSource(src).map((h) => h.slug)).toEqual(expect.arrayContaining(['html-link', 'html-body', 'html-semantics']));
  });

  test('what reaches the inbox is still checked: remote stylesheets, CSS, HTML elements, radius on a button', () => {
    const src = '<head><link rel="stylesheet" href="https://fonts.example.com/x.css"></head>\n<body><section style="display:flex"><mark>x</mark><btn border-radius="8px" href="#top">Go</btn></section></body>';
    const hits = analyzeSource(src, { mah: true });
    expect(hits.map((h) => h.slug)).toEqual(expect.arrayContaining(['html-link', 'css-display-flex', 'css-border-radius', 'html-anchor-links']));
    // <mark> stays a semantic element in the output; <section> doesn't.
    expect(hits.filter((h) => h.slug === 'html-semantics').map((h) => h.evidence)).toEqual(['<mark>']);
  });

  test.each([...Object.entries(MAH_DEMO_FILES), ['emails/Welcome.mah', starterEmail('Welcome')]].filter(([p]) => p.endsWith('.mah')))(
    'default %s: no Compatibility problems',
    (_path, src) => {
      expect(diagnose(src, { mah: true }).filter((i) => i.severity !== 'hint').map((i) => `${i.feature.slug}: ${i.hit.evidence}`)).toEqual([]);
    },
  );

  test.each([...Object.entries(MAH_DEMO_FILES), ['styles/basic.scss', STARTER_BASIC]].filter(([p]) => p.endsWith('.scss')))(
    'default %s: no Compatibility problems',
    (_path, src) => {
      expect(diagnose(src, { stylesheet: true }).filter((i) => i.severity !== 'hint').map((i) => `${i.feature.slug}: ${i.hit.evidence}`)).toEqual([]);
    },
  );
});

describe('default .mah files compile without warnings', () => {
  const all = { ...MAH_DEMO_FILES, 'emails/Welcome.mah': starterEmail('Welcome'), 'styles/basic.scss': STARTER_BASIC };
  const host = { readFile: (p: string) => (all as Record<string, string>)[p] };
  test.each(Object.keys(all).filter((p) => p.endsWith('.mah')))('%s', (path) => {
    expect(compileMah(path, host).diagnostics.map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  });

  test('<content> in an email (not a component) still warns', () => {
    const res = compileMah('emails/A.mah', { readFile: () => '<body><content /></body>' });
    expect(res.diagnostics.map((d) => d.code)).toContain('mah/content-outside-component');
  });
});

describe('ignore comments', () => {
  const compat = (rule: string) => ({ rule, group: 'compat' as const });
  test('next line, rule lists, groups and whole-file rules', () => {
    const src = [
      '<!-- mah-ignore css/unknownProperties -->', // 1
      '<!-- mah-ignore-next-line html-semantics css-gap -->', // 2
      '<section>', // 3
      '<!-- mah-ignore-next-line -->', // 4
      '<p>', // 5
      '<!--mah-ignore-next-line mah-->', // 6
      '<x-y>', // 7
    ].join('\n');
    const ignored = ignoreRules(src);
    expect(ignored(3, compat('html-semantics'))).toBe(true);
    expect(ignored(3, compat('css-gap'))).toBe(true);
    expect(ignored(3, compat('html-lists'))).toBe(false);
    expect(ignored(4, compat('html-semantics'))).toBe(false);
    expect(ignored(5, compat('anything'))).toBe(true);
    expect(ignored(7, { rule: 'mah/unknown-tag', group: 'mah' })).toBe(true);
    expect(ignored(7, compat('html-semantics'))).toBe(false);
    expect(ignored(99, { rule: 'css/unknownProperties', group: 'css' })).toBe(true);
    expect(ignored(99, { rule: 'css/emptyRules', group: 'css' })).toBe(false);
    expect(ignoreRules('<!-- mah-ignored -->\n<p>')(2, compat('x'))).toBe(false);
    expect(ignoreNextLineComment('html-semantics', '  ')).toBe('  <!-- mah-ignore-next-line html-semantics -->\n');
  });

  test('rule ids from markers', () => {
    expect(ruleOfMarker({ owner: 'email-compat', code: { value: 'html-semantics' } })).toEqual(compat('html-semantics'));
    expect(ruleOfMarker({ owner: 'mah-css', code: 'unknownProperties' })).toEqual({ rule: 'css/unknownProperties', group: 'css' });
    expect(ruleOfMarker({ owner: 'mah', code: 'mah/unknown-tag' })).toEqual({ rule: 'mah/unknown-tag', group: 'mah' });
    expect(ruleOfMarker({ owner: 'mah' })).toEqual({ rule: 'mah', group: 'mah' });
  });

  test('.mah checks keep their rule id and checker name', () => {
    const errs = mahErrors([{ level: 'warning', code: 'mah/unknown-tag', message: '<x-y> is not an email tag', line: 2 }] as any);
    const [d] = mapErrors('<body>\n<x-y></x-y>\n</body>', errs);
    expect(d).toMatchObject({ code: 'mah/unknown-tag', source: '.mah', severity: 'warning' });
  });
});

describe('problem list', () => {
  const problems: Problem[] = [
    { severity: 'error', message: 'Broken', source: '.mah', line: 2, column: 1, endLine: 2, endColumn: 4 },
    { severity: 'warning', message: 'Fails in Outlook', source: 'Compatibility', rule: 'html-semantics', line: 5, column: 3, endLine: 5, endColumn: 9 },
  ];
  afterEach(() => closeProblemsList());

  test('lists every problem; click and arrows step through them; Ignore adds the comment', () => {
    const anchor = document.body.appendChild(document.createElement('button'));
    const revealed: number[] = [];
    const ignored: string[] = [];
    openProblemsList(anchor, { problems: () => problems, reveal: (p) => revealed.push(p.line), ignore: (p, scope) => ignored.push(`${scope}:${p.rule}`) });
    const rows = Array.from(document.querySelectorAll('.mjml-probs-row')) as HTMLElement[];
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('BrokenLine 2 · .mah'),
      expect.stringContaining('Fails in OutlookLine 5 · Compatibility · html-semantics'),
    ]);
    expect(document.querySelector('.mjml-probs-count')!.textContent).toBe('1 error · 1 warning');
    // Only ignorable problems offer Ignore.
    expect(rows[0].querySelector('.mjml-probs-ign')).toBeNull();
    rows[1].click();
    (document.querySelector('.mjml-probs-list') as HTMLElement).focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    (document.querySelector('.mjml-probs-step--up') as HTMLElement).click();
    expect(revealed).toEqual([5, 2, 5]);
    (rows[1].querySelectorAll('.mjml-probs-ign')[1] as HTMLElement).click();
    expect(ignored).toEqual(['file:html-semantics']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.mjml-probs')).toBeNull();
  });
});

describe('.mah layer names', () => {
  let editor: Editor;
  beforeAll(async () => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    await new Promise((r) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', r);
    });
  });
  afterAll(() => editor.destroy());

  test('every element is named after its tag', () => {
    loadMahSource(editor, { path: 'emails/Retirement.mah', src: files['emails/Retirement.mah'], files });
    const names = new Set<string>();
    const walk = (c: any) => {
      if (c.get('mahTag') && !c.get('mahFrozen')) names.add(c.getName());
      c.components().forEach(walk);
    };
    walk(editor.getWrapper());
    expect(Array.from(names)).toEqual(
      expect.arrayContaining(['mah-row', 'mah-col', 'mah-btn', 'mah-img', 'mah-h2', 'mah-p', 'mah-li', 'IconStat', 'FeatureCard']),
    );
    // Components keep their proper name; every other element is mah-<tag>.
    expect(Array.from(names).filter((n) => !n.startsWith('mah-')).sort()).toEqual([
      'BulletList',
      'Callout',
      'CardList',
      'ContentSection',
      'DetailsSection',
      'FeatureCard',
      'Footer',
      'HelpBox',
      'Hero',
      'IconCard',
      'IconStat',
      'LegendItem',
      'LogoHeader',
      'Notes',
      'PieChart',
    ]);
    expect(editor.getWrapper()!.getName()).toBe('mah-body');
    // Sections and boxes now live in the components: the footer has both.
    loadMahSource(editor, { path: 'components/Footer.mah', src: files['components/Footer.mah'], files });
    const inFooter = new Set<string>();
    const walkFooter = (c: any) => {
      if (c.get('mahTag') && !c.get('mahFrozen')) inFooter.add(c.getName());
      c.components().forEach(walkFooter);
    };
    walkFooter(editor.getWrapper());
    expect(Array.from(inFooter)).toEqual(expect.arrayContaining(['mah-section', 'mah-box']));
    // A component file opens without warnings about its own <content>.
    loadMahSource(editor, { path: 'components/FeatureCard.mah', src: files['components/FeatureCard.mah'], files });
    expect(compileOpenMah(editor).warnings).toEqual([]);
    closeMah(editor);
    expect(editor.getWrapper()!.getName()).not.toBe('mah-body');
  });
});
