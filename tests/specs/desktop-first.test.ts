import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { convertTiers, getResponsive, mediaQueryFor, tierRange, DESKTOP_FIRST_BREAKPOINTS } from '../../src/responsive';
import { buildExportCss, buildPreviewCss, parseMeta, serializeMeta } from '../../src/responsive/css';
import { injectPresets, parsePresetMeta, presetIn, presetsFile, presetsMeta, presetsToClasses, setLibraryContext, Preset } from '../../src/library/context';
import { mobileFirstMjml } from '../helpers/mobileFirst';

const tick = () => new Promise((r) => setTimeout(r));

describe('desktop-first tiers (pure)', () => {
  test('media queries and ranges per mode', () => {
    const bp = DESKTOP_FIRST_BREAKPOINTS;
    expect(mediaQueryFor('tablet', bp, 'desktop-first')).toBe('only screen and (max-width: 991px)');
    expect(mediaQueryFor('mobile', bp, 'desktop-first')).toBe('only screen and (max-width: 767px)');
    expect(mediaQueryFor('desktop', bp, 'mobile-first')).toBe('only screen and (min-width: 992px)');
    expect(tierRange('mobile', bp, 'desktop-first')).toBe('below 768px');
    expect(tierRange('tablet', bp, 'mobile-first')).toBe('768px and up');
  });

  test('export css: Tablet then Mobile, max-width, the meta says desktop-first', () => {
    const css = buildExportCss(
      [{ type: 'mj-text', className: 'mjr-a', overrides: { tablet: { 'font-size': '16px' }, mobile: { 'font-size': '14px' } } }],
      DESKTOP_FIRST_BREAKPOINTS,
      {},
      'desktop-first',
    );
    expect(css.indexOf('max-width: 991px')).toBeLessThan(css.indexOf('max-width: 767px'));
    expect(css).toContain('.mjr-a > div { font-size: 14px !important; }');
    expect(parseMeta(css)?.mode).toBe('desktop-first');
    // Mobile previews the whole cascade (Tablet, then Mobile).
    const preview = buildPreviewCss(
      [{ type: 'mj-text', className: 'mjr-a', overrides: { tablet: { 'font-size': '16px' }, mobile: { color: 'red' } } }],
      'mobile',
      {},
      'desktop-first',
    );
    expect(preview).toContain('16px');
    expect(preview).toContain('red');
    expect(buildPreviewCss([{ type: 'mj-text', className: 'mjr-a', overrides: { mobile: { color: 'red' } } }], 'desktop', {}, 'desktop-first')).toBe('');
  });

  test('nothing per tier: the default mode needs no meta, mobile-first keeps one', () => {
    expect(buildExportCss([], DESKTOP_FIRST_BREAKPOINTS, {}, 'desktop-first')).toBe('');
    expect(buildExportCss([], { tablet: 480, desktop: 768 }, {}, 'mobile-first')).toContain('"mode":"mobile-first"');
  });

  test('meta without a mode is mobile-first (files written before modes)', () => {
    const legacy = '/* grapesjs-mjml:responsive {"breakpoints":{"tablet":480,"desktop":768},"overrides":{}} */';
    expect(parseMeta(legacy)?.mode).toBe('mobile-first');
    const meta = { mode: 'desktop-first' as const, breakpoints: DESKTOP_FIRST_BREAKPOINTS, overrides: { 'mjr-a': { mobile: { width: '100%' } } } };
    expect(parseMeta(serializeMeta(meta))).toEqual(meta);
  });

  test('convertTiers keeps what every tier shows', () => {
    // Mobile-first: 16px, Desktop 20px.
    const out = convertTiers({ 'font-size': '16px' }, { desktop: { 'font-size': '20px' } }, 'mobile-first', 'desktop-first');
    expect(out).toEqual({ base: { 'font-size': '20px' }, tiers: { tablet: { 'font-size': '16px' } } });
    // And back.
    expect(convertTiers(out.base, out.tiers, 'desktop-first', 'mobile-first')).toEqual({ base: { 'font-size': '16px' }, tiers: { desktop: { 'font-size': '20px' } } });
    // A value only Desktop has: smaller tiers get `initial` (or the fallback).
    expect(convertTiers({}, { desktop: { 'font-weight': 'bold' } }, 'mobile-first', 'desktop-first').tiers).toEqual({ tablet: { 'font-weight': 'initial' } });
  });

  test('presets convert to the email mode and keep their own on save', () => {
    const legacy: Preset = { name: 'h1', kind: 'text', attrs: { 'font-size': '24px' }, tiers: { desktop: { 'font-size': '32px' } } };
    const df = presetIn(legacy, 'desktop-first');
    expect(df).toMatchObject({ mode: 'desktop-first', attrs: { 'font-size': '32px' }, tiers: { tablet: { 'font-size': '24px' } } });
    // The mode survives the presets file.
    const meta = parsePresetMeta(presetsFile(presetsToClasses([df]), presetsMeta([df])));
    expect(meta?.h1?.mode).toBe('desktop-first');
    // Injected for a desktop-first email: Desktop values inline.
    const classes = presetsToClasses([legacy]);
    const src = '<mjml><mj-body><mj-section><mj-column><mj-text mj-class="h1">x</mj-text></mj-column></mj-section></mj-body></mjml>';
    expect(injectPresets(src, classes, undefined, presetsMeta([legacy]))).toContain('font-size="32px"');
    const mf = `<mjml><mj-head><mj-style>/* grapesjs-mjml:responsive {"mode":"mobile-first","breakpoints":{"tablet":480,"desktop":768},"overrides":{}} */</mj-style></mj-head>${src.slice(6)}`;
    expect(injectPresets(mf, presetsToClasses([df]), undefined, presetsMeta([df]))).toContain('font-size="24px"');
  });
});

