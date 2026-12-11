import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { TPL_TYPE } from '../../src/templating/component';
import { hasTemplateSyntax, protectTemplates, restoreTemplates, splitMarkers, vmComment, vmCommentsToMjml } from '../../src/templating/transform';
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
    expect(hasTemplateSyntax(velocity, '<mj-section background-color="#f0f0f0"><mj-button href="#top">Buy for $19.99 &#39;now&#39;</mj-button></mj-section>')).toBe(false);
    expect(hasTemplateSyntax(velocity, '<mj-text color="#fff">Hi</mj-text>')).toBe(false);
    // Real Velocity directives, comments, literals, references, and Marketo tokens still match.
    for (const sample of ['#if($x)', '#else', '#{end}', '#myMacro(1)', '## note', '#* block *#', '#[[raw]]#', '$lead.Name', '$!{x}', '{{lead.Email}}']) {
      expect(hasTemplateSyntax(velocity, sample)).toBe(true);
    }
    // Plain MJML with hex colors and doctype/stray text is untouched by protectTemplates.
    const plain = '<!doctype html>\n<mjml><mj-body><mj-section background-color="#abcdef"><mj-column><mj-text>Only $5</mj-text></mj-column></mj-section></mj-body></mjml>';
    expect(protectTemplates(plain, velocity)).toBe(plain);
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

describe('markers', () => {
  test('split text between elements', () => {
    expect(splitMarkers(velocity, '\n  #set($a = 1)#if($a)\n  $out text\n  ## c\n')).toEqual(['#set($a = 1)', '#if($a)', '$out text', '## c']);
  });

  test('protect: directives between elements, mj-raw code, code outside <mjml>', () => {
    const src = `#set($x = "a&b")
<mjml><mj-body>
  #if($show && $x < 3)
  <mj-section><mj-column><mj-text>#if($a && $b)Hi#end</mj-text></mj-column></mj-section>
  <!-- keep me -->
  #end
  <mj-raw>#foreach($i in $items)</mj-raw>
  <mj-raw><p>real html</p></mj-raw>
</mj-body></mjml>`;
    const out = protectTemplates(src, velocity);
    const markers = Array.from(out.matchAll(/data-tpl="([^"]*)"(?: position="([^"]*)")?/g)).map((m) => [decodeURIComponent(m[1]), m[2] || '']);
    expect(markers).toEqual([
      ['#set($x = "a&b")', 'file-start'],
      ['#if($show && $x < 3)', ''],
      ['#end', ''],
      ['#foreach($i in $items)', ''],
    ]);
    expect(out).toContain('<mj-text>#if($a && $b)Hi#end</mj-text>');
    expect(out).toContain('<!-- keep me -->');
    expect(out).toContain('<mj-raw><p>real html</p></mj-raw>');
    expect(out.startsWith('\n<mjml>') || out.startsWith('<mjml>')).toBe(true);
    expect(protectTemplates(out, velocity)).toBe(out);
  });

  test('restore: escaped code inside text and attributes', () => {
    expect(restoreTemplates('<mj-text>#if($a &amp;&amp; $b &lt; 3)x &amp; y#end</mj-text>', velocity)).toBe('<mj-text>#if($a && $b < 3)x &amp; y#end</mj-text>');
    expect(restoreTemplates('<mj-button href="#if($x == &quot;a&quot;)u#end">b</mj-button>', velocity)).toBe(`<mj-button href="#if($x == 'a')u#end">b</mj-button>`);
  });
});

/** Markers (their code) and template containers (`type:code`), in document order. */
const directives = (editor: Editor) => {
  const out: string[] = [];
  editor.getWrapper()!.onAll((c) => {
    const type = String(c.get('type'));
    if (type === TPL_TYPE) out.push(c.get('code'));
    else if (['mah-if', 'mah-elseif', 'mah-else', 'mah-each'].includes(type)) out.push(`${type}:${c.get('code')}`);
  });
  return out;
};

