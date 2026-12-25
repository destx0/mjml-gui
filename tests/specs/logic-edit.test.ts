/** Conditions and loops as one thing: deleted, copied, wrapped, taken away and dragged whole. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { compileOpenMah, loadMahSource } from '../../src/mah/editor';
import { openConditions } from '../../src/mah/editor/conditions';
import { directiveBlock, mahLogicSection, unwrapMahBlock, wrapMahBlock, wrapRange } from '../../src/mah/editor/logic';
import { isEmptyBranch } from '../../src/mah/editor/directives';
import { Making, perform, planFor } from '../../src/mah/editor/drag/drop';
import { draggable } from '../../src/mah/editor/drag';
import type { Mode } from '../../src/mah/editor/drag/spots';
import { projectSettings } from '../../src/library/projectSettings';

let editor: Editor;
const tick = (ms = 3) => new Promise((r) => setTimeout(r, ms));
const inner = () => String(editor.runCommand(cmdGetSource)).replace(/\n\s*/g, '').replace(/^.*?<section>|<\/section>.*$/g, '');
const all = () => {
  const out: Component[] = [];
  editor.getWrapper()!.onAll((c) => void out.push(c));
  return out;
};
const line = (code: string, n = 0) => all().filter((c) => String(c.get('mahValue') ?? '').startsWith(code))[n];
const by = (tag: string, n = 0) => all().filter((c) => c.get('mahTag') === tag)[n];
const open = async (body: string) => {
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: `<body width="600">\n<section>\n${body}\n</section>\n</body>\n`, files: {} }));
  await tick();
  editor.UndoManager.clear();
};
const IF_ELSE = '<p>One</p>\n#if($a)\n<p>Yes</p>\n#else\n<p>No</p>\n#end\n<p>Last</p>';
const undoes = async (before: string) => {
  await tick();
  editor.UndoManager.undo();
  expect(inner()).toBe(before);
  expect(editor.UndoManager.hasUndo()).toBe(false);
};
const errors = () => compileOpenMah(editor)!.diagnostics.filter((d) => d.level === 'error');

beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', storageManager: false, plugins: [mahmail] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
});
afterAll(async () => {
  await tick();
  editor.destroy();
});

describe('one of its lines', () => {
  test.each(['#if', '#end'])('deleting %s deletes all of it', async (code) => {
    await open(IF_ELSE);
    const before = inner();
    editor.select(line(code));
    editor.runCommand('core:component-delete');
    expect(inner()).toBe('<p>One</p><p>Last</p>');
    await undoes(before);
  });

  test('deleting #else deletes that branch', async () => {
    await open(IF_ELSE);
    const before = inner();
    editor.select(line('#else'));
    editor.runCommand('core:component-delete');
    expect(inner()).toBe('<p>One</p>#if($a)<p>Yes</p>#end<p>Last</p>');
    await undoes(before);
  });

  test('a block in it is deleted by itself', async () => {
    await open(IF_ELSE);
    editor.select(by('p', 1));
    editor.runCommand('core:component-delete');
    expect(inner()).toBe('<p>One</p>#if($a)#else<p>No</p>#end<p>Last</p>');
  });

  test.each(['#if', '#else', '#end'])('duplicating by %s copies all of it, after it', async (code) => {
    await open(IF_ELSE);
    const before = inner();
    editor.select(line(code));
    editor.runCommand('tlb-clone');
    const one = '#if($a)<p>Yes</p>#else<p>No</p>#end';
    expect(inner()).toBe(`<p>One</p>${one}${one}<p>Last</p>`);
    await undoes(before);
  });

  test('only its own: one inside another', async () => {
    await open('#if($a)\n<p>A</p>\n#if($b)\n<p>B</p>\n#end\n#end');
    editor.select(line('#if($b)'));
    editor.runCommand('core:component-delete');
    expect(inner()).toBe('#if($a)<p>A</p>#end');
  });
});

describe('a copy is what is selected', () => {
  test('of a block', async () => {
    await open('<p>A</p>\n<p>B</p>');
    editor.select(by('p', 0));
    editor.runCommand('tlb-clone');
    expect(inner()).toBe('<p>A</p><p>A</p><p>B</p>');
    expect(editor.getSelected()).toBe(by('p', 1));
  });

  test('of a condition: its first line', async () => {
    await open(IF_ELSE);
    editor.select(line('#else'));
    editor.runCommand('tlb-clone');
    expect(editor.getSelected()).toBe(line('#if', 1));
  });
});

