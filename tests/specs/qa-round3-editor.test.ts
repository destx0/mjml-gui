/** QA round 3: pictures, the title and fitted PNGs in the editor. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import { flushSync } from 'svelte';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { cmdExportEml } from '../../src/commands/exportEml';
import { exportChecks, imageChecks } from '../../src/commands/exportMenu';
import { parseEml } from '../../src/emlParse';
import { setLibraryContext } from '../../src/library/context';
import { loadMahSource } from '../../src/mah/editor';
import { readAttr, setAttrs } from '../../src/mah/editor/attrs';
import { createMahBinding } from '../../src/mah/editor/binding';
import { backgroundRows } from '../../src/mah/editor/designRows';
import { setHeadValue } from '../../src/mah/editor/emailSettings';
import { headValue } from '../../src/mah/editor/head';
import { pickAssetInto, pickedSrc } from '../../src/mah/editor/propFields';
import { canvasAttrs } from '../../src/mah/editor/types';
import { Fixer } from '../../src/pngFixer/fixer.svelte';
import { canvasOf, newSource } from '../../src/pngFixer/render';
import { bindProjectAssets, refreshCidImages } from '../../src/workspace/ui/assets';

let editor: Editor;
const tick = (ms = 3) => new Promise((r) => setTimeout(r, ms));
beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', storageManager: false, plugins: [mahmail] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
});
afterEach(() => setLibraryContext({}, editor));
afterAll(async () => {
  await tick();
  editor.destroy();
});

const open = (body: string, head = '') => loadMahSource(editor, { path: 'emails/T.mah', src: `${head}<body width="600">${body}</body>\n`, files: { 'components/Card.mah': '<box><img src="{{photo:image}}" alt=""></box>\n' } });
const source = () => String(editor.runCommand(cmdGetSource));
const find = (test: (c: Component) => boolean) => {
  let out: Component | undefined;
  editor.getWrapper()!.onAll((c) => void (!out && test(c) && (out = c)));
  return out!;
};
const byTag = (tag: string) => find((c) => c.get('mahTag') === tag);
/** No canvas frame here: the views, drawn by hand. */
function draw(model: any): HTMLElement {
  const cmp = editor.Components as any;
  cmp.getTypes().forEach((t: any) => !t.view.getEvents && (t.view.getEvents = () => ({})));
  const View = cmp.getType(model.get('type')).view;
  const view = new View({ model, config: { ...cmp.config, em: editor.getModel() }, componentTypes: cmp.getTypes() });
  view.render();
  return view.el;
}
const BLOB = 'blob:http://127.0.0.1:24817/1234';

describe('choosing a picture', () => {
  const choose = (props: Record<string, unknown> | string) => {
    const asset = editor.AssetManager.add(props as any) as any;
    const got: string[] = [];
    const run = vi.spyOn(editor, 'runCommand').mockImplementation(((_id: string, o: any) => o.select(asset, false)) as any);
    pickAssetInto(editor, (src) => got.push(src));
    run.mockRestore();
    editor.AssetManager.remove(asset);
    return got;
  };

  test('a project picture is its file, a placeholder of the app a cid:, others their address', () => {
    expect(choose({ type: 'image', src: BLOB, mjwsPath: 'assets/big hero.png' })).toEqual(['assets/big hero.png']);
    expect(choose({ type: 'image', src: 'http://127.0.0.1:24817/placeholders/600x300-78c5d6.png' })).toEqual(['cid:placeholder-600x300']);
    expect(choose({ type: 'image', src: 'https://cdn.x/a.png' })).toEqual(['https://cdn.x/a.png']);
    expect(pickedSrc('https://cdn.x/b.png')).toBe('https://cdn.x/b.png');
    expect(pickedSrc(undefined)).toBe('');
  });

  test('a background with a space is in quotes, and reads back', () => {
    open('<box><p>A</p></box>');
    const box = byTag('box');
    const rows: any[] = [];
    backgroundRows(editor, createMahBinding(editor, box), ((_label: string, ...f: any[]) => (rows.push(...f), document.createElement('div'))) as any, (onPick) => onPick('assets/big (1) hero.png'));
    (rows[0].el as HTMLElement).querySelector<HTMLElement>('[aria-label="Choose a background image"]')!.click();
    expect(source()).toContain(`background-image:url('assets/big (1) hero.png')`);
    expect((rows[0].el as HTMLElement).querySelector('input')!.value).toBe('assets/big (1) hero.png');
  });

  test('a blob: address that gets in some other way becomes its file', async () => {
    const project = { id: 'p', loadAssetUrls: async () => new Map([[ 'assets/a.png', BLOB ]]), assetUrl: (p: string) => (p === 'assets/a.png' ? BLOB : undefined) };
    bindProjectAssets(editor, { state: { project }, refreshStatus() {} } as any);
    await tick();
    open('<img src="cid:x" alt=""><box><p>A</p></box>');
    setAttrs(byTag('img'), { src: BLOB });
    setAttrs(byTag('box'), { 'style:background-image': `url(${BLOB})` });
    expect(source()).toContain('src="assets/a.png"');
    expect(source()).toContain('url(assets/a.png)');
    expect(source()).not.toContain('blob:');
  });
});

