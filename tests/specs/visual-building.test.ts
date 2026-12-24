/**
 * Visual building helpers: rich text (swatches, list spacing, clear
 * formatting) and the token picker's data paths.
 */
import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { TEXT_SWATCHES, clearFormatting, listGapOf, setListGap, textSwatches } from '../../src/richText';
import { setTemplateDataStore } from '../../src/templating';
import { dataPaths, scenarioPaths } from '../../src/templating/tokens';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('visual building', () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(async () => {
    await tick();
    setTemplateDataStore(null, editor);
    editor.destroy();
  });

  describe('rich text', () => {
    test('swatches are neutrals when the email has no color tokens', () => {
      expect(textSwatches(editor)).toEqual(TEXT_SWATCHES);
    });

    test('list item spacing: margin on every item but the last', () => {
      const ul = document.createElement('ul');
      ul.innerHTML = '<li>a</li><li>b</li><li>c</li>';
      setListGap(ul, 8);
      expect(Array.from(ul.children).map((li) => (li as HTMLElement).style.marginBottom)).toEqual(['8px', '8px', '0px']);
      expect(listGapOf(ul)).toBe(8);
      setListGap(ul, 0);
      expect(ul.innerHTML).toBe('<li>a</li><li>b</li><li>c</li>');
    });

    test('clear formatting keeps text, links and lists', () => {
      const el = document.createElement('div');
      el.innerHTML = '<p style="color:red"><b>Bold</b> <span style="font-size:20px">big</span> <a href="https://x.test" style="color:blue"><u>link</u></a></p><ul style="margin:0"><li><i>item</i></li></ul>';
      clearFormatting(el);
      expect(el.innerHTML).toBe('<p>Bold big <a href="https://x.test">link</a></p><ul style="margin:0"><li>item</li></ul>');
    });
  });

  describe('variables', () => {
    test('data paths of sample data (lists stop at the list)', () => {
      expect(dataPaths({ lead: { FirstName: 'A', tier: { name: 'Gold' } }, items: [{ a: 1 }], 'bad key': 1 })).toEqual(['lead.FirstName', 'lead.tier.name', 'items']);
    });

    test('Add variable reads paths from every Data tab scenario', async () => {
      const text = JSON.stringify({ $active: 'A', $scenarios: { A: { lead: { FirstName: 'Ann' } }, B: { lead: { FirstName: 'Bo', Plan: 'Gold' }, offers: [] } } });
      setTemplateDataStore({ load: async () => text, save: async () => undefined, key: () => 'k' }, editor);
      expect(await scenarioPaths(editor)).toEqual(['lead.FirstName', 'lead.Plan', 'offers']);
    });
  });
});
