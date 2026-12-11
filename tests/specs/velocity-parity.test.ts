import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { addBranch, wrapIn, wrapTargets } from '../../src/inspector/template';
import { TPL_TYPE, codeOf, markerBlocks } from '../../src/templating/component';
import { vmCommentsToMjml } from '../../src/templating/transform';
import { scaffoldData, velocity } from '../../src/templating/velocity';
import { isPlaceholderImage, placeholderImage, placeholderSvg, pastelFor } from '../../src/placeholder';

describe('Java string methods in Velocity', () => {
  const render = (tpl: string, data: Record<string, any>) => velocity.render(tpl, data);

  test('equalsIgnoreCase / equals on strings, booleans and numbers', () => {
    const tpl = '#if($flag.equalsIgnoreCase("true"))YES#else NO#end';
    expect(render(tpl, { flag: 'TRUE' })).toBe('YES');
    expect(render(tpl, { flag: 'true' })).toBe('YES');
    expect(render(tpl, { flag: 'false' })).toBe(' NO');
    expect(render(tpl, { flag: true })).toBe('YES');
    expect(render(tpl, {})).toBe(' NO');
    expect(render('#if($n.equals("5"))five#end', { n: 5 })).toBe('five');
    expect(render('#if($s.equals("Ab"))same#else diff#end', { s: 'ab' })).toBe(' diff');
  });

  test('combined conditions like the production templates', () => {
    const tpl = '#if(($a.equalsIgnoreCase("FALSE") && $b.equalsIgnoreCase("true")) || $c.equalsIgnoreCase("TRUE"))on#else off#end';
    expect(render(tpl, { a: 'false', b: 'true', c: 'false' })).toBe('on');
    expect(render(tpl, { a: 'true', b: 'true', c: 'false' })).toBe(' off');
    expect(render(tpl, { a: 'true', b: 'false', c: 'true' })).toBe('on');
  });

  test('other String methods', () => {
    expect(render('$s.trim()|$s.length()|$s.toUpperCase()|$s.toLowerCase()', { s: '  Ab ' })).toBe('Ab|5|  AB |  ab ');
    expect(render('#if($s.isEmpty())empty#end#if($t.isEmpty())no#end', { s: '', t: 'x' })).toBe('empty');
    expect(render('#if($s.contains("ell") && $s.startsWith("He") && $s.endsWith("lo"))ok#end', { s: 'Hello' })).toBe('ok');
    expect(render('$s.replace("a", "o")', { s: 'banana' })).toBe('bonono');
    expect(render('$s.substring(1, 3)', { s: 'Velocity' })).toBe('el');
  });

  test('collections answer isEmpty / contains, and size() still works', () => {
    expect(render('#if($l.isEmpty())none#else $l.size()#end', { l: [] })).toBe('none');
    expect(render('#if($l.contains("b"))has#end $l.size()', { l: ['a', 'b'] })).toBe('has 2');
  });

  test('variables() stops at method calls; sample flags default to true', () => {
    const src = '<mjml><mj-body><mj-raw>#if($ifMemRegistered.equalsIgnoreCase("true") && $isFundVlZero.equals("x"))</mj-raw><mj-text>£${fundVal} $lead.Name.trim()</mj-text><mj-raw>#end</mj-raw></mj-body></mjml>';
    const vars = velocity.variables(src);
    expect(vars).toEqual(['fundVal', 'ifMemRegistered', 'isFundVlZero', 'lead.Name']);
    const data = scaffoldData(vars);
    expect(data.ifMemRegistered).toBe(true);
    expect(data.isFundVlZero).toBe(true);
    expect(render('#if($ifMemRegistered.equalsIgnoreCase("true"))shown#end', data)).toBe('shown');
  });
});

