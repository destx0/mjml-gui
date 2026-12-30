import { readFileSync, readdirSync } from 'fs';
import * as sass from 'sass';
import { fixCharacters, inlineStyles, runTools } from '../../src/htmlTools/tools';
import { DEFAULT_TOOLS, deltaText, titleOf } from '../../src/htmlTools/toolsInfo';
import { compileMah, registerSass } from '../../src/mah';
import { templateRanges } from '../../src/outputMode';
import { velocity } from '../../src/templating/velocity';
import { DEMO_DATA } from '../../src/mah/editor/demoData';
import { loadSettings, saveSettings } from '../../src/htmlTools/store';

registerSass(sass);

const EMAIL = `<!doctype html>
<html lang="en">
  <head>
    <title>Spring sale</title>
    <style>
      p { color: #333; margin: 0 0 16px; }
      .cta { background: #0b3b5c; color: #fff !important; }
      .unused { color: red; }
      a:hover { text-decoration: underline; }
      @media (max-width: 600px) { .cta { display: block !important; } }
    </style>
    <!--[if mso]><style>td { font-family: Arial; }</style><![endif]-->
  </head>
  <body>
    <p class="intro" style="font-size:14px">Hello #if($vip)VIP#end</p>
    <a class="cta" href="https://x.test">Shop</a>
  </body>
</html>
`;

describe('HTML tools', () => {
  test('inline CSS: rules into style="", the rest stays in <style>', () => {
    const out = inlineStyles(EMAIL);
    expect(out).toContain('<p class="intro" style="color:#333;margin:0 0 16px;font-size:14px">Hello #if($vip)VIP#end</p>');
    expect(out).toMatch(/<a class="cta" href="https:\/\/x.test" style="background:#0b3b5c;color:#fff">Shop<\/a>/);
    expect(out).toContain('a:hover');
    expect(out).toContain('@media (max-width: 600px)');
    expect(out).not.toMatch(/^\s*p \{/m);
    expect(out).toContain('<!--[if mso]><style>td { font-family: Arial; }</style><![endif]-->');
    expect(out.toLowerCase()).toContain('<!doctype html>');
  });

  test('runTools: in order, with sizes per step', () => {
    const run = runTools(EMAIL, { mso: true, brackets: true, velocity: true, chars: true, widows: true, inline: true, unused: true, names: true, markers: true, minify: true });
    expect(run.steps.map((s) => s.id)).toEqual(['mso', 'brackets', 'velocity', 'chars', 'widows', 'inline', 'unused', 'names', 'markers', 'minify']);
    expect(run.html).not.toContain('.unused');
    expect(run.html).not.toMatch(/\n\s+</);
    expect(run.html).toContain('#if($vip)VIP#end');
    expect(run.bytes).toBeLessThan(EMAIL.length);
    run.steps.forEach((s, i) => i && expect(s.before).toBe(run.steps[i - 1].after));
  });

  test('defaults: fix characters, no lone heading word, unused CSS, minify (no inlining)', () => {
    const run = runTools(EMAIL, DEFAULT_TOOLS);
    expect(run.steps.map((s) => s.id)).toEqual(['mso', 'brackets', 'chars', 'widows', 'unused', 'minify']);
    expect(run.html).toContain('<p style="font-size:14px">'); // .intro has no rule: dropped
    expect(run.html).toContain('color: #333');
  });

  test('fix characters: detergent typography, email-safe entities, deliberate entities and code kept', () => {
    const src = `<html><head><title>Café “sale”</title><style>p::before{content:"→"}</style></head><body>
<table><tr><td>&nbsp;</td><td>Pre &zwnj;&nbsp;&#847; x</td></tr></table>
<p class="x" title="naïve">It's 10-20 people... &nbsp &copy; café — “hi” 😀\u0007 <b>bold</b> next</p>
<p>#if($a > 1)Hi "$name" \${x}#end &lt;tag&gt; {{lead.First Name}}</p>
<!--[if mso]><p>“mso”</p><![endif]--><!-- “comment” -->
</body></html>`;
    const out = fixCharacters(src);
    expect(out).toContain('<title>Caf&eacute; &ldquo;sale&rdquo;</title>');
    expect(out).toContain('<style>p::before{content:"→"}</style>');
    expect(out).toContain('<td>&nbsp;</td><td>Pre &zwnj;&nbsp;&#847; x</td>');
    expect(out).toContain('title="na&#xEF;ve"');
    expect(out).toContain('It&rsquo;s 10&ndash;20 people&hellip; &nbsp; &copy; caf&eacute; &mdash; &ldquo;hi&rdquo; &#x1F600; <b>bold</b> next');
    expect(out).toContain('#if($a > 1)Hi &ldquo;$name&rdquo; ${x}#end &lt;tag&gt; {{lead.First Name}}');
    expect(out).toContain('<!--[if mso]><p>&#x201C;mso&#x201D;</p><![endif]--><!-- “comment” -->');
    expect(out).not.toContain('\u0007');
  });

  test('fix characters leaves every bit of Velocity in the demo .vm as written', () => {
    const ROOT = 'examples/nest-retirement';
    const files: Record<string, string> = {};
    ['emails', 'components', 'styles'].forEach((dir) => readdirSync(`${ROOT}/${dir}`).forEach((f) => (files[`${dir}/${f}`] = readFileSync(`${ROOT}/${dir}/${f}`, 'utf8'))));
    const vm = compileMah('emails/Retirement.mah', { readFile: (p) => files[p] }).html;
    const code = (html: string) => templateRanges(html).map(([a, b]) => html.slice(a, b));
    const run = runTools(vm, DEFAULT_TOOLS);
    expect(code(fixCharacters(vm))).toEqual(code(vm));
    const scenarios = JSON.parse(DEMO_DATA).$scenarios;
    Object.keys(scenarios).forEach((name) => expect(() => velocity.render(run.html, scenarios[name])).not.toThrow());
  });

  test('settings keep only changed tools; v1 settings start from the defaults', () => {
    localStorage.setItem('mahmail.htmlTools', JSON.stringify({ tools: { chars: true, widows: false, inline: true, unused: true, minify: true }, view: 'all' }));
    const old = loadSettings('outlook');
    expect(old.tools.widows).toBe(true);
    expect(old.tools.inline).toBe(false);
    expect(old.view).toBe('all');
    saveSettings({ ...old, tools: { ...old.tools, minify: false } });
    expect(JSON.parse(localStorage.getItem('mahmail.htmlTools')!)).toMatchObject({ v: 2, tools: { minify: false } });
    expect(loadSettings('outlook').tools).toEqual({ ...DEFAULT_TOOLS, minify: false });
    localStorage.clear();
  });

  test('labels', () => {
    expect(deltaText({ id: 'minify', before: 76000, after: 57800 })).toBe('−18 KB');
    expect(deltaText({ id: 'inline', before: 50000, after: 56800 })).toBe('+6.8 KB');
    expect(deltaText({ id: 'widows', before: 50000, after: 50024 })).toBe('+24 B');
    expect(deltaText({ id: 'chars', before: 500, after: 500 })).toBe('0 B');
    expect(titleOf(EMAIL, 'x.html')).toBe('Spring sale');
    expect(titleOf('<p>hi</p>', 'welcome-01.html')).toBe('welcome-01');
  });
});
