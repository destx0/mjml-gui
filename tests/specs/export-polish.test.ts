import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjmlToHtml } from '../../src/commands';
import { assetForCid, cidMode, cidsFor, setCidMode, toCidImages } from '../../src/exportImages';
import {
  applyInstanceOverrides,
  expandComponents,
  parseBrandColors,
  parseComponentFile,
  parsePresetMeta,
  presetsFile,
  resolveAssets,
  setLibraryActions,
  setLibraryContext,
} from '../../src/library/context';
import { createBinding } from '../../src/inspector/binding';
import { colorField } from '../../src/inspector/fields';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('export polish (M7)', () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await tick();
    setCidMode('clean');
    editor.destroy();
  });

  describe('cid modes', () => {
    const html = '<img src="assets/logo.png"><img src="assets/img/logo.jpg"><div style="background:url(assets/Banner.png)"></div><img src="assets/logo.png">';

    test('clean: the file name, unique per email', () => {
      const out = toCidImages(html, 'clean');
      expect(out.html).toBe('<img src="cid:logo"><img src="cid:logo-2"><div style="background:url(cid:Banner)"></div><img src="cid:logo">');
      expect(out.cids).toEqual({ 'assets/logo.png': 'logo', 'assets/img/logo.jpg': 'logo-2', 'assets/Banner.png': 'Banner' });
    });

    test('clean is the default; rfc: an address; keep: no cid at all', () => {
      expect(cidMode()).toBe('clean');
      expect(toCidImages(html).html).toContain('src="cid:logo-2"');
      expect(toCidImages(html, 'rfc').html).toContain('src="cid:img=2Flogo.jpg@mahmail"');
      const kept = toCidImages(html, 'keep');
      expect(kept.html).toBe(html);
      expect(kept.images).toEqual([]);
      setCidMode('clean');
      expect(cidMode()).toBe('clean');
      expect(cidsFor(['assets/a b.png'])).toEqual({ 'assets/a b.png': 'a-b' });
    });

    test('a cid finds its project image again (imports, the canvas)', () => {
      const files = new Set(['assets/logo.png', 'assets/img/a.png', 'assets/Banner.jpg']);
      const has = (p: string) => files.has(p);
      expect(assetForCid('cid:logo', has)).toBe('assets/logo.png');
      expect(assetForCid('cid:Banner', has)).toBe('assets/Banner.jpg');
      expect(assetForCid('cid:img=2Fa.png@mahmail', has)).toBe('assets/img/a.png');
      expect(assetForCid('cid:logo.png', has)).toBe('assets/logo.png');
      expect(assetForCid('cid:nope', has)).toBeUndefined();

      setLibraryContext({ assetUrl: (p) => (files.has(p) ? `blob:${p}` : undefined) }, editor);
      const out = resolveAssets('<img src="cid:logo"><td background="cid:Banner"><img src="cid:x" width="120" height="80">', editor);
      expect(out).toMatch(/^<img src="blob:assets\/logo.png"><td background="blob:assets\/Banner.jpg"><img src="data:image\/svg\+xml;charset=utf-8,[^"]+" width="120" height="80">$/);
      // The canvas placeholder names the reference and its size.
      const svg = decodeURIComponent(/src="data:image\/svg\+xml;charset=utf-8,([^"]+)"/.exec(out)![1]);
      expect(svg).toContain("width='120' height='80'");
      expect(svg).toContain('cid:x');
      expect(svg).toContain('120×80');
    });
  });

  test('preheader: hidden in Outlook too, padded; Apple keeps the layout', async () => {
    editor.setComponents('<mjml><mj-head><mj-preview>Read me</mj-preview></mj-head><mj-body><mj-section><mj-column><mj-text>Hi</mj-text></mj-column></mj-section></mj-body></mjml>');
    const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as { html: string };
    expect(html).toMatch(/<div style="display:none;[^"]*mso-hide:all;">Read me (&nbsp;&zwnj;){100}<\/div>/);
    expect(html).toContain('<meta name="x-apple-disable-message-reformatting">');
  });

  describe('brand colors', () => {
    test('live in presets.mjml next to the preset meta', () => {
      const file = presetsFile('<mj-class name="a" color="red" />', { a: { kind: 'text' } }, ['#295a76', '#295A76', 'nope;', '#e66e00']);
      expect(parseBrandColors(file)).toEqual(['#295a76', '#e66e00']);
      expect(parsePresetMeta(file)).toEqual({ a: { kind: 'text' } });
      expect(parseBrandColors(presetsFile(''))).toEqual([]);
    });

    test('a color field offers them; + adds the current color', async () => {
      const saved: string[][] = [];
      setLibraryContext({ brandColors: ['#295a76'] }, editor);
      setLibraryActions(
        {
          savePreset: async () => {},
          deletePreset: async () => {},
          globalPresets: async () => [],
          usePreset: async () => {},
          saveBrandColors: async (colors) => {
            saved.push(colors);
            setLibraryContext({ brandColors: colors }, editor);
          },
        },
        editor,
      );
      editor.setComponents('<mjml><mj-body><mj-section background-color="#ff0000"><mj-column></mj-column></mj-section></mj-body></mjml>');
      const section = editor.getWrapper()!.findType('mj-section')[0] as Component;
      const field = colorField(createBinding(editor, section), { attr: 'background-color' });
      document.body.appendChild(field.el);
      (field.el.querySelector('.mjf-brand') as HTMLButtonElement).click();
      const pop = document.querySelector('.mjf-brand-pop') as HTMLElement;
      expect(pop.querySelectorAll('.mjf-brand-chip')).toHaveLength(1);
      (pop.querySelector('.mjf-brand-add') as HTMLButtonElement).click();
      await tick();
      expect(saved[0]).toEqual(['#295a76', '#ff0000']);
      (document.querySelector('.mjf-brand-chip') as HTMLButtonElement).click();
      expect(section.getAttributes()['background-color']).toBe('#295a76');
      expect(document.querySelector('.mjf-brand-pop')).toBeNull();
      field.el.remove();
    });
  });

  describe('linked component instances', () => {
    const footer = '<mj-section padding="40px 0" css-class="foot"><mj-column><mj-text>Footer</mj-text></mj-column></mj-section><mj-raw><!-- x --></mj-raw><mj-section><mj-column><mj-text>2</mj-text></mj-column></mj-section>';

    test('an instance overrides its component’s top-level elements', () => {
      const out = applyInstanceOverrides(footer, { padding: '0', 'css-class': 'mine', width: '1280px', 'background-color': '#000' });
      expect(out).toContain('<mj-section padding="0" css-class="foot mine" max-width="1280px" background-color="#000">');
      expect(out).toContain('<mj-raw><!-- x --></mj-raw><mj-section padding="0" css-class="mine" max-width="1280px" background-color="#000">');
      expect(applyInstanceOverrides(footer, {})).toBe(footer);
      const components = { Footer: parseComponentFile('Footer', `<mjml><mj-body>${footer}</mj-body></mjml>`) };
      expect(expandComponents('<mj-component ref="Footer" padding="8px" />', components)).toContain('<mj-section padding="8px" css-class="foot">');
    });

    test('compiles with the overrides; the canvas renders it at the email’s width', async () => {
      setLibraryContext({ components: { Footer: parseComponentFile('Footer', `<mjml><mj-body>${footer}</mj-body></mjml>`) } }, editor);
      editor.setComponents('<mjml><mj-body width="808px"><mj-component ref="Footer" background-color="#20384c" /></mj-body></mjml>');
      const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml)) as { html: string; errors: any[] };
      expect(errors || []).toEqual([]);
      expect(html).toContain('background:#20384c;background-color:#20384c;margin:0px auto;max-width:808px;');
      const instance = editor.getWrapper()!.findType('mj-component')[0] as Component;
      // No canvas in jsdom: a stand-in view of the instance.
      const view = Object.assign(Object.create((editor.Components.getType('mj-component') as any).view.prototype), { model: instance, level: 'section' });
      expect(view.getMjmlTemplate().start).toMatch(/^<mjml><mj-body[^>]*width="808px"/);
      expect(view.getInnerMjmlTemplate().start).toBe('<mj-component ref="Footer" background-color="#20384c">');
      expect(instance.get('stylable')).toEqual(['width', 'background-color', 'padding']);
    });
  });
});
