import { describe, expect, test } from 'vitest';
import { type CompletionContext, completionsAt, mayComplete } from '../../src/codeEditor/completions';
import { addAttr, applyChanges, attrOf, removeAttr, setAttr, sourceTags, tagAround } from '../../src/codeEditor/sourceTags';
import { nameDiagnostics, tagActions } from '../../src/codeEditor/tagActions';
import { type LinkMaker, helpAt } from '../../src/codeEditor/tagHelp';
import type { CodeChange } from '../../src/codeEditor/sourceTags';
import { compileMahSource } from '../../src/mah/compile';
import { MAH_DEMO_FILES } from '../../src/mah/editor/demoFiles';
import { aboutComponent, usedValues } from '../../src/mah/editor/completionContext';
import { TAGS } from '../../src/mah/schema';

const ctx: CompletionContext = {
  components: [
    { name: 'IconCard', about: 'A card with an icon.', props: [{ name: 'icon', kind: 'image' }, { name: 'text', kind: 'text' }, { name: 'tone', kind: 'select', options: ['calm', 'loud'], default: 'calm' }], lists: [], areas: ['', 'footer'] },
  ],
  variables: [{ token: '$firstName' }],
  used: (tag, attr) => (tag === 'row' && attr === 'gap' ? ['20px', '16px'] : []),
  testValue: (path) => ({ firstName: { value: 'Sam <b>', from: 'Gold' }, items: { value: [1, 2, 3], from: 'Gold' } })[path as 'items'],
  imageUrl: (src) => (src === 'cid:logo' ? 'blob:logo' : ''),
};
/** `|` = the pointer. */
const split = (marked: string) => ({ src: marked.replace('|', ''), offset: marked.indexOf('|') });
const help = (marked: string, c = ctx) => {
  const { src, offset } = split(marked);
  const links: Record<string, CodeChange> = {};
  const link: LinkMaker = (text, change) => ((links[text.replace('&nbsp;', ' ')] = change), `[${text.replace('&nbsp;', ' ')}]`);
  const card = helpAt(src, offset, c, link);
  return { card, html: card?.parts.join('\n') || '', links, after: (name: string) => applyChanges(src, links[name].changes), src };
};
/** The code after a change, `|` = the cursor. */
const done = (src: string, c: CodeChange) => {
  const out = applyChanges(src, c.changes);
  return c.select ? `${out.slice(0, c.select[1])}|${out.slice(c.select[1])}` : out;
};

describe('tags of a source', () => {
  test('names, values, pairs and parents, half-typed too', () => {
    const tags = sourceTags('<!-- <x> --><row gap="8px" no-stack>\n<col><img src="a>b"></col></row><style>a<b{}</style><p cl');
    expect(tags.map((t) => (t.closing ? '/' : '') + t.name)).toEqual(['row', 'col', 'img', '/col', '/row', 'style', '/style', 'p']);
    const [row, col, img] = tags;
    expect(row.attrs.map((a) => [a.name, a.value])).toEqual([['gap', '8px'], ['no-stack', undefined]]);
    expect(img.attrs[0].value).toBe('a>b');
    expect(col.parent).toBe(row);
    expect(row.mate!.name).toBe('row');
    expect(tagAround(tags, col.mate!.start)?.name).toBe('col');
    expect(tagAround(tags, col.end)?.name).toBe('img');
  });

  test('attributes go in, change and come out, laid out like the others', () => {
    const src = '<row\n  gap="8px"\n  valign="top"\n></row>';
    const [row] = sourceTags(src);
    expect(done(src, addAttr(src, row, 'width', ''))).toBe('<row\n  gap="8px"\n  valign="top"\n  width="|"\n></row>');
    expect(applyChanges(src, setAttr(src, attrOf(row, 'gap')!, '16px').changes)).toContain('gap="16px"');
    expect(applyChanges(src, removeAttr(src, attrOf(row, 'valign')!).changes)).toBe('<row\n  gap="8px"\n></row>');
    const bare = '<img src=x />';
    expect(applyChanges(bare, addAttr(bare, sourceTags(bare)[0], 'width', '').changes)).toBe('<img src=x width="" />');
  });
});

