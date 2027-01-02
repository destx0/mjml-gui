/** One drag: where the pointer is, by keyboard, repeated on the other cards, and taken apart again. */
import { blockIssues } from '../../src/mah/editor/issues';
import { insertBlock } from '../../src/mah/editor/keys';
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { compileOpenMah, loadMahSource } from '../../src/mah/editor';
import { cmdJoin, cmdMove, joinOptions } from '../../src/mah/editor/drag';
import { Making, perform, planFor, twinsOf } from '../../src/mah/editor/drag/drop';
import { setSpacing, typeNumber, typedPx } from '../../src/mah/editor/drag/spacing';
import { Rect, Scene, spotAt } from '../../src/mah/editor/drag/spots';

let editor: Editor;
const tick = () => new Promise((r) => setTimeout(r, 3));
const source = () => String(editor.runCommand(cmdGetSource)).replace(/\n\s*/g, '');
const by = (tag: string, n = 0) => {
  const out: Component[] = [];
  editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === tag && out.push(c)));
  return out[n];
};
const open = (inner: string) => {
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: `<body width="600">\n<box>\n${inner}\n</box>\n</body>\n`, files: {} }));
  editor.UndoManager.clear();
};
const making = (items: any[]): Making => ({ editor, take: () => items, widthOf: () => 568 });
const inner = (s = source()) => s.replace(/^.*?<box>|<\/box><\/body>.*$/g, '');
/** Undo gives back `before`, in one step. */
const undoes = async (before: string) => {
  await tick();
  editor.UndoManager.undo();
  expect(source()).toBe(before);
  expect(editor.UndoManager.hasUndo()).toBe(false);
};

beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
});
afterAll(async () => {
  await tick();
  editor.destroy();
});

