import { readFileSync, readdirSync } from 'node:fs';
import type { CompletionContext } from '../../src/codeEditor/completions';
import { ignoreRules } from '../../src/codeEditor/ignore';
import type { KnownNames } from '../../src/codeEditor/knownNames';
import { unknownNames } from '../../src/codeEditor/unknownNames';
import { knownNames } from '../../src/mah/editor/completionContext';
import { MAH_DEMO_FILES } from '../../src/mah/editor/demoFiles';
import { WELCOME_FILES } from '../../src/mah/editor/welcomeFiles';

const names: KnownNames = {
  classes: new Set(['btn-primary', 'text-small', 'card']),
  classStarts: ['m-'],
  data: [{ firstName: 'Sam', lead: { city: 'Leeds', Tier: 'Gold', address: { line1: 'x' } }, items: [{ name: 'a' }] }, { firstName: 'Al', nickname: 'x', lead: { phone: 1 } }],
  made: new Set(['fromComponent']),
};
const ctx = (n: KnownNames | undefined = names): CompletionContext => ({ names: n, classes: [{ name: 'btn-primary' }, { name: 'text-small' }, { name: 'card' }] });
const said = (src: string, c = ctx()) => unknownNames(src, c).map((d) => `${src.slice(d.start, d.end)}${d.fix ? `>${d.fix.text}` : ''}`);

describe('names nothing has', () => {
  test('classes', () => {
    expect(said('<p class="card txet-small nothing">a</p>')).toEqual(['txet-small>text-small', 'nothing']);
    expect(unknownNames('<p class="nothing">a</p>', ctx())[0]).toMatchObject({ severity: 'info', code: 'mah/unknown-class', message: 'No stylesheet has .nothing' });
  });

  test('classes that are right, made by Velocity, or not known to the project', () => {
    for (const src of ['<p class="card m-12">a</p>', '<p class="x-$tone {{class}} pre{{b}} #if($a == "nope")card#{else}btn-primary#end c-#if($a)a#end">a</p>', '<head><style>.local { color: red }</style></head><p class="local">a</p>', '<!-- <p class="nothing"> -->'])
      expect([src, said(src)]).toEqual([src, []]);
    expect(unknownNames('<p class="nothing">$nope</p>', {})).toEqual([]);
    expect(unknownNames('<p class="nothing">$nope</p>', { names: {} })).toEqual([]);
  });

  test('variables, with the part that is not there', () => {
    expect(said('<p>$firstNmae $lead.city</p>')).toEqual(['firstNmae>firstName']);
    expect(said('<p>Hi ${lead.cities} $firstName</p>')).toEqual(['cities']);
    expect(said('<p>$firstName $lead.address.lien1</p>')).toEqual(['lien1>line1']);
    expect(said('<p>$firstName $surname</p>')).toEqual(['surname']);
    expect(said('<p title="$firstName">$lead.city</p>#if($fristName)x#end')).toEqual(['fristName>firstName']);
  });

  test('variables that are right, or made here', () => {
    for (const src of [
      '$firstName $!{firstName} ${lead.tier} $lead.city.toUpperCase() $lead.phone $nickname',
      '$firstName #set($total = 1)$total #foreach($row in $items)$row.anything $foreach.count $velocityCount#end',
      '$firstName #macro(cell $wide $high)$wide $high#end $fromComponent.x',
      '$firstName $util.format("x") $math.add(1, 2) $items.size() $items.name',
      '$firstName $!surname #if($surname)x#end',
      '$firstName <!-- $surname --> <style>a { color: $brand }</style> ## $surname\n\\$surname $5',
    ])
      expect([src, said(src)]).toEqual([src, []]);
  });

  test('test data that is only begun says nothing but typing slips', () => {
    expect(said('$firstName $aaa $bbb $ccc $frstName')).toEqual(['frstName>firstName']);
  });

  test('ignore comments know them', () => {
    const off = ignoreRules('<!-- mah-ignore mah/unknown-class -->\n<p class="x">');
    expect(off(2, { rule: 'mah/unknown-class', group: 'mah' })).toBe(true);
    expect(off(2, { rule: 'mah/unknown-variable', group: 'mah' })).toBe(false);
  });

  test('the shipped emails and the examples have none', () => {
    const projects: Record<string, string>[] = [WELCOME_FILES, MAH_DEMO_FILES as Record<string, string>];
    const read = (dir: string, sub: string) => readdirSync(`${dir}/${sub}`).filter((f) => /\.(mah|scss)$/.test(f)).map((f) => [`${sub}/${f}`, readFileSync(`${dir}/${sub}/${f}`, 'utf8')]);
    for (const dir of ['examples/nest-retirement', 'examples/little-wren']) projects.push(Object.fromEntries(['emails', 'components', 'styles'].flatMap((sub) => read(dir, sub))));
    for (const files of projects)
      for (const path of Object.keys(files).filter((p) => p.endsWith('.mah')))
        expect([path, unknownNames(files[path], { names: knownNames({ path, files, prefix: [], body: null } as any, null) }).map((d) => d.message)]).toEqual([path, []]);
  });

  test('stays fast on a big file', () => {
    const src = '<p class="card nope $a">$firstName $lead.city #if($lead.Tier == "x")$surname#end</p>\n'.repeat(1800);
    const from = performance.now();
    unknownNames(src, ctx());
    expect(performance.now() - from).toBeLessThan(500);
  });
});
