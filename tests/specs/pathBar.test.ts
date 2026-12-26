/** The path to the selected block. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { loadMahSource } from '../../src/mah/editor';
import { mountPathBar } from '../../src/ui/pathBar';

let editor: Editor;
const wrap = (body: string) => `<body>\n${body}\n</body>\n`;
const wait = () => new Promise((r) => setTimeout(r, 40));
const the = (tag: string) => {
  let out: Component | undefined;
  editor.getWrapper()!.onAll((c) => void (!out && c.get('mahTag') === tag && (out = c)));
  return out!;
};
const steps = () => Array.from(document.querySelectorAll<HTMLElement>('.mj-path-step'));
const says = () => steps().map((s) => `${s.textContent}${s.hasAttribute('aria-current') ? '*' : ''}${s.hasAttribute('data-under') ? '-' : ''}`);

beforeEach(() => {
  document.body.innerHTML = '<div id="gjs"></div>';
  editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
  editor.getModel().loadOnStart();
  mountPathBar(editor);
  loadMahSource(editor, { path: 'emails/A.mah', files: {}, src: wrap('<section>\n<row>\n<col width="100%">\n<p>Hi</p>\n</col>\n</row>\n</section>') });
});
afterEach(() => editor.destroy());

test('each part selects itself; the way down stays', async () => {
  expect(document.querySelector<HTMLElement>('.mj-path')?.hidden ?? true).toBe(true);
  editor.select(the('p'));
  await wait();
  expect(says()).toEqual(['Section', 'Row', 'Column', 'Text*']);
  steps()[1].click();
  await wait();
  expect(editor.getSelected()).toBe(the('row'));
  expect(says()).toEqual(['Section', 'Row*', 'Column-', 'Text-']);
  the('p').remove();
  await wait();
  expect(says()).toEqual(['Section', 'Row*']);
  editor.select();
  await wait();
  expect(document.querySelector<HTMLElement>('.mj-path')!.hidden).toBe(true);
});
