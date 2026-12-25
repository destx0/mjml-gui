/** Conditions stay conditions after saving and opening again, whatever is around them. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { formatMah, parseMah } from '../../src/mah';
import type { MahNode } from '../../src/mah/ast';
import { nodePositions } from '../../src/mah/parse';
import { loadMahSource } from '../../src/mah/editor';
import { T } from '../../src/mah/editor/convert';

const kinds = (src: string) => {
  const out: string[] = [];
  const walk = (n: MahNode) => (n.type === 'element' ? (out.push(`<${n.name}`), n.children.forEach(walk)) : (n.type === 'directive' || n.value.trim()) && out.push(`${n.type === 'directive' ? '' : '"'}${n.value.trim()}`));
  parseMah(src).doc.children.forEach(walk);
  return out.join(' ');
};

test.each(['body', 'section', 'box', 'col', 'IconCard'])('saved in one line in a %s, they are still read', (tag) => {
  const src = `<${tag}>#if($a.is(")"))#if($b) #end#else#end<img src="x">#foreach($i in $l)<p>#if is a word</p>#end</${tag}>`;
  expect(kinds(src)).toBe(`<${tag} #if($a.is(")")) #if($b) #end #else #end <img #foreach($i in $l) <p "#if is a word #end`);
  const once = formatMah(src);
  expect(once.split('\n').slice(1, 4)).toEqual(['  #if($a.is(")"))', '    #if($b)', '    #end']);
  expect(formatMah(once)).toBe(once);
});

test('words between them keep them where they are', () => {
  for (const src of ['<p>#if($a)<b>x</b>#end</p>\n', '<col>#if($a)Hello#end</col>\n', '<section>see #end</section>\n']) expect(formatMah(src)).toBe(src);
});

test('their places in the file are known', () => {
  const src = '<body>#if($a)#end<img src="x"></body>';
  const body = parseMah(src, { positions: true }).doc.children[0] as any;
  expect(body.children.slice(0, 2).map((n: any) => src.slice(nodePositions.get(n)!.start, nodePositions.get(n)!.end))).toEqual(['#if($a)', '#end']);
});

describe('from the canvas', () => {
  let editor: Editor;
  beforeAll(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', storageManager: false, plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));
  afterAll(() => editor.destroy());
  const open = (src: string) => loadMahSource(editor, { path: 'emails/T.mah', src, files: {} });
  const lines = () => editor.getWrapper()!.components().models.filter((c: Component) => c.get('type') === T.directive).map((c: Component) => c.get('mahValue'));

  test.each([
    ['only a picture', '<img src="x" alt="">'], ['nothing', ''], ['a link', '<a href="#">x</a>'], ['a text', '<p>x</p>'], ['words of its own', 'loose words'],
  ])('beside %s: saved and opened again', (_name, inner) => {
    open(`<body>${inner}</body>`);
    const add = (mahValue: string, at?: number) => editor.getWrapper()!.components().add({ type: T.directive, mahValue } as any, at === undefined ? {} : { at });
    ['#if($a)', '#end', '#if($b)', '#end'].forEach((code, i) => add(code, i));
    ['#if($c)', '#end'].forEach((code) => add(code));
    const all = ['#if($a)', '#end', '#if($b)', '#end', '#if($c)', '#end'];
    const src = String(editor.runCommand(cmdGetSource));
    open(src);
    expect(lines()).toEqual(all);
    expect(String(editor.runCommand(cmdGetSource))).toBe(src);
  });
});