describe('export says what won’t arrive', () => {
  test('blob:, localhost and missing files, each with its block to show', async () => {
    setLibraryContext({ assetUrl: (p) => (p === 'assets/here.png' ? 'blob:here' : undefined) }, editor);
    open(`<img src="assets/here.png" alt="a"><img src="${BLOB}" alt="b"><box style="background-image:url('assets/not here.png')"><p>A</p></box><img src="cid:nope" alt="c">`);
    const checks = await exportChecks(editor);
    const local = checks.find((c) => /only this computer/.test(c.text))!;
    expect(local).toMatchObject({ level: 'warn', text: '1 image only this computer can see' });
    expect(readAttr(local.target!, 'src')).toBe(BLOB);
    const gone = checks.find((c) => /missing from the project/.test(c.text))!;
    expect(gone.text).toBe('1 image missing from the project');
    expect(gone.detail).toContain('assets/not here.png');
    expect(gone.target!.get('mahTag')).toBe('box');
    expect(readAttr(checks.find((c) => /no file/.test(c.text))!.target!, 'src')).toBe('cid:nope');
  });

  test('addresses other people can open are fine', () => {
    setLibraryContext({ assetUrl: () => 'blob:x' }, editor);
    const text = (html: string) => imageChecks(editor, html).map((c) => c.text).filter((t) => /computer|missing/.test(t));
    expect(text('<img src="https://localhost.example.com/a.png"><img src="https://x.com/?u=http://localhost/"><a href="http://localhost/">a</a><img src="assets/a.png">')).toEqual([]);
    for (const src of ['http://localhost:3000/a.png', 'http://127.0.0.1/a.png', 'https://[::1]/a.png']) expect(text(`<td style="background:url(${src})">`)).toHaveLength(1);
  });

  test('Show finds a component by its picture', () => {
    setLibraryContext({ assetUrl: () => undefined }, editor);
    open('<Card photo="assets/gone.png" />');
    const [check] = imageChecks(editor, '<img src="assets/gone.png">');
    expect(check.target?.get('mahTag')).toBe('Card');
  });

  test('the .eml says so too', async () => {
    const log = vi.spyOn(editor, 'log');
    open('<img src="assets/gone.png" alt="a">');
    await editor.runCommand(cmdExportEml);
    expect(log.mock.calls.map((c) => c[0]).join()).toContain('assets/gone.png');
    log.mockRestore();
  });
});

