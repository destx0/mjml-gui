/**
 * Every kind of block dropped onto every other, every result: a preview taken back leaves the email exactly
 * as it was, a drop is one undo step, and nothing that was in the blocks gets lost.
 */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { compileOpenMah, loadMahSource } from '../../src/mah/editor';
import { perform, planFor, Making } from '../../src/mah/editor/drag/drop';
import { copyOf } from '../../src/mah/editor/drag/place';
import type { Mode, Spot } from '../../src/mah/editor/drag/spots';

const BLOCKS: Record<string, string> = {
  heading: '<h2>Heading words</h2>',
  text: '<p>Some <b>bold</b> text</p>',
  icon: '<img src="cid:star" width="60" height="60" alt="Star">',
  picture: '<img src="cid:beach" width="600" height="300" alt="Beach">',
  button: '<btn href="https://a.test/go">Press me</btn>',
  list: '<ul>\n  <li>First item</li>\n  <li>Second item</li>\n</ul>',
  quote: '<blockquote style="padding:16px">\n  <p>Quoted words</p>\n</blockquote>',
  table: '<table stripe="#eee">\n  <tr><th>Name</th><th>Price</th></tr>\n  <tr><td>Tea</td><td>£3</td></tr>\n</table>',
  box: '<box style="background-color:#fee;padding:8px">\n  <p>Boxed words</p>\n</box>',
  card: '<box class="icon-card">\n  <row gap="16px" no-stack>\n    <col width="60px"><img src="cid:moon" width="60" height="60" alt="Moon"></col>\n    <col><p>Moon words</p></col>\n  </row>\n</box>',
  row: '<row gap="16px">\n  <col width="50%"><p>Left words</p></col>\n  <col width="50%"><p>Right words</p></col>\n</row>',
  grid: '<grid cols="2" gap="8px">\n  <p>Cell one</p>\n  <p>Cell two</p>\n</grid>',
  menu: '<menu separator="|">\n  <a href="https://a.test/home">Home link</a>\n</menu>',
  social: '<social size="32">\n  <a href="https://a.test/fb" icon="cid:fb" title="Facebook"></a>\n</social>',
  video: '<video src="https://youtu.be/abcdefgh" poster="cid:poster" alt="Play" />',
  use: '<IconCard icon="cid:pin" text="Card words" />',
  divider: '<hr>',
};
const FILES = {
  'components/IconCard.mah': '<box class="icon-card">\n  <row gap="16px" no-stack>\n    <col width="60px"><img src="{{icon}}" width="60" height="60" alt=""></col>\n    <col><p>{{text}}</p></col>\n  </row>\n</box>\n',
  'styles/system.css': '.card { background: #fff; } .icon-card { background: #eee; }',
};
const page = (...blocks: string[]) => `<body width="600">\n<section>\n${blocks.join('\n')}\n</section>\n</body>\n`;

let editor: Editor;
const tick = () => new Promise((r) => setTimeout(r, 3));
const source = () => String(editor.runCommand(cmdGetSource));
const inSection = () => (editor.getWrapper()!.components().at(0) as Component).components().models.filter((c: Component) => c.get('mahTag')) as Component[];
const open = (src: string) => {
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src, files: FILES }));
  editor.UndoManager.clear();
};
const making = (items: any[], copy = false): Making => ({ editor, take: () => (copy ? items.map(copyOf) : items), widthOf: () => 568 });
/** What a person would miss. */
const words = (s: string): string[] => [...(s.replace(/<[^>]*>/g, ' ').match(/[\w£]{3,}/g) || []), ...(s.match(/cid:\w+/g) || [])].sort();
const errors = () => compileOpenMah(editor).errors;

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

const NAMES = Object.keys(BLOCKS);

describe.each(NAMES)('onto %s', (onto) => {
  test.each(NAMES)('%s', async (what) => {
    // A copy of the dragged kind that isn't the target itself, between other blocks.
    const src = page('<p>Before it</p>', BLOCKS[onto], BLOCKS[what], '<p>After it</p>');
    open(src);
    const [, target, dragged] = inSection();
    const before = source();
    const heard: string[] = [];
    const listen = (name: string) => heard.push(name);
    editor.on('all', listen);
    const plan = planFor(editor, [dragged], { mode: 'on', target }, undefined);
    const total = plan?.choices.length ?? 0;
    if (onto !== 'divider' && what !== 'divider') expect(total).toBeGreaterThan(0);
    const results = new Set<string>();
    for (let pick = 0; pick < total; pick++) {
      const { id } = plan!.choices[pick];
      // Shown, and taken back: as if nothing happened, and nobody heard of it.
      heard.length = 0;
      const trial = editor.UndoManager.tryOut(() => perform(making([dragged]), { ...plan!, pick }), { quiet: true });
      const shown = source();
      expect(shown, id).not.toBe(before);
      expect(results.has(shown), `${id} is a result of its own`).toBe(false);
      results.add(shown);
      trial.cancel();
      expect(source(), id).toBe(before);
      expect(editor.UndoManager.hasUndo()).toBe(false);
      expect(heard.filter((e) => /^(update|component:(add|remove|update|create))/.test(e))).toEqual([]);
      // Dropped: the same as shown, one step.
      editor.UndoManager.group(() => perform(making([dragged]), { ...plan!, pick }));
      expect(source(), id).toBe(shown);
      expect(errors(), id).toEqual([]);
      const lost = words(before).filter((w) => !words(shown).includes(w));
      const replaces: Record<string, RegExp> = { replace: /./, label: /./, link: /./, background: /Star|Beach|cid/, poster: /./, social: /./ };
      if (!replaces[id] && !/^prop-/.test(id)) expect(lost.filter((w) => !/^(bold|Play)$/.test(w)), id).toEqual([]);
      await tick();
      editor.UndoManager.undo();
      expect(source(), id).toBe(before);
      expect(editor.UndoManager.hasUndo(), id).toBe(false);
      editor.UndoManager.redo();
      expect(source(), id).toBe(shown);
      editor.UndoManager.undo();
      editor.UndoManager.clear();
    }
    editor.off('all', listen);
    // Next to it, on every side.
    for (const mode of ['before', 'left', 'right'] as Mode[]) {
      if (mode !== 'before' && (onto === 'divider' || onto === 'row' || what === 'divider')) continue;
      const spot: Spot = { mode, target };
      const trial = editor.UndoManager.tryOut(() => perform(making([dragged]), { spot, choices: [] }), { quiet: true });
      const shown = source();
      expect(words(shown)).toEqual(words(before));
      trial.cancel();
      expect(source()).toBe(before);
      // A copy leaves the original.
      const copied = editor.UndoManager.tryOut(() => perform(making([dragged], true), { spot, choices: [] }), { quiet: true });
      expect(words(source()).length).toBe(words(before).length + words(BLOCKS[what]).length);
      copied.cancel();
      expect(source()).toBe(before);
    }
  });
});
