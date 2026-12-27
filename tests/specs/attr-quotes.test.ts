/** A value with quotes in it comes back from the source as it was: attributes, props, styles. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { mahSections } from '../../src/mah/editor/inspector';
import { type MahElement, el } from '../../src/mah/ast';
import { escapeQuotes, printAttr, readableValue } from '../../src/mah/attrText';
import { printMah } from '../../src/mah/format';
import { loadMahSource, readMah } from '../../src/mah/editor';
import { readAttr, setAttrs } from '../../src/mah/editor/attrs';
import { parseMah } from '../../src/mah/parse';

const print = (name: string, value: string, tag = 'Product') => printMah([{ ...el(tag, [{ name, value }]), selfClosing: true }], { source: true });
const back = (src: string) => {
  const { doc, diagnostics } = parseMah(src);
  expect(diagnostics).toEqual([]);
  return (doc.children[0] as MahElement).attrs;
};

describe('print → parse → print', () => {
  test.each([
    [`It's 5" wide`, `name="It's 5&quot; wide"`],
    [`Bird's 12" cup of coffee`, `name="Bird's 12&quot; cup of coffee"`],
    [`It's`, `name="It's"`],
    [`5" wide`, `name='5" wide'`],
    [`plain`, `name="plain"`],
    [`#if($a == "x")on#end`, `name='#if($a == "x")on#end'`],
    [`It's $u.get("x")`, `name="It's $u.get("x")"`],
    [`5" of $u.get('x')`, `name='5" of $u.get('x')'`],
    [`It's 5" of $u.get("x")`, `name="It's 5&quot; of $u.get("x")"`],
    [`#if($a == 'b')It's 5"#end`, `name="#if($a == 'b')It's 5&quot;#end"`],
  ])('%s', (value, written) => {
    const src = print('name', value);
    expect(src).toBe(`<Product ${written} />\n`);
    const attrs = back(src);
    // Nothing was lost, and no other attribute came of it.
    expect(attrs.map((a) => a.name)).toEqual(['name']);
    expect(readableValue(attrs[0].value!)).toBe(value);
    expect(printMah(parseMah(src).doc, { source: true })).toBe(src);
  });

  test('a style keeps its strings, in the other quotes', () => {
    expect(printAttr('style', `font-family: "Segoe UI", 'Arial'`)).toBe(`style="font-family: 'Segoe UI', 'Arial'"`);
  });
  test('in a text too', () => {
    const src = printMah([{ ...el('p'), children: [{ ...el('img', [{ name: 'alt', value: `It's 5" wide` }]) }, { type: 'text', value: ' x' }] }], { source: true });
    expect(src).toBe(`<p><img alt="It's 5&quot; wide"> x</p>\n`);
  });
  test('quotes of Velocity stay', () => expect(escapeQuotes('5" $u.get("x")')).toBe('5&quot; $u.get("x")'));
});

test('read as people write it; what would mean something else stays as it is', () => {
  expect(readableValue('It&apos;s 5&quot; &amp; 6&#34; &lt; 7 &gt; 1')).toBe(`It's 5" & 6" < 7 > 1`);
  ['&amp;nbsp;', '&nbsp;', '&lt;b&gt;', '&copy;'].forEach((raw) => expect(readableValue(raw)).toBe(raw));
  expect(readableValue('https://a.test/?a=1&amp;b=2')).toBe('https://a.test/?a=1&b=2');
});

describe('in Design', () => {
  let editor: Editor;
  beforeEach(() => {
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
  });
  afterEach(() => editor.destroy());
  const FILES = { 'components/Product.mah': '<box>\n  <p>{{name | Tea}}</p>\n</box>\n' };
  const load = (src: string) => loadMahSource(editor, { path: 'emails/A.mah', src, files: { ...FILES } });
  const at = (tag: string) => editor.getWrapper()!.components().models.flatMap((c) => [c, ...c.components().models]).find((c) => c.get('mahTag') === tag) as Component;
  const field = (cmp: Component, name: string) => mahSections(editor, cmp).el.querySelector<HTMLInputElement>(`[data-attr="${name}"] input`)!;

  test.each([['Product', 'name'], ['img', 'alt']])('%s %s: typed, saved, opened again', (tag, name) => {
    const value = `It's 5" wide`;
    load(`<body>\n  <box>\n    ${tag === 'img' ? '<img src="cid:a" alt="" width="10" height="10">' : '<Product />'}\n  </box>\n</body>\n`);
    const input = field(at(tag), name);
    input.value = value;
    input.dispatchEvent(new Event('change'));
    const saved = readMah(editor);
    expect(saved).toContain(`${name}="It's 5&quot; wide"`);
    load(saved);
    expect(field(at(tag), name).value).toBe(value);
    expect(readAttr(at(tag), name)).toBe(value);
    expect(readMah(editor)).toBe(saved);
  });

  test('a style with a quoted font survives another change to it', () => {
    load('<body>\n  <box>\n    <p style="font-family: &quot;Segoe UI&quot;, Arial; color: red">Hi</p>\n  </box>\n</body>\n');
    setAttrs(at('p'), { 'style:color': 'blue' });
    expect(readMah(editor)).toContain(`style='font-family:"Segoe UI", Arial;color:blue'`);
  });
});