describe('the title as people read it', () => {
  test('entities in the source, text in the field and the subject', async () => {
    open('<p>A</p>', '<head>\n  <title>Tom &amp; Jerry&#39;s &lt;3</title>\n  <meta name="preheader" content="&quot;Hi&quot; &amp; bye">\n</head>\n');
    expect(headValue(editor, 'title')).toBe("Tom & Jerry's <3");
    expect(headValue(editor, 'preheader')).toBe('"Hi" & bye');
    expect(parseEml(await editor.runCommand(cmdExportEml) as unknown as string).subject).toBe("Tom & Jerry's <3");
  });

  test('saved so that it reads back the same', () => {
    open('<p>A</p>', '<head><title>x</title></head>\n');
    for (const title of ["Tom & Jerry's", 'Say &nbsp; </title>', '"A" > B', '#if($a && $b)A & B#end']) {
      setHeadValue(editor, 'title', title);
      setHeadValue(editor, 'preheader', title);
      const saved = source();
      open('<p>A</p>', saved.slice(0, saved.indexOf('<body')));
      expect([headValue(editor, 'title'), headValue(editor, 'preheader')]).toEqual([title, title]);
    }
    expect(source()).toContain('<title>#if($a && $b)A &amp; B#end</title>');
  });
});

describe('the canvas', () => {
  test('draws background pictures of the project', () => {
    const resolve = (p: string) => (p === 'assets/big hero.png' ? 'blob:hero' : undefined);
    open(`<box style="color:red;background-image:url('assets/big hero.png')"><p>A</p></box>`);
    expect(canvasAttrs(byTag('box'), resolve).style).toBe(`color:red;background-image:url('blob:hero')`);
    open('<box style="background-image:url(https://x/a.png)"><p>A</p></box>');
    expect(canvasAttrs(byTag('box'), resolve).style).toContain('url(https://x/a.png)');
    open('<box style="background-image:url(cid:hero)"><p>A</p></box>');
    expect(canvasAttrs(byTag('box'), resolve).style).toMatch(/url\(data:image\/svg/);
    expect(source()).toContain('url(cid:hero)');
  });

  test('a new icon.png replaces what stood in for cid:icon', () => {
    open('<img src="cid:icon" width="40" alt=""><box style="background-image:url(cid:icon)"><p>x <img src="cid:icon" alt=""></p></box>');
    const page = draw(editor.getWrapper()!);
    const drawn = () => page.innerHTML;
    const before = source();
    expect(drawn()).not.toContain('blob:icon');
    setLibraryContext({ assetUrl: (p) => (p === 'assets/icon.png' ? 'blob:icon' : undefined) }, editor);
    refreshCidImages(editor);
    expect(page.querySelector('img')!.getAttribute('src')).toBe('blob:icon');
    expect(page.querySelector('[data-mah-box]')!.getAttribute('style')).toContain('blob:icon');
    expect(drawn().match(/src="blob:icon"/g)).toHaveLength(2);
    expect(source()).toBe(before);
  });
});

test('fitted PNGs follow the canvas, its fit and trim', () => {
  const fixer = new Fixer();
  fixer.S = { ...fixer.S, w: 60, h: 60, fit: 'none', trim: false };
  const s = newSource('a.png', canvasOf(40, 20));
  s.bounds = { x: 0, y: 0, w: 10, h: 20 };
  fixer.sources.push(s, newSource('b.png', canvasOf(40, 20)));
  const [fitted, byHand] = fixer.sources;
  fixer.fitTo(fitted, 'fit');
  fixer.setScale(byHand, 150);
  const size = () => (flushSync(), [fixer.placeOf(fitted).bw, fixer.placeOf(fitted).bh]);
  expect(size()).toEqual([60, 30]);
  fixer.S.w = fixer.S.h = 100;
  expect(size()).toEqual([100, 50]);
  fixer.S.h = 20;
  expect(size()).toEqual([40, 20]);
  fixer.S.h = 100;
  for (const fit of ['cover', 'contain'] as const) {
    fixer.S.fit = fit;
    expect(size()).toEqual([100, 50]);
  }
  fixer.S.fit = 'stretch';
  expect(size()).toEqual([100, 100]);
  fixer.S.fit = 'none';
  fixer.S.trim = true;
  expect(size()).toEqual([50, 100]);
  // One sized by hand stays as it was.
  expect(byHand.t.sx).toBe(1.5);
  fixer.sources.splice(0);
  fixer.dispose();
  fixer.S.w = 10;
  flushSync();
});
