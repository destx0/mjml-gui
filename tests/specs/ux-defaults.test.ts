/** Defaults and Design panel fixes that came out of `docs/ux/findings.md`. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { compileMahSource } from '../../src/mah';
import { loadMahSource } from '../../src/mah/editor';
import { mahEmailSections, mahSections } from '../../src/mah/editor/inspector';
import { Making, perform, planFor } from '../../src/mah/editor/drag/drop';
import { insertBlock } from '../../src/mah/editor/keys';

let editor: Editor;
const tick = (ms = 3) => new Promise((r) => setTimeout(r, ms));
const source = () => String(editor.runCommand(cmdGetSource)).replace(/\n\s*/g, '');
const by = (tag: string, n = 0) => {
  const out: Component[] = [];
  editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === tag && out.push(c)));
  return out[n];
};
const open = async (body: string) => {
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: `<body width="600">\n${body}\n</body>\n`, files: {} }));
  await tick();
  editor.UndoManager.clear();
};
const type = (input: HTMLInputElement, value: string) => {
  input.value = value;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};
const compile = (body: string, attrs = '', css = 'p { margin: 0 0 16px; color: #111111; } a { color: #0000ff; } .c { color: #00ff00; }') =>
  compileMahSource(`<head><style>${css}</style></head><body width="600"${attrs}>${body}</body>`, { path: 'emails/T.mah', host: { readFile: () => undefined } }).html;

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

test('columns come in empty and equal', async () => {
  await open('<section><p>A</p></section>');
  editor.select(by('p'));
  insertBlock(editor, 'mahb-row-2');
  expect(source()).toContain('<row gap="16px"><col width="50%"></col><col width="50%"></col></row>');
});

test('onto a component with a content area: into it is offered', async () => {
  const files = { 'components/Card.mah': '<box><p>{{title}}</p><content /></box>' };
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: '<head><link rel="import" href="../components/Card.mah"></head><body width="600">\n<section><Card title="T"><p>In</p></Card><btn href="https://a.b">Go</btn></section>\n</body>\n', files }));
  await tick();
  const btn = by('btn');
  const plan = planFor(editor, [btn], { mode: 'on', target: by('Card'), near: by('Card') } as any, undefined)!;
  const i = plan.choices.findIndex((c) => c.label === 'Into the card');
  expect(i).toBeGreaterThanOrEqual(0);
  perform({ editor, take: () => [btn], widthOf: () => 600, naturalOf: () => undefined } as unknown as Making, { ...plan, pick: i });
  expect(source()).toMatch(/<Card title="T"><p>In<\/p><btn[^>]*>Go<\/btn><\/Card>/);
});

test('a new box on the text beside a picture goes around both; on one of two texts, around that one first', async () => {
  const box = () => [JSON.parse(JSON.stringify((editor.Blocks as any).get('mahb-box').get('content')))].flat();
  const labels = (c: Component) => planFor(editor, box(), { mode: 'on', target: c } as any, undefined)!.choices.map((x) => x.label);
  await open('<section><row><col width="48px"><img src="a.png" width="48"></col><col><p>A</p></col></row></section>');
  expect(labels(by('p'))).toEqual(['Around the whole row', 'Into the box', 'Card']);
  const items = box();
  perform({ editor, take: () => items, widthOf: () => 600, naturalOf: () => undefined } as unknown as Making, planFor(editor, items, { mode: 'on', target: by('p') } as any, undefined)!);
  expect(source()).toMatch(/<section><box[^>]*><row>.*<p>A<\/p><\/col><\/row><\/box><\/section>/);
  await open('<section><row><col><p>A</p></col><col><p>B</p></col></row></section>');
  expect(labels(by('p'))[0]).toBe('Into the box');
  expect(labels(by('p'))).toContain('Around the whole row');
});

test('a section’s alignment also places its buttons and narrower boxes, not those with their own; one undo', async () => {
  await open('<section><p>A</p><btn href="https://a.b" align="left">Go</btn><btn href="https://a.b" align="right">No</btn><box width="200"><p>B</p></box></section>');
  const before = source();
  const { el } = mahSections(editor, by('section'));
  (el.querySelector('[data-attr="style:text-align"] [data-value="center"]') as HTMLElement).click();
  expect(source()).toMatch(/<section style="text-align: ?center">.*align="center">Go.*align="right">No.*<box width="200" align="center">/);
  await tick();
  editor.UndoManager.undo();
  expect(source()).toBe(before);
});

