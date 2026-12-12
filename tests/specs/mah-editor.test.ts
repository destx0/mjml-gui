/**
 * .mah in the editor: files open on the canvas and save back unchanged;
 * edits serialize through the formatter; export compiles with compileMah.
 */
import grapesjs, { Editor } from 'grapesjs';
import { readdirSync, readFileSync } from 'fs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { compileMah, registerSass } from '../../src/mah';
import { closeMah, isMahActive, loadMahSource, readMah } from '../../src/mah/editor';
import { cmdDownloadVm, cmdDownloadMjml } from '../../src/commands/exportMenu';
import { velocity } from '../../src/templating/velocity';
import { DEMO_DATA } from '../../src/workspace/demoEmail';

registerSass(sass);

const ROOT = 'examples/nest-retirement';
const files: Record<string, string> = {};
['emails', 'components', 'styles'].forEach((dir) =>
  readdirSync(`${ROOT}/${dir}`).forEach((f) => {
    files[`${dir}/${f}`] = readFileSync(`${ROOT}/${dir}/${f}`, 'utf8');
  }),
);

let editor: Editor;

beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
});

afterAll(() => editor.destroy());

const open = (path: string, src = files[path]) => loadMahSource(editor, { path, src, files });

/** jsdom has no canvas frame: render a component's view by hand. */
const render = (model: any): HTMLElement => {
  const cmp = editor.Components as any;
  // Babel-compiled classes keep statics non-enumerable, so Backbone's extend drops them
  // (the ts-loader app build copies them).
  cmp.getTypes().forEach((t: any) => !t.view.getEvents && (t.view.getEvents = () => ({})));
  const View = editor.Components.getType(model.get('type'))!.view as any;
  const view = new View({ model, config: { ...cmp.config, em: editor.getModel() }, componentTypes: cmp.getTypes() });
  view.render();
  return view.el;
};

describe('round trip', () => {
  test.each(Object.keys(files).filter((p) => p.endsWith('.mah')))('%s opens and saves unchanged', (path) => {
    open(path);
    expect(isMahActive(editor)).toBe(true);
    expect(readMah(editor)).toBe(files[path]);
    expect(editor.Commands.run(cmdGetMjml)).toBe(files[path]);
  });

  test('entities, blank lines and inline markup survive', () => {
    const src = '<body width="600">\n  <p class="a">Tom &amp; Jerry&nbsp;<b>bold</b> ${name}</p>\n\n  <row gap="8px">\n    <col width="60px"><img src="x.png" width="60" alt=""></col>\n    <col>\n      #if($a)\n      <p>a</p>\n      #end\n    </col>\n  </row>\n  <!-- note -->\n</body>\n';
    open('emails/T.mah', src);
    expect(readMah(editor)).toBe(src);
  });
});

describe('canvas', () => {
  test('rows render as tables with the compiler cell attributes', () => {
    open('emails/T.mah', '<body width="600" stack-at="480px">\n  <row gap="24px">\n    <col width="60%">a</col>\n    <col>b</col>\n  </row>\n</body>\n');
    const row = editor.getWrapper()!.components().at(0);
    const table = render(row) as HTMLTableElement;
    expect(table.tagName).toBe('TABLE');
    const cells = Array.from(table.querySelectorAll(':scope > tbody > tr > td')) as HTMLElement[];
    expect(cells).toHaveLength(2);
    expect(cells[0].getAttribute('width')).toBe('60%');
    expect(cells[1].className).toContain('mah-s480');
    expect(cells[1].className).toContain('mah-g24');
    expect(cells[1].getAttribute('style')).toContain('padding-left:24px');
  });

  test('moving a column re-lays out gaps; saved source has no layout attributes', () => {
    open('emails/T.mah', '<body>\n  <row gap="10px">\n    <col class="a">a</col>\n    <col class="b">b</col>\n  </row>\n</body>\n');
    const row = editor.getWrapper()!.components().at(0);
    const second = row.components().at(1);
    second.remove({ temporary: true } as any);
    row.components().add(second, { at: 0 });
    const first = render(row).querySelector('td') as HTMLElement;
    expect(first.getAttribute('style') || '').not.toContain('padding-left');
    expect(readMah(editor)).toBe('<body>\n  <row gap="10px">\n    <col class="b">b</col>\n    <col class="a">a</col>\n  </row>\n</body>\n');
  });

  test('includes render their component, locked, and save as the include', () => {
    open('emails/Retirement.mah');
    const include = editor
      .getWrapper()!
      .find('[data-gjs-type="mahl-include"]')
      .concat(editor.getWrapper()!.components().filter((c) => c.get('type') === 'mahl-include'))[0];
    expect(include).toBeTruthy();
    expect(include.components().length).toBeGreaterThan(0);
    expect(include.components().at(0).get('selectable')).toBe(false);
  });

  test('attribute edits serialize through the formatter', () => {
    open('emails/T.mah', '<body>\n  <box class="card">\n    <p>x</p>\n  </box>\n</body>\n');
    const box = editor.getWrapper()!.components().at(0);
    box.set('mahAttrs', [...box.get('mahAttrs'), { name: 'style', value: 'padding:8px' }]);
    expect(readMah(editor)).toBe('<body>\n  <box class="card" style="padding:8px">\n    <p>x</p>\n  </box>\n</body>\n');
    expect(render(box).getAttribute('style')).toContain('padding:8px');
  });
});

