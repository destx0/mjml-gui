/** The brackets beside the email are out of sight while something lies over the canvas, and have the colour of their depth. */
import fs from 'node:fs';
import path from 'node:path';
import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { loadMahSource } from '../../src/mah/editor';
import { logicMarks } from '../../src/mah/editor/logicMarks';
import { CANVAS_COVERED, canvasCovered, syncCanvasCovered } from '../../src/ui/canvasCover';

const root = path.resolve(__dirname, '../..');
function* filesIn(dir: string): Generator<string> {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) yield* filesIn(p);
    else if (/\.(ts|js|mjs|svelte|css|scss)$/.test(f.name)) yield p;
  }
}

/** `html:has(…)`, `body.x:has(…)`, `:root[y]:has(…)`: the page's root is what is matched. */
const ROOT_HAS = /(?:^|[^\w.#-])(?:html|body|:root)(?:[.#:][\w-]+|\[[^\]]*\]|:not\([^)]*\))*:has\(/;

test('no style asks :has() of the page’s root: every change of the page would check all of it again', () => {
  const found: string[] = [];
  for (const dir of ['src', 'libs/grapesjs-core/src']) {
    for (const file of filesIn(path.join(root, dir))) {
      const code = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      code.split('\n').forEach((line) => ROOT_HAS.test(line) && found.push(`${path.relative(root, file)}: ${line.trim()}`));
    }
  }
  expect(found).toEqual([]);
  // What it looks for.
  for (const bad of ['html:has(.a) .b {', 'body:has(#x)', ':root[data-x]:has(.a)', 'a, html.dark:has(.b)']) expect(ROOT_HAS.test(bad)).toBe(true);
  for (const fine of ['.html:has(.a)', 'tbody:has(td)', '.mhw-slot:has(> a)', 'html .x:has(a)']) expect(ROOT_HAS.test(fine)).toBe(false);
});

describe('hidden while something lies over the canvas', () => {
  const preview = () => document.body.classList.contains('mjml-preview');
  let stage: HTMLElement;
  let data: HTMLElement;
  beforeEach(() => {
    document.body.replaceChildren();
    document.body.className = '';
    stage = Object.assign(document.createElement('div'), { className: 'mjcp-stage' });
    data = Object.assign(document.createElement('div'), { className: 'mjtplp', hidden: true });
    document.body.append(data);
    syncCanvasCovered();
  });
  const set = { preview: (on: boolean) => document.body.classList.toggle('mjml-preview', on), client: (on: boolean) => (on ? document.body.append(stage) : stage.remove()), data: (on: boolean) => (data.hidden = !on) };
  const covered = () => (syncCanvasCovered(), document.documentElement.classList.contains(CANVAS_COVERED));

  test('by each of the three, in any order, until the last one closes', () => {
    expect(covered()).toBe(false);
    const all = ['preview', 'client', 'data'] as const;
    for (const a of all) for (const b of all) for (const c of all) {
      if (new Set([a, b, c]).size < 3) continue;
      const open = [a, b, c];
      open.forEach((x) => (set[x](true), expect(covered()).toBe(true)));
      set[a](false);
      expect(covered()).toBe(true);
      set[b](false);
      expect(covered()).toBe(true);
      set[c](false);
      expect(covered()).toBe(false);
    }
    expect(preview()).toBe(false);
  });
});

describe('in the editor', () => {
  let editor: Editor;
  beforeEach(() => new Promise<void>((done) => {
    localStorage.clear();
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));
  afterEach(() => editor.destroy());

  test('Preview covers the canvas, and closing it doesn’t', async () => {
    expect(canvasCovered()).toBe(false);
    // The canvas has no frame here: only what the command tells.
    editor.trigger('run:core:preview');
    await new Promise((r) => setTimeout(r, 30));
    expect(document.documentElement.classList.contains(CANVAS_COVERED)).toBe(true);
    // An email client's view, open inside it, stays when Preview is closed.
    const stage = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'mjcp-stage' }));
    editor.trigger('stop:core:preview');
    await new Promise((r) => setTimeout(r, 30));
    expect(document.documentElement.classList.contains(CANVAS_COVERED)).toBe(true);
    stage.remove();
    syncCanvasCovered();
    expect(document.documentElement.classList.contains(CANVAS_COVERED)).toBe(false);
  });

  test('a bracket’s colour is that of its depth from the outside, whatever is inside it', async () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: '<body>\n<box>\n#if($a)\n<p>1</p>\n#foreach($i in $l)\n<box>\n#if($b)\n<p>2</p>\n#else\n<p>3</p>\n#end\n</box>\n#end\n#else\n<p>4</p>\n#end\n#if($c)\n<p>5</p>\n#end\n</box>\n</body>', files: {} });
    await new Promise((r) => setTimeout(r, 20));
    expect(logicMarks(editor.getWrapper()).map((m) => [m.code, m.depth, m.level])).toEqual([
      ['#if($a)', 0, 2],
      ['#foreach($i in $l)', 1, 1],
      ['#if($b)', 2, 0],
      ['#else', 2, 0],
      ['#else', 0, 2],
      ['#if($c)', 0, 0],
    ]);
  });
});
