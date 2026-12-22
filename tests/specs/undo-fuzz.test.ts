/** Undo and redo over hundreds of random edits: the email's source must match, step by step, both ways. */
import grapesjs, { Component, Editor } from 'grapesjs';
import { readdirSync, readFileSync } from 'fs';
import * as sass from 'sass';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { registerSass } from '../../src/mah';
import { loadMahSource } from '../../src/mah/editor';
import { setAttrs } from '../../src/mah/editor/attrs';

registerSass(sass);

const ROOT = 'examples/nest-retirement';
const files: Record<string, string> = {};
['emails', 'components', 'styles'].forEach((dir) =>
  readdirSync(`${ROOT}/${dir}`).forEach((f) => (files[`${dir}/${f}`] = readFileSync(`${ROOT}/${dir}/${f}`, 'utf8'))),
);

/** Same numbers every run. */
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const tick = () => new Promise((r) => setTimeout(r, 3));

let editor: Editor;
beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', storageManager: false, undoManager: { maximumStackLength: 100000 }, plugins: [mahmail] });
  editor.UndoManager.getInstance().setMaxLength(Infinity);
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
});
afterAll(() => editor.destroy());

const source = () => String(editor.runCommand(cmdGetSource));

/** Components an author can edit (not the drawn insides of includes and built-in blocks). */
function editable() {
  const out: Component[] = [];
  const walk = (list: Component[]) =>
    list.forEach((c) => {
      if (c.get('mahFrozen')) return;
      if (c.get('mahTag')) out.push(c);
      if (!/include|grid|menu|social|video/.test(String(c.get('type')))) walk(c.components().models);
    });
  walk(editor.getWrapper()!.components().models);
  return out;
}

const PATHS = ['emails/Retirement.mah', 'plain'];
const PLAIN = `<body width="600">\n  <section class="a">\n    <h2>One</h2>\n    <p>Two <b>bold</b> text</p>\n    <row gap="16px">\n      <col width="50%"><p>Left</p></col>\n      <col width="50%"><img src="a.png" width="60" height="60" alt=""></col>\n    </row>\n  </section>\n  <section class="b">\n    <btn href="#">Go</btn>\n    <p>Last</p>\n  </section>\n</body>\n`;

describe.each(PATHS)('random edits on %s', (path) => {
  test.each([1, 2, 3])('seed %i', async (seed) => {
    const rnd = random(seed);
    const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
    const um = editor.UndoManager;
    um.skip(() => loadMahSource(editor, { path: path === 'plain' ? 'emails/P.mah' : path, src: files[path] || PLAIN, files }));
    await tick();
    um.clear();

    const states = [source()];
    for (let n = 0; n < 60; n++) {
      const all = editable();
      const c = pick(all);
      const holders = all.filter((x) => /^(section|col|box|div)$/.test(String(x.get('mahTag'))) && x.components().length);
      const kind = pick(['attr', 'attr', 'style', 'clone', 'remove', 'move', 'move', 'text', 'many', 'slider']);
      if (kind === 'attr') setAttrs(c, { title: `t${n}` });
      if (kind === 'style') setAttrs(c, { style: `color:#${100 + n}` });
      if (kind === 'slider') {
        for (let i = 0; i < 4; i++) setAttrs(c, { width: `${i}${n}` }, { avoidStore: true });
        setAttrs(c, { width: `9${n}` });
      }
      if (kind === 'clone') c.parent()!.append(c.clone(), { at: c.index() + 1 });
      if (kind === 'remove' && all.length > 6) c.remove();
      if (kind === 'text') c.get('mahTag') === 'p' && c.components(`Text ${n} <i>new</i>`);
      if (kind === 'many') all.filter(() => rnd() > 0.8).forEach((x) => setAttrs(x, { id: `m${n}` }));
      if (kind === 'move' && holders.length) {
        const to = pick(holders);
        const inside = c === to || c.contains(to);
        if (!inside) c.move(to, { at: Math.floor(rnd() * (to.components().length + 1)) });
      }
      await tick();
      const now = source();
      if (now !== states[states.length - 1]) states.push(now);
    }
    expect(states.length).toBeGreaterThan(30);

    // Steps that don't show in the source (an attribute set to what it was) are passed over.
    const back = [source()];
    while (um.hasUndo()) {
      um.undo();
      await tick();
      const now = source();
      if (now !== back[back.length - 1]) back.push(now);
    }
    expect(back).toEqual(states.slice().reverse());
    const forth = [source()];
    while (um.hasRedo()) {
      um.redo();
      await tick();
      const now = source();
      if (now !== forth[forth.length - 1]) forth.push(now);
    }
    expect(forth).toEqual(states);
  }, 60000);
});
