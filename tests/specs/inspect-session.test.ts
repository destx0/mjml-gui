/** The Inspector at work on Studio's email and on the canvas: what is changed in it is in the code, and what was picked stays picked. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import * as sass from 'sass';
import mahmail from '../../src';
import { inspectPrefs } from '../../src/inspect/prefs';
import { InspectSession } from '../../src/inspect/session.svelte';
import { studioHost } from '../../src/inspect/studioHost';
import { loadMahSource, readMah } from '../../src/mah/editor';
import { canvasHost } from '../../src/mah/editor/inspect/host';
import { getMahState } from '../../src/mah/editor/state';
import { registerSass } from '../../src/mah/styles';
import { inspectCommands } from '../../src/palette/sources/inspect';

const EMAIL = `<html><head><style>
.cta { color: red; padding: 4px 8px }
@media (min-width: 1px) { .cta { font-size: 18px !important; } }
</style></head><body>
<p class="cta" style="margin: 0; color: #fff" title="a &amp; b">One $name</p>
#if($vip)<p class="cta">Two</p>#end
</body></html>`;

function studio(source = EMAIL) {
  const said: string[] = [];
  const s = new InspectSession(
    studioHost({
      source: () => source,
      applyEdits(edits) {
        [...edits].sort((a, b) => b.start - a.start).forEach((e) => (source = source.slice(0, e.start) + e.text + source.slice(e.end)));
        return true;
      },
      reveal: () => undefined,
      say: (t) => void said.push(t),
      undo: () => undefined,
      redo: () => undefined,
      inbox: () => '',
      frame: () => null,
      picked: () => undefined,
    }),
  );
  s.refresh();
  return { s, said, src: () => source, set: (t: string) => ((source = t), s.refresh()) };
}
const named = (s: InspectSession, text: string) => s.doc!.nodes.find((n) => n.text.startsWith(text))!;
const rule = (s: InspectSession, selector: string, media = false) => s.look!.applied.find((a) => a.rule.selector === selector && !a.inherited && !!a.rule.media.length === media)!;
const decl = (s: InspectSession, selector: string, name: string, media = false) => rule(s, selector, media).rule.decls.find((d) => d.name === name)!;

beforeEach(() => inspectPrefs.set({ only: false, tab: 'styles', devtools: false }));

describe('in Studio', () => {
  test('a rule changes where it is written, for all or for one', async () => {
    const { s, src } = studio();
    s.pick(named(s, 'One'));
    expect(rule(s, '.cta').uses).toBe(2);
    await s.change(rule(s, '.cta'), decl(s, '.cta', 'padding'), { value: '6px' });
    expect(src()).toContain('.cta { color: red; padding: 6px }');
    inspectPrefs.set({ only: true });
    await s.change(rule(s, '.cta'), decl(s, '.cta', 'padding'), { value: '9px' });
    expect(src()).toContain('.cta { color: red; padding: 6px }');
    expect(src()).toContain('style="margin: 0; color: #fff; padding: 9px;"');
    await s.change(rule(s, '.cta', true), decl(s, '.cta', 'font-size', true), { value: '20px' });
    expect(src()).toContain('font-size: 20px !important;"');
    expect(s.node!.text).toBe('One $name');
  });
  test('changes made one after the other all land', async () => {
    const { s, src } = studio();
    s.pick(named(s, 'One'));
    const own = rule(s, '');
    void s.change(own, own.rule.decls[0], { value: '4px' });
    void s.toggle(own, own.rule.decls[1]);
    await s.add(own, [{ name: 'width', value: '10px' }]);
    expect(src()).toContain('style="margin: 4px; /* color: #fff; */ width: 10px;"');
  });
  test('what is picked stays when lines come before it, and goes with it', async () => {
    const { s, set, src } = studio();
    s.pick(named(s, 'Two'));
    set(src().replace('<body>', '<body><div><b>New</b></div>'));
    expect(s.node!.text).toBe('Two');
    await s.removeNode(s.node!);
    expect(src()).toContain('#if($vip)#end');
    expect(s.node!.tag).toBe('#if($vip)');
  });
  test('attributes and words', async () => {
    const { s, src } = studio();
    s.pick(named(s, 'One'));
    await s.setAttr('title', 'c');
    await s.setAttr('id', 'x');
    await s.setText('Three $name');
    expect(src()).toMatch(/<p (?=[^>]*title="c")(?=[^>]*id="x")[^>]*>Three \$name<\/p>/);
  });
  test('a long text is changed whole, not as the tree shows it', async () => {
    const long = `${'word '.repeat(40)}$name end`;
    const { s, src } = studio(`<body><p>${long}</p><p>Tom &amp; <b>x</b></p></body>`);
    s.pick(named(s, 'word'));
    expect(s.node!.text.length).toBeLessThan(long.length);
    expect(s.host.textOf!(s.node!)).toBe(long);
    await s.setText(long.replace('end', 'end & more'));
    expect(src()).toContain(`<p>${long.replace('end', 'end &amp; more')}</p>`);
    const lines = studio('<body><p>\n  Tom &amp; $name\n  are caf&eacute; owners\n</p></body>');
    lines.s.pick(named(lines.s, 'Tom'));
    expect(lines.s.host.textOf!(lines.s.node!)).toBe('Tom & $name are café owners');
    await lines.s.setText('Tom & $name were café owners');
    expect(lines.src()).toBe('<body><p>\n  Tom &amp; $name\n  were caf&eacute; owners\n</p></body>');
    s.pick(named(s, 'Tom'));
    expect(s.host.textOf!(s.node!)).toBeUndefined();
  });
  test('a side of the box is written where it was', async () => {
    const { s, src } = studio();
    s.pick(named(s, 'One'));
    await s.setSide('padding', 'left', '1px');
    await s.setSide('margin', 'top', '2px');
    expect(src()).toContain('padding: 4px 8px 4px 1px }');
    expect(src()).toContain('margin: 2px 0 0');
    await s.setSide('padding', 'left', '8px');
    expect(src()).toContain('padding: 4px 8px }');
  });
});