describe('hover cards', () => {
  test('a tag: what it does here, what it has, what can be added', () => {
    const h = help('<body stack-at="480px"><r|ow gap="16px"></row></body>');
    expect(h.html).toContain('Stacks below 480px, set on &lt;body&gt;.');
    expect(h.html).toContain('<code>gap</code> 16px');
    expect(h.links['+ gap']).toBeUndefined();
    expect(h.after('+ no-stack')).toContain('<row gap="16px" no-stack>');
    expect(done(h.src, h.links['+ valign'])).toContain('<row gap="16px" valign="|">');
    expect(h.links['+ valign'].suggest).toBe(true);
    expect(help('<body><ro|w stack-at="300"></row></body>').html).toContain('Stacks below 300px, set here.');
    expect(help('<r|ow no-stack></row>').html).toContain('Stays side by side on phones.');
    expect(help('<r|ow></row>').html).toContain('at the width the email sets');
    // What would do nothing there isn't offered.
    const still = help('<r|ow no-stack></row>').links;
    expect(['+ gap', '+ stack-at', '+ fluid', '+ tablet-at'].filter((n) => still[n])).toEqual(['+ gap']);
    // The closing tag tells the same.
    expect(help('<row></ro|w>').after('+ gap')).toBe('<row gap=""></row>');
  });

  test('a component: its note, required props first, all of them in one go', () => {
    const h = help('<Icon|Card />');
    expect(h.html).toContain('A card with an icon.');
    expect(h.html).toContain('into=&quot;footer&quot;');
    expect(done(h.src, h.links['Add all required'])).toBe('<IconCard icon="|" text="" />');
    expect(h.links['Others…']).toBeUndefined();
  });

  test('an attribute: its values, those of the project too, and out again', () => {
    const h = help('<row g|ap="16px"></row>');
    expect(h.html).toContain('<b>16px</b>');
    expect(h.after('20px')).toBe('<row gap="20px"></row>');
    expect(h.after('Remove')).toBe('<row></row>');
    expect(help('<row flu|id></row>').after('Turn off')).toBe('<row></row>');
    expect(help('<IconCard to|ne="calm" />').after('loud')).toBe('<IconCard tone="loud" />');
    expect(help('<IconCard ic|on="x" />').links.Remove).toBeUndefined();
    expect(help('<p class="le|ad">').card).toBeNull();
    expect(help('<IconCard cla|ss="x" />').card).toBeNull();
  });

  test('variables, props and pictures', () => {
    expect(help('<p>Hi ${first|Name}</p>').html).toContain('<code>Sam &lt;b&gt;</code> in “Gold”');
    expect(help('<p>$ite|ms</p>').html).toContain('a list of 3');
    expect(help('<p>$no|pe</p>').html).toContain('No value in the test data');
    expect(help('<p>{{ti|tle | Hello}}</p>').html).toContain('Not set: <code>Hello</code>');
    expect(help('<img src="cid:lo|go">').card!.image).toBe('blob:logo');
    expect(help('<img src="cid:no|ne">').html).toContain('No picture called');
    expect(help('<p>plain te|xt</p>').card).toBeNull();
    expect(help('<!-- <ro|w> -->').card).toBeNull();
  });

  test('nothing written in the code reaches the hover as HTML', () => {
    expect(help('<row g|ap="<img src=x onerror=a()>"></row>').html).not.toContain('<img');
    expect(help('<ro|w gap="<img src=x>\n\n[a](command:b)"></row>').html).not.toMatch(/<img|\n\n/);
  });
});

