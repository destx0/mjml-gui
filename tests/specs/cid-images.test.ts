/**
 * Phase 1: images are clean `cid:` references in sources and exports; the
 * canvas alone draws placeholders for references with no project file.
 */
import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import data from '../../src/compat/caniemail-data.json';
import { setCompatData } from '../../src/compat/data';
import { analyzeSource } from '../../src/compat/analyze';
import { exportChecks, exportHtml, imageChecks } from '../../src/commands/exportMenu';
import { cmdGetMjml } from '../../src/commands';
import { addCardIcon, PLACEHOLDER_ICON, PLACEHOLDER_IMAGE } from '../../src/components/IconCard';
import { cidMode, cidRefs, resolveCidRefs } from '../../src/exportImages';
import { isSvgSource, normalizeImageSource } from '../../src/inspector/imageSource';
import { displayAssetUrl, parseComponentFile, presetsMeta, presetsToClasses, resolveAssets, setLibraryContext } from '../../src/library/context';
import { cidName, cidPlaceholder } from '../../src/placeholder';
import { displayImageUrl } from '../../src/templating/templateImages';
import { DEMO_EMAIL, DEMO_FOOTER, DEMO_FOOTER_NAME, DEMO_PRESETS } from '../../src/workspace/demoEmail';

const SVG_URI = /data:image\/svg\+xml/i;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

beforeAll(() => setCompatData(data as any));

