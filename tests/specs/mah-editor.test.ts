/**
 * .mah in the editor: files open on the canvas and save back unchanged;
 * edits serialize through the formatter; export compiles with compileMah.
 */
import { canvasCss } from '../../src/mah/editor/canvas';
import grapesjs, { Editor } from 'grapesjs';
import { readdirSync, readFileSync } from 'fs';
import grapesJSMJML from '../../src';
import { cmdGetSource, cmdGetHtml } from '../../src/commands';
import { compileMah, compileMahSource } from '../../src/mah';
import { closeMah, compileOpenMah, isMahActive, loadMahSource, readMah, templateSource } from '../../src/mah/editor';
import { createMahBinding } from '../../src/mah/editor/binding';
import { mahEmailSections, mahSections } from '../../src/mah/editor/inspector';
import { componentAtOffset, rangeOfComponent } from '../../src/mah/editor/sourceMap';
import { cmdDownloadVm, cmdDownloadSource } from '../../src/commands/exportMenu';
import { velocity } from '../../src/templating/velocity';
import { DEMO_DATA } from '../../src/mah/editor/demoData';
import { restoreImageSources } from '../../src/mah/editor/convert';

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

describe('buttons on the canvas', () => {
  test('one in a column keeps its padding and corners: it does not take over the collapsed borders of the row', () => {
    open('emails/Btn.mah', '<body>\n  <row><col><btn href="https://x.test" style="padding: 16px 24px; border-radius: 8px">Go</btn></col></row>\n</body>\n');
    const el = render((editor.getWrapper() as any).findType('mahl-btn')[0]);
    expect(el.style.display).toBe('table');
    expect(el.style.borderCollapse).toBe('separate');
    expect(el.style.borderSpacing).toMatch(/^0(px)?$/);
    expect([el.style.padding, el.style.borderRadius]).toEqual(['16px 24px', '8px']);
  });
});

