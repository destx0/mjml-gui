import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { levelFor, canHavePreset } from '../../src/inspector/library';
import { setLibraryContext } from '../../src/library/context';

describe('presets and components from the Design panel', () => {
  let editor: Editor;

  beforeEach((done) => {
    setLibraryContext({ presets: '<mj-class name="headline" color="#ff0000" font-size="30px" />' });
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    setLibraryContext({});
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  const load = () => {
    editor.setComponents('<mjml><mj-body><mj-section><mj-column><mj-text>Hi</mj-text></mj-column></mj-section></mj-body></mjml>');
    const find = (type: string) => {
      let hit: Component | undefined;
      editor.getWrapper()!.onAll((c) => !hit && c.get('type') === type && (hit = c));
      return hit!;
    };
    return { section: find('mj-section'), column: find('mj-column'), text: find('mj-text'), body: find('mj-body') };
  };

  test('component level follows where the selection sits', () => {
    const { section, column, text } = load();
    expect(levelFor(section)).toBe('section');
    expect(levelFor(text)).toBe('content');
    expect(levelFor(column)).toBeNull();
  });

  test('presets apply to elements, not to the body or instances', () => {
    const { text, body } = load();
    expect(canHavePreset(text)).toBe(true);
    expect(canHavePreset(body)).toBe(false);
  });

  test('with a preset, default values do not mask it', () => {
    const { text } = load();
    const defaults = (text.get('style-default') || {}) as Record<string, string>;
    const attrs: Record<string, string> = { ...defaults, 'mj-class': 'headline' };
    text.setAttributes(attrs);
    const mjml = (text as any).getMjmlAttributes();
    expect(mjml['mj-class']).toBe('headline');
    Object.keys(defaults).forEach((k) => expect(mjml[k]).toBeUndefined());
  });
});
