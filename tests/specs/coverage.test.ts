/** @vitest-environment node */
import { existsSync, readFileSync } from 'fs';
import * as sass from 'sass';
import { compileMah, registerSass } from '../../src/mah';
import { branchLabel, coverage, dataFor, reached, skeleton } from '../../src/templating/coverage';
import { velocity } from '../../src/templating/velocity';
import { DEMO_DATA } from '../../src/mah/editor/demoData';

registerSass(sass);

describe('branch coverage', () => {
  const src = [
    '<p>#if($a == "x")A#elseif($b > 10)B#else C#end</p>',
    '#foreach($i in $items)#if($i.on)on#end#end',
    '#if($flag.equalsIgnoreCase("true"))#if($n == 3)deep#end#end',
  ].join('\n');

  test('skeleton keeps directives only, one marker per branch', () => {
    const skel = skeleton(velocity, src);
    expect(skel.branches.map((b) => b.text)).toEqual(['#if($a == "x")', '#elseif($b > 10)', '#else', '#if($i.on)', '#if($flag.equalsIgnoreCase("true"))', '#if($n == 3)']);
    expect(skel.source).not.toContain('<p>');
    expect(skel.branches[5].deps).toEqual(['#if($flag.equalsIgnoreCase("true"))', '#if($n == 3)']);
    expect(Array.from(reached(velocity, skel, { b: 11, items: [{ on: true }] })).sort()).toEqual([1, 3]);
  });

  test('coverage per scenario, and data for the missed branches', () => {
    const cov = coverage(velocity, src, [
      { name: 'one', data: { a: 'x' } },
      { name: 'two', data: { b: 5 } },
    ]);
    expect(cov.hits.get(0)).toEqual(['one']);
    expect(cov.hits.get(2)).toEqual(['two']);
    expect(cov.missed.map((b) => b.index)).toEqual([1, 3, 4, 5]);
    const skel = skeleton(velocity, src);
    const deep = dataFor(velocity, skel, skel.branches[5], [{ a: 'x' }]);
    expect(deep).toMatchObject({ flag: 'true', n: 3 });
    expect(dataFor(velocity, skel, skel.branches[1], [{}])).toMatchObject({ b: 11 });
    expect(branchLabel(velocity, skel.branches[2])).toBe('Not b');
  });

  test('the Nest example: four branches no scenario reaches, all reachable', () => {
    const root = 'examples/nest-retirement/';
    const host = { readFile: (p: string) => (existsSync(root + p) ? readFileSync(root + p, 'utf8') : undefined) };
    const { html } = compileMah('emails/Retirement.mah', host);
    const scenarios = Object.entries(JSON.parse(DEMO_DATA).$scenarios).map(([name, data]) => ({ name, data: data as Record<string, any> }));
    const cov = coverage(velocity, html, scenarios);
    expect(cov.missed.map((b) => b.text)).toEqual([
      '#elseif($condn7.equalsIgnoreCase("true"))',
      '#elseif($condn8.equalsIgnoreCase("true"))',
      '#else',
      '#if($ifSavingsPotGreaterThanZero.equalsIgnoreCase("true") && $ifNGRF.equalsIgnoreCase("true"))',
    ]);
    const skel = skeleton(velocity, html);
    const bases = scenarios.map((s) => s.data);
    for (const b of cov.missed) expect(dataFor(velocity, skel, b, bases)).not.toBeNull();
  });
});
