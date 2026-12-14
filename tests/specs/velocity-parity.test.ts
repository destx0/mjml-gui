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
