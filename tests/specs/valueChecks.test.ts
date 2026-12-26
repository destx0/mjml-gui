import { readFileSync, readdirSync } from 'node:fs';
import type { CompletionContext } from '../../src/codeEditor/completions';
import { applyChanges } from '../../src/codeEditor/sourceTags';
import { tagDiagnostics } from '../../src/codeEditor/valueChecks';
import { MAH_DEMO_FILES } from '../../src/mah/editor/demoFiles';
import { WELCOME_FILES } from '../../src/mah/editor/welcomeFiles';
import { componentContentAreas, componentLists, componentPropSpecs } from '../../src/mah/include';

const ctx: CompletionContext = {
  components: [
    { name: 'IconCard', props: [{ name: 'icon', kind: 'image' }, { name: 'text', kind: 'text' }, { name: 'tone', kind: 'select', options: ['calm', 'loud'], default: 'calm' }], lists: [{ name: '', props: [{ name: 'label', kind: 'text' }] }], areas: ['', 'footer'] },
  ],
};
const said = (src: string) => tagDiagnostics(src, ctx).map((d) => `${d.code!.replace('mah/', '')}:${src.slice(d.start, d.end)}`);
const fixed = (src: string) => {
  const [d] = tagDiagnostics(src, ctx);
  return d?.fix && applyChanges(src, [{ start: d.start, end: d.end, text: d.fix.text }, ...(d.fix.also || [])]);
};