describe('where the pointer is', () => {
  /** Blocks one under the other, 100 px high, 20 px apart, 400 wide; the section is 20 px around them. */
  const scene = (items: Component[], over: Partial<Scene> = {}): Scene => {
    const root = editor.getWrapper()!;
    const section = by('box');
    const rects = new Map<Component, Rect>([[root, { left: 0, top: 0, width: 600, height: 1000 }]]);
    const list = section.components().models as Component[];
    rects.set(section, { left: 80, top: 80, width: 440, height: 40 + list.length * 120 });
    list.forEach((c, i) => rects.set(c, { left: 100, top: 100 + i * 120, width: 400, height: 100 }));
    return { root, items, rectOf: (c) => rects.get(c), isMoving: (c) => items.includes(c), parentOf: (c) => c.parent(), listOf: (c) => c.components().models, isBase: () => true, standsFor: () => undefined, ...over };
  };
  const at = (y: number, x = 300) => ({ x, y });

  // In words: a failing test would print the whole editor.
  const say = (...args: Parameters<typeof spotAt>) => {
    const spot = spotAt(...args);
    return spot ? `${spot.mode} ${spot.target.get('content')}` : 'nothing';
  };

  beforeEach(() => open('<p>One</p><p>Two</p><p>Three</p>'));

  test('passing by: before or after', () => {
    const s = scene([by('p', 2)]);
    expect(say(s, at(130), false)).toBe('before One');
    expect(say(s, at(170), false)).toBe('after One');
    expect(say(s, at(208), false)).toBe('after One');
    expect(say(s, at(212), false)).toBe('before Two');
  });

  test('slowing down: on its middle, its edges stay before and after', () => {
    const s = scene([by('p', 2)]);
    expect(say(s, at(150), true)).toBe('on One');
    expect(say(s, at(103), true)).toBe('before One');
    expect(say(s, at(197), true)).toBe('after One');
  });

  test('beside it only when the pointer went that way', () => {
    const p = [by('p', 2)];
    expect(say(scene(p, { sideways: 150 }), at(150, 490), true)).toBe('right One');
    expect(say(scene(p, { sideways: -150 }), at(150, 110), true)).toBe('left One');
    expect(say(scene(p, { sideways: 5 }), at(150, 490), true)).toMatch('on ');
    expect(say(scene(p), at(150, 490), true)).toMatch('right ');
  });

  test('on the dragged block nothing changes, unless the pointer meant the block that was there', () => {
    const s = scene([by('p', 2)]);
    expect(say(s, at(390), true)).toBe('nothing');
    const aim = { leaf: by('p', 1), rect: { left: 100, top: 340, width: 400, height: 100 } };
    expect(say(s, at(390), true, aim)).toBe('on Two');
    expect(say(s, at(390), false, aim)).toBe('nothing');
  });

  /** Lines of text, 18 px high and 16 px apart, one under the other. */
  const lines = (items: Component[], over: Partial<Scene> = {}) => {
    const s = scene(items, over);
    const top = by('box');
    const kids = top.components().models as Component[];
    const rects = new Map<Component, Rect>([[editor.getWrapper()!, { left: 0, top: 0, width: 600, height: 900 }], [top, { left: 0, top: 0, width: 600, height: 16 + kids.length * 34 }]]);
    kids.forEach((c, i) => rects.set(c, { left: 0, top: 16 + i * 34, width: 600, height: 18 }));
    return { ...s, rectOf: (c: Component) => rects.get(c), rects };
  };
  const fresh = [{ type: 'mahl-text', mahTag: 'p', content: 'New' } as any];

  test('one line of text: its upper and lower third are above and below it', () => {
    const s = lines(fresh);
    expect([17, 21, 25, 29, 33].map((y) => say(s, at(y), true))).toEqual(['before One', 'before One', 'on One', 'after One', 'after One']);
  });

  test('from the middle of a block to its side is another answer', () => {
    const spot = spotAt(scene(fresh), at(150), true)!;
    expect(spot.mode).toBe('on');
    expect(spot.zone!.left).toBeGreaterThan(160);
    expect(spot.zone!.left + spot.zone!.width).toBeLessThan(440);
    // A line of code is never combined with.
    open('<p>One</p>#if($a)<p>Two</p>#end');
    expect(say(lines(fresh), at(118 + 9), true)).toMatch(/^after/);
  });

  test('just under what a condition shows is after its #end, also where the section ends with it', () => {
    open('<p>One</p>#if($a)<p>Two</p>#end');
    const s = lines(fresh);
    const [, , two, end] = by('box').components().models as Component[];
    // The line takes no room: it is where the text before it ends.
    s.rects.set(end, { left: 0, top: 102, width: 600, height: 0 });
    s.rects.set(two, { left: 0, top: 84, width: 600, height: 18 });
    const mode = (y: number) => {
      const spot = spotAt(s, at(y), false)!;
      return [spot.mode, spot.target === end ? '#end' : spot.target === two ? 'Two' : spot.target.get('mahTag')];
    };
    expect(mode(98)).toEqual(['after', 'Two']);
    expect(mode(108)).toEqual(['after', '#end']);
    s.rects.set(by('box'), { left: 0, top: 0, width: 600, height: 102 });
    expect(mode(112)).toEqual(['after', '#end']);
    expect(mode(140)).toEqual(['after', 'box']);
  });

  test('where a block was before the preview pushed it away still means it', () => {
    const preview = {} as Component;
    const blocks = new Map(by('box').components().models.map((c: Component, i: number) => [c, { left: 100, top: 100 + i * 120, width: 400, height: 100 }]));
    const s = scene([by('p', 2)], { blocks, isMoving: (c) => c === preview || c === by('p', 2), rectOf: () => undefined });
    const all = by('box').components().models as Component[];
    // The dragged block's own hole is over One: only above or below it, never on it.
    const rects = new Map<Component, Rect>([[editor.getWrapper()!, { left: 0, top: 0, width: 600, height: 1000 }], [by('box'), { left: 80, top: 80, width: 440, height: 400 }], [all[2], { left: 100, top: 100, width: 400, height: 100 }]]);
    s.rectOf = (c) => rects.get(c);
    expect(say(s, at(130), false)).toBe('before One');
    expect(say(s, at(150), true)).toBe('before One');
    expect(say(s, at(180), true)).toBe('after One');
  });

  test('a section that got shorter: where it was is still in it', () => {
    const box = by('box');
    const s = scene([by('p', 0)], { sections: new Map([[box, { left: 80, top: 80, width: 440, height: 400 }]]) });
    const { rectOf } = s;
    s.rectOf = (c) => (c === box ? { left: 80, top: 80, width: 440, height: 300 } : rectOf(c));
    const spot = spotAt(s, at(470), false)!;
    expect([spot.mode, spot.target.get('content')]).toEqual(['after', 'Three']);
    expect(spotAt(s, at(600), false)!.target).toBe(box);
    // A box goes between sections.
    expect(spotAt({ ...s, items: [{ type: 'mahl-box', mahTag: 'box' } as any] }, at(470), false)!.target).toBe(box);
  });
});