describe('around blocks, and away again', () => {
  test('a condition around a condition', async () => {
    await open('#if($a)\n<p>A</p>\n#end');
    wrapMahBlock(editor, line('#if'), '#if($b)');
    expect(inner()).toBe('#if($b)#if($a)<p>A</p>#end#end');
  });

  test('several blocks get one condition', async () => {
    await open('<p>A</p>\n<p>B</p>\n<p>C</p>');
    const before = inner();
    wrapMahBlock(editor, [by('p', 1), by('p', 0)], '#if($a)');
    expect(inner()).toBe('#if($a)<p>A</p><p>B</p>#end<p>C</p>');
    await undoes(before);
  });

  test('not with others between them, or half of another condition', async () => {
    await open(IF_ELSE);
    expect(wrapRange([by('p', 0), by('p', 3)])).toBeUndefined();
    expect(wrapRange([by('p', 0), by('p', 1)])).toBeUndefined();
    expect(wrapRange([by('p', 0), line('#if')])!.last).toBe(line('#end'));
  });

  test.each([[0, '<p>Yes</p>'], [1, '<p>No</p>']])('removed with branches: branch %i stays', async (n, left) => {
    await open(IF_ELSE);
    const before = inner();
    unwrapMahBlock(editor, line('#if'), directiveBlock(line('#if'))!.branches[n]);
    expect(inner()).toBe(`<p>One</p>${left}<p>Last</p>`);
    await undoes(before);
  });

  test('the panel asks which to keep', async () => {
    await open(IF_ELSE);
    const { el } = mahLogicSection(editor, line('#if'));
    const button = (text: string) => Array.from(el.querySelectorAll('button')).filter((b) => b.textContent === text).pop()!;
    expect(button('Remove #if').disabled).toBe(false);
    button('Remove #if').click();
    button('Keep #else').click();
    expect(inner()).toBe('<p>One</p><p>No</p><p>Last</p>');
  });
});

