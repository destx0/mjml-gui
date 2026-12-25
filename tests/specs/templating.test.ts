import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource, cmdGetHtml } from '../../src/commands';
import { loadMahSource } from '../../src/mah/editor';
import { hasTemplateSyntax, restoreTemplates } from '../../src/templating/transform';
import { lexVelocity, scaffoldData, velocity } from '../../src/templating/velocity';
import { setTemplateLanguage } from '../../src/templating';
import { displayImageUrl, isTemplateUrl, placeholderTemplateImages, templateImagePlaceholder } from '../../src/templating/templateImages';

const kinds = (src: string) => lexVelocity(src).filter((t) => t.kind !== 'text').map((t) => [t.kind, t.text]);

describe('velocity lexer', () => {
  test('directives, comments, references, Marketo tokens', () => {
    expect(kinds('#if($a && ($b || $c == "x)"))A#elseif( $d )B#else C#end')).toEqual([
      ['directive', '#if($a && ($b || $c == "x)"))'],
      ['directive', '#elseif( $d )'],
      ['directive', '#else'],
      ['directive', '#end'],
    ]);
    expect(kinds('## note\n#* block\ncomment *# #{else} #[[ $raw ]]#')).toEqual([
      ['comment', '## note'],
      ['comment', '#* block\ncomment *#'],
      ['directive', '#{else}'],
      ['literal', '#[[ $raw ]]#'],
    ]);
    expect(kinds('Hi $lead.FirstName, ${x}! $!y.z(1, "a") $list[0].name. {{lead.First Name:default=friend}}')).toEqual([
      ['reference', '$lead.FirstName'],
      ['reference', '${x}'],
      ['reference', '$!y.z(1, "a")'],
      ['reference', '$list[0].name'],
      ['token', '{{lead.First Name:default=friend}}'],
    ]);
    expect(kinds('#myMacro($a) #foreach ($i in $list)')).toEqual([
      ['directive', '#myMacro($a)'],
      ['reference', '$a'],
      ['directive', '#foreach ($i in $list)'],
      ['reference', '$i'],
      ['reference', '$list'],
    ].filter((k) => k[0] === 'directive'));
  });

  test('ordinary # and $ stay text', () => {
    expect(kinds('color: #fff; <a href="#top">#top</a> costs $5 \\$escaped #1')).toEqual([]);
  });

  test('syntax pre-check ignores hex colors, anchors, entities, and prices', () => {
    expect(hasTemplateSyntax(velocity, '<box background="#f0f0f0"><btn href="#top">Buy for $19.99 &#39;now&#39;</btn></box>')).toBe(false);
    expect(hasTemplateSyntax(velocity, '<p style="color: #fff">Hi</p>')).toBe(false);
    // Real Velocity directives, comments, literals, references, and Marketo tokens still match.
    for (const sample of ['#if($x)', '#else', '#{end}', '#myMacro(1)', '## note', '#* block *#', '#[[raw]]#', '$lead.Name', '$!{x}', '{{lead.Email}}']) {
      expect(hasTemplateSyntax(velocity, sample)).toBe(true);
    }
  });

  test('describe', () => {
    expect(velocity.describe('#if($x > 1)')).toMatchObject({ role: 'open', keyword: '#if', detail: '$x > 1', family: 'if' });
    expect(velocity.describe('#else')).toMatchObject({ role: 'branch', keyword: '#else' });
    expect(velocity.describe('#end')).toMatchObject({ role: 'close' });
    expect(velocity.describe('#foreach($i in $items)')).toMatchObject({ role: 'open', family: 'loop' });
    expect(velocity.describe('## hi')).toMatchObject({ role: 'comment', detail: 'hi' });
    expect(velocity.describe('$greeting')).toMatchObject({ role: 'output' });
  });
});

describe('velocity flags in the preview', () => {
  const yes = (tpl: string, data: Record<string, unknown>) => velocity.render(`#if(${tpl})Y#{else}N#end`, data);

  test('true, True, TRUE, Yes and a real true are one flag in ==, !=, .equals and .equalsIgnoreCase', () => {
    for (const x of ['true', 'True', 'TRUE', ' yes ', 'Yes', true]) {
      expect(yes('$x == "true"', { x })).toBe('Y');
      expect(yes('$x == true', { x })).toBe('Y');
      expect(yes('$x != "false"', { x })).toBe('Y');
      expect(yes('$x.equals("TRUE")', { x })).toBe('Y');
      expect(yes('$x.equalsIgnoreCase("yes")', { x })).toBe('Y');
      expect(yes('$x == "No"', { x })).toBe('N');
    }
    for (const x of ['false', 'False', 'No', 'no', false]) {
      expect(yes('$x == "false"', { x })).toBe('Y');
      expect(yes('$x.equalsIgnoreCase("TRUE")', { x })).toBe('N');
    }
  });

  test('derived booleans compare with "true"; other text compares as before; #if keeps Java’s rule', () => {
    expect(velocity.render('#set($y = $n < 5)#if($y == "true")Y#{else}N#end', { n: 1 })).toBe('Y');
    expect(yes('$x == "abc"', { x: 'ABC' })).toBe('N');
    expect(yes('$x.equalsIgnoreCase("abc")', { x: 'ABC' })).toBe('Y');
    expect(yes('$x == 3', { x: 3 })).toBe('Y');
    expect(yes('$x', { x: 'false' })).toBe('Y');
    expect(yes('$x', { x: '' })).toBe('N');
  });
});

