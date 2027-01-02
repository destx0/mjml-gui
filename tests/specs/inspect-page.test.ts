/** What `npm run bench:inspect` found in the Inspector, kept small: the email as a browser builds it decides, not as it is written. */
import { lookOf } from '../../src/inspect/cascade';
import { fixFor } from '../../src/inspect/inbox';
import { tryOn } from '../../src/inspect/live';
import { studioDoc } from '../../src/inspect/studioHost';
import type { INode } from '../../src/inspect/types';

const styleOf = (n: INode) => n.attrs.find((a) => a.name === 'style')?.value || '';
const page = (css: string, body: string) => `<html><head><style>${css}</style></head><body>${body}</body></html>`;
/** `drawn`: the body as the browser has it, `@` before the words of an element that is in the code. */
function open(css: string, body: string, drawn?: string) {
  const src = page(css, body);
  const first = studioDoc(src);
  const keyOf = (tag: string, n: number) => first.nodes.filter((x) => x.tag === tag)[n].key;
  const html = drawn && page(css, drawn.replace(/<(\w+)@(\d)/g, (_, tag, n) => `<${tag} data-el-path="${keyOf(tag, Number(n))}"`));
  const doc = html ? studioDoc(src, null, html) : first;
  const at = (tag: string, n = 0) => doc.nodes.filter((x) => x.tag === tag)[n];
  const look = (tag: string, n = 0, nth = 0) => lookOf(doc, at(tag, n), styleOf, () => true, nth);
  const wins = (name: string, tag: string, n = 0, nth = 0) => {
    const s = look(tag, n, nth).props.get(name)?.[0];
    return s && (s.browser ? 'browser' : s.attr || s.decl.value);
  };
  return { doc, src, at, look, wins };
}

describe('the page decides which rules apply', () => {
  test('the <tbody> a browser puts in', () => {
    const t = open('table > tr > td { color: red } tbody > tr > td { color: blue }', '<table><tr><td>A</td></tr></table>', '<table@0><tbody><tr@0><td@0>A</td></tr></tbody></table>');
    expect(t.wins('color', 'td')).toBe('blue');
    // Also without the page, as it is written.
    expect(open('table > tr > td { color: red } tbody > tr > td { color: blue }', '<table><tr><td>A</td></tr></table>').wins('color', 'td')).toBe('blue');
  });
  test('tags nobody closed', () => {
    const t = open('li li { color: red } li + li { color: blue }', '<ul><li>A<li>B</ul>');
    expect(t.wins('color', 'li', 1)).toBe('blue');
  });
  test('every row of a loop is its own', () => {
    const t = open('p:nth-child(2) { color: red }', '#foreach($r in $rows)<p>$r</p>#end', '<p@0>A</p><p@0>B</p>');
    expect([t.wins('color', 'p', 0, 0), t.wins('color', 'p', 0, 1)]).toEqual([undefined, 'red']);
  });
});

describe('who wins', () => {
  test('a browser’s own style beats an inherited one', () => {
    const t = open('td { color: red; font-weight: 400 }', '<table><tr><td><a href="#">Go</a><b>Bold</b></td></tr></table>');
    expect(t.wins('color', 'a')).toBe('browser');
    expect(t.wins('font-weight', 'b')).toBe('browser');
  });
  test(':where() counts for nothing', () => {
    expect(open('p { color: blue } :where(.a.b) { color: red }', '<p class="a b">x</p>').wins('color', 'p')).toBe('blue');
  });
  test('attributes that are styles', () => {
    const t = open('', '<table cellpadding="6"><tr><td><font size="5" face="Arial">x</font></td></tr></table>');
    expect(t.wins('padding', 'td')).toBe('cellpadding');
    expect(t.wins('font-size', 'font')).toBe('size');
  });
  test('Outlook’s own stylesheet is shown, and doesn’t count', () => {
    const src = '<html><head><!--[if mso]><style>p { color: red }</style><![endif]--><style>p { color: blue }</style></head><body><p>x</p></body></html>';
    const doc = studioDoc(src);
    const look = lookOf(doc, doc.nodes.find((n) => n.tag === 'p')!, styleOf, () => true);
    expect(look.props.get('color')![0].decl.value).toBe('blue');
    expect(look.applied.find((a) => a.rule.media.includes('[if mso]'))?.on).toBe(false);
  });
  test('a rule in an #if that isn’t taken doesn’t count', () => {
    const body = '<p>x</p>';
    const src = page('p { color: blue } #if($vip) p { color: red } #end', body);
    const key = studioDoc(src).nodes.find((n) => n.tag === 'p')!.key;
    const doc = studioDoc(src, null, page('p { color: blue }', `<p data-el-path="${key}">x</p>`));
    expect(lookOf(doc, doc.byKey.get(key)!, styleOf, () => true).props.get('color')![0].decl.value).toBe('blue');
  });
});

describe('rules as written', () => {
  test('the line is the rule’s, also where its selector is there twice', () => {
    const { doc } = open('\np { color: red }\n\n## a note\np { color: blue }\n', '<p>x</p>');
    expect(doc.rules.map((r) => r.place?.line)).toEqual([2, 5]);
  });
  test('Velocity in a value is part of it', () => {
    const { doc } = open('p { color: #if($a)red#{else}blue#end; margin: 0 }', '<p>x</p>');
    expect(doc.rules[0].decls.map((d) => d.name)).toEqual(['color', 'margin']);
  });
});

test('a value tried and taken back leaves nothing', () => {
  const p = document.createElement('p');
  tryOn([p], { color: 'red' })();
  expect(p.outerHTML).toBe('<p></p>');
});

test('a size in rem on the page itself is measured from 16px, not from itself', () => {
  document.documentElement.style.fontSize = '20px';
  const d = { name: 'font-size', value: '0.9rem', final: '0.9rem', important: false, off: false };
  expect([document.documentElement, document.body].map((el) => fixFor(d, [d], el)?.value)).toEqual(['14.4px', '18px']);
  document.documentElement.style.fontSize = '';
});