describe('on the canvas', () => {
  registerSass(sass as never);
  let editor: Editor;
  const FILES = { 'styles/a.scss': "$navy: #303940;\n.lead { color: $navy; margin: 0; }\n@media (max-width: 600px) { .lead { margin: 4px; } }\n" };
  const MAH = '<head>\n  <link rel="stylesheet" href="../styles/a.scss">\n</head>\n<body>\n  <box>\n    <p class="lead">Hello <b>there</b></p>\n    <p class="lead">Again</p>\n    <img src="cid:a" alt="x" width="10" height="10">\n  </box>\n</body>\n';
  beforeEach(() => {
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
  });
  afterEach(() => editor.destroy());
  /** No canvas is drawn here: each block gets an element of its own. */
  const draw = (c: Component) => {
    const el = document.createElement(String(c.get('mahTag') || 'div'));
    el.className = String((c.get('mahAttrs') as { name: string; value: string }[] | undefined)?.find((a) => a.name === 'class')?.value ?? '');
    el.innerHTML = c.getInnerHTML();
    Object.assign(el, { __gjsv: { model: c } });
    document.body.append(el);
    c.getEl = () => el as never;
    c.components().models.forEach(draw);
  };
  /** With its stylesheets compiled. */
  const open = async () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: { ...FILES } });
    draw(editor.getWrapper()!);
    const s: InspectSession = await new Promise((done) => {
      const session = new InspectSession(canvasHost(editor, { again: () => (session.refresh(), done(session)), choose: () => undefined }));
      session.refresh();
    });
    return s;
  };
  const file = () => getMahState(editor)!.files['styles/a.scss'];

  test('the project’s own stylesheet, with its variables', async () => {
    const s = await open();
    s.pick(named(s, 'Hello'));
    expect(decl(s, '.lead', 'color')).toMatchObject({ value: '$navy', final: '#303940' });
    expect(s.host.colors('styles/a.scss')[0]).toEqual({ name: '$navy', value: '#303940' });
    await s.change(rule(s, '.lead'), decl(s, '.lead', 'margin'), { value: '8px' });
    expect(file()).toContain('.lead { color: $navy; margin: 8px; }');
  });
  test('only this one: a variable becomes what it stands for', async () => {
    const s = await open();
    inspectPrefs.set({ only: true });
    s.pick(named(s, 'Again'));
    await s.change(rule(s, '.lead'), decl(s, '.lead', 'color'), {}, true);
    expect(readMah(editor)).toMatch(/<p class="lead" style="color:\s*#303940;?">Again/);
    expect(file()).toBe(FILES['styles/a.scss']);
  });
  test('attributes keep their quotes', async () => {
    const s = await open();
    s.pick(s.doc!.nodes.find((n) => n.tag === 'img')!);
    await s.setAttr('alt', `It's 5" wide`);
    expect(readMah(editor)).toContain(`alt="It's 5&quot; wide"`);
    s.refresh();
    expect(s.node!.attrs.find((a) => a.name === 'alt')!.value).toBe(`It's 5" wide`);
  });
});

test('commands say how it is used now', () => {
  let shown = 0;
  const all = () => inspectCommands(() => shown++) as Record<string, { checked: boolean; run(): void }>;
  expect(all()['inspect.styles'].checked).toBe(true);
  all()['inspect.devtools'].run();
  expect(all()['inspect.styles'].checked).toBe(false);
  all()['inspect.why'].run();
  expect(inspectPrefs.get()).toMatchObject({ tab: 'why', devtools: false });
  expect(shown).toBe(2);
});