describe('template code', () => {
  test('restore: escaped code inside text and attributes', () => {
    expect(restoreTemplates('<p>#if($a &amp;&amp; $b &lt; 3)x &amp; y#end</p>', velocity)).toBe('<p>#if($a && $b < 3)x &amp; y#end</p>');
    expect(restoreTemplates('<a href="#if($x == &quot;a&quot;)u#end">b</a>', velocity)).toBe(`<a href="#if($x == 'a')u#end">b</a>`);
  });

});

describe('templates in the editor', () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  const SRC = `<body width="600">
  #set($greeting = "Hello")
  #if($lead.Country == "US" && $show)
    <p>$greeting $!lead.FirstName, #if($n == 1)few#else many#end</p>
    #foreach($item in $items)
      <btn href="$item.url">$item.name</btn>
    #end
  #else
    <p>Elsewhere</p>
  #end
</body>
`;
  const open = () => loadMahSource(editor, { path: 'emails/T.mah', src: SRC, files: {} });

  test('round-trips without losing or escaping anything', () => {
    open();
    expect(editor.runCommand(cmdGetSource)).toBe(SRC);
  });

  test('compiled HTML keeps directives in place and renders with data', async () => {
    open();
    const { html } = (await editor.runCommand(cmdGetHtml)) as { html: string };
    expect(html).toContain('#set($greeting');
    expect(html).toContain('#foreach($item in $items)');
    const us = velocity.render(html, { lead: { Country: 'US', FirstName: 'Ana' }, show: true, n: 1, items: [{ name: 'Shoes', url: 'https://x/s' }, { name: 'Hats', url: 'https://x/h' }] });
    expect(us).toContain('Hello Ana, few');
    expect(us).toContain('Shoes');
    expect(us).toContain('https://x/h');
    expect(us).not.toContain('Elsewhere');
    const other = velocity.render(html, { lead: { Country: 'FR' }, items: [] });
    expect(other).toContain('Elsewhere');
    expect(other).not.toContain('Hello');
  });

  test('sample data from the variables a template reads', () => {
    const vars = velocity.variables(SRC);
    expect(vars).toEqual(['items[].name', 'items[].url', 'lead.Country', 'lead.FirstName', 'n', 'show']);
    const data = scaffoldData(vars);
    expect(data.lead).toMatchObject({ FirstName: 'Ana', Country: 'US' });
    expect(Array.isArray(data.items) && data.items.length).toBe(2);
    expect(data.items[0]).toHaveProperty('url');
  });

  test('sample data: a loop over plain values has text to show', () => {
    const src = '#foreach($item in $items)<p>${item}</p>#end';
    expect(velocity.render(src, scaffoldData(velocity.variables(src)))).toBe('<p>Item</p><p>Item 2</p>');
    expect(scaffoldData(['categories[]', 'prices[]'])).toEqual({ categories: ['Category', 'Category 2'], prices: [3, 3] });
    expect(scaffoldData(['items[]'], { items: ['Mine'] })).toEqual({ items: ['Mine'] });
  });

  test('sample data: nested arrays, prototype keys, user values kept', () => {
    const data = scaffoldData(['a[].b[].c', '__proto__.polluted', 'constructor.prototype.x']);
    expect(({} as any).polluted).toBeUndefined();
    expect(data.a[0].b[0]).toHaveProperty('c');
    const mine = { items: [{ name: 'Shoes' }, { name: 'Hat' }] };
    const out = scaffoldData(['items[].name', 'items[].url'], mine);
    expect(out.items.map((i: any) => i.name)).toEqual(['Shoes', 'Hat']);
    expect(out.items[1]).toHaveProperty('url');
  });
});

describe('template image URLs', () => {
  beforeAll(() => setTemplateLanguage('velocity'));
  afterAll(() => setTemplateLanguage(null));

  test('show a placeholder instead of being requested as relative URLs', () => {
    const html =
      '<img src="$item.image" alt=""><img src="https://cdn.example.com/a.png">' +
      '<td background="{{my.Hero}}" style="background:url(\'${hero.bg}\') center;"><div style="background:url(https://x.test/b.png)"></div>';
    const out = placeholderTemplateImages(html);
    expect(out).not.toMatch(/\$item\.image"|\{\{my\.Hero\}\}"|\$\{hero\.bg\}/);
    expect(out.match(/data:image\/svg\+xml,/g)).toHaveLength(3);
    expect(out).toContain('src="https://cdn.example.com/a.png"');
    expect(out).toContain('url(https://x.test/b.png)');
    // Already-placeholdered HTML is left alone.
    expect(placeholderTemplateImages(out)).toBe(out);
  });

  test('the placeholder names the code and is safe in attributes and url()', () => {
    const url = templateImagePlaceholder('$item.image');
    expect(url).not.toMatch(/["'()<> ]/);
    expect(decodeURIComponent(url)).toContain('>$item.image</text>');
    expect(isTemplateUrl('$item.image')).toBe(true);
    expect(isTemplateUrl('assets/logo.png')).toBe(false);
    expect(displayImageUrl('assets/logo.png')).toBe('assets/logo.png');
    expect(displayImageUrl('$item.image')).toBe(url);
  });

  test('nothing changes without a template language', () => {
    setTemplateLanguage(null);
    const html = '<img src="$item.image">';
    expect(placeholderTemplateImages(html)).toBe(html);
    setTemplateLanguage('velocity');
  });
});
