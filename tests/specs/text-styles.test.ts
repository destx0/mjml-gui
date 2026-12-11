import grapesjs, { Component, Editor } from 'grapesjs';
import { mobileFirstMjml } from '../helpers/mobileFirst';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { getResponsive, responsiveClassName } from '../../src/responsive';
import {
  Preset,
  listPresets,
  parsePresetMeta,
  parsePresetsFile,
  presetValuesAt,
  presetsFile,
  presetsMeta,
  presetsToClasses,
  setLibraryContext,
} from '../../src/library/context';
import { applyTextStyle } from '../../src/inspector/textStyles';
import { createBinding } from '../../src/inspector/binding';
import { WebFont, embedWebFonts, usedFaces } from '../../src/webFonts';

const HEADING: Preset = {
  name: 'heading-1',
  kind: 'text',
  attrs: { 'font-family': "'Hurme Geometric Sans 4', Arial, sans-serif", 'font-weight': 'bold', 'font-size': '28px', 'line-height': '34px', color: '#28465f' },
  tiers: { tablet: { 'font-size': '32px' }, desktop: { 'font-size': '36px', 'line-height': '44px' } },
};
const MUTED: Preset = { name: 'muted', attrs: { color: '#777' } };

const contextFor = (presets: Preset[]) => ({ presets: presetsToClasses(presets), presetMeta: presetsMeta(presets) });

describe('text styles: storage', () => {
  test('round-trip through presets.mjml keeps kind and Tablet/Desktop values', () => {
    const file = presetsFile(presetsToClasses([HEADING, MUTED]), presetsMeta([HEADING, MUTED]));
    expect(file).toContain('css-class="mah-heading-1"');
    expect(file).toContain('<mj-class name="muted" color="#777" />');
    const back = listPresets(parsePresetsFile(file), undefined, parsePresetMeta(file) || {});
    expect(back).toEqual([HEADING, MUTED]);
  });

  test('a presets file from before text styles has no meta', () => {
    const legacy = '<mjml><mj-head><mj-attributes><mj-class name="muted" color="#777" /></mj-attributes></mj-head><mj-body></mj-body></mjml>';
    expect(parsePresetMeta(legacy)).toBeNull();
    expect(parsePresetMeta(presetsFile(''))).toEqual({});
  });

  test('values cascade Mobile → Tablet → Desktop', () => {
    const at = (tier: any) => presetValuesAt(['heading-1'], tier, undefined, [HEADING]);
    expect(at('mobile')['font-size']).toBe('28px');
    expect(at('tablet')).toMatchObject({ 'font-size': '32px', 'line-height': '34px' });
    expect(at('desktop')).toMatchObject({ 'font-size': '36px', 'line-height': '44px', color: '#28465f' });
  });
});