describe('markers inside icon cards and rows', () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  const CARD = `<mjml><mj-body><mj-section><mj-column>
    <mj-icon-card>
      <mj-image src="https://x/i.png" width="48px" padding="0" />
      <!--[vm #if($a.equalsIgnoreCase("true"))]-->
      <mj-text padding="0">Branch A</mj-text>
      <!--[vm #else]-->
      <mj-text padding="0">Branch B</mj-text>
      <!--[vm #end]-->
    </mj-icon-card>
  </mj-column></mj-section></mj-body></mjml>`;

  const ROW = `<mjml><mj-body><mj-section><mj-column>
    <mah-row gap="12px">
      <mj-column><mj-text>One</mj-text></mj-column>
      <!--[vm #if($b.equalsIgnoreCase("true"))]-->
      <mj-column><mj-text>Two</mj-text></mj-column>
      <!--[vm #end]-->
    </mah-row>
  </mj-column></mj-section></mj-body></mjml>`;

  test('compiling puts card markers into the HTML in place', () => {
    const mjml = vmCommentsToMjml(CARD);
    expect(mjml).toContain('<mj-raw>#if($a.equalsIgnoreCase("true"))</mj-raw>');
    expect(mjml).toContain('<mj-raw>#end</mj-raw>');
  });

  test('icon card: markers load as markers, round-trip and pick a branch', async () => {
    editor.setComponents(CARD);
    const card = editor.getWrapper()!.findType('mj-icon-card')[0];
    const types = card.components().map((c: Component) => c.get('type'));
    expect(types).toEqual(['mj-image', TPL_TYPE, 'mj-text', TPL_TYPE, 'mj-text', TPL_TYPE]);
    const exported = editor.runCommand(cmdGetMjml) as string;
    expect(exported).toContain('<!--[vm #if($a.equalsIgnoreCase("true"))]-->');
    const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(errors || []).toEqual([]);
    const a = velocity.render(html, { a: 'TRUE' });
    expect(a).toContain('Branch A');
    expect(a).not.toContain('Branch B');
    expect(velocity.render(html, { a: 'false' })).toContain('Branch B');
  });

  test('row: a marker takes no column; a hidden slot takes its gap with it', async () => {
    editor.setComponents(ROW);
    const row = editor.getWrapper()!.findType('mah-row')[0];
    expect(row.components().map((c: Component) => c.get('type'))).toEqual(['mj-column', TPL_TYPE, 'mj-column', TPL_TYPE]);
    const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(errors || []).toEqual([]);
    expect(html).toMatch(/#if\(\$b\.equalsIgnoreCase\("true"\)\)<td class="mahr-gap"/);
    const off = velocity.render(html, { b: 'false' });
    expect(off).toContain('One');
    expect(off).not.toContain('Two');
    expect(off).not.toContain('mahr-gap');
    const on = velocity.render(html, { b: 'true' });
    expect(on).toContain('Two');
    expect(on.match(/class="mahr-gap"/g)).toHaveLength(1);
  });

  test('+ #elseif / + #else add branches in the right places', () => {
    editor.setComponents(CARD);
    const card = editor.getWrapper()!.findType('mj-icon-card')[0];
    const opener = card.components().at(1);
    addBranch(editor, opener, 'elseif');
    let codes = card.components().filter((c: Component) => c.get('type') === TPL_TYPE).map(codeOf);
    expect(codes).toEqual(['#if($a.equalsIgnoreCase("true"))', '#elseif($condition)', '#else', '#end']);
    // The new branch sits right after the first branch's content.
    expect(card.components().at(3).get('type')).toBe(TPL_TYPE);
    expect(editor.getSelected()).toBe(card.components().at(3));
    // Already has an #else: nothing added.
    addBranch(editor, opener, 'else');
    codes = card.components().filter((c: Component) => c.get('type') === TPL_TYPE).map(codeOf);
    expect(codes).toHaveLength(4);
  });

  test('+ #else on a block without one goes before #end', () => {
    editor.setComponents(ROW);
    const row = editor.getWrapper()!.findType('mah-row')[0];
    addBranch(editor, row.components().at(1), 'else');
    expect(row.components().map((c: Component) => (c.get('type') === TPL_TYPE ? codeOf(c) : c.get('type')))).toEqual([
      'mj-column',
      '#if($b.equalsIgnoreCase("true"))',
      'mj-column',
      '#else',
      '#end',
    ]);
  });

  test('wrapping several selected siblings in one #if', () => {
    editor.setComponents('<mjml><mj-body><mj-section><mj-column><mj-text>A</mj-text><mj-text>B</mj-text><mj-text>C</mj-text></mj-column></mj-section></mj-body></mjml>');
    const col = editor.getWrapper()!.findType('mj-column')[0];
    const [a, , c] = col.components().models as Component[];
    editor.select([c, a]);
    const targets = wrapTargets(editor, a);
    expect(targets).toHaveLength(2);
    wrapIn(editor, targets, ['#if($x)', '#end']);
    // In a column the run becomes one container (it moves and deletes whole).
    expect(col.components().map((m: Component) => m.get('type'))).toEqual(['mah-if']);
    const block = col.components().at(0);
    expect(block.get('code')).toBe('#if($x)');
    expect(block.components().map((m: Component) => m.getInnerHTML())).toEqual(['A', 'B', 'C']);
    expect(block.toHTML()).toBe('<!--[vm #if($x)]--><mj-text>A</mj-text><mj-text>B</mj-text><mj-text>C</mj-text><!--[vm #end]-->');
    expect(markerBlocks(editor).unmatched.size).toBe(0);
  });
});

describe('built-in placeholder images', () => {
  test('sized, labelled pastel SVG data URIs', () => {
    const src = placeholderImage(212, 200, { seed: 'Banner' });
    expect(isPlaceholderImage(src)).toBe(true);
    const svg = decodeURIComponent(src.split(',')[1]);
    expect(svg).toContain("width='212' height='200'");
    expect(svg).toContain('212×200');
    expect(placeholderSvg(60, 60, { text: '' })).not.toContain('<text');
  });

  test('colors are pastel, stable per seed, and differ between seeds', () => {
    expect(pastelFor('logo')).toEqual(pastelFor('logo'));
    expect(placeholderImage(60, 60, { seed: 'a' })).toBe(placeholderImage(60, 60, { seed: 'a' }));
    const seeds = ['potValue', 'calendar', 'Calculator', 'NGRF', 'TakeAllMoney', 'transferMoney'];
    expect(new Set(seeds.map((s) => pastelFor(s).bg)).size).toBeGreaterThan(3);
    seeds.forEach((s) => {
      const [r, g, b] = (pastelFor(s).bg.match(/[0-9a-f]{2}/g) || []).map((x) => parseInt(x, 16));
      expect(Math.min(r, g, b)).toBeGreaterThan(150); // light
    });
  });
});