describe('Ctrl+. actions', () => {
  const act = (marked: string, title: string) => {
    const { src, offset } = split(marked);
    const a = tagActions(src, offset, ctx).find((x) => x.title === title);
    return a && done(src, a.change);
  };
  const row = '<body>\n  <row>\n    <col>a|</col>\n  </row>\n</body>';

  test('rows', () => {
    expect(act(row, 'Add a column')).toBe('<body>\n  <row>\n    <col>a</col>\n    <col>|</col>\n  </row>\n</body>');
    expect(act('<ro|w></row>', 'Add a column')).toBe('<row>\n  <col>|</col></row>');
    expect(act(row, 'Stack without media queries (fluid)')).toContain('<row fluid|>');
    expect(act('<ro|w dir="rtl"></row>', 'Show the columns in their order on desktop')).toBe('<row|></row>');
  });

  test('wrapping keeps the layout, and leaves what can’t move', () => {
    expect(act('<body>\n  <p|>\n    a\n  </p>\n</body>', 'Wrap in <box>')).toBe('<body>\n  |<box>\n    <p>\n      a\n    </p>\n  </box>\n</body>');
    expect(act('<body>\n  <p|>a</p>\n</body>', 'Wrap in #if')).toBe('<body>\n  #if(|)\n    <p>a</p>\n  #end\n</body>');
    expect(act(row, 'Wrap in <box>')).toBeUndefined();
    expect(act('<head><tit|le>a</title></head>', 'Wrap in <box>')).toBeUndefined();
  });

  test('a component gets the props it needs', () => {
    expect(act('<Icon|Card icon="a" />', 'Add the props it needs')).toBe('<IconCard icon="a" text="|" />');
    expect(act('<Icon|Card icon="a" text="b" />', 'Add the props it needs')).toBeUndefined();
  });
});

describe('misspelled names', () => {
  const fixed = (src: string) => {
    const [d] = nameDiagnostics(src, ctx);
    return d && applyChanges(src, [{ start: d.start, end: d.end, text: d.fix!.text }, ...(d.fix!.also || [])]);
  };
  test('an attribute, a tag with its closing one, a component', () => {
    expect(fixed('<row gpa="16px"></row>')).toBe('<row gap="16px"></row>');
    expect(fixed('<setcion>a</setcion>')).toBe('<section>a</section>');
    expect(fixed('<IconCrd />')).toBe('<IconCard />');
    expect(fixed('<IconCard txt="a" />')).toBe('<IconCard text="a" />');
  });

  test('quiet about what is right, or not close', () => {
    ['<table cellpadding="0" bgcolor="#fff"><tr><td nowrap></td></tr></table>', '<center><font color="red">a</font></center>', '<row data-gap="1" foo="2"></row>', '<p x="1">', '<p #if($a) class="b"#end>'].forEach((s) => expect(nameDiagnostics(s, ctx), s).toEqual([]));
  });

  test('every ready-made file', () => {
    Object.entries(MAH_DEMO_FILES).filter(([p]) => p.endsWith('.mah')).forEach(([p, src]) => expect(nameDiagnostics(src as string, {}), p).toEqual([]));
  });
});

