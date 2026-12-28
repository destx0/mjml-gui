/**
 * Phase 1: images are clean `cid:` references in sources and exports; the
 * canvas alone draws placeholders for references with no project file.
 */
import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import data from '../../src/compat/caniemail-data.json';
import { setCompatData } from '../../src/compat/data';
import { analyzeSource } from '../../src/compat/analyze';
import { exportChecks, exportHtml, imageChecks } from '../../src/commands/exportMenu';
import { cmdGetSource } from '../../src/commands';
import { cidMode, cidRefs, resolveCidRefs } from '../../src/exportImages';
import { isSvgSource } from '../../src/inspector/imageSource';
import { displayAssetUrl, resolveAssets, setLibraryContext } from '../../src/library/context';
import { loadMahSource } from '../../src/mah/editor';
import { MAH_DEMO_FILES } from '../../src/mah/editor/demoFiles';
import { cidName, cidPlaceholder, cidsShown } from '../../src/placeholder';
import { displayImageUrl } from '../../src/templating/templateImages';

const SVG_URI = /data:image\/svg\+xml/i;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

beforeAll(() => setCompatData(data as any));

describe('cid images', () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(async () => {
    await tick();
    editor.destroy();
  });

  const open = (body: string) =>
    loadMahSource(editor, { path: 'emails/T.mah', src: `<body width="600">\n${body}\n</body>\n`, files: {} });

  test('the demo project names its images by Content-ID, with no SVG data', () => {
    const all = Object.entries(MAH_DEMO_FILES)
      .filter(([p]) => p.endsWith('.mah'))
      .map(([, text]) => text)
      .join('\n');
    expect(all).not.toMatch(SVG_URI);
    expect(cidRefs(all).length).toBeGreaterThan(0);
    (all.match(/<img\b[^>]*\ssrc="[^"]*"/g) || []).forEach((tag) => expect(tag).toMatch(/\ssrc="(cid:[\w-]+|\$[^"]+|\{\{\s*\w+\s*(\|\s*cid:[\w-]+\s*)?\}\})"/));
  });

  test('exports keep cid: links: no SVG, no Gmail failures', async () => {
    open('  <img src="cid:logo" width="120" alt="Logo">\n  <img src="cid:Banner" width="560" alt="">');
    expect(cidMode()).toBe('clean');
    const src = editor.runCommand(cmdGetSource) as string;
    expect(src).not.toMatch(SVG_URI);
    expect(src).toContain('src="cid:logo"');
    const html = await exportHtml(editor);
    expect(html).not.toMatch(SVG_URI);
    expect(html).toContain('src="cid:logo"');
    expect(html).toContain('src="cid:Banner"');
    // No SVG image features in the compiled email.
    expect(analyzeSource(html).filter((h) => /svg/.test(h.slug))).toEqual([]);
  });

  test('a stand-in reads as the reference it stands in for', () => {
    for (const ref of ['cid:logo', 'cid:my (big) logo@x']) {
      expect(cidsShown(`<img src="${cidPlaceholder(ref, 60, 60)}" width="60">`)).toBe(`<img src="${ref}" width="60">`);
    }
    expect(cidsShown('data:image/svg+xml,x')).toBe('data:image/svg+xml,x');
  });

  test('placeholders and thumbnails', () => {
    expect(cidName('cid:logo')).toBe('logo');
    expect(cidName('assets/logo.png')).toBe('');
    const uri = cidPlaceholder('cid:pieChart', 104, 104, 'blob');
    expect(uri).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(uri).not.toMatch(/['()"]/);
    // Same name, same color.
    expect(cidPlaceholder('cid:pieChart', 104, 104, 'blob')).toBe(uri);
    // A blob with the name and the size; a long name is cut to stay inside.
    const svg = decodeURIComponent(uri);
    expect(svg).not.toContain('<rect');
    expect(svg).toContain('cid:pieChart');
    expect(svg).toContain('104×104');
    expect(decodeURIComponent(cidPlaceholder('cid:appointment-calendar-icon', 48, 48, 'blob'))).toMatch(/>appo[^<]*…</);
    // Without a project: still a placeholder (no network request for cid:).
    expect(resolveAssets('<img src="cid:a" width="40">')).toMatch(/<img src="data:image\/svg\+xml[^"]+" width="40">/);
    expect(resolveAssets('<td style="background:url(cid:hero)">')).toMatch(/url\(data:image\/svg\+xml[^)]+\)/);
    // Thumbnails: the project file when it exists.
    setLibraryContext({ assetUrl: (p) => (p === 'assets/logo.jpg' ? 'blob:logo' : undefined) }, editor);
    expect(displayAssetUrl('cid:logo', editor)).toBe('blob:logo');
    expect(displayImageUrl('cid:nope', editor)).toMatch(SVG_URI);
    expect(displayImageUrl('https://x.com/a.png', editor)).toBe('https://x.com/a.png');
  });

  test('SVG sources are flagged', () => {
    expect(isSvgSource('assets/icon.svg')).toBe(true);
    expect(isSvgSource('data:image/svg+xml,%3Csvg')).toBe(true);
    expect(isSvgSource('cid:icon')).toBe(false);
  });

  test('export checks: SVG images and cid: references with no file', async () => {
    const files = new Set(['assets/logo.png']);
    setLibraryContext({ assetUrl: (p) => (files.has(p) ? `blob:${p}` : undefined) }, editor);
    const html = '<img src="cid:logo"><img src="cid:Banner"><img src="data:image/svg+xml,%3Csvg"><img src="https://x.com/a.svg">';
    expect(resolveCidRefs(html, editor)).toEqual({ found: [{ cid: 'logo', path: 'assets/logo.png' }], missing: ['Banner'] });
    const checks = imageChecks(editor, html);
    expect(checks.find((c) => /SVG/.test(c.text))?.text).toBe('2 SVG images');
    const missing = checks.find((c) => /no file/.test(c.text))!;
    expect(missing.level).toBe('warn');
    expect(missing.detail).toContain('cid:Banner');
    expect(missing.detail).not.toContain('cid:logo');

    // Through the export dialog's checks, with the component to show.
    open('  <img src="cid:hero" alt="x">');
    const check = (await exportChecks(editor)).find((c) => /no file/.test(c.text))!;
    expect(check.text).toBe('1 cid: image with no file in assets/');
  });
});
