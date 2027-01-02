import { describe, expect, it } from 'vitest';
import { add, parseTyped, remove, setName, setValue, toggle, withSide } from '../../src/inspect/edits';
import { lookOf } from '../../src/inspect/cascade';
import { plainSheet, readDecls, readRules } from '../../src/inspect/sheets';
import { sourceTree, treeTest, refOf } from '../../src/inspect/sourceTree';
import { rowsOf } from '../../src/inspect/tree';
import type { InspectDoc, SourceEdit } from '../../src/inspect/types';
import { scanSource } from '../../src/htmlTools/devtools/sourceTag';
import { stylePieces } from '../../src/mah/styles';

const apply = (src: string, e: SourceEdit) => src.slice(0, e.start) + e.text + src.slice(e.end);

const studio = (src: string): InspectDoc => {
  const index = scanSource(src);
  const { roots, nodes } = sourceTree(index);
  const rules = readRules(index.styles.map((s) => plainSheet('', src.slice(s.start, s.end), s.start)), () => src);
  return { roots, nodes, byKey: new Map(nodes.map((n) => [n.key, n])), rules, mediaWins: false, test: treeTest(roots), file: () => src };
};
const styleOf = (n: any) => n.attrs.find((a: any) => a.name === 'style')?.value || '';

describe('stylesheets as rules', () => {
  const src = `@import "tokens.css";
.card { color: var(--navy);
  /* margin: 0; */
  background: url(https://x.y/a.png);
}
@media (max-width: 600px) { .card { color: red; } }
`;
  const files: Record<string, string> = { 'styles/tokens.css': ':root { --navy: #303940; }\n.note { color: blue; }\n', 'styles/phone.css': '.note { color: green; }', 'styles/system.css': src + '@import "phone.css" (max-width: 500px);' };
  const sheets = stylePieces('styles/system.css', { readFile: (p) => files[p] }).map((p) => plainSheet(p.path, p.css, p.at, p.media));
  const rules = readRules(sheets, (p) => files[p], (v) => v.replace('var(--navy)', '#303940'));
  const by = (sel: string, media = 0) => rules.find((r) => r.selector === sel && r.media.length === media)!;

  it('shows values as written, with what they come to', () => {
    const r = by('.card');
    expect(r.decls.map((d) => [d.name, d.value, d.final, d.off])).toEqual([
      ['color', 'var(--navy)', '#303940', false],
      ['margin', '0', undefined, true],
      ['background', 'url(https://x.y/a.png)', 'url(https://x.y/a.png)', false],
    ]);
    expect(r.place).toMatchObject({ path: 'styles/system.css', line: 2 });
    expect(apply(src, setValue(r.decls[0], 'red'))).toBe(src.replace('color: var(--navy);', 'color: red;'));
    expect(apply(src, setName(r.decls[0], 'fill', src))).toBe(src.replace('color: var(--navy);', 'fill: var(--navy);'));
  });
  it('knows the file a rule is imported from', () => {
    expect(by('.note')).toMatchObject({ place: { path: 'styles/tokens.css', line: 2 }, decls: [{ value: 'blue' }] });
    expect(by('.note', 1)).toMatchObject({ media: ['(max-width: 500px)'], place: { path: 'styles/phone.css', line: 1 } });
  });
  it('keeps rules in @media apart', () => {
    expect(by('.card', 1).decls[0]).toMatchObject({ name: 'color', value: 'red' });
    expect(by('.card', 1).block).toBeTruthy();
  });
});