describe('completions', () => {
  const at = (marked: string, c = ctx) => {
    const { src, offset } = split(marked);
    const res = completionsAt(src, offset, c);
    return { items: res?.items || [], labels: (res?.items || []).slice().sort((a, b) => (a.rank ?? 5) - (b.rank ?? 5)).map((i) => i.label), typed: res ? src.slice(res.from, offset) : null, may: mayComplete(src, offset) };
  };

  test('Velocity: blocks, and what belongs to the open one first', () => {
    expect(at('<body>\n  #|\n</body>')).toMatchObject({ may: true, typed: '#' });
    expect(at('<body>\n  #|\n</body>').items.find((i) => i.label === '#if')!.insert).toBe('#if($1)\n\t$0\n#end');
    expect(at('<p>a #i|</p>').items.find((i) => i.label === '#if')!.insert).toBe('#if($1)$0#end');
    expect(at('#if($a)\n#|').labels.slice(0, 3)).toEqual(['#end', '#else', '#elseif']);
    // Picked one step in, they go back under the #if.
    expect(at('  #if($a)\n    #|').items.slice(0, 4).map((i) => i.outdent)).toEqual([2, 2, 2, undefined]);
    expect(at('#foreach($a in $b)\n#|').labels.slice(0, 2)).toEqual(['#end', '#if']);
    expect(at('<p>Order #|</p>').may).toBe(false);
    expect(at('<p>#if(|)</p>')).toMatchObject({ may: true, labels: ['$firstName'] });
    expect(at('<p class="a #i|">').labels).toContain('#if');
    expect(at('<p style="color:#e|">').labels).not.toContain('#end');
    expect(at('<body>\n #|').items.find((i) => i.label === '#foreach')!.insert).toContain('\\$${1:item} in \\$${2:items}');
  });

  test('numbers get a unit; the project’s values come before the usual ones', () => {
    expect(at('<row gap="12|">').labels[0]).toBe('12px');
    expect(at('<col width="40|">').labels.slice(0, 2)).toEqual(['40px', '40%']);
    expect(at('<row gap="|">').labels).toEqual(['20px', '16px', '8px', '24px']);
    expect(at('<img width="60|">').labels).toEqual([]);
    expect(at('<p style="font-size:15|">').labels[0]).toBe('15px');
    expect(at('<p style="line-height:2|">').labels).not.toContain('2px');
  });

  test('attributes that contradict what is there aren’t offered', () => {
    const { labels } = at('<row no-stack |>');
    expect(labels).toContain('gap');
    expect(labels).not.toContain('stack-at');
    expect(at('<row |>').items[0].label).toBe('gap');
    expect(at('<row stack-on="mobile" |>').labels).toContain('tablet-at');
  });

  test('CSS an inbox doesn’t take comes last, and says so', () => {
    const c = { ...ctx, cssSupport: (p: string) => (p === 'box-shadow' ? { ok: false, text: 'Not in Outlook', missing: true } : { ok: true, text: '', missing: false }) };
    const box = at('<p style="|">', c).items.find((i) => i.label === 'box-shadow')!;
    expect(box).toMatchObject({ detail: 'Not in Outlook', rank: 3 });
  });

  test('every variant is a document the compiler takes', () => {
    const plain = (s: string) => s.replace(/\$\{\d+:([^}]*)\}|\$\{?\d+\}?/g, '$1');
    Object.entries(TAGS).forEach(([name, t]) =>
      t.variants?.forEach((v) => {
        const res = compileMahSource(`<body><${name}${plain(v.snippet)}</body>`, { path: 'emails/a.mah', host: { readFile: () => undefined } });
        expect(res.diagnostics.filter((d) => d.level === 'error' || /unknown|outside|attr|fluid/.test(d.code)), v.label).toEqual([]);
      }),
    );
    expect(at('<|').labels).toEqual(expect.arrayContaining(['row', 'row 3 columns', 'btn full on phones']));
    expect(at('<head><|</head>').labels.slice(0, 4).sort()).toEqual(['link', 'meta', 'style', 'title']);
  });

  test('every example compiles', () => {
    Object.entries(TAGS).filter(([n, t]) => t.example && n !== 'body').forEach(([name, t]) => {
      const src = name === 'col' ? `<row>${t.example}</row>` : t.example!;
      const res = compileMahSource(src, { path: 'emails/a.mah', host: { readFile: () => undefined } });
      expect(res.diagnostics, name).toEqual([]);
    });
  });
});

test('what the project says: component notes, values in use', () => {
  expect(aboutComponent('<!-- A card. -->\n<box></box>')).toBe('A card.');
  expect(aboutComponent('<!-- mah-ignore css-gap --><box></box>')).toBe('');
  expect(usedValues({ 'a.mah': '<row gap="8px"></row><row gap="16px"></row>', 'b.mah': '<row gap="16px"></row><row gap="$x"></row>', 'c.scss': 'gap' }, 'row', 'gap')).toEqual(['16px', '8px']);
});
