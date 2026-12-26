/** Which setting of a component the part that was clicked stands for. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { loadMahSource } from '../../src/mah/editor';
import { propsOfPart } from '../../src/mah/editor/propOfPart';

let editor: Editor;
const FILES = {
  'components/Card.mah': '<box class="card" style="background-color: {{bg | #ffffff}}">\n  <h2>{{title}}</h2>\n  <p style="color: {{ink | #111111}}">Fixed words</p>\n  <p>Just fixed</p>\n  <img src="{{photo}}" alt="{{alt | A photo}}" width="100">\n  <Tag words="{{label | New}}" />\n  <each name="points">\n    <p>{{text}}</p>\n  </each>\n</box>\n',
  'components/Tag.mah': '<p>{{words}}</p>\n',
};
beforeEach(() => {
  document.body.innerHTML = '<div id="gjs"></div>';
  editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
  editor.getModel().loadOnStart();
  loadMahSource(editor, { path: 'emails/A.mah', src: '<body>\n<Card title="Hi" photo="cid:x">\n<item into="points" text="One" />\n<item into="points" text="Two" />\n</Card>\n<p>Outside</p>\n</body>\n', files: FILES });
});
afterEach(() => editor.destroy());

test('text, colour, picture, a component inside, a list', () => {
  const by: Record<string, string[]> = {};
  let use!: Component;
  editor.getWrapper()!.onAll((c) => void (!use && c.get('type') === 'mahl-include' && (use = c)));
  editor.getWrapper()!.onAll((c) => {
    const tag = c.get('mahTag');
    if (tag === 'img') by.img = propsOfPart(c, use);
    if (tag === 'box') by.box = propsOfPart(c, use);
    if (c.get('type') === 'mahl-text') by[String(c.get('content') || c.components().models.map((k) => k.get('content')).join(''))] = propsOfPart(c, use);
  });
  expect(by).toEqual({ box: ['bg'], Hi: ['title'], 'Fixed words': ['ink'], 'Just fixed': [], img: ['photo', 'alt'], New: ['label'], One: ['each:points'], Two: ['each:points'], Outside: [] });
});