describe('a new named condition without code', () => {
  test('built from fields, named by what it says', async () => {
    await open('<p>A</p>');
    let added: any;
    openConditions(editor, { add: true, onDone: (c) => (added = c) });
    const root = (editor.Modal.getContent() as HTMLElement);
    const type = (sel: string, value: string) => {
      const el = root.querySelector<HTMLInputElement>(sel)!;
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    type('.mjf-cond-var', 'lead.tier');
    const op = root.querySelector<HTMLSelectElement>('.mjf-cond-op')!;
    op.value = '==';
    op.dispatchEvent(new Event('change', { bubbles: true }));
    type('.mjf-cond-val', 'gold');
    (root.querySelector('.mah-primary') as HTMLElement).click();
    await tick(20);
    expect(added).toEqual({ name: '$lead.tier == "gold"', code: '$lead.tier == "gold"' });
    expect(projectSettings(editor).conditions).toContainEqual(added);
  });

  test('left empty, nothing is saved', async () => {
    let added: any = 'none yet';
    const before = projectSettings(editor).conditions.length;
    openConditions(editor, { add: true, onDone: (c) => (added = c) });
    ((editor.Modal.getContent() as HTMLElement).querySelector('.mah-primary') as HTMLElement).click();
    await tick(20);
    expect(added).toBeUndefined();
    expect(projectSettings(editor).conditions).toHaveLength(before);
  });
});

describe('dragged', () => {
  const fresh = (id: string) => JSON.parse(JSON.stringify([editor.Blocks.get(`mahb-${id}`)!.get('content')].flat()));
  /** Drop on `target`; what came of it, checked like every drop: one step, no errors, taken back exactly. */
  const drop = async (items: () => any[], mode: Mode, target: Component, id?: string) => {
    const before = inner();
    const making: Making = { editor, take: items, widthOf: () => 568 };
    const plan = planFor(editor, items(), { mode, target, near: target }, undefined)!;
    if (id) plan.pick = plan.choices.findIndex((c) => c.id === id);
    const trial = editor.UndoManager.tryOut(() => perform(making, plan), { quiet: true });
    const shown = inner();
    trial.cancel();
    expect(inner()).toBe(before);
    editor.UndoManager.group(() => perform(making, plan));
    const after = inner();
    expect(after).toBe(shown);
    expect(errors()).toEqual([]);
    await undoes(before);
    return after;
  };

  test('a new If on a block goes around it', async () => {
    await open('<p>One</p>\n<p>Last</p>');
    expect(await drop(() => fresh('if'), 'on', by('p'))).toBe('#if($condition)<p>One</p>#end<p>Last</p>');
    expect(await drop(() => fresh('if-else'), 'on', by('p'))).toBe('#if($condition)<p>One</p>#else#end<p>Last</p>');
    expect(await drop(() => fresh('foreach'), 'on', by('p'))).toBe('#foreach($item in $items)<p>One</p>#end<p>Last</p>');
  });

  test('around a list item and a table row, with an empty Else', async () => {
    await open('<ul>\n<li>A</li>\n<li>B</li>\n</ul>\n<table>\n<tr><td>1</td><td>2</td></tr>\n</table>');
    expect(await drop(() => fresh('if-else'), 'on', by('li'))).toContain('<ul>#if($condition)<li>A</li>#else#end<li>B</li></ul>');
    expect(await drop(() => fresh('if'), 'on', by('td'))).toMatch(/<table>#if\(\$condition\)<tr><td>1<\/td><td>2<\/td><\/tr>#end<\/table>/);
  });

  test('between list items and table rows', async () => {
    await open('<ul>\n<li>A</li>\n</ul>\n<table>\n<tr><td>1</td><td>2</td></tr>\n</table>');
    expect(await drop(() => fresh('if'), 'after', by('li'))).toContain('<li>A</li>#if($condition)#end</ul>');
    expect(await drop(() => fresh('if'), 'after', by('tr'))).toMatch(/<\/tr>#if\(\$condition\)#end<\/table>/);
  });

  test('into an empty branch: it says where, and what goes there is in it', async () => {
    await open('#if($a)\n#else\n<p>No</p>\n#end\n<p>Last</p>');
    expect([line('#if'), line('#else'), line('#end')].map(isEmptyBranch)).toEqual([true, false, false]);
    expect(await drop(() => [by('p', 1)], 'after', line('#if'))).toBe('#if($a)<p>Last</p>#else<p>No</p>#end');
  });

  const COND = '<img src="cid:star" width="48" height="48" alt="">\n#if($a)\n<p>Words</p>\n#end\n<p>Last</p>';
  const group = () => [line('#if'), by('p'), line('#end')];

  test('a block with its condition stands beside another', async () => {
    await open(COND);
    const out = await drop(group, 'left', by('p', 1));
    expect(out).toMatch(/<col[^>]*>#if\(\$a\)<p>Words<\/p>#end<\/col><col[^>]*><p>Last<\/p><\/col>/);
  });

  test('and combines, its condition still around it', async () => {
    await open(COND);
    const plan = planFor(editor, group(), { mode: 'on', target: by('img') }, undefined)!;
    expect(plan.choices.length).toBeGreaterThan(1);
    for (const { id } of plan.choices) {
      const out = await drop(group, 'on', by('img'), id);
      expect(out, id).toMatch(/#if\(\$a\)<p>Words<\/p>#end/);
      expect(out.match(/#end/g), id).toHaveLength(1);
    }
  });

  test('a block leaves its condition; put together where it is, it stays in it', async () => {
    await open('<p>First</p>\n#if($a)\n<p>Words</p>\n#else\n<p>No</p>\n#end\n#foreach($i in $l)\n<p>Loop</p>\n#end');
    for (const i of [1, 2, 3]) expect(draggable([by('p', i)])).toEqual([by('p', i)]);
    await open(COND);
    expect(draggable([by('p')])).toEqual([by('p')]);
    expect(draggable([by('p')], true)).toEqual(group());
    // By its code: all of it.
    expect(draggable([line('#if')])).toEqual(group());
    expect(await drop(() => draggable([by('p')]), 'after', by('p', 1))).toMatch(/#if\(\$a\)#end<p>Last<\/p><p>Words<\/p>$/);
    await open(COND);
    expect(await drop(() => draggable([by('p')]), 'before', line('#if'))).toMatch(/<p>Words<\/p>#if\(\$a\)#end<p>Last<\/p>$/);
  });

  test('a copy of it too', async () => {
    await open(COND);
    const out = await drop(() => group().map((c) => c.clone()), 'on', by('img'));
    expect(out.match(/#if\(\$a\)<p>Words<\/p>#end/g)).toHaveLength(2);
  });
});
