/** `<box>` is the one container: what it can be, and what it does by itself, follows from where it is. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { compileMahSource } from '../../src/mah';
import { loadMahSource } from '../../src/mah/editor';
import { isBand, isOuter } from '../../src/mah/editor/container';
import { cmdMove } from '../../src/mah/editor/drag';
import { mahSections } from '../../src/mah/editor/inspector';
import { insertBlock } from '../../src/mah/editor/keys';

let editor: Editor;
const tick = (ms = 3) => new Promise((r) => setTimeout(r, ms));
beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', storageManager: false, plugins: [mahmail] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
});
afterAll(async () => {
  await tick();
  editor.destroy();
});

const boxes = () => {
  const out: Component[] = [];
  editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === 'box' && out.push(c)));
  return out;
};
const files = { 'components/Band.mah': '<box><slot /></box>\n' };
const open = (body: string) => loadMahSource(editor, { path: 'emails/T.mah', src: `<body width="600">${body}</body>`, files });
const source = () => String(editor.runCommand(cmdGetSource)).replace(/\n\s*/g, '');
const compile = (body: string, css = '') => compileMahSource(`<head><style>${css}</style></head><body width="600" trim-end>${body}</body>`, { path: 'emails/T.mah', host: { readFile: () => undefined } });
const labels = (c: Component) => Array.from(mahSections(editor, c).el.querySelectorAll<HTMLElement>('.mjf-row')).filter((r) => !r.hidden).map((r) => r.firstElementChild?.textContent);

test('<section> reads as a box', () => {
  open('<section><p>A</p></section>');
  expect(source()).toBe('<body width="600"><box><p>A</p></box></body>');
});

test('wider than the email only right in it, in Design and in what is sent', () => {
  open('<box><box><p>A</p></box></box>');
  const [outer, inner] = boxes();
  expect([isOuter(outer), isOuter(inner)]).toEqual([true, false]);
  expect(labels(outer)).toEqual(expect.arrayContaining(['Width', 'Align', 'Max width', 'Full bleed', 'Corners']));
  expect(labels(inner)).toEqual(expect.arrayContaining(['Width', 'Align', 'Corners']));
  expect(labels(inner)).not.toEqual(expect.arrayContaining(['Full bleed']));
  const codes = (body: string) => compile(body).diagnostics.map((d) => d.code).filter((c) => /bleed|max-width/.test(c));
  expect(codes('<box full-bleed><p>A</p></box><box max-width="800"><p>B</p></box>')).toEqual([]);
  expect(codes('<box><box full-bleed><p>A</p></box><box max-width="800"><p>B</p></box></box>')).toEqual(['mah/full-bleed', 'mah/max-width']);
  // A width of its own does nothing in one that crosses the window.
  expect(compile('<box full-bleed width="300"><p>A</p></box>').html).not.toMatch(/width:300px/);
  expect(compile('<box width="300"><p>A</p></box>').html).toMatch(/width:300px/);
});

test('moved into something, it lets go of what only works outside', () => {
  open('<box><p>A</p></box><box full-bleed style="background:#eee"><p>B</p></box>');
  editor.select(boxes()[1]);
  editor.runCommand(cmdMove, { to: 'up' });
  expect(source()).not.toContain('full-bleed');
  expect(isOuter(boxes()[1])).toBe(false);
});

test('new: plain right in the email, a card inside', () => {
  loadMahSource(editor, { path: 'emails/T.mah', src: '<head><style>.box { padding: 16px; background: #eee; }</style></head><body width="600"></body>', files: {} });
  editor.select(undefined as never);
  insertBlock(editor, 'mahb-box');
  expect(source()).toMatch(/<body[^>]*><box>/);
  editor.select(boxes()[0]);
  insertBlock(editor, 'mahb-p');
  editor.select(boxes()[0]);
  insertBlock(editor, 'mahb-box');
  expect(source()).toMatch(/<box>.*<box class="box">/);
});

test('the space under the last text goes where the box has an edge', () => {
  const css = 'p { margin: 0 0 16px; } .card { padding: 8px; } .big { font-size: 20px; }';
  const kept = (body: string) => !/margin-bottom:0|margin:0[;"]/.test(/<p[^>]*>A<\/p>/.exec(compile(body, css).html)![0]);
  expect(kept('<box><p>A</p></box>')).toBe(true);
  expect(kept('<box class="big"><p>A</p></box>')).toBe(true);
  expect(kept('<box class="card"><p>A</p></box>')).toBe(false);
  expect(kept('<box style="background-color:#eee"><p>A</p></box>')).toBe(false);
  expect(kept('<box><box><p>A</p></box></box>')).toBe(false);
});

test('a band or a card', () => {
  open('<box style="padding:8px"><p>A</p></box><p>B</p><box><p>C</p></box><Band><box style="padding:8px"><p>D</p></box></Band>');
  const at = (t: string) => boxes().find((b) => b.components().length === 1 && b.toHTML().includes(`>${t}<`))!;
  expect(isBand(at('C'))).toBe(true);
  open('<box style="padding:8px"><p>A</p></box><p>B</p>');
  expect(isBand(boxes()[0])).toBe(false);
  open('<box style="padding:8px"><p>A</p></box><box style="padding:8px"><p>B</p></box>');
  expect(isBand(boxes()[0])).toBe(true);
});