describe('cards in a row', () => {
  const card = (t: string) => `<col width="33.33%"><box style="padding:8px"><p>${t}</p></box></col>`;
  const cards = () => source().match(/<p>\w+<\/p>/g)!.map((x) => x.replace(/<.*?>/g, '')).join(' ');
  beforeEach(() => open(`<row gap="16px">${['One', 'Two', 'Three'].map(card).join('')}</row>`));

  test('one dragged over another changes places with it, past its middle', () => {
    const items = [by('box', 1)];
    const row = by('row');
    const rects = new Map<Component, Rect>([[row, { left: 0, top: 0, width: 600, height: 100 }]]);
    row.components().models.forEach((c: Component, i: number) => rects.set(c, { left: i * 200, top: 0, width: 200, height: 100 }));
    const s: Scene = { root: editor.getWrapper()!, items, rectOf: (c) => rects.get(c), isMoving: () => false, parentOf: (c) => c.parent(), listOf: (c) => c.components().models as Component[], isBase: () => true, standsFor: () => undefined };
    const say = (x: number) => {
      const spot = spotAt(s, { x, y: 50 }, true);
      return spot ? `${spot.mode} ${row.components().models.indexOf(spot.target)}` : 'stays';
    };
    expect([100, 220, 320, 420, 590].map(say)).toEqual(['stays', 'before -1', 'right 1', 'right 1', 'right 2']);
  });

  test('by keyboard: along the row, then out of it', async () => {
    const before = source();
    for (const [to, out] of [['right', 'Two One Three'], ['left', 'One Two Three']]) {
      editor.select(by('box', 1));
      editor.runCommand(cmdMove, { to });
      expect(cards()).toBe(out);
      expect(source().match(/33\.33%/g)?.length ?? 0).toBe(to === 'right' ? 3 : 0);
      await undoes(before);
    }
  });
});

describe('without a mouse', () => {
  const move = (to: string) => editor.runCommand(cmdMove, { to });

  test.each([
    ['up', 1, '<p>Two</p><p>One</p><p>Three</p>'],
    ['down', 1, '<p>One</p><p>Three</p><p>Two</p>'],
    ['up', 0, '<p>One</p><p>Two</p><p>Three</p>'],
    ['left', 1, '<row gap="16px"><col width="50%"><p>Two</p></col><col width="50%"><p>One</p></col></row><p>Three</p>'],
    ['right', 1, '<row gap="16px"><col width="50%"><p>One</p></col><col width="50%"><p>Two</p></col></row><p>Three</p>'],
  ])('%s from %i', async (to, n, out) => {
    open('<p>One</p><p>Two</p><p>Three</p>');
    const before = source();
    editor.select(by('p', n));
    move(to);
    expect(inner()).toBe(out);
    if (out !== inner(before)) {
      expect(editor.getSelected()?.getEl?.()?.textContent ?? editor.getSelected()?.get('content')).toMatch(/Two/);
      await undoes(before);
    }
  });

  test('from card to card, and back to one card when the other is empty', () => {
    open('<row gap="16px"><col width="50%"><box style="padding:8px;background:#fee"><p>One</p><p>Two</p></box></col><col width="50%"><box style="padding:8px;background:#fee"><p>Three</p></box></col></row>');
    editor.select(by('p', 1));
    move('right');
    expect(inner()).toMatch(/<p>One<\/p><\/box><\/col>.*<p>Three<\/p><p>Two<\/p><\/box>/);
  });

  test('every result of joining is one of the palette', async () => {
    open('<img src="cid:a" width="60" height="60" alt="A"><p>One</p><btn href="#">Go</btn>');
    const before = source();
    editor.select(by('p'));
    const options = joinOptions(editor);
    expect(options.map((o) => o.label)).toContain('Icon card');
    expect(options.some((o) => /below/.test(o.detail))).toBe(true);
    for (let i = 0; i < options.length; i++) {
      editor.select(by('p'));
      editor.runCommand(cmdJoin, joinOptions(editor)[i]);
      expect(source(), options[i].label).not.toBe(before);
      expect(compileOpenMah(editor).errors).toEqual([]);
      await undoes(before);
    }
  });
});