describe('desktop-first editor', () => {
  let editor: Editor;
  const init = (plugin: any = grapesJSMJML) =>
    new Promise<void>((resolve) => {
      editor = grapesjs.init({ container: '#gjs', plugins: [plugin] });
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', () => resolve());
    });

  afterEach(async () => {
    await tick();
    editor.destroy();
  });

  const doc = (inner: string) => `<mjml><mj-body width="808px"><mj-section><mj-column>${inner}</mj-column></mj-section></mj-body></mjml>`;
  const first = (type: string) => editor.getWrapper()!.findType(type)[0] as Component;

  test('new emails are desktop-first: Desktop is the base, Mobile an override in max-width', async () => {
    await init();
    const ctrl = getResponsive(editor);
    editor.setComponents(doc('<mj-text font-size="18px">Hello</mj-text>'));
    expect(ctrl.getMode()).toBe('desktop-first');
    expect(ctrl.baseTier()).toBe('desktop');
    expect(ctrl.getBreakpoints()).toEqual({ tablet: 768, desktop: 992 });
    expect(ctrl.isOverrideTier('mobile')).toBe(true);
    expect(ctrl.isOverrideTier('desktop')).toBe(false);
    ctrl.setTierStyle(first('mj-text'), 'tablet', { 'font-size': '16px' });
    ctrl.setTierStyle(first('mj-text'), 'mobile', { color: '#ff0000' });
    expect(ctrl.inheritedStyle(first('mj-text'), 'mobile')['font-size']).toBe('16px');
    const mjml = editor.runCommand(cmdGetMjml) as string;
    expect(mjml).toContain('font-size="18px"');
    expect(mjml).toContain('"mode":"desktop-first"');
    const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(html).toContain('font-size:18px');
    expect(html).toMatch(/@media only screen and \(max-width: ?991px\)\s*\{\s*\.mjr-\w+ > div \{ font-size: 16px !important; \}/);
    expect(html).toMatch(/@media only screen and \(max-width: ?767px\)\s*\{\s*\.mjr-\w+ > div \{ color: #ff0000 !important; \}/);
    // Round-trip: same mode, same overrides.
    editor.setComponents(mjml);
    expect(getResponsive(editor).getMode()).toBe('desktop-first');
    expect(first('mj-text').get('responsive')).toEqual({ tablet: { 'font-size': '16px' }, mobile: { color: '#ff0000' } });
  });

  test('an email written mobile-first stays mobile-first', async () => {
    await init();
    editor.setComponents(
      '<mjml><mj-head><mj-style>/* grapesjs-mjml:responsive {"breakpoints":{"tablet":480,"desktop":768},"overrides":{"mjr-x":{"desktop":{"font-size":"20px"}}}} */</mj-style></mj-head><mj-body><mj-section><mj-column><mj-text css-class="mjr-x">a</mj-text></mj-column></mj-section></mj-body></mjml>',
    );
    const ctrl = getResponsive(editor);
    expect(ctrl.getMode()).toBe('mobile-first');
    expect(ctrl.getBreakpoints()).toEqual({ tablet: 480, desktop: 768 });
    const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(html).toMatch(/min-width: ?768px\)\s*\{\s*\.mjr-\w+ > div \{ font-size: 20px !important; \}/);
  });

  test('switching the mode rewrites base values and overrides, every tier looks the same', async () => {
    await init(mobileFirstMjml);
    editor.setComponents(doc('<mj-text font-size="16px">a</mj-text>'));
    const ctrl = getResponsive(editor);
    ctrl.setTierStyle(first('mj-text'), 'desktop', { 'font-size': '20px' });
    ctrl.setMode('desktop-first');
    expect(ctrl.getMode()).toBe('desktop-first');
    expect(first('mj-text').getAttributes()['font-size']).toBe('20px');
    expect(first('mj-text').get('responsive')).toEqual({ tablet: { 'font-size': '16px' } });
    expect(ctrl.getBreakpoints()).toEqual({ tablet: 768, desktop: 992 });
    ctrl.setMode('mobile-first');
    expect(first('mj-text').getAttributes()['font-size']).toBe('16px');
    expect(first('mj-text').get('responsive')).toEqual({ desktop: { 'font-size': '20px' } });
  });

  test('text styles inline their Desktop values in a desktop-first email', async () => {
    await init();
    const legacy: Preset = { name: 'h1', kind: 'text', attrs: { 'font-size': '24px', 'line-height': '30px' }, tiers: { desktop: { 'font-size': '32px', 'line-height': '40px' } } };
    setLibraryContext({ presets: presetsToClasses([legacy]), presetMeta: presetsMeta([legacy]) }, editor);
    editor.setComponents(doc('<mj-text mj-class="h1">Title</mj-text>'));
    const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(html).toContain('font-size:32px;line-height:40px');
    expect(html).toMatch(/max-width: ?991px\)\s*\{[^}]*\.mah-h1 > div \{ font-size: 24px !important; line-height: 30px !important; \}/);
  });

  test('new targets: button width fills its link, columns, wrappers, cards, rows and social icons', async () => {
    await init();
    editor.setComponents(`<mjml><mj-body width="808px">
      <mj-wrapper padding="0 24px"><mj-section><mj-column width="50%"><mj-button width="270px" href="#">Go</mj-button></mj-column><mj-column width="50%">
        <mj-icon-card background-color="#ffffff"><mj-text>t</mj-text></mj-icon-card>
        <mah-row><mj-column><mj-text>a</mj-text></mj-column></mah-row>
        <mj-social icon-size="32px"><mj-social-element name="facebook" href="#" /></mj-social>
      </mj-column></mj-section></mj-wrapper></mj-body></mjml>`);
    const ctrl = getResponsive(editor);
    ctrl.setTierStyle(first('mj-button'), 'mobile', { width: '100%' });
    ctrl.setTierStyle(first('mj-column'), 'mobile', { width: '100%' });
    ctrl.setTierStyle(first('mj-wrapper'), 'mobile', { padding: '0 8px' });
    ctrl.setTierStyle(first('mj-icon-card'), 'mobile', { 'inner-padding': '8px', 'background-color': '#eeeeee' });
    ctrl.setTierStyle(first('mah-row'), 'mobile', { 'border-radius': '4px' });
    ctrl.setTierStyle(first('mj-social'), 'mobile', { 'icon-size': '24px' });
    const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(errors || []).toEqual([]);
    expect(html).toMatch(/\.mjr-\w+ > table \{ width: 100% !important; \}/);
    expect(html).toMatch(/\.mjr-\w+ td > a, \.mjr-\w+ td > p \{ width: 100% !important; box-sizing: border-box !important; \}/);
    expect(html).toMatch(/\.mjr-\w+ \{ width: 100% !important; max-width: 100% !important; \}/);
    expect(html).toMatch(/\.mjr-\w+ > table > tbody > tr > td \{ padding: 0 8px !important; \}/);
    expect(html).toMatch(/\.mjr-\w+ > table > tbody > tr > td \{ padding: 8px !important; \}/);
    expect(html).toMatch(/\.mjr-\w+ > table \{ background-color: #eeeeee !important; \}/);
    expect(html).toMatch(/\.mjr-\w+ > table \{ border-radius: 4px !important; \}/);
    expect(html).toMatch(/\.mjr-\w+ img \{ width: 24px !important; height: 24px !important; \}/);
    // The classes really are on those elements.
    const classes = Array.from(html.matchAll(/class="[^"]*(mjr-\w+)/g) as Iterable<RegExpMatchArray>).map((m) => m[1]);
    expect(new Set(classes).size).toBe(6);
  });
});
