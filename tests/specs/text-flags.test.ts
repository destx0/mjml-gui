/** Conditions as Java Velocity reads them: `&&` before `||`, and flags that are text in the data. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { loadMahSource } from '../../src/mah/editor';
import { blockIssues } from '../../src/mah/editor/issues';
import { mahLogicSection } from '../../src/mah/editor/logic';
import { compareFlags, refreshTextFlags, textFlags } from '../../src/mah/editor/textFlags';
import { setTemplateDataStore } from '../../src/templating';
import { velocity } from '../../src/templating/velocity';

describe('&& before ||, in the preview', () => {
  const js = { a: false, b: false, c: false, d: false };
  const cases: [string, (v: typeof js) => boolean][] = [
    ['$a || $b && $c', (v) => v.a || (v.b && v.c)],
    ['!$a && !$b || !$a && $c || $a && $b', (v) => (!v.a && !v.b) || (!v.a && v.c) || (v.a && v.b)],
    ['($a || $b) && $c', (v) => (v.a || v.b) && v.c],
    ['$a && ($b || $c && $d) || $d', (v) => (v.a && (v.b || (v.c && v.d))) || v.d],
    ['!($a || $b && $c) && $d', (v) => !(v.a || (v.b && v.c)) && v.d],
    ['$a == true || $b == true && $c == true', (v) => v.a || (v.b && v.c)],
  ];
  test.each(cases)('%s', (expr, want) => {
    for (let i = 0; i < 16; i++) {
      const v = { a: !!(i & 1), b: !!(i & 2), c: !!(i & 4), d: !!(i & 8) };
      expect([v, velocity.render(`#if(${expr})yes#{else}no#end`, v)]).toEqual([v, want(v) ? 'yes' : 'no']);
      expect([v, velocity.render(`#foreach($x in [1])#if($z)z#elseif(${expr})yes#{else}no#end#end`, v)]).toEqual([v, want(v) ? 'yes' : 'no']);
    }
  });
});

test('only flags asked by themselves are compared', () => {
  const isText = (p: string) => ['a', 'b', 'm.gold'].includes(p);
  const to = (c: string) => compareFlags(c, isText);
  expect(to('$a && !$b || $c')).toBe('$a.equalsIgnoreCase("true") && $b.equalsIgnoreCase("false") || $c');
  expect(to('(!${a} || $m.gold)')).toBe('(${a}.equalsIgnoreCase("false") || $m.gold.equalsIgnoreCase("true"))');
  for (const same of ['$a.equalsIgnoreCase("true")', '$a == "true"', '"x" == $a', '$list.contains($a)', '$c == "$a"', '$a.isEmpty()', '$ab', '$a.name']) expect(to(same)).toBe(same);
});

describe('in the editor', () => {
  let editor: Editor;
  const open = async (body: string, data: unknown) => {
    setTemplateDataStore({ load: async () => (data ? JSON.stringify(data) : null), save: async () => {}, key: () => 'k' }, editor);
    loadMahSource(editor, { path: 'emails/T.mah', src: `<body>\n<section>\n${body}\n</section>\n</body>\n`, files: {} });
    await refreshTextFlags(editor);
  };
  const line = () => {
    const out: Component[] = [];
    editor.getWrapper()!.onAll((c) => void (c.get('mahValue') && out.push(c)));
    return out[0];
  };
  const found = () => blockIssues(editor).filter((i) => i.rule === 'text-flag');
  beforeEach(() => new Promise<void>((done) => {
    localStorage.clear();
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));
  afterEach(() => editor.destroy());

  test('text in the data: a problem, fixed with one click', async () => {
    await open('#if($vip && !$old)\n<p>1</p>\n#end', { $scenarios: { A: { vip: 'true', old: '' }, B: { vip: 'false', old: 'False' } } });
    expect(found()).toHaveLength(1);
    found()[0].fix!.run();
    expect(String(editor.runCommand(cmdGetSource))).toContain('#if($vip.equalsIgnoreCase("true") && $old.equalsIgnoreCase("false"))');
    expect(found()).toEqual([]);
  });
  test('real booleans, other text and unknown names: none', async () => {
    await open('#if($vip && $name && $ifNew)\n<p>1</p>\n#end', { vip: true, name: 'Ana' });
    expect(found()).toEqual([]);
  });
  test('not in the data: as the email asks for its other flags', async () => {
    await open('#if($ifOld.equalsIgnoreCase("true"))\n<p>1</p>\n#end', null);
    const is = textFlags(editor);
    expect(['ifOld', 'ifNew', 'name', 'issue'].map(is)).toEqual([true, true, false, false]);
  });
  test('a name typed in the builder is compared; $x stays a choice', async () => {
    await open('#if($condition)\n<p>1</p>\n#end', { vip: 'false' });
    const { el } = mahLogicSection(editor, line());
    const name = el.querySelector<HTMLInputElement>('.mjf-cond-var')!;
    name.value = 'vip';
    name.dispatchEvent(new Event('input'));
    name.dispatchEvent(new Event('change'));
    expect(line().get('mahValue')).toBe('#if($vip.equalsIgnoreCase("true"))');
    const op = el.querySelector<HTMLSelectElement>('.mjf-cond-op')!;
    expect(op.value).toBe('equalsIgnoreCase');
    op.value = 'truthy';
    op.dispatchEvent(new Event('change'));
    expect(line().get('mahValue')).toBe('#if($vip)');
  });
});
