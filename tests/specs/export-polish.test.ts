import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetHtml } from '../../src/commands';
import { assetForCid, cidMode, cidsFor, setCidMode, toCidImages } from '../../src/exportImages';
import { resolveAssets, setLibraryContext } from '../../src/library/context';
import { loadMahSource } from '../../src/mah/editor';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('export polish (M7)', () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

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
    loadMahSource(editor, {
      path: 'emails/T.mah',
      src: '<head>\n  <meta name="preheader" content="Read me">\n</head>\n<body width="600">\n  <p>Hi</p>\n</body>\n',
      files: {},
    });
    const { html } = (await editor.runCommand(cmdGetHtml)) as { html: string };
    expect(html).toMatch(/<div\s+aria-hidden="true"\s+style="display:none;[^"]*mso-hide:all">Read me (&#847;&zwnj;&nbsp;){30}<\/div>/);
    expect(html).toContain('<meta name="x-apple-disable-message-reformatting">');
  });
});