describe('round trip', () => {
  test("a component's content with an image beside paragraphs saves back as written", () => {
    const path = 'emails/Help.mah';
    const src = `<body>\n  <ContentSection>\n    <HelpBox title="Help">\n      <p>One</p>\n      <img class="pw-logo" src="cid:x" width="200" height="91" alt="Logo">\n      <p>Two</p>\n    </HelpBox>\n  </ContentSection>\n</body>\n`;
    loadMahSource(editor, { path, src, files: { ...files, [path]: src } });
    expect(readMah(editor)).toBe(src);
  });

  test.each(Object.keys(files).filter((p) => p.endsWith('.mah')))('%s opens and saves unchanged', (path) => {
    open(path);
    expect(isMahActive(editor)).toBe(true);
    expect(readMah(editor)).toBe(files[path]);
    expect(editor.Commands.run(cmdGetSource)).toBe(files[path]);
  });

  test('entities, blank lines and inline markup survive', () => {
    const src = '<body width="600">\n  <p class="a">Tom &amp; Jerry&nbsp;<b>bold</b> ${name}</p>\n\n  <row gap="8px">\n    <col width="60px"><img src="x.png" width="60" alt=""></col>\n    <col>\n      #if($a)\n        <p>a</p>\n      #end\n    </col>\n  </row>\n  <!-- note -->\n</body>\n';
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
    // The gap is the line's, as it is between flex items: a hidden column takes its own along.
    const key = table.getAttribute('data-mah-cols');
    expect(key).toBe('24-b-480u');
    expect(canvasCss(editor)).toContain(`[data-mah-cols="${key}"] > tbody > tr { display: flex; gap: 24px; }`);
    expect(cells[0].getAttribute('style')).toContain('--mah-w:60%');
    expect(cells[1].getAttribute('style')).toContain('--mah-w:calc((40% - 24px) / 1)');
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

  test('built-in blocks (grid, menu, social, video) draw what they compile to, locked, and save as written', () => {
    const src =
      '<body width="600">\n  <grid cols="2" gap="16px">\n    <p>One</p>\n    <p>Two</p>\n  </grid>\n  <menu separator="|">\n    <a href="/a">A</a>\n    <a href="/b">B</a>\n  </menu>\n  <social size="24">\n    <a href="https://f" icon="cid:fb" title="Facebook"></a>\n  </social>\n  <video src="https://youtu.be/dQw4w9WgXcQ" alt="Watch"></video>\n</body>\n';
    open('emails/T.mah', src);
    expect(readMah(editor)).toBe(src);
    const prims = editor.getWrapper()!.components().filter((c) => c.get('type') === 'mahl-prim');
    expect(prims.map((c) => c.get('mahTag'))).toEqual(['grid', 'menu', 'social', 'video']);
    const grid = prims[0];
    expect(grid.components().at(0).get('tagName')).toBe('table');
    expect(grid.components().at(0).get('selectable')).toBe(false);
    expect(render(grid).getAttribute('cols')).toBeNull();
    // An attribute edit redraws it and saves through the formatter.
    grid.set('mahAttrs', [{ name: 'cols', value: '1' }]);
    expect(grid.find('td[width="100%"]').length).toBeGreaterThan(0);
    expect(readMah(editor)).toContain('<grid cols="1">\n    <p>One</p>');
    const video = prims[3];
    expect(render(video).querySelector('img')?.getAttribute('src')).toContain('img.youtube.com/vi/dQw4w9WgXcQ');
    prims.forEach((c) => {
      const built = mahSections(editor, c);
      expect(built.el.textContent).toContain('When it shows');
      built.update();
    });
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
  test('cmdGetHtml compiles the open .mah file (a Velocity template)', async () => {
    open('emails/Retirement.mah');
    const res = await editor.Commands.run(cmdGetHtml);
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
    expect(editor.Commands.run(cmdDownloadSource)).toBe(files['emails/Retirement.mah']);
  });

  test('the embedded .mah demo and the welcome email match their examples', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { build, OUT, buildWelcome, WELCOME_OUT } = require('../../tools/gen-mah-demo.js');
    expect(readFileSync(OUT, 'utf8')).toBe(build());
    expect(readFileSync(WELCOME_OUT, 'utf8')).toBe(buildWelcome());
  });

  test('with no .mah file open there is no source to export', () => {
    open('emails/T.mah', '<p>x</p>\n');
    closeMah(editor);
    expect(isMahActive(editor)).toBe(false);
    expect(editor.Commands.run(cmdGetSource)).toBe('');
  });
});

test('canvas image placeholders never reach the source', () => {
  expect(restoreImageSources('<p><img src="data:image/svg+xml,x" data-mah-src="cid:logo" width="40"> hi</p>')).toBe('<p><img src="cid:logo" width="40"> hi</p>');
  expect(restoreImageSources('<img src="a.png">')).toBe('<img src="a.png">');
});

describe('editing parity (phase 2b)', () => {
  const SRC = '<body width="600">\n  <h1>Hi ${name}</h1>\n  #if($a)\n  <row gap="8px">\n    <col width="40%"><p>left</p></col>\n    <col><btn href="https://x">Go</btn></col>\n  </row>\n  #end\n</body>\n';

  test('code ⇄ canvas: components map to their source range and back', () => {
    open('emails/T.mah', SRC);
    const src = readMah(editor);
    const wrapper = editor.getWrapper()!;
    const btn = wrapper.find('a')[0] || (wrapper as any).findType('mahl-btn')[0];
    const range = rangeOfComponent(editor, src, btn)!;
    expect(src.slice(range.start, range.end)).toBe('<btn href="https://x">Go</btn>');
    expect(src.slice(range.start, range.openEnd)).toBe('<btn href="https://x">');
    const directive = wrapper.components().at(1);
    const dr = rangeOfComponent(editor, src, directive)!;
    expect(src.slice(dr.start, dr.end)).toBe('#if($a)');
    // Cursor inside "left" picks the <p>; inside the row's open tag picks the row.
    expect(componentAtOffset(editor, src, src.indexOf('left'))?.get('mahTag')).toBe('p');
    expect(componentAtOffset(editor, src, src.indexOf('gap='))?.get('mahTag')).toBe('row');
    expect(componentAtOffset(editor, src, src.indexOf('Go'))).toBe(btn);
  });

  test('the Design binding edits attributes and inline style, undoably', async () => {
    open('emails/T.mah', SRC);
    editor.UndoManager.clear();
    // The undo manager merges changes made in one tick into one step.
    const tick = () => new Promise((r) => setTimeout(r, 10));
    const row = (editor.getWrapper() as any).findType('mahl-row')[0];
    const b = createMahBinding(editor, row);
    b.set({ gap: '16px', 'no-stack': null as any, 'style:background-color': '#fff' });
    expect(readMah(editor)).toContain('<row gap="16px" no-stack style="background-color:#fff">');
    await tick();
    b.set({ 'style:background-color': '' });
    expect(readMah(editor)).toContain('<row gap="16px" no-stack>');
    await tick();
    editor.UndoManager.undo();
    expect(readMah(editor)).toContain('<row gap="16px" no-stack style="background-color:#fff">');
  });

  test('the Design panel builds sections for each .mah kind', () => {
    open('emails/T.mah', SRC);
    const wrapper = editor.getWrapper() as any;
    ['mahl-row', 'mahl-col', 'mahl-btn', 'mahl-directive', 'mahl-text'].forEach((type) => {
      const built = mahSections(editor, wrapper.findType(type)[0]);
      expect(built.el.querySelectorAll('section').length).toBeGreaterThan(0);
      built.update();
    });
    const email = mahEmailSections(editor);
    expect(email.el.textContent).toContain('Title');
  });

  test('every .mah element block inserts and saves as valid .mah', () => {
    const blocks = editor.Blocks.getAll().filter((b: any) => String(b.getId()).startsWith('mahb-'));
    expect(blocks.length).toBeGreaterThan(10);
    blocks.forEach((block: any) => {
      open('emails/T.mah', '<body width="600">\n  <p>x</p>\n</body>\n');
      editor.getWrapper()!.append(block.get('content'));
      const out = readMah(editor);
      expect(out).not.toBe('<body width="600">\n  <p>x</p>\n</body>\n');
      expect(compileOpenMah(editor, out).errors).toEqual([]);
    });
  });
});

describe('phase 2c', () => {
  test('dark mode settings live in the .mah head and reach the export', async () => {
    const { getDarkSettings, setDarkSettings } = await import('../../src/darkMode');
    open('emails/T.mah', '<head>\n  <title>T</title>\n</head>\n<body width="600">\n  <box style="background-color:#ffffff"><p>Hi</p></box>\n</body>\n');
    setDarkSettings(editor, { scheme: 'light dark', background: '#111111', text: '#eeeeee' });
    const src = readMah(editor);
    expect(src).toContain('mahmail:dark');
    expect(getDarkSettings(editor)).toEqual({ scheme: 'light dark', background: '#111111', text: '#eeeeee' });
    // Reopening reads them back from the file.
    open('emails/T.mah', src);
    expect(getDarkSettings(editor)?.background).toBe('#111111');
    const { html } = await editor.Commands.run(cmdGetHtml);
    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).toContain('[role="article"] p:not([style*="background"])');
    expect(html).toMatch(/<meta name="color-scheme" content="light dark">/);
    // The canvas does not follow the OS setting.
    expect(canvasCss(editor)).not.toContain('prefers-color-scheme');
    setDarkSettings(editor, null);
    expect(readMah(editor)).not.toContain('mahmail:dark');
  });

  test('template variables and the audit see inside includes', () => {
    open('emails/Retirement.mah');
    const src = templateSource(editor);
    expect(src).not.toContain('<include');
    expect(src).toContain('<style>');
  });
});

describe('phase 3 — connect the panels', () => {
  test('tokens parser reads colors, spacing and breakpoints from tokens.css', async () => {
    const { mahTokens, projectStyleClasses } = await import('../../src/mah/editor/tokens');
    open('emails/Retirement.mah');
    const tokens = mahTokens(editor);
    expect(tokens.colors.find((c) => c.name === '--navy')?.value).toBe('#28465f');
    expect(tokens.colors.find((c) => c.name === '--primary')?.value).toBe('#295a76');
    expect(tokens.spacing.find((s) => s.name === '--space-md')?.value).toBe('24px');
    expect(tokens.breakpoints).toEqual({ mobile: 767, tablet: 991 });

    const classes = projectStyleClasses(editor);
    expect(classes.find((c) => c.name === 'fs-32')?.category).toBe('Type');
    expect(classes.find((c) => c.name === 'btn')?.category).toBe('Buttons');
    expect(classes.find((c) => c.name === 'why-box')?.category).toBe('Boxes');
    expect(classes.find((c) => c.name === 'mb-24')?.category).toBe('Utilities');
  });

  test('style picker and token popovers apply classes, colors and spacing', async () => {
    const { openStylePicker, openSpacingTokens } = await import('../../src/mah/editor/inspector');
    const { openBrandColors } = await import('../../src/inspector/fields');
    open('emails/Retirement.mah');
    const p = (editor.getWrapper() as any).findType('mahl-text')[0];
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);

    // Style picker toggles classes from system.css.
    let current = ['fs-18'];
    const stylePop = openStylePicker(
      editor,
      anchor,
      () => current,
      (name) => {
        current = current.includes(name) ? current.filter((c) => c !== name) : [...current, name];
      },
    );
    const items = Array.from(stylePop.querySelectorAll('.mah-style-item')) as HTMLButtonElement[];
    const centerBtn = items.find((b) => b.textContent?.includes('.center'))!;
    expect(centerBtn).toBeTruthy();
    centerBtn.click();
    expect(current).toEqual(['fs-18', 'center']);
    stylePop.remove();

    // Color popover shows tokens.css swatches when .mah is active.
    let pickedColor = '';
    const colorPop = openBrandColors(editor, anchor, '', (c) => (pickedColor = c));
    const navyBtn = Array.from(colorPop.querySelectorAll('.mah-tok-item')).find((b) => b.textContent?.includes('--navy')) as HTMLButtonElement;
    expect(navyBtn).toBeTruthy();
    navyBtn.click();
    expect(pickedColor).toBe('#28465f');

    // Spacing popover shows tokens.css spacing values.
    let pickedSpace = '';
    const spacePop = openSpacingTokens(editor, anchor, '', (v) => (pickedSpace = v));
    const smBtn = Array.from(spacePop.querySelectorAll('.mah-tok-item')).find((b) => b.textContent?.includes('--space-sm')) as HTMLButtonElement;
    expect(smBtn).toBeTruthy();
    smBtn.click();
    expect(pickedSpace).toBe('16px');

    expect(p).toBeTruthy();
    anchor.remove();
  });

  test('responsive editing writes @media rules to the email head style and undoes cleanly', async () => {
    const { getResponsive } = await import('../../src/responsive');
    const { clearMahTierOverrides, getMahOverrides } = await import('../../src/mah/editor/responsive');
    const src = `<head>
  <title>Test</title>
  <link rel="stylesheet" href="../styles/system.css">
</head>
<body class="email" width="600" stack-at="767px">
  <box>
    <p class="hero-copy">Unique</p>
    <p class="fs-18">Shared 1</p>
    <p class="fs-18">Shared 2</p>
  </box>
</body>
`;
    open('emails/T.mah', src);
    const ctrl = getResponsive(editor);
    expect(ctrl.getBreakpoints()).toEqual({ tablet: 768, desktop: 992 });

    const texts = (editor.getWrapper() as any).findType('mahl-text');
    const uniqueP = texts[0];
    const sharedP1 = texts[1];
    const sharedP2 = texts[2];

    // Unique class reuses `.hero-copy` without adding a generated class.
    ctrl.setScope('tablet');
    const ub = createMahBinding(editor, uniqueP);
    ub.set({ 'style:font-size': '20px' });
    ctrl.setScope('mobile');
    ub.set({ 'style:font-size': '16px', 'style:padding': '8px' });

    expect(ub.get('style:font-size')).toMatchObject({ value: '16px', overridden: true, inherited: false });
    expect(getMahOverrides(editor, uniqueP)).toEqual({
      tablet: { 'font-size': '20px' },
      mobile: { 'font-size': '16px', padding: '8px' },
    });

    const out = readMah(editor);
    // Tablet @media comes before Mobile @media so Mobile wins the cascade.
    expect(out.indexOf('@media (max-width: 991px)')).toBeGreaterThan(-1);
    expect(out.indexOf('@media (max-width: 767px)')).toBeGreaterThan(out.indexOf('@media (max-width: 991px)'));
    expect(out).toContain('.hero-copy { font-size: 20px; }');
    expect(out).toContain('.hero-copy { font-size: 16px; padding: 8px; }');
    // Compiles cleanly with !important inside @media.
    const compiled = compileOpenMah(editor, out);
    expect(compiled.errors).toEqual([]);
    expect(compiled.html).toContain('.hero-copy { font-size: 16px !important; padding: 8px !important; }');

    // Editing a shared class allocates a clean class for just that element.
    editor.UndoManager.clear();
    const tick = () => new Promise((r) => setTimeout(r, 15));
    await tick();
    const sb = createMahBinding(editor, sharedP1);
    sb.set({ 'style:color': '#28465f' });
    const afterShared = readMah(editor);
    expect(afterShared).toContain('<p class="fs-18 p-1">Shared 1</p>');
    expect(afterShared).toContain('<p class="fs-18">Shared 2</p>');
    expect(afterShared).toContain('.p-1 { color: #28465f; }');
    expect(getMahOverrides(editor, sharedP2)).toEqual({});

    // Undo restores both class and <style>.
    await tick();
    editor.UndoManager.undo();
    const afterUndo = readMah(editor);
    expect(afterUndo).not.toContain('p-1');

    // Resetting & clearing prunes empty rules and empty <style>.
    clearMahTierOverrides(editor, uniqueP, 'mobile');
    clearMahTierOverrides(editor, uniqueP, 'tablet');
    expect(readMah(editor)).not.toContain('<style>');

    ctrl.setScope('base');
  });

  test('logic panel edits #if/#elseif/#else/#foreach directives and manages branches', async () => {
    const { addMahBranch, directiveBlock, mahLogicSection, removeMahBranch, unwrapMahBlock, wrapMahBlock } = await import('../../src/mah/editor/logic');
    const src = `<body>
  #if($tier == "gold")
  #if($nested)
  <p>Nested</p>
  #end
  <p>Gold</p>
  #else
  <p>Standard</p>
  #end
  #foreach($item in $orders)
  <p>\${item}</p>
  #end
</body>
`;
    open('emails/T.mah', src);
    const kids = editor.getWrapper()!.components().models;
    const outerIf = kids[0];
    const outerElse = kids[5];
    const outerEnd = kids[7];
    const loop = kids[8];

    // Nested #if/#end does not confuse outer block matching.
    const block = directiveBlock(outerIf)!;
    expect(block.kind).toBe('if');
    expect(block.branches).toEqual([outerIf, outerElse]);
    expect(block.closer).toBe(outerEnd);

    // Visual condition builder updates #if directive.
    const sec = mahLogicSection(editor, outerIf);
    const valInput = sec.el.querySelector('.mjf-cond-val') as HTMLInputElement;
    expect(valInput?.value).toBe('gold');
    valInput.value = 'platinum';
    valInput.dispatchEvent(new Event('input'));
    expect(readMah(editor)).toContain('#if($tier == "platinum")');

    // + Else if inserts before #else.
    const elseifCmp = addMahBranch(editor, outerIf, 'elseif')!;
    expect(elseifCmp).toBeTruthy();
    const afterAdd = readMah(editor);
    expect(afterAdd.indexOf('#elseif($condition)')).toBeGreaterThan(afterAdd.indexOf('Gold'));
    expect(afterAdd.indexOf('#elseif($condition)')).toBeLessThan(afterAdd.indexOf('#else\n'));

    // Remove branch deletes #elseif and its placeholder body.
    removeMahBranch(editor, elseifCmp);
    expect(readMah(editor)).not.toContain('#elseif');

    // Visual loop builder edits #foreach, and unwrap removes #foreach/#end while keeping content.
    const loopSec = mahLogicSection(editor, loop);
    const itemInput = loopSec.el.querySelector('.mjf-cond-item') as HTMLInputElement;
    expect(itemInput?.value).toBe('item');
    itemInput.value = 'order';
    itemInput.dispatchEvent(new Event('input'));
    expect(readMah(editor)).toContain('#foreach($order in $orders)');

    unwrapMahBlock(editor, loop);
    const unwrapped = readMah(editor);
    expect(unwrapped).not.toContain('#foreach');
    expect(unwrapped).toContain('<p>${item}</p>');

    // A block around what is selected: its opening line is selected, to fill in.
    const p = (editor.getWrapper() as any).components().models.filter((c: any) => c.get('mahTag') === 'p').pop();
    const opener = wrapMahBlock(editor, p, '#if($vip)')!;
    expect(editor.getSelected()).toBe(opener);
    expect(readMah(editor)).toMatch(/#if\(\$vip\)\s*<p>\$\{item\}<\/p>\s*#end/);
  });

  test('component props are typed and <content> areas are live drop targets', async () => {
    const { componentContentAreas, componentPropSpecs } = await import('../../src/mah/include');
    const { includeSlotsOf } = await import('../../src/mah/editor/convert');
    const { updateMahFiles } = await import('../../src/mah/editor');

    // Typed prop inference.
    expect(componentPropSpecs(files['components/LegendItem.mah'])).toEqual([
      { name: 'class', default: '', kind: 'text' },
      { name: 'color', kind: 'color' },
    ]);
    expect(componentPropSpecs(files['components/FeatureCard.mah'])).toEqual([
      { name: 'icon', kind: 'image' },
      { name: 'title', kind: 'text' },
    ]);
    expect(componentContentAreas(files['components/FeatureCard.mah'])).toEqual([{ name: '', hasFallback: false }]);

    // Live default slot inside FeatureCard: drop content, edit prop (keeps slot!), sourceMap works.
    const src = `<head>
  <link rel="stylesheet" href="../styles/system.css">
</head>
<body width="600">
  <include src="../components/FeatureCard.mah" icon="cid:TakeAllMoney" title="Initial">
    <p class="fs-18">First</p>
  </include>
</body>
`;
    open('emails/T.mah', src);
    const inc = (editor.getWrapper() as any).findType('mahl-include')[0];
    const slots = includeSlotsOf(inc);
    expect(slots).toHaveLength(1);
    expect(slots[0].get('droppable')).toBeTruthy();
    expect(slots[0].components().at(0).get('selectable')).not.toBe(false);

    // Source map finds components inside a live slot.
    const liveP = slots[0].components().at(0);
    const curSrc = readMah(editor);
    const r = rangeOfComponent(editor, curSrc, liveP)!;
    expect(curSrc.slice(r.start, r.end)).toBe('<p class="fs-18">First</p>');
    expect(componentAtOffset(editor, curSrc, curSrc.indexOf('First'))).toBe(liveP);

    // Dropping a new paragraph into the slot serializes inside <include>.
    slots[0].components().add({ type: 'mahl-text', tagName: 'p', mahTag: 'p', mahAttrs: [], content: 'Dropped' } as any);
    expect(readMah(editor)).toContain('<p>Dropped</p>');

    // Editing a prop re-expands chrome while preserving the dropped child.
    createMahBinding(editor, inc).set({ title: 'Updated' });
    const afterProp = readMah(editor);
    expect(afterProp).toContain('title="Updated"');
    expect(afterProp).toContain('<p>Dropped</p>');
    expect(compileOpenMah(editor, afterProp).html).toContain('Updated');
    expect(compileOpenMah(editor, afterProp).html).toContain('Dropped');

    // Named content slots serialize back with `into="name"`.
    const namedCard = '<box><div class="head"><content name="header" /></div><div class="body"><content /></div></box>\n';
    const withNamed = { ...files, 'components/NamedCard.mah': namedCard };
    loadMahSource(editor, {
      path: 'emails/T.mah',
      src: '<body>\n  <include src="../components/NamedCard.mah">\n    <h2 into="header">Head</h2>\n    <p>Body</p>\n  </include>\n</body>\n',
      files: withNamed,
    });
    const namedInc = (editor.getWrapper() as any).findType('mahl-include')[0];
    const namedSlots = includeSlotsOf(namedInc);
    expect(namedSlots.map((s) => s.get('mahSlot'))).toEqual(['header', '']);
    namedSlots[0].components().add({ type: 'mahl-text', tagName: 'p', mahTag: 'p', mahAttrs: [], content: 'Sub' } as any);
    const savedNamed = readMah(editor);
    expect(savedNamed).toContain('<h2 into="header">Head</h2>');
    expect(savedNamed).toContain('<p into="header">Sub</p>');
    expect(savedNamed).toContain('<p>Body</p>');

    // updateMahFiles refreshes component blocks in Elements.
    updateMahFiles(editor, { ...withNamed, 'components/Fresh.mah': '<box><p>{{msg}}</p><content /></box>\n' });
    const freshBlock = editor.Blocks.get('mahb-inc-Fresh') as any;
    expect(freshBlock).toBeTruthy();
    expect(freshBlock.get('content').mahSelfClosing).toBe(false);
    // Its media is a wireframe of the component, and it takes a whole row.
    expect(freshBlock.get('media')).toContain('class="mah-cmp-preview"');
    expect(freshBlock.get('attributes').class).toBe('mah-cmp-block');
    expect(freshBlock.get('content').mahTag).toBe('Fresh');
  });
  test('every demo component drops in from Elements with its preview, and compiles cleanly', () => {
    const src = '<head>\n  <link rel="stylesheet" href="../styles/system.css">\n</head>\n<body class="email">\n  <p>Start</p>\n</body>\n';
    open('emails/Built.mah', src);
    const names = Object.keys(files)
      .filter((p) => p.startsWith('components/'))
      .map((p) => p.slice('components/'.length, -'.mah'.length));
    expect(names).toEqual(expect.arrayContaining(['LogoHeader', 'Hero', 'ContentSection', 'Callout', 'HelpBox', 'Footer']));
    names.forEach((name) => {
      const block = editor.Blocks.get(`mahb-inc-${name}`) as any;
      expect(block).toBeTruthy();
      expect(block.get('media')).toContain('class="mah-cmp-preview"');
      editor.getWrapper()!.append(block.get('content'));
    });
    const saved = readMah(editor);
    names.forEach((name) => expect(saved).toMatch(new RegExp(`<${name}[\\s/>]`)));
    const res = compileMahSource(saved, { path: 'emails/Built.mah', host: { readFile: (p: string) => files[p] } });
    expect(res.diagnostics.filter((d) => d.level === 'error')).toEqual([]);
    // Fallback content stands in until something is dropped into the component.
    expect(res.html).toContain('Your headline');
    expect(res.html).toContain('Write your message here.');
  });

  test('create component (⌥⌘K) turns a .mah box into components/<Name>.mah and a <Name /> tag', async () => {
    const { setLibraryActions } = await import('../../src/library/context');
    const { canExtractMah, createMahComponentFrom, includeSrcFor } = await import('../../src/mah/editor/extract');
    const { updateMahFiles } = await import('../../src/mah/editor');
    const { getMahState } = await import('../../src/mah/editor/state');
    expect(includeSrcFor('emails/A.mah', 'X.mah')).toBe('../components/X.mah');
    expect(includeSrcFor('components/B.mah', 'X.mah')).toBe('X.mah');

    const src = '<body>\n  <box class="note">\n    <p>Hello there</p>\n  </box>\n  <p>After</p>\n</body>\n';
    open('emails/Extract.mah', src);
    const box = (editor.getWrapper() as any).findType('mahl-box')[0];
    expect(canExtractMah(box)).toBe(true);
    let saved: [string, string] | null = null;
    setLibraryActions(
      {
        usePreset: async () => {},
        async createMahComponent(name: string, body: string) {
          saved = [name, body];
          const file = `${name}.mah`;
          updateMahFiles(editor, { ...getMahState(editor)!.files, [`components/${file}`]: body });
          return file;
        },
      } as any,
      editor,
    );
    const include = await createMahComponentFrom(editor, box, 'Note');
    expect(include?.get('type')).toBe('mahl-include');
    expect(saved![1]).toContain('<box class="note">');
    expect(saved![1]).toContain('Hello there');
    const out = readMah(editor);
    expect(out).toContain('<Note />');
    expect(out).not.toContain('<include');
    expect(out).not.toContain('Hello there');
    expect(compileOpenMah(editor).html).toContain('Hello there');
    setLibraryActions(null, editor);
  });
});