describe('cid images', () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await tick();
    editor.destroy();
  });

  const useDemoLibrary = (assetUrl?: (path: string) => string | undefined) =>
    setLibraryContext(
      {
        presets: presetsToClasses(DEMO_PRESETS),
        presetMeta: presetsMeta(DEMO_PRESETS),
        components: { [DEMO_FOOTER_NAME]: parseComponentFile(DEMO_FOOTER_NAME, `<mjml><mj-body>${DEMO_FOOTER}</mj-body></mjml>`) },
        assetUrl,
      },
      editor,
    );

  test('the demo email names its images by Content-ID, with no SVG data', () => {
    [DEMO_EMAIL, DEMO_FOOTER].forEach((src) => expect(src).not.toMatch(SVG_URI));
    const refs = cidRefs(DEMO_EMAIL + DEMO_FOOTER);
    expect(refs).toEqual(expect.arrayContaining(['logo', 'Banner', 'potValue', 'pieChart', 'PensionWiseLogo', 'defacto', 'trustPilot']));
    // Every image source is a cid: reference.
    (`${DEMO_EMAIL}${DEMO_FOOTER}`.match(/\ssrc="[^"]*"/g) || []).forEach((src) => expect(src).toMatch(/^ src="cid:[\w-]+"$/));
  });

  test('blocks and quick inserts drop cid: placeholders', () => {
    expect(PLACEHOLDER_ICON).toBe('cid:icon');
    expect(PLACEHOLDER_IMAGE).toBe('cid:image');
    editor.Blocks.getAll().forEach((block) => {
      const content = block.get('content');
      expect(typeof content === 'string' ? content : JSON.stringify(content || '')).not.toMatch(SVG_URI);
    });
    expect(String(editor.Blocks.get('mj-image')?.get('content'))).toContain('cid:image');
    expect(String(editor.Blocks.get('mj-icon-card')?.get('content'))).toContain('src="cid:icon"');
  });

  test('"Add icon" adds a cid:icon image', () => {
    editor.setComponents('<mjml><mj-body><mj-section><mj-column><mj-icon-card><mj-text>Hi</mj-text></mj-icon-card></mj-column></mj-section></mj-body></mjml>');
    const card = editor.getWrapper()!.findType('mj-icon-card')[0] as Component;
    const icon = addCardIcon(card)!;
    expect(icon.getAttributes().src).toBe('cid:icon');
    expect(editor.runCommand(cmdGetMjml)).toContain('src="cid:icon"');
  });

  test('exports keep cid: links: no SVG, no Gmail failures', async () => {
    useDemoLibrary();
    editor.setComponents(DEMO_EMAIL);
    expect(cidMode()).toBe('clean');
    const mjml = editor.runCommand(cmdGetMjml) as string;
    expect(mjml).not.toMatch(SVG_URI);
    expect(mjml).toContain('src="cid:logo"');
    const html = await exportHtml(editor);
    expect(html).not.toMatch(SVG_URI);
    expect(html).toContain('src="cid:logo"');
    expect(html).toContain('src="cid:Banner"');
    // No SVG image features in the compiled email.
    expect(analyzeSource(html).filter((h) => /svg/.test(h.slug))).toEqual([]);
  });

  test('the canvas shows the project image, or a labelled placeholder until there is one', async () => {
    const files = new Set(['assets/logo.png']);
    useDemoLibrary((p) => (files.has(p) ? `blob:${p}` : undefined));
    editor.setComponents('<mjml><mj-body><mj-section><mj-column><mj-image src="cid:logo" width="120px" height="120px" /><mj-image src="cid:Banner" width="212px" height="200px" /></mj-column></mj-section></mj-body></mjml>');
    const [logo, banner] = editor.getWrapper()!.findType('mj-image') as Component[];
    // The canvas view's compiled HTML (what it draws).
    const View = editor.Components.getType('mj-image')!.view as any;
    const canvasHtml = (model: Component) => {
      const proto = View.prototype;
      const self = { model, getMjmlTemplate: proto.getMjmlTemplate, getInnerMjmlTemplate: proto.getInnerMjmlTemplate, getTemplateFromEl: proto.getTemplateFromEl };
      return proto.getTemplateFromMjml.call(self) as Promise<string>;
    };
    expect(await canvasHtml(logo)).toContain('src="blob:assets/logo.png"');
    const bannerHtml = await canvasHtml(banner);
    expect(bannerHtml).toMatch(/src="data:image\/svg\+xml/);
    const svg = decodeURIComponent(/src="data:image\/svg\+xml;charset=utf-8,([^"]+)"/.exec(bannerHtml)![1]);
    expect(svg).toContain('cid:Banner');
    expect(svg).toContain('212×200');
    // …while the model, Code view and exports keep the reference.
    expect(banner.getAttributes().src).toBe('cid:Banner');
    expect(editor.runCommand(cmdGetMjml)).toContain('src="cid:Banner"');
    expect(await exportHtml(editor)).not.toMatch(SVG_URI);
  });

  test('placeholders and thumbnails', () => {
    expect(cidName('cid:logo')).toBe('logo');
    expect(cidName('assets/logo.png')).toBe('');
    const uri = cidPlaceholder('cid:pieChart', 104, 104);
    expect(uri).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(uri).not.toMatch(/['()"]/);
    // Same name, same color.
    expect(cidPlaceholder('cid:pieChart', 104, 104)).toBe(uri);
    // Without a project: still a placeholder (no network request for cid:).
    expect(resolveAssets('<img src="cid:a" width="40">')).toMatch(/<img src="data:image\/svg\+xml[^"]+" width="40">/);
    expect(resolveAssets('<td style="background:url(cid:hero)">')).toMatch(/url\(data:image\/svg\+xml[^)]+\)/);
    // Thumbnails: the project file when it exists.
    setLibraryContext({ assetUrl: (p) => (p === 'assets/logo.jpg' ? 'blob:logo' : undefined) }, editor);
    expect(displayAssetUrl('cid:logo', editor)).toBe('blob:logo');
    expect(displayImageUrl('cid:nope', editor)).toMatch(SVG_URI);
    expect(displayImageUrl('https://x.com/a.png', editor)).toBe('https://x.com/a.png');
  });

  test('source field: bare names become cid:, SVG is flagged', () => {
    expect(normalizeImageSource('logo')).toBe('cid:logo');
    expect(normalizeImageSource(' cid:logo ')).toBe('cid:logo');
    expect(normalizeImageSource('assets/logo.png')).toBe('assets/logo.png');
    expect(normalizeImageSource('https://x.com/a.png')).toBe('https://x.com/a.png');
    expect(isSvgSource('assets/icon.svg')).toBe(true);
    expect(isSvgSource('data:image/svg+xml,%3Csvg')).toBe(true);
    expect(isSvgSource('cid:icon')).toBe(false);
  });

  test('the inspector edits the source as text', async () => {
    editor.setComponents('<mjml><mj-body><mj-section><mj-column><mj-image src="cid:old" /></mj-column></mj-section></mj-body></mjml>');
    const img = editor.getWrapper()!.findType('mj-image')[0] as Component;
    const { imageSourceField } = await import('../../src/inspector/imageSource');
    const field = imageSourceField(editor, img);
    const input = field.el.querySelector('input')!;
    expect(input.value).toBe('cid:old');
    input.value = 'logo';
    input.dispatchEvent(new Event('change'));
    expect(img.getAttributes().src).toBe('cid:logo');
    input.value = 'assets/x.svg';
    input.dispatchEvent(new Event('change'));
    expect(field.el.querySelector('[data-level="warn"]')).toBeTruthy();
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
    editor.setComponents('<mjml><mj-body><mj-section><mj-column><mj-image src="cid:hero" alt="x" /></mj-column></mj-section></mj-body></mjml>');
    const check = (await exportChecks(editor)).find((c) => /no file/.test(c.text))!;
    expect(check.text).toBe('1 cid: image with no file in assets/');
    expect(check.target?.getAttributes().src).toBe('cid:hero');
  });
});
