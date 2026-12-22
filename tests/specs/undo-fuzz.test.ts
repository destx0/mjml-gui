/**
 * Hundreds of random edits: undo and redo must bring back the email (source, classes and CSS rules) step
 * by step, versions too. After each edit the document must hold exactly what the models do, and the
 * canvas must look like one drawn from scratch.
 */
import grapesjs, { Component, Editor } from 'grapesjs';
import { readdirSync, readFileSync } from 'fs';
import * as sass from 'sass';
import { isEqual } from 'underscore';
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

/** happy-dom doesn't load the canvas's iframe: draw the email in the page itself, as a frame would. */
function drawCanvas() {
  const wrapper = editor.getWrapper() as any;
  if (wrapper.view) return;
  const frame = editor.Canvas.getFrames()[0] as any;
  const frameView = frame.view || { model: frame, getDoc: () => document, el: document.createElement('div') };
  frame.view = frameView;
  const { config } = editor.Components as any;
  const View = editor.Components.getType('wrapper')!.view as any;
  const view = new View({ model: wrapper, config: { ...config, em: editor.getModel(), frameView }, componentTypes: editor.Components.getTypes() });
  view.render();
  document.body.appendChild(view.el);
}

const root = () => editor.getWrapper()!;
const walkAll = (c: Component, fn: (c: Component) => void) => {
  fn(c);
  c.components().forEach((x: Component) => walkAll(x, fn));
};
const rules = () => editor.Css.getAll().models.map((r: any) => `${r.selectorsToString()}{${JSON.stringify(r.getStyle())}}`);
/** Classes by component, only of those that have some: drawn previews are made anew. */
const source = () => {
  const classes: string[] = [];
  editable().forEach((c, i) => c.classes.length && classes.push(`${i}:${c.getClasses().join('.')}`));
  return [String(editor.runCommand(cmdGetSource)), classes.join('\n'), rules().join('\n')].join('\n---\n');
};

/** The document and the models hold the same. */
function expectInSync() {
  const { doc } = editor.UndoManager.getInstance();
  const snap = doc.snapshot();
  const off: string[] = [];
  const same = (what: string, a: any, b: any) => !isEqual(a, b) && off.push(`${what}: ${JSON.stringify(a)?.slice(0, 200)} ≠ ${JSON.stringify(b)?.slice(0, 200)}`);
  const visit = (c: any, node: any) => {
    if (!node) return off.push(`${c.cid} missing`);
    c.components().models.forEach((x: any) => x.parent() !== c && off.push(`${x.cid} has another parent`));
    same(`${c.cid} children`, node.children.map((n: any) => n.id), c.components().models.map((m: any) => m.cid));
    same(`${c.cid} classes`, node.classes, c.classes.models.map((m: any) => m.cid));
    same(`${c.cid} settings`, node.props.data, (doc as any).readProps(c));
    c.components().models.forEach((x: any, i: number) => visit(x, node.children[i]));
  };
  visit(root(), snap.trees[(root() as any).cid]);
  editor.Css.getAll().models.forEach((r: any) => same(`rule ${r.cid}`, snap.records[r.cid].props.data, r.toJSON({ fromUndo: true })));
  expect(off).toEqual([]);
}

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

/** The canvas has every component in its place, as a full redraw would have it. */
function expectDrawn() {
  const view = (root() as any).view;
  const html = () => view.el.outerHTML.replace(/></g, '>\n<');
  const now = html();
  expect(now.length).toBeGreaterThan(200);
  view.render();
  expect(now).toBe(html());
}

const PATHS = ['emails/Retirement.mah', 'plain'];
const PLAIN = `<body width="600">\n  <section class="a">\n    <h2>One</h2>\n    <p>Two <b>bold</b> text</p>\n    <row gap="16px">\n      <col width="50%"><p>Left</p></col>\n      <col width="50%"><img src="a.png" width="60" height="60" alt=""></col>\n    </row>\n  </section>\n  <section class="b">\n    <btn href="#">Go</btn>\n    <p>Last</p>\n  </section>\n</body>\n`;