describe('export', () => {
  test('cmdGetMjmlToHtml compiles the open .mah file (a Velocity template)', async () => {
    open('emails/Retirement.mah');
    const res = await editor.Commands.run(cmdGetMjmlToHtml);
    const direct = compileMah('emails/Retirement.mah', { readFile: (p) => files[p] });
    expect(res.errors).toEqual([]);
    expect(res.html).toContain('#if($ifMemRegistered.equalsIgnoreCase("true")');
    expect(res.html).toContain('${fundVal}');
    // Same compiler output (fonts/dark meta may add to <head> only).
    expect(res.html.replace(/<head>[\s\S]*<\/head>/, '')).toBe(direct.html.replace(/<head>[\s\S]*<\/head>/, ''));
  });

  test('exports a Velocity template (.vm) for the Java pipeline', async () => {
    open('emails/Retirement.mah');
    const vm: string = await editor.Commands.run(cmdDownloadVm);
    // Velocity is kept, not rendered: Java merges the data per recipient.
    expect(vm.startsWith("## Nest retirement options")).toBe(true);
    expect(vm).toContain('#set($preheader = "Understand your retirement options")');
    expect(vm).toContain('${fundVal}');
    const count = (re: RegExp) => (vm.match(re) || []).length;
    expect(count(/^\s*#(if|foreach)\(/gm)).toBe(count(/^\s*#end\b/gm));
    // And it renders: every scenario merges without errors.
    const scenarios = JSON.parse(DEMO_DATA).$scenarios || {};
    const names = Object.keys(scenarios);
    expect(names.length).toBeGreaterThan(0);
    names.forEach((name) => {
      const out = String(velocity.render(vm, scenarios[name]));
      expect(out).not.toMatch(/^\s*#(if|else|end)\b/m);
      expect(out).not.toContain('${');
    });
    // The source download is the .mah file itself.
    expect(editor.Commands.run(cmdDownloadMjml)).toBe(files['emails/Retirement.mah']);
  });

  test('the embedded .mah demo matches examples/nest-retirement', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { build, OUT } = require('../../tools/gen-mah-demo.js');
    expect(readFileSync(OUT, 'utf8')).toBe(build());
  });

  test('closing .mah hands the commands back to MJML', () => {
    open('emails/T.mah', '<p>x</p>\n');
    closeMah(editor);
    expect(isMahActive(editor)).toBe(false);
    editor.setComponents('<mjml><mj-body><mj-section><mj-column><mj-text>Hi</mj-text></mj-column></mj-section></mj-body></mjml>');
    expect(String(editor.Commands.run(cmdGetMjml))).toContain('<mj-text');
  });
});

test('canvas image placeholders never reach the source', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { restoreImageSources } = require('../../src/mah/editor/convert');
  expect(restoreImageSources('<p><img src="data:image/svg+xml,x" data-mah-src="cid:logo" width="40"> hi</p>')).toBe('<p><img src="cid:logo" width="40"> hi</p>');
  expect(restoreImageSources('<img src="a.png">')).toBe('<img src="a.png">');
});