describe('edits', () => {
  const block = (s: string) => ({ start: s.indexOf('{') + 1, end: s.lastIndexOf('}') });
  const decls = (s: string) => readDecls(s.slice(block(s).start, block(s).end), block(s).start);
  it('adds as the rule is written', () => {
    const many = '.a {\n  color: red;\n  margin: 0\n}\n';
    expect(apply(many, add([{ name: 'x', value: '1' }], many, block(many), decls(many)))).toBe('.a {\n  color: red;\n  margin: 0;\n  x: 1;\n}\n');
    expect(apply(many, add([{ name: 'x', value: '1' }, { name: 'y', value: '2' }], many, block(many), decls(many), decls(many)[0]))).toBe('.a {\n  color: red;\n  x: 1;\n  y: 2;\n  margin: 0\n}\n');
    const one = '.a { color: red }';
    expect(apply(one, add([{ name: 'x', value: '1' }], one, block(one), decls(one)))).toBe('.a { color: red; x: 1; }');
    const none = '.a {}';
    expect(apply(none, add([{ name: 'x', value: '1' }], none, block(none), []))).toBe('.a { x: 1; }');
    const lines = '  .a {\n  }';
    expect(apply(lines, add([{ name: 'x', value: '1' }], lines, block(lines), []))).toBe('  .a {\n    x: 1;\n  }');
    expect(apply('', add([{ name: 'x', value: '1' }], '', { start: 0, end: 0 }, []))).toBe('x: 1;');
    const css = 'color:red';
    expect(apply(css, add([{ name: 'x', value: '1' }], css, { start: 0, end: css.length }, readDecls(css)))).toBe('color:red; x: 1;');
  });
  it('removes with the line, turns off and on again', () => {
    const many = '.a {\n  color: red;\n  margin: 0;\n}\n';
    const d = decls(many);
    expect(apply(many, remove(d[0], many, block(many)))).toBe('.a {\n  margin: 0;\n}\n');
    const css = 'color: red; margin: 0';
    const all = { start: 0, end: css.length };
    expect(apply(css, remove(readDecls(css)[0], css, all))).toBe('margin: 0');
    expect(apply(css, remove(readDecls(css)[1], css, all))).toBe('color: red;');
    const off = apply(many, toggle(d[1], many));
    expect(off).toBe('.a {\n  color: red;\n  /* margin: 0; */\n}\n');
    expect(decls(off)[1]).toMatchObject({ name: 'margin', off: true });
    expect(apply(off, toggle(decls(off)[1], off))).toBe(many);
  });
  it('reads what is pasted', () => {
    expect(parseTyped('.x {\n color: red;\n background: url(data:a;b) !important\n}')).toEqual([
      { name: 'color', value: 'red', important: false },
      { name: 'background', value: 'url(data:a;b)', important: true },
    ]);
    expect(parseTyped('red')).toBeUndefined();
  });
  it('changes one side', () => {
    expect(withSide('8px 16px', 'left', '4px')).toBe('8px 16px 8px 4px');
    expect(withSide('8px', 'top', '0')).toBe('0 8px 8px');
    expect(withSide('8px 16px 8px 4px', 'left', '16px')).toBe('8px 16px');
    expect(withSide('var(--a) calc(1px + 2px)', 'top', '1px')).toBe('1px calc(1px + 2px) var(--a)');
  });
});

const EMAIL = `<html><head><style>
.cta { color: red; padding: 4px 8px; }
td.cta { color: blue }
a:hover { color: green }
@media (max-width:600px) { .cta { padding: 0 !important; } }
</style></head><body style="font-size: 16px; margin: 0">
<table width="100%"><tr><td bgcolor="#fff" class="cta" style="padding-left:2px">Hello $name</td></tr></table>
#if($vip)
<p>Gold</p>
#else
<p class="cta">Plain <a href="#">more</a></p>
#end
<!--[if mso]><table><tr><td>Only Outlook</td></tr></table><![endif]-->
#foreach($r in $rows)<table><tr>#if($r.x)<td class="a">#else<td class="b">#end x</td></tr></table>#end
</body></html>`;

describe('the tree and why', () => {
  const doc = studio(EMAIL);
  const find = (f: (n: any) => boolean) => doc.nodes.find(f)!;
  it('has conditions as branches, and layout tables in one row', () => {
    const body = find((n) => n.tag === 'body');
    expect(body.children.map((n) => n.tag)).toEqual(['table', '#if($vip)', '#else', '[if mso]', '#foreach($r in $rows)']);
    const rows = rowsOf(doc.roots, new Set(doc.nodes.map((n) => n.key)));
    expect(rows.slice(0, 5).map((r) => [...r.shell.map((s) => s.tag), r.node.tag].join('>') + (r.node.text && ` ${r.node.text}`))).toEqual(['html', 'body', 'table>tr>td Hello $name', '#if($vip)', 'p Gold']);
    const cell = find((n) => n.text === 'Hello $name');
    expect(EMAIL.slice(refOf(cell).start, refOf(cell).start + 11)).toBe('<td bgcolor');
  });
  it('knows who wins', () => {
    const cell = find((n) => n.text === 'Hello $name');
    const wide = lookOf(doc, cell, styleOf, () => false);
    expect(wide.applied.map((a) => `${a.node.tag} ${a.rule.selector}`)).toEqual(['td ', 'td td.cta', 'td .cta', 'td .cta', 'body ']);
    expect(wide.props.get('color')!.map((s) => s.decl.value)).toEqual(['blue', 'red']);
    expect(wide.props.get('background-color')![0].attr).toBe('bgcolor');
    expect(wide.props.get('font-size')![0].by.inherited).toBe(true);
    expect(wide.props.get('padding')!.map((s) => s.decl.name)).toEqual(['padding-left', 'padding']);
    expect([...wide.beaten].map(([d, by]) => `${d.value}<${by.decl.value}`)).toEqual(['red<blue']);
    expect(wide.applied[2].uses).toBe(2);
    const phone = lookOf(doc, cell, styleOf, () => true);
    expect(phone.props.get('padding-left')![0].decl.value).toBe('0');
  });
  it('shows what is only for :hover, without counting it', () => {
    const look = lookOf(doc, find((n) => n.tag === 'a'), styleOf, () => false);
    expect(look.applied.some((a) => a.state === ':hover')).toBe(true);
    // A link is the browser's blue, whatever is around it.
    expect(look.props.get('color')!.map((s) => s.browser || s.decl.value)).toEqual([true, 'red']);
  });
});
