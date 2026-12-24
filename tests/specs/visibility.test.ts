/** Hide on: phones, tablets, desktop. Moving a box out of the one it is in. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/core/contracts';
import { canvasCss } from '../../src/mah/editor/canvas';
import { cmdMove } from '../../src/mah/editor/drag';
import { loadMahSource } from '../../src/mah/editor';
import { sideSpaceBinding } from '../../src/mah/editor/sideSpace';
import { hiddenOn, toggleHidden } from '../../src/mah/editor/visibility';

describe('hide on', () => {
  let editor: Editor;
  const source = () => String(editor.Commands.run(cmdGetSource));
  const byTag = (tag: string, n = 0): Component => {
    const out: Component[] = [];
    editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === tag && out.push(c)));
    return out[n];
  };
  const load = (body: string) => loadMahSource(editor, { path: 'emails/T.mah', src: `<body>\n${body}\n</body>\n`, files: {} });
  beforeEach(() => new Promise<void>((done) => {
    localStorage.clear();
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));
  afterEach(() => editor.destroy());

  test('what a click on each device gives', () => {
    expect(toggleHidden([], 'tablet')).toEqual(['mobile', 'tablet']);
    expect(toggleHidden(['mobile'], 'tablet')).toEqual(['mobile', 'tablet']);
    expect(toggleHidden(['desktop'], 'tablet')).toEqual(['tablet', 'desktop']);
    expect(toggleHidden(['mobile', 'tablet'], 'desktop')).toEqual(['desktop']);
    expect(toggleHidden(['mobile', 'tablet'], 'mobile')).toEqual([]);
    expect(toggleHidden(['tablet', 'desktop'], 'tablet')).toEqual(['desktop']);
  });

  test('read from the email, and the canvas switches at the same width', () => {
    load('<section><p hide-on="mobile">a</p><p hide-on="mobile" hide-at="991">b</p><p hide-on="desktop">c</p><p hide-on="desktop" hide-at="991">d</p></section>');
    expect([0, 1, 2, 3].map((i) => hiddenOn(editor, byTag('p', i)).join())).toEqual(['mobile', 'mobile,tablet', 'tablet,desktop', 'desktop']);
    expect(canvasCss(editor)).toContain('@media (max-width: 991px) { [data-mah-hide="mobile"][data-mah-hide-at="991"]');
    expect(source()).toContain('hide-at="991"');
  });

  test('a box in a box moves out of it, one place at a time', () => {
    load('<section><h2>top</h2><box style="background: #203040; padding: 20px"><p>a</p><box style="padding: 8px"><p>b</p></box></box><p>end</p></section>');
    editor.select(byTag('box', 1));
    editor.runCommand(cmdMove, { to: 'down' });
    expect(source().replace(/\s+/g, '')).toMatch(/<p>a<\/p><\/box><box[^>]*><p>b<\/p><\/box><p>end/);
  });

  test('side space: one value for the email, written with its body', () => {
    load('<section><p>a</p></section>');
    const b = sideSpaceBinding(editor);
    b.set({ side: '24px' });
    expect(source()).toMatch(/<body style="padding-left: ?24px; ?padding-right: ?24px/);
  });

  test('a double click types in a button, as in a text', () => {
    load('<section><btn href="https://x.test">Go</btn></section>');
    const type = editor.Components.getType('mahl-btn')!.view.prototype as any;
    expect(Object.keys(type.events())).toEqual(expect.arrayContaining(['dblclick', 'click']));
  });
});