describe('templates in the editor', () => {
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

  const SRC = `#set($greeting = "Hello")
<mjml>
  <mj-body>
    #if($lead.Country == "US" && $show)
    <mj-section>
      <mj-column>
        <mj-text>$greeting {{lead.First Name:default=friend}}, #if($n < 3)few#else many#end</mj-text>
        #foreach($item in $items)
        <mj-button href="$item.url">$item.name</mj-button>
        #end
      </mj-column>
    </mj-section>
    #else
    <mj-section><mj-column><mj-text>Elsewhere</mj-text></mj-column></mj-section>
    #end
  </mj-body>
</mjml>`;

  test('round-trips without losing or escaping anything', () => {
    editor.setComponents(SRC);
    // Blocks between siblings load as containers (#if … #else … #end, #foreach … #end).
    expect(directives(editor)).toEqual(['#set($greeting = "Hello")', 'mah-if:#if($lead.Country == "US" && $show)', 'mah-each:#foreach($item in $items)', 'mah-else:#else']);
    const mjml = editor.runCommand(cmdGetMjml) as string;
    expect(mjml).toMatch(/^<mjml>\s*<!--\[vm #set\(\$greeting = "Hello"\)\]-->/);
    expect(mjml).toContain('<!--[vm #if($lead.Country == "US" && $show)]-->');
    expect(mjml).toContain('<!--[vm #foreach($item in $items)]-->');
    expect(mjml).not.toContain('<mj-raw');
    expect(mjml).toContain('$greeting {{lead.First Name:default=friend}}, #if($n < 3)few#else many#end');
    expect(mjml).toContain('href="$item.url"');
    // Loading the export again gives the same export.
    editor.setComponents(mjml);
    expect(editor.runCommand(cmdGetMjml)).toBe(mjml);
  });

  test('VM comments load as markers, from anywhere a directive can stand', () => {
    editor.setComponents(`<!--[vm #set($a = 1)]-->
<mjml>
  <!--[vm #set($b = [1, 2])]-->
  <mj-body>
    <!--[vm #if($a == 1 && $b.size() > 1)]-->
    <mj-section><mj-column>
      <!--[vm #foreach($i in $b)]-->
      <mj-text>$i <!-- plain comment --></mj-text>
      <!--[vm #end]-->
    </mj-column></mj-section>
    <!--[vm #end]-->
    <!-- a normal comment stays -->
  </mj-body>
</mjml>`);
    const markers: string[] = [];
    editor.getWrapper()!.onAll((c) => c.get('type') === TPL_TYPE && markers.push(`${c.get('code')}|${c.getAttributes().position || ''}`));
    expect(markers).toEqual(['#set($a = 1)|file-start', '#set($b = [1, 2])|file-start']);
    expect(directives(editor)).toEqual(['#set($a = 1)', '#set($b = [1, 2])', 'mah-if:#if($a == 1 && $b.size() > 1)', 'mah-each:#foreach($i in $b)']);
    const mjml = editor.runCommand(cmdGetMjml) as string;
    // (The head only carries the generated <mj-breakpoint> of the Tablet breakpoint.)
    expect(mjml).toMatch(/^<mjml>\s*<!--\[vm #set\(\$a = 1\)\]-->\s*<!--\[vm #set\(\$b = \[1, 2\]\)\]-->\s*(<mj-head><mj-breakpoint width="768px" \/><\/mj-head>)?<mj-body/);
    expect(mjml).toContain('<!-- a normal comment stays -->');
    editor.setComponents(mjml);
    expect(editor.runCommand(cmdGetMjml)).toBe(mjml);
  });

  test('compile: VM comments become plain directives', () => {
    const out = vmCommentsToMjml(`<!--[vm #set($x = 1)]--><mjml><!--[vm #set($y = 2)]--><mj-body>
<!--[vm #if($x)]--><mj-section><mj-column><mj-text>A<!--[vm #if($y)]-->B<!--[vm #end]--></mj-text></mj-column></mj-section><!--[vm #end]-->
</mj-body></mjml>`);
    expect(out).toMatch(/^<mjml><mj-raw position="file-start">#set\(\$x = 1\)<\/mj-raw><mj-raw position="file-start">#set\(\$y = 2\)<\/mj-raw><mj-body>/);
    expect(out).toContain('<mj-raw>#if($x)</mj-raw><mj-section>');
    expect(out).toContain('<mj-text>A#if($y)B#end</mj-text>');
    expect(out).not.toContain('[vm');
    expect(vmComment('#if($a --> 1)')).toBeNull();
  });

  test('compiled HTML keeps directives in place and renders with data', async () => {
    editor.setComponents(SRC);
    const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as { html: string };
    expect(html.indexOf('#set($greeting')).toBeLessThan(html.indexOf('<html'));
    expect(html).toContain('#foreach($item in $items)');
    const us = velocity.render(html, { lead: { Country: 'US', 'First Name': 'Ana' }, show: true, n: 1, items: [{ name: 'Shoes', url: 'https://x/s' }, { name: 'Hats', url: 'https://x/h' }] });
    expect(us).toContain('Hello Ana, few');
    expect(us).toContain('Shoes');
    expect(us).toContain('https://x/h');
    expect(us).not.toContain('Elsewhere');
    const other = velocity.render(html, { lead: { Country: 'FR' }, items: [] });
    expect(other).toContain('Elsewhere');
    expect(other).not.toContain('friend,');
  });

  test('sample data from the variables a template reads', () => {
    const vars = velocity.variables(SRC);
    expect(vars).toEqual(['items[].name', 'items[].url', 'lead.Country', 'lead.First Name', 'n', 'show']);
    const data = scaffoldData(vars);
    expect(data.lead).toMatchObject({ 'First Name': 'Ana', Country: 'US' });
    expect(Array.isArray(data.items) && data.items.length).toBe(2);
    expect(data.items[0]).toHaveProperty('url');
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
