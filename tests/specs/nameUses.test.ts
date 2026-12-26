import { readFileSync, readdirSync } from 'node:fs';
import { type Files, classUses, nameAt, renameEverywhere, renameProblem, usesOfName } from '../../src/codeEditor/nameUses';

const files: Files = {
  'emails/A.mah': '<body>\n<Card title="Hi" tone="card" class="card big"><p class="card #if($a)big#end card-$x x{{b}}">a</p></Card>\n<include src="../components/Card.mah" title="b">\n<List><item title="x" /></List>\n<p title="card">.card Card</p>\n<!-- <Card /> -->\n</body>',
  'components/Card.mah': '<style>.card > p { color: red }</style>\n<box class="{{tone | card}} x-{{kind:select(card,big)|card}}"><p>{{title | Card}} {{ title }}</p><content /></box>',
  'components/List.mah': '<each><Card title="{{title}}" /></each>',
  'styles/a.scss': '@use "b.card";\n// .card\n.card { &.big { margin: math.div(1px, 2); @include sys.card; } }\n.card-body, p.card:hover { @extend .card; background: url(x.card) }\n.m-#{$i} { a: 1.5em }',
};
const at = (path: string, text: string, nth = 0) => {
  let i = -1;
  for (let n = 0; n <= nth; n++) i = files[path].indexOf(text, i + 1);
  return nameAt(files, path, i + 1);
};
const count = (kind: 'component' | 'prop' | 'class', name: string, component?: string) => usesOfName(files, { kind, name, component }).reduce<Record<string, number>>((n, u) => ({ ...n, [u.path]: (n[u.path] || 0) + 1 }), {});

describe('names across the project', () => {
  test('what is at a place', () => {
    expect(at('emails/A.mah', 'Card')).toMatchObject({ kind: 'component', name: 'Card', component: 'components/Card.mah' });
    expect(at('emails/A.mah', 'Card.mah')).toMatchObject({ kind: 'component', name: 'Card' });
    expect(at('emails/A.mah', 'title')).toMatchObject({ kind: 'prop', name: 'title', component: 'components/Card.mah' });
    expect(at('emails/A.mah', 'title', 2)).toMatchObject({ kind: 'prop', component: 'components/List.mah' });
    expect(at('emails/A.mah', 'big')).toMatchObject({ kind: 'class', name: 'big' });
    expect(at('components/Card.mah', 'title')).toMatchObject({ kind: 'prop', component: 'components/Card.mah' });
    expect(at('components/List.mah', 'title', 1)).toMatchObject({ kind: 'prop', component: 'components/List.mah' });
    expect(at('styles/a.scss', 'big')).toMatchObject({ kind: 'class', name: 'big' });
    for (const [path, text, n] of [['emails/A.mah', '<body', 0], ['emails/A.mah', 'title="card"', 0], ['emails/A.mah', 'Hi', 0], ['emails/A.mah', '<Card />', 0], ['styles/a.scss', 'math.div', 0]] as const) expect([text, at(path, text, n)]).toEqual([text, null]);
  });

  test('every use', () => {
    expect(count('component', 'Card', 'components/Card.mah')).toEqual({ 'emails/A.mah': 3, 'components/List.mah': 1 });
    expect(count('prop', 'title', 'components/Card.mah')).toEqual({ 'components/Card.mah': 2, 'emails/A.mah': 2, 'components/List.mah': 1 });
    expect(count('prop', 'title', 'components/List.mah')).toEqual({ 'components/List.mah': 1, 'emails/A.mah': 1 });
    // The rule, the class, the prop that becomes one, its default; not half names, text or comments.
    expect(count('class', 'card')).toEqual({ 'emails/A.mah': 3, 'components/Card.mah': 2, 'styles/a.scss': 3 });
    expect(count('class', 'big')).toEqual({ 'emails/A.mah': 2, 'styles/a.scss': 1 });
    const all = classUses(files);
    expect([all.get('card')!.uses.length, all.get('card')!.rules.length]).toEqual([4, 4]);
  });

  test('renaming', () => {
    const cls = renameEverywhere(files, { kind: 'class', name: 'card' }, 'tile');
    expect(cls['emails/A.mah']).toContain('<Card title="Hi" tone="tile" class="tile big"><p class="tile #if($a)big#end card-$x x{{b}}">');
    expect(cls['emails/A.mah']).toContain('<p title="card">.card Card</p>');
    expect(cls['components/Card.mah']).toContain('<style>.tile > p { color: red }</style>\n<box class="{{tone | tile}} x-{{kind:select(card,big)|card}}">');
    expect(cls['styles/a.scss']).toBe(files['styles/a.scss'].replace('\n.card {', '\n.tile {').replace('p.card:', 'p.tile:').replace('@extend .card', '@extend .tile'));

    const card = renameEverywhere(files, { kind: 'component', name: 'Card', component: 'components/Card.mah' }, 'Tile');
    expect(card['components/Card.mah']).toBeUndefined();
    expect(card['components/Tile.mah']).toBe(files['components/Card.mah']);
    expect(card['emails/A.mah']).toContain('</p></Tile>\n<include src="../components/Tile.mah"');
    expect(card['components/List.mah']).toBe('<each><Tile title="{{title}}" /></each>');

    const prop = renameEverywhere(files, { kind: 'prop', name: 'title', component: 'components/Card.mah' }, 'heading');
    expect(prop['components/Card.mah']).toContain('<p>{{heading | Card}} {{ heading }}</p>');
    expect(prop['components/List.mah']).toBe('<each><Card heading="{{title}}" /></each>');
    expect(prop['emails/A.mah']).toContain('<List><item title="x" /></List>');
  });

  test('names it can not have', () => {
    const card = { kind: 'component', name: 'Card', component: 'components/Card.mah' } as const;
    const title = { kind: 'prop', name: 'title', component: 'components/Card.mah' } as const;
    expect(renameProblem(files, card, 'List')).toMatch('already');
    expect(renameProblem(files, card, 'my card')).toMatch('capital');
    expect(renameProblem(files, card, 'Tile')).toBeUndefined();
    expect(renameProblem(files, title, 'tone')).toMatch('already');
    expect(renameProblem(files, title, 'a b')).toMatch('letters');
    expect(renameProblem(files, title, 'heading')).toBeUndefined();
    expect(renameProblem(files, { kind: 'class', name: 'card' }, 'big')).toMatch('already');
    expect(renameProblem(files, { kind: 'class', name: 'm-1' }, 'gap')).toMatch('Sass');
    expect(renameProblem(files, { kind: 'class', name: 'card' }, 'tile')).toBeUndefined();
  });

  test('there and back gives the same files, in the examples too', () => {
    for (const dir of ['examples/nest-retirement', 'examples/little-wren']) {
      const all: Files = Object.fromEntries(['emails', 'components', 'styles'].flatMap((sub) => readdirSync(`${dir}/${sub}`).filter((f) => /\.(mah|scss)$/.test(f)).map((f) => [`${sub}/${f}`, readFileSync(`${dir}/${sub}/${f}`, 'utf8')])));
      const names = [...classUses(all)].filter(([, u]) => u.rules.length).map(([name]) => name);
      expect(names.length).toBeGreaterThan(3);
      for (const name of names) {
        const there = { ...all, ...renameEverywhere(all, { kind: 'class', name }, 'zz-zz') } as Files;
        expect({ ...there, ...renameEverywhere(there, { kind: 'class', name: 'zz-zz' }, name) }).toEqual(all);
        expect(usesOfName(there, { kind: 'class', name })).toEqual([]);
      }
    }
  });
});