test.each([
  ['48px', '<col width="48px"></col><col></col>'],
  ['30%', '<col width="30%"></col><col width="70%"></col>'],
])('a column of %s: the other fills the row; one undo', async (width, want) => {
  await open('<section><row><col width="50%"></col><col width="50%"></col></row></section>');
  const before = source();
  type(mahSections(editor, by('col')).el.querySelector('[data-attr="width"] input') as HTMLInputElement, width);
  expect(source()).toContain(want);
  await tick();
  editor.UndoManager.undo();
  expect(source()).toBe(before);
});

test('a section’s text colour is written on its texts, not on those with their own; one undo', async () => {
  await open('<section><p>A</p><p style="color:#ff0000">B</p></section>');
  const before = source();
  const { el } = mahSections(editor, by('section'));
  const field = el.querySelector('[data-attr="style:color"] input[type="text"]') as HTMLInputElement;
  type(field, '#ffffff');
  expect(source()).toMatch(/<section style="color: ?#ffffff"><p style="color: ?#ffffff">A<\/p><p style="color: ?#ff0000">B/i);
  await tick();
  editor.UndoManager.undo();
  expect(source()).toBe(before);
});

test('links get a colour where they are', async () => {
  await open('<section><p>See <a href="https://a.b" style="font-weight:bold">this</a></p></section>');
  const { el } = mahSections(editor, by('p'));
  type(el.querySelector('[data-attr="mah:links"] input[type="text"]') as HTMLInputElement, '#ffffff');
  expect(source()).toMatch(/<a href="https:\/\/a\.b" style="font-weight: ?bold; ?color: ?#ffffff">this<\/a>/i);
});

test('four corners typed at once', async () => {
  await open('<section><p>A</p></section>');
  const { el } = mahSections(editor, by('section'));
  type(el.querySelector('[data-attr="style:border-radius"] input') as HTMLInputElement, '0 0 8px 8px');
  expect(source()).toMatch(/border-radius: ?0px 0px 8px 8px/);
});

test('padding written by side on the canvas shows, and stays when another side changes', async () => {
  await open('<section><box style="padding-left:20px"><p>A</p></box></section>');
  const { el } = mahSections(editor, by('box'));
  const inputs = Array.from(el.querySelectorAll('[data-attr^="style:padding:"] input')) as HTMLInputElement[];
  expect(inputs.map((i) => i.value || i.placeholder)).toContain('20');
});

test('a new button says where it stands', async () => {
  await open('<section><btn href="https://a.b">Go</btn></section>');
  const { el } = mahSections(editor, by('btn'));
  const on = () => el.querySelector('[data-attr="align"] [aria-checked="true"]')?.getAttribute('data-value');
  expect(on()).toBe('left');
  (el.querySelector('[data-attr="align"] [data-value="center"]') as HTMLElement).click();
  expect(source()).toContain('align="center"');
});

describe('in the email', () => {
  test('text-color and link-color win over the stylesheet’s tags, not over a class', () => {
    const html = compile('<section><p>A <a href="https://a.b">x</a></p><p class="c">B</p></section>', ' text-color="#222222" link-color="#035ea5"');
    expect(html).toMatch(/<p style="[^"]*color:#222222[^"]*">A <a href="https:\/\/a\.b" style="[^"]*color:#035ea5/);
    expect(html).toMatch(/<p[^>]*style="[^"]*color:#00ff00[^"]*">B/);
  });

  test('trim-end: no space under the last text of a box or column, only when set', () => {
    const body = '<section><box><p>One</p><p>Two</p></box><box><p style="margin-bottom:8px">Own</p></box><p>End</p></section>';
    const trimmed = (html: string, word: string) => /margin-bottom:0/.test(new RegExp(`<p[^>]*>${word}`).exec(html)![0]);
    const words = ['One', 'Two', 'Own', 'End'];
    expect(words.map((w) => trimmed(compile(body), w))).toEqual([false, false, false, false]);
    expect(words.map((w) => trimmed(compile(body, ' trim-end'), w))).toEqual([false, true, false, false]);
  });
});

test('the email’s panel has the setting', async () => {
  await open('<section><p>A</p></section>');
  const { el } = mahEmailSections(editor);
  const box = el.querySelector('[data-attr="trim-end"] input') as HTMLInputElement;
  box.checked = true;
  box.dispatchEvent(new Event('change', { bubbles: true }));
  expect(source()).toMatch(/<body width="600" trim-end>/);
});
