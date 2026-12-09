import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import {
  componentFile,
  expandComponents,
  getDocumentAttributes,
  getLibraryContext,
  injectPresets,
  listPresets,
  parseComponentFile,
  parsePresetsFile,
  presetsFile,
  presetsToClasses,
  resolveAssets,
  setDocumentAttributes,
  setLibraryContext,
} from '../../src/library/context';
import { getExportName, setExportName } from '../../src/exportFiles';
import { getTemplateDataStore, getTemplateLanguage, setTemplateDataStore } from '../../src/templating';
import { cmdDetach } from '../../src/components/LinkedComponent';
import { expandSelfClosing } from '../../src/mjmlScan';

const CARD = componentFile('Promo', 'content', '<mj-text css-class="promo">Big promo</mj-text><mj-button href="#">Shop</mj-button>');
const HEADER = componentFile('Header', 'section', '<mj-section><mj-column><mj-text>Acme header</mj-text></mj-column></mj-section>');
const PRESETS = presetsFile('<mj-class name="muted" color="#888888" font-size="12px" />');

const useLibrary = () =>
  setLibraryContext({
    presets: parsePresetsFile(PRESETS),
    components: { Promo: parseComponentFile('Promo', CARD), Header: parseComponentFile('Header', HEADER) },
  });

describe('library files', () => {
  afterEach(() => setLibraryContext({}));

  test('component files round-trip with their level', () => {
    expect(parseComponentFile('Promo', CARD)).toMatchObject({ level: 'content', body: expect.stringContaining('Big promo') });
    const header = parseComponentFile('Header', HEADER);
    expect(header.level).toBe('section');
    expect(header.body).toMatch(/^<mj-section>[\s\S]*Acme header/);
  });

  test('presets: parse, list, write back', () => {
    const classes = parsePresetsFile(PRESETS);
    expect(listPresets(classes)).toEqual([{ name: 'muted', attrs: { color: '#888888', 'font-size': '12px' } }]);
    expect(presetsToClasses(listPresets(classes))).toBe('<mj-class name="muted" color="#888888" font-size="12px" />');
  });

  test('presets: quoted values survive repeated saves', () => {
    const once = presetsToClasses([{ name: 'brand', attrs: { 'font-family': '"Helvetica Neue", Arial', title: 'A & B' } }]);
    const twice = presetsToClasses(listPresets(once));
    expect(twice).toBe(once);
    expect(listPresets(twice)[0].attrs['font-family']).toBe('"Helvetica Neue", Arial');
  });

  test('component refs only match own keys', () => {
    expect(expandComponents('<mj-component ref="toString" />', {})).toContain('missing component');
  });

  test('references expand (nested, missing ones become a comment)', () => {
    useLibrary();
    const out = expandComponents('<mj-column><mj-component ref="Promo"/><mj-component ref="Nope"></mj-component></mj-column>');
    expect(out).toContain('Big promo');
    expect(out).toContain('missing component: Nope');
  });

  test('presets go first in the head (created when missing)', () => {
    expect(injectPresets('<mjml><mj-body/></mjml>', '<mj-class name="a"/>')).toBe(
      '<mjml><mj-head><mj-attributes><mj-class name="a"/></mj-attributes></mj-head><mj-body/></mjml>',
    );
    expect(injectPresets('<mjml><mj-head><mj-title>x</mj-title></mj-head></mjml>', '<mj-class name="a"/>')).toContain(
      '<mj-head><mj-attributes><mj-class name="a"/></mj-attributes><mj-title>',
    );
  });

  test('asset paths resolve for the canvas only when a resolver is set', () => {
    expect(resolveAssets('<img src="assets/a.png">')).toBe('<img src="assets/a.png">');
    setLibraryContext({ assetUrl: (p) => `blob:${p}` });
    expect(resolveAssets('<img src="assets/a.png"><td background="./assets/b.jpg" style="background:url(\'assets/b.jpg\')">')).toBe(
      '<img src="blob:assets/a.png"><td background="blob:assets/b.jpg" style="background:url(\'blob:assets/b.jpg\')">',
    );
  });
});

