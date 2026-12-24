/** Copy, delete, paste: what was copied is still there. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/core/contracts';
import { cmdMove } from '../../src/mah/editor/drag';
import { cmdCut } from '../../src/mah/editor/logicEdit';
import { loadMahSource } from '../../src/mah/editor';

describe('clipboard', () => {
  let editor: Editor;
  const source = () => String(editor.Commands.run(cmdGetSource));
  const byTag = (tag: string, n = 0): Component => {
    const out: Component[] = [];
    editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === tag && out.push(c)));
    return out[n];
  };
  beforeEach(() => new Promise<void>((done) => {
    localStorage.clear();
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => {
      loadMahSource(editor, { path: 'emails/T.mah', src: '<body>\n  <section>\n    <p style="color: red">one</p>\n    <ul>\n      <li>a</li>\n      <li>b</li>\n    </ul>\n    <h2>two</h2>\n  </section>\n</body>\n', files: {} });
      done();
    });
  }));
  afterEach(() => editor.destroy());

  test.each(['p', 'ul'])('a copied %s can be pasted, again and again, once the original is gone', (tag) => {
    editor.select(byTag(tag));
    if (tag === 'p') {
      editor.runCommand('core:copy');
      editor.runCommand('core:component-delete');
    } else editor.runCommand(cmdCut);
    expect(byTag(tag)).toBeUndefined();
    editor.select(byTag('h2'));
    editor.runCommand('core:paste');
    editor.runCommand('core:paste');
    expect(source().match(new RegExp(`<${tag}\\b`, 'g'))).toHaveLength(2);
    expect(source()).toMatch(tag === 'p' ? /<p style="color: ?red;?">one<\/p>/ : /<li>a<\/li>\s*<li>b<\/li>/);
  });

  test('a list item moves within its list with Alt+arrows', () => {
    editor.select(byTag('li'));
    editor.runCommand(cmdMove, { to: 'up' });
    editor.runCommand(cmdMove, { to: 'up' });
    expect(source()).toMatch(/<ul>\s*<li>a<\/li>\s*<li>b<\/li>\s*<\/ul>/);
    editor.runCommand(cmdMove, { to: 'down' });
    expect(source()).toMatch(/<ul>\s*<li>b<\/li>\s*<li>a<\/li>\s*<\/ul>/);
  });
});

describe('coloured words', () => {
  test('are part of their text: not selected or dragged on their own, also in a copy', () => new Promise<void>((done) => {
    localStorage.clear();
    const editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => {
      loadMahSource(editor, { path: 'emails/T.mah', src: '<body><section><p>one</p></section></body>', files: {} });
      const p = editor.getWrapper()!.find('p')[0] ?? editor.getWrapper()!.components().at(0).components().at(0);
      p.components('<span style="color: red">●</span> one <b>two <i>three</i></b>');
      const copy = p.collection!.add(p.clone() as any) as unknown as Component;
      const inner: Component[] = [];
      [p, copy].forEach((c) => c.onAll((x: Component) => void (x !== c && x.get('type') !== 'textnode' && inner.push(x))));
      expect(inner).toHaveLength(6);
      expect(inner.some((x) => x.get('selectable') || x.get('draggable'))).toBe(false);
      expect(p.get('selectable')).not.toBe(false);
      editor.destroy();
      done();
    });
  }));
});