test('the same for the other cards', () => {
  const card = (t: string) => `<col width="33.33%"><box style="padding:8px"><p>${t}</p></box></col>`;
  open(`<img src="cid:a" width="60" height="60" alt="A"><row gap="16px">${['One', 'Two', 'Three'].map(card).join('')}</row>`);
  const image = by('img');
  const make = making([image]);
  const plan = planFor(editor, [image], { mode: 'on', target: by('p') }, undefined)!;
  const twins = twinsOf(make, plan)!;
  expect(twins.others).toHaveLength(2);
  perform(make, plan);
  twins.repeat(twins.others);
  const boxes = inner().match(/<box.*?<\/box>/g)!;
  expect(boxes).toHaveLength(3);
  expect(new Set(boxes.map((b) => b.replace(/One|Two|Three/, '')))).toHaveProperty('size', 1);
  expect(boxes[0]).toContain('cid:a');
});

test('taking the icon out of a card made by a drop gives back the text', () => {
  open('<img src="cid:a" width="60" height="60" alt="A"><p>One</p><p>Two</p>');
  const image = by('img');
  perform(making([image]), planFor(editor, [image], { mode: 'on', target: by('p') }, undefined)!);
  expect(source()).toContain('<box');
  perform(making([image]), { spot: { mode: 'after', target: by('p', 1) }, choices: [] });
  expect(inner()).toBe('<p>One</p><p>Two</p><img src="cid:a" width="60" height="60" alt="A">');
});

test('a new layout goes around the block it is dropped on', () => {
  for (const [id, out] of [['mahb-box', /<box[^>]*><p>One<\/p><\/box>/], ['mahb-row-2', /<row[^>]*><col[^>]*><p>One<\/p><\/col><col/], ['mahb-quote', /<blockquote[^>]*><p>One<\/p><\/blockquote>/]] as [string, RegExp][]) {
    open('<p>One</p>');
    const items = [JSON.parse(JSON.stringify((editor.Blocks as any).get(id).get('content')))].flat();
    perform(making(items), planFor(editor, items, { mode: 'on', target: by('p') }, undefined)!);
    expect(source()).toMatch(out);
  }
});

test('one side of the spacing, the way it was written', () => {
  open('<box style="padding:8px"><p style="margin:0 0 16px">One</p></box>');
  setSpacing(by('box', 1), 'padding', 'left', 24);
  setSpacing(by('p'), 'margin', 'bottom', 0);
  expect(inner()).toBe('<box style="padding:8px 8px 8px 24px"><p style="margin:0">One</p></box>');
  setSpacing(by('box', 1), 'margin', 'top', 12);
  expect(inner()).toContain('margin-top:12px');
});

test('redo of a group that moved blocks into a new box puts them back in it', async () => {
  open('<p>One</p><p>Two</p>');
  const before = source();
  editor.UndoManager.group(() => {
    const [box] = by('box').append({ type: 'mahl-box', tagName: 'div', mahTag: 'box', mahAttrs: [] } as any) as Component[];
    by('p', 0).move(box, { at: 0 });
  });
  const after = source();
  expect(after).toMatch(/<box><p>One<\/p><\/box>/);
  await undoes(before);
  editor.UndoManager.redo();
  expect(source()).toBe(after);
});