describe('text styles in an email', () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [mobileFirstMjml] });
    setLibraryContext(contextFor([HEADING, MUTED]), editor);
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  const text = () => {
    let hit: Component | undefined;
    editor.getWrapper()!.onAll((c) => !hit && c.get('type') === 'mj-text' && (hit = c));
    return hit!;
  };
  const load = (attrs = '') =>
    editor.setComponents(`<mjml><mj-body><mj-section><mj-column><mj-text ${attrs}>Hello</mj-text></mj-column></mj-section></mj-body></mjml>`);

  test('export: mobile values inline, Tablet/Desktop as media queries on the mah- class', async () => {
    load('mj-class="heading-1"');
    const { html, errors } = await editor.Commands.run(cmdGetMjmlToHtml);
    expect(errors).toEqual([]);
    expect(html).toContain('mah-heading-1');
    expect(html).toMatch(/font-size:28px/);
    expect(html).toMatch(/@media only screen and \(min-width: ?480px\)\s*\{[^}]*\.mah-heading-1 > div \{ font-size: 32px !important; \}/);
    expect(html).toMatch(/\.mah-heading-1 > div \{ font-size: 36px !important; line-height: 44px !important; \}/);
  });

  test("the element's own value beats its text style on every device", () => {
    load('mj-class="heading-1" font-size="20px"');
    const mjml = editor.Commands.run(cmdGetMjml) as string;
    const token = responsiveClassName(text());
    expect(mjml).toContain(`.${token} > div { font-size: 20px !important; }`);
    // Shared rules come first, so the element's own (same specificity) win.
    expect(mjml.indexOf('.mah-heading-1 > div { font-size: 32px')).toBeLessThan(mjml.indexOf(`.${token} > div { font-size: 20px`));
    // Derived overrides are not saved as the element's own.
    expect(mjml).toContain('"overrides":{}');
  });

  test('no text style used: no style CSS', () => {
    load();
    expect(editor.Commands.run(cmdGetMjml)).not.toContain('mah-heading-1');
  });

  test('applying a text style clears own typography it sets and keeps other presets', async () => {
    load('mj-class="muted" font-size="20px" padding="4px"');
    await applyTextStyle(editor, text(), HEADING);
    const attrs = text().getAttributes();
    expect(attrs['mj-class']).toBe('heading-1 muted');
    expect(attrs['font-size']).toBeUndefined();
    expect(attrs.padding).toBe('4px');
    await applyTextStyle(editor, text(), null);
    expect(text().getAttributes()['mj-class']).toBe('muted');
  });

  test('Design fields show the style values as inherited', () => {
    load('mj-class="heading-1"');
    const ctrl = getResponsive(editor);
    ctrl.setTier('mobile');
    const base = createBinding(editor, text()).get('font-size');
    expect(base).toMatchObject({ value: '28px', inherited: true, from: 'heading-1' });
    ctrl.setTier('desktop');
    const desktop = createBinding(editor, text()).get('font-size');
    expect(desktop).toMatchObject({ value: '36px', inherited: true, from: 'heading-1' });
  });
});

describe('web fonts embedded in exports', () => {
  const FONTS: WebFont[] = [
    {
      family: 'Hurme Geometric Sans 4',
      fallback: 'Arial, sans-serif',
      faces: [
        { url: 'fonts/h-400.woff2', weight: 400 },
        { url: 'fonts/h-700.woff2', weight: 700 },
      ],
    },
    { family: 'Mulish', faces: [{ url: 'fonts/m-400.woff2', weight: 400 }, { url: 'fonts/m-700.woff2', weight: 700 }] },
  ];
  const abs = (u: string) => new URL(u, document.baseURI).href;
  const data = new Map(FONTS.flatMap((f) => f.faces.map((face) => [abs(face.url), `data:font/woff2;base64,${face.url}`] as [string, string])));

  test('only the families and weights the email uses', () => {
    const html = `<html><head></head><body><div style="font-family:'Hurme Geometric Sans 4', Arial;font-weight:bold">Hi</div></body></html>`;
    expect(usedFaces(html, FONTS).map((f) => f.face.url)).toEqual(['fonts/h-700.woff2']);
    const out = embedWebFonts(html, FONTS, data);
    expect(out).toContain('<!--[if !mso]><!--><style');
    expect(out).toContain("font-family: 'Hurme Geometric Sans 4'; font-style: normal; font-weight: 700");
    expect(out).toContain('base64,fonts/h-700.woff2');
    expect(out).not.toContain('h-400');
    expect(out).not.toContain('Mulish');
  });

  test('a web font named only as a fallback is not embedded', () => {
    const html = `<html><head></head><body><div style="font-family:'Hurme Geometric Sans 4', Mulish, Arial">Hi</div></body></html>`;
    expect(usedFaces(html, FONTS).map((f) => f.face.url)).toEqual(['fonts/h-400.woff2']);
  });

  test('regular weight by default; bold added when the email has bold text', () => {
    const html = '<html><head></head><body><div style="font-family:Mulish, Arial">Hi <b>there</b></div></body></html>';
    expect(usedFaces(html, FONTS).map((f) => f.face.url).sort()).toEqual(['fonts/m-400.woff2', 'fonts/m-700.woff2']);
  });

  test('fonts named in media-query CSS count too; unused fonts change nothing', () => {
    const css = '<html><head><style>@media (min-width:480px){ .mah-x > div { font-family: Mulish !important; } }</style></head><body></body></html>';
    expect(usedFaces(css, FONTS).map((f) => f.face.url)).toEqual(['fonts/m-400.woff2']);
    const plain = '<html><head></head><body><div style="font-family:Arial">x</div></body></html>';
    expect(embedWebFonts(plain, FONTS, data)).toBe(plain);
  });
});