describe.each(PATHS)('random edits on %s', (path) => {
  test.each([1, 2, 3])('seed %i', async (seed) => {
    const rnd = random(seed);
    const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
    const um = editor.UndoManager;
    um.skip(() => loadMahSource(editor, { path: path === 'plain' ? 'emails/P.mah' : path, src: files[path] || PLAIN, files }));
    drawCanvas();
    await tick();
    um.clear();

    const states = [source()];
    let kept: any;
    for (let n = 0; n < 60; n++) {
      const all = editable();
      const c = pick(all);
      const holders = all.filter((x) => /^(section|col|box|div)$/.test(String(x.get('mahTag'))) && x.components().length);
      const spare = all.filter((x) => x !== c && !c.contains(x)).length > 5;
      const kind = pick(['attr', 'attr', 'style', 'clone', 'remove', 'move', 'move', 'text', 'many', 'slider', 'class', 'class', 'rule', 'rule', 'fresh', 'grouped', 'trial', 'trial']);
      if (kind === 'attr') setAttrs(c, { title: `t${n}` });
      if (kind === 'style') setAttrs(c, { style: `color:#${100 + n}` });
      if (kind === 'slider') {
        for (let i = 0; i < 4; i++) setAttrs(c, { width: `${i}${n}` }, { avoidStore: true });
        setAttrs(c, { width: `9${n}` });
      }
      if (kind === 'class') (c.classes.length && rnd() > 0.5 ? c.removeClass(c.getClasses()[0]) : c.addClass(`k${Math.floor(rnd() * 6)}`));
      if (kind === 'rule') {
        const rule = pick(editor.Css.getAll().models as any[]);
        if (rule && rnd() > 0.7) editor.Css.remove(rule);
        else if (rule && rnd() > 0.5) {
          for (let i = 0; i < 3; i++) rule.addStyle({ width: `${i}${n}px` }, { avoidStore: true });
          rule.addStyle({ width: `7${n}px` });
        } else editor.Css.setRule(`.r${Math.floor(rnd() * 9)}`, { color: `#${200 + n}` });
      }
      if (kind === 'fresh') {
        const copy = c.clone();
        c.parent()!.append(copy, { at: c.index() });
        setAttrs(copy, { title: `fresh${n}` });
        copy.addClass('fresh');
        c.get('mahTag') === 'p' && copy.components('In one <b>go</b>');
        rnd() > 0.5 && copy.move(root(), { at: 0 });
      }
      if (kind === 'grouped') {
        um.group(() => {
          setAttrs(c, { title: `g${n}` });
          const x = c.clone();
          c.parent()!.append(x, { at: c.index() });
          setAttrs(x, { width: `g${n}` });
          if (spare) c.remove();
        });
      }
      if (kind === 'trial') {
        const before = source();
        const trial = um.tryOut(() => {
          setAttrs(c, { title: `try${n}` });
          const to = pick(holders) || root();
          if (c !== to && !c.contains(to)) c.move(to, { at: 0 });
          c.addClass('try');
          const copy = c.clone();
          root().append(copy, { at: 0 });
          copy.replaceWith('<p>Tried</p>');
          editor.Css.setRule('.try', { color: 'red' });
        });
        expect(source()).not.toBe(before);
        expectInSync();
        trial.cancel();
        expect(source()).toBe(before);
      }
      if (kind === 'clone') c.parent()!.append(c.clone(), { at: c.index() + 1 });
      if (kind === 'remove' && spare) c.remove();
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
      expectInSync();
      if (n % 4 === 0) expectDrawn();
      if (n === 20) kept = { version: um.getVersion(), now };
    }
    expect(states.length).toBeGreaterThan(30);

    // Steps that don't show in the source (an attribute set to what it was) are passed over.
    const back = [source()];
    while (um.hasUndo()) {
      um.undo();
      await tick();
      const now = source();
      if (now !== back[back.length - 1]) back.push(now);
      expectInSync();
      if (back.length % 5 === 0) expectDrawn();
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
    expectInSync();

    um.restoreVersion(kept.version);
    expect(source()).toBe(kept.now);
    expectInSync();
    expectDrawn();
    // Else: the next email is opened right after it.
    if (seed % 2) {
      um.undo();
      expect(source()).toBe(states[states.length - 1]);
      expectInSync();
      expectDrawn();
    }
  }, 60000);
});