describe('a new picture', () => {
  const block = () => JSON.parse(JSON.stringify((editor.Blocks as any).get('mahb-img').get('content')));

  test('comes in with a name of its own, a size and an alt', () => {
    open('<box><p>A</p></box>');
    const made = [0, 1].map(() => insertBlock(editor, 'mahb-img')!);
    const [a, b] = made.map((c) => Object.fromEntries((c.get('mahAttrs') as any[]).map((x) => [x.name, x.value])));
    for (const x of [a, b]) {
      expect(x.src).toMatch(/^cid:image-[a-z0-9]{6}$/);
      expect(x).toMatchObject({ width: '300', height: '200', alt: '' });
    }
    expect(a.src).not.toBe(b.src);
  });

  test('an older one without a name or size is pointed out, and filled in with a click', () => {
    open('<img src="" alt=""><img src="cid:a" width="120" height="40" alt=""><img src="cid:b" width="100%" alt="">');
    const found = () => blockIssues(editor).filter((i) => i.rule === 'image-size');
    expect(found().map((i) => i.text)).toEqual(['Image has no picture, width or height: mail clients differ in how they show it']);
    found()[0].fix!.run();
    expect(found()).toEqual([]);
    expect(inner()).toMatch(/<img src="cid:image-[a-z0-9]{6}" alt="" width="\d+" height="\d+"/);
  });

  test('a picture dropped on a new one brings its own size, not the stand-in’s', () => {
    open('<img src="cid:image-abc123" width="300" height="200" alt="">');
    const image = { type: 'mahl-el', tagName: 'img', mahTag: 'img', mahAttrs: [{ name: 'src', value: 'cid:a' }, { name: 'width', value: '240' }, { name: 'height', value: '60' }] };
    const plan = planFor(editor, [image], { mode: 'on', target: by('img') }, undefined)!;
    plan.pick = plan.choices.findIndex((c) => /replace/i.test(c.label));
    perform(making([image]), plan);
    expect(inner()).toMatch(/<img src="cid:a"[^>]*width="240"[^>]*height="60"|<img src="cid:a"[^>]*height="60"[^>]*width="240"/);
  });

  test('a picture dropped on the empty block brings its own width, at most the room there', () => {
    for (const [own, width] of [['240', '240'], ['900', '568']]) {
      open('<img src="" alt="">');
      const image = { type: 'mahl-el', tagName: 'img', mahTag: 'img', mahAttrs: [{ name: 'src', value: 'cid:a' }, { name: 'width', value: own }] };
      const plan = planFor(editor, [image], { mode: 'on', target: by('img') }, undefined)!;
      plan.pick = plan.choices.findIndex((c) => /replace/i.test(c.label));
      perform(making([image]), plan);
      expect(inner()).toMatch(new RegExp(`<img[^>]*width="${width}"`));
    }
  });
});

describe('a number on the canvas, typed', () => {
  test('px, sums and nonsense', () => {
    expect(['24', '24px', '8*3', '+4', '7.6', '-4', '', 'wide', '50%'].map((t) => typedPx(t, 20))).toEqual([24, 24, 24, 24, 8, undefined, undefined, undefined, undefined]);
  });

  test('Enter and a click elsewhere keep it once, Esc does not', () => {
    const write = vi.fn();
    const label = document.body.appendChild(document.createElement('div'));
    const field = (value: string) => {
      typeNumber(editor, label, { from: 20, write });
      const input = document.querySelector<HTMLInputElement>('.mah-num-edit')!;
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe('20');
      input.value = value;
      return input;
    };
    const press = (input: HTMLInputElement, key: string) => input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    press(field('32'), 'Enter');
    expect(write.mock.calls).toEqual([[32]]);
    press(field('40'), 'Escape');
    expect(write).toHaveBeenCalledTimes(1);
    field('12').blur();
    expect(write.mock.calls).toEqual([[32], [12]]);
    expect(document.querySelector('.mah-num-edit')).toBeNull();
    label.remove();
  });
});