describe('values that cannot work', () => {
  test('words, with the right one when it is clear', () => {
    expect(said('<row valign="sideways"></row>')).toEqual(['attr-value:sideways']);
    expect(tagDiagnostics('<row valign="sideways"></row>', ctx)[0]).toMatchObject({ severity: 'warning', message: 'valign takes top, middle or bottom, not "sideways"' });
    expect(fixed('<col valign="midle"></col>')).toBe('<col valign="middle"></col>');
    expect(fixed('<btn href="#" align="centre">a</btn>')).toBe('<btn href="#" align="center">a</btn>');
    expect(said('<p hide-on="phone">a</p>')).toEqual(['hide-on:phone']);
    expect(said('<menu layout="column"></menu>')).toEqual(['attr-value:column']);
    expect(fixed('<row stack-on="desktop tablte"></row>')).toBe('<row stack-on="desktop tablet"></row>');
  });

  test('sizes', () => {
    expect(said('<box width="banana"></box>')).toEqual(['attr-size:banana']);
    expect(said('<row gap="1em"></row>')).toEqual(['attr-size:1em']);
    expect(said('<row gap="50%"></row>')).toEqual(['attr-size:50%']);
    expect(fixed('<row gap="16 px"></row>')).toBe('<row gap="16px"></row>');
    expect(fixed('<col width="50xp"></col>')).toBe('<col width="50px"></col>');
    expect(said('<grid cols="two"></grid>')).toEqual(['attr-size:two']);
    expect(said('<img src="a" width="wide" alt="">')).toEqual(['attr-size:wide']);
    expect(said('<body width="wide"></body>')).toEqual(['attr-size:wide']);
  });

  test('components: choices and props they do not have', () => {
    expect(fixed('<IconCard tone="lod" />')).toBe('<IconCard tone="loud" />');
    expect(said('<IconCard tone="blue" />')).toEqual(['prop-value:blue']);
    expect(said('<IconCard colour="x" />')).toEqual(['unknown-prop:colour']);
    expect(tagDiagnostics('<IconCard colour="x" />', ctx)[0].message).toBe('<IconCard> has no prop colour: it does nothing. It takes icon, text, tone');
    expect(said('<IconCard><item lable="a" /><item size="1" /></IconCard>')).toEqual(['unknown-prop:lable', 'unknown-prop:size']);
  });

  test('unknown tags', () => {
    expect(said('<body><foo>a</foo></body>')).toEqual(['unknown-tag:foo']);
    expect(said('<my-thing></my-thing>')).toEqual(['unknown-tag:my-thing']);
    expect(fixed('<setcion>a</setcion>')).toBe('<section>a</section>');
  });

  test('the same attribute twice', () => {
    expect(fixed('<p class="a" class="b">x</p>')).toBe('<p class="a">x</p>');
    expect(fixed('<IconCard text="a" text="b" />')).toBe('<IconCard text="b" />');
    expect(said('<img src="a" alt="" src="b">')).toEqual(['duplicate-attr:src="b"']);
  });

  test('every wrong attribute of a row, once', () => {
    expect(said('<row valing="top" foo="1"></row>')).toEqual(['row-attr:valing', 'row-attr:foo']);
  });

  test('quiet about Velocity, props, plain HTML and email attributes', () => {
    for (const src of [
      '<row valign="$align" gap="${gap}px" width="{{w}}"><col width="#if($a)50%#{else}100%#end"></col></row>',
      '<IconCard tone="$tone" text="a" into="x" /><IconCard tone="{{tone}}" />',
      '<a #if($x) href="a" #else href="b" #end class="c">x</a>',
      '<IconCard #if($x)text="a"#{else}text="b"#end />',
      '<TABLE WIDTH="100%" ALIGN="Center" bgcolor="#fff" cellpadding="0"><TR><TD VALIGN="TOP" NOWRAP></TD></TR></TABLE>',
      '<table width="600" align="center" border="0" background="x.png"><tr><td align="justify" valign="baseline" width="20" height="20"></td></tr></table>',
      '<img src="a" align="absmiddle" width="100%" height="auto" alt="">'.replace(' height="auto"', ''),
      '<p align="whatever" width="x" data-a="1" aria-hidden="false" dir="auto">x</p>',
      '<row gap="16" width="auto"><col width="1.5"></col><col width="2fr"></col><col width="auto"></col></row>',
      '<row stack-on=""></row><row stack-on="tablet, mobile"></row>',
      '<ol type="a" start="3"><li>x</li></ol><ol type="I"></ol>',
      '<body width="640px" stack-at="480" phone-text="16" link-underline="none"></body>',
      '<svg viewBox="0 0 1 1"><linearGradient><stop offset="1" /></linearGradient><g><foo /></g></svg>',
      '<v:rect fill="t"><o:p></o:p></v:rect><!--[if mso]><foo valign="x"><![endif]-->',
      '<raw><foo width="banana"></raw><style>.a > foo { }</style>',
      '<dialog><details><summary>a</summary></details></dialog><nobr>x</nobr><marquee>y</marquee>',
      '<row valign="" gap=""></row>',
      '<Unknown thing="1"><item a="b" /></Unknown>',
      '<item a="b" />',
    ])
      expect([src, said(src)]).toEqual([src, []]);
  });

  test('the shipped emails and the examples have no problems', () => {
    const projects: Record<string, string>[] = [WELCOME_FILES, MAH_DEMO_FILES as Record<string, string>];
    for (const dir of ['examples/nest-retirement', 'examples/little-wren']) {
      const files: Record<string, string> = {};
      for (const sub of ['emails', 'components']) for (const f of readdirSync(`${dir}/${sub}`)) files[`${sub}/${f}`] = readFileSync(`${dir}/${sub}/${f}`, 'utf8');
      projects.push(files);
    }
    for (const files of projects) {
      const components = Object.keys(files)
        .filter((p) => /^components\/.*\.mah$/.test(p))
        .map((p) => ({ name: p.slice(11, -4), props: componentPropSpecs(files[p]), lists: componentLists(files[p]), areas: componentContentAreas(files[p]).map((a) => a.name) }));
      for (const [p, src] of Object.entries(files)) if (p.endsWith('.mah')) expect([p, tagDiagnostics(src, { components }).map((d) => d.message)]).toEqual([p, []]);
    }
  });

  test('stays fast on a big file', () => {
    const src = '<row gap="16px" valign="middle"><col width="50%"><IconCard icon="cid:a" text="Hi" tone="calm" /></col></row>\n'.repeat(1400);
    const from = performance.now();
    expect(tagDiagnostics(src, ctx)).toEqual([]);
    expect(performance.now() - from).toBeLessThan(400);
  });
});