describe('linked components in the editor', () => {
  let editor: Editor;

  beforeEach((done) => {
    useLibrary();
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
    setLibraryContext({});
  });

  const all = (type: string) => {
    const out: Component[] = [];
    editor.getWrapper()!.onAll((c) => void (c.get('type') === type && out.push(c)));
    return out;
  };

  const load = () =>
    editor.setComponents(`<mjml><mj-body>
      <mj-component ref="Header"/>
      <mj-section><mj-column><mj-text mj-class="muted">Small print</mj-text><mj-component ref="Promo"/></mj-column></mj-section>
    </mj-body></mjml>`);

  test('instances are named after their component and export as references', () => {
    load();
    const [header, promo] = all('mj-component');
    expect(header.get('name')).toBe('Header');
    expect(promo.get('name')).toBe('Promo');
    // Section-level instances drop into the body, content-level ones into columns.
    expect(String(header.get('draggable'))).toContain('mj-body');
    expect(String(promo.get('draggable'))).toContain('mj-column');
    const mjml = editor.Commands.run('mjml-code') as string;
    expect(mjml).toContain('<mj-component ref="Promo"');
    expect(mjml).not.toContain('Big promo');
  });

  test('compiled HTML contains the expansion and applies presets', async () => {
    load();
    const { html } = (await editor.Commands.run('mjml-code-to-html')) as any;
    expect(html).toContain('Acme header');
    expect(html).toContain('Big promo');
    expect(html).toMatch(/color:#888888[\s\S]*Small print/);
  });

  test('editing the library changes every use', async () => {
    load();
    setLibraryContext({
      presets: parsePresetsFile(PRESETS),
      components: {
        Promo: parseComponentFile('Promo', componentFile('Promo', 'content', '<mj-text>New promo</mj-text>')),
        Header: parseComponentFile('Header', HEADER),
      },
    });
    const { html } = (await editor.Commands.run('mjml-code-to-html')) as any;
    expect(html).toContain('New promo');
    expect(html).not.toContain('Big promo');
  });

  test('detach turns an instance into editable components', () => {
    load();
    const promo = all('mj-component')[1];
    editor.runCommand(cmdDetach, { component: promo });
    expect(all('mj-component')).toHaveLength(1);
    expect(all('mj-text').some((t) => t.toHTML().includes('Big promo'))).toBe(true);
    expect(all('mj-button')).toHaveLength(1);
  });

  test('a missing reference compiles to a comment instead of failing', async () => {
    editor.setComponents('<mjml><mj-body><mj-section><mj-column><mj-component ref="Ghost"/></mj-column></mj-section></mj-body></mjml>');
    const { html } = (await editor.Commands.run('mjml-code-to-html')) as any;
    expect(html).toContain('missing component: Ghost');
  });

  test('explicit library option compiles without leaking open project presets or document attributes', async () => {
    setLibraryContext({ presets: '<mj-class name="brand" color="#ff0000" />' }, editor);
    setDocumentAttributes('<mj-all font-family="Courier New" />', editor);
    const otherMjml = '<mjml><mj-body><mj-section><mj-column><mj-text mj-class="brand">Other</mj-text></mj-column></mj-section></mj-body></mjml>';
    // Compiling with another project's presets uses only that project's presets.
    const other = (await editor.Commands.run('mjml-code-to-html', {
      mjml: otherMjml,
      library: { presets: '<mj-class name="brand" color="#00aa00" />' },
    })) as any;
    expect(other.html).toContain('#00aa00');
    expect(other.html).not.toContain('#ff0000');
    expect(other.html).not.toContain('Courier New');
    // Compiling with library: {} (no presets) picks up neither open project presets nor doc attrs.
    const empty = (await editor.Commands.run('mjml-code-to-html', { mjml: otherMjml, library: {} })) as any;
    expect(empty.html).not.toContain('#ff0000');
    expect(empty.html).not.toContain('Courier New');
  });
});

describe('per-editor state isolation', () => {
  test('two editors keep separate library, template, store, and export-name state', async () => {
    const edA = grapesjs.init({ container: '#gjs-a', plugins: [(ed) => grapesJSMJML(ed, { templateLanguage: 'velocity' })] });
    const edB = grapesjs.init({ container: '#gjs-b', plugins: [(ed) => grapesJSMJML(ed, { templateLanguage: false })] });
    try {
      setLibraryContext({ presets: '<mj-class name="a" color="#111111" />' }, edA);
      setLibraryContext({ presets: '<mj-class name="b" color="#222222" />' }, edB);
      setDocumentAttributes('<mj-all color="#123456" />', edA);
      setDocumentAttributes('<mj-all color="#654321" />', edB);
      setExportName('welcome', edA);
      setExportName('receipt', edB);
      setTemplateDataStore({ key: () => 'a', load: async () => null, save: async () => {} }, edA);
      setTemplateDataStore({ key: () => 'b', load: async () => null, save: async () => {} }, edB);

      expect(getLibraryContext(edA).presets).toContain('#111111');
      expect(getLibraryContext(edB).presets).toContain('#222222');
      expect(getDocumentAttributes(edA)).toContain('#123456');
      expect(getDocumentAttributes(edB)).toContain('#654321');
      expect(getTemplateLanguage(edA)?.id).toBe('velocity');
      expect(getTemplateLanguage(edB)).toBeNull();
      expect(getTemplateDataStore(edA).key()).toBe('a');
      expect(getTemplateDataStore(edB).key()).toBe('b');
      expect(getExportName(edA)).toBe('welcome');
      expect(getExportName(edB)).toBe('receipt');
      // Compiling in edA uses edA's presets, and in edB uses edB's presets.
      const sample = '<mjml><mj-body><mj-section><mj-column><mj-text mj-class="a b">Hi</mj-text></mj-column></mj-section></mj-body></mjml>';
      const htmlA = ((await edA.Commands.run('mjml-code-to-html', { mjml: sample })) as any).html;
      const htmlB = ((await edB.Commands.run('mjml-code-to-html', { mjml: sample })) as any).html;
      expect(htmlA).toContain('#111111');
      expect(htmlA).not.toContain('#222222');
      expect(htmlB).toContain('#222222');
      expect(htmlB).not.toContain('#111111');
    } finally {
      await new Promise((resolve) => setTimeout(resolve));
      edA.destroy();
      edB.destroy();
    }
  });
});

test('self-closing MJML tags are spelled out before parsing', () => {
  expect(expandSelfClosing('<mj-image src="a/b.png" alt="x>y"/><mj-divider /><br/>')).toBe(
    '<mj-image src="a/b.png" alt="x>y"></mj-image><mj-divider></mj-divider><br/>',
  );
});
