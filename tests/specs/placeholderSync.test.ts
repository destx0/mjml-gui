import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { fitPlaceholder, parsePlaceholderUrl } from '../../src/placeholderSync';

const URL = 'https://mail.example.com/placeholders/600x300-3b82f6.png';

describe('placeholder URLs follow their element', () => {
  test('parse and fit: any size, color kept, auto keeps proportions', () => {
    expect(parsePlaceholderUrl(URL)).toMatchObject({ width: 600, height: 300 });
    expect(parsePlaceholderUrl('/placeholders/80.png')).toMatchObject({ width: 80, height: 80 });
    expect(parsePlaceholderUrl('https://cdn.example.com/hero.png')).toBeNull();
    expect(fitPlaceholder(URL, '723px', '411px')).toBe('https://mail.example.com/placeholders/723x411-3b82f6.png');
    expect(fitPlaceholder(URL, '300px', 'auto')).toBe('https://mail.example.com/placeholders/300x150-3b82f6.png');
    expect(fitPlaceholder(URL, '', '100')).toBe('https://mail.example.com/placeholders/200x100-3b82f6.png');
    expect(fitPlaceholder(URL, '100%', '')).toBe(URL);
    expect(fitPlaceholder('/placeholders/80', '120', '')).toBe('/placeholders/120x120.png');
    expect(fitPlaceholder('cid:logo', '120', '120')).toBe('cid:logo');
  });

  describe('in the editor', () => {
    let editor: Editor;
    beforeEach(() => {
      editor = grapesjs.init({ container: document.createElement('div'), plugins: [grapesJSMJML], storageManager: false });
      editor.setComponents(`<mjml><mj-body><mj-section><mj-column><mj-image src="${URL}"></mj-image><mj-image src="https://cdn.example.com/a.png"></mj-image></mj-column></mj-section></mj-body></mjml>`);
    });
    afterEach(() => editor.destroy());

    test('an mj-image placeholder is redrawn at the width and height you set', () => {
      const [ph, real] = editor.getWrapper()!.findType('mj-image');
      ph.addAttributes({ width: '250px' });
      expect(ph.getAttributes().src).toBe('https://mail.example.com/placeholders/250x125-3b82f6.png');
      ph.addAttributes({ height: '90px' });
      expect(ph.getAttributes().src).toBe('https://mail.example.com/placeholders/250x90-3b82f6.png');
      real.addAttributes({ width: '250px' });
      expect(real.getAttributes().src).toBe('https://cdn.example.com/a.png');
    });

    test('a .mah <img> placeholder follows its width and height attributes', () => {
      const img = editor.getWrapper()!.append({ type: 'mahl-el', mahTag: 'img', mahAttrs: [{ name: 'src', value: URL }] })[0];
      img.set('mahAttrs', [
        { name: 'src', value: URL },
        { name: 'width', value: '212' },
        { name: 'height', value: '200' },
      ]);
      expect(img.get('mahAttrs').find((a: any) => a.name === 'src').value).toBe('https://mail.example.com/placeholders/212x200-3b82f6.png');
    });
  });
});
