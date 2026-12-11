/**
 * Benchmark: the demo email rebuilds the production Nest retirement email
 * ("bad-bps") with the editor's own components, no raw HTML.
 *
 * Always: structure, Outlook safety, per-tier CSS and every scenario.
 * With `MAHMAIL_BENCHMARK_HTML=/path/to/production.html`: the visible text
 * of each scenario matches the production email's (the file isn't in the
 * repository).
 */
import { existsSync, readFileSync } from 'fs';
import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { toCidImages } from '../../src/exportImages';
import { parseComponentFile, presetsMeta, presetsToClasses, setLibraryContext } from '../../src/library/context';
import { velocity } from '../../src/templating/velocity';
import { DEMO_DATA, DEMO_EMAIL, DEMO_FOOTER, DEMO_FOOTER_NAME, DEMO_PRESETS } from '../../src/workspace/demoEmail';

const PRODUCTION = process.env.MAHMAIL_BENCHMARK_HTML;
const scenarios: Record<string, Record<string, unknown>> = JSON.parse(DEMO_DATA).$scenarios;

/** Visible text: no head, comments, hidden preheader or tags; entities decoded. */
const visibleText = (html: string) =>
  html
    .replace(/<head[\s\S]*?<\/head>/i, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<div[^>]*display:\s*none[\s\S]*?<\/div>/i, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n))
    .replace(/&nbsp;|&zwnj;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** Share of words in order (LCS over words / longer length). */
function similarity(a: string, b: string): number {
  const x = a.split(' ');
  const y = b.split(' ');
  let prev = new Array(y.length + 1).fill(0);
  for (let i = 1; i <= x.length; i++) {
    const row = new Array(y.length + 1).fill(0);
    for (let j = 1; j <= y.length; j++) row[j] = x[i - 1] === y[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], row[j - 1]);
    prev = row;
  }
  return prev[y.length] / Math.max(x.length, y.length);
}

describe('benchmark: the Nest retirement email', () => {
  let editor: Editor;
  let html = '';
  let exported = '';

  beforeAll(async () => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    setLibraryContext(
      {
        presets: presetsToClasses(DEMO_PRESETS),
        presetMeta: presetsMeta(DEMO_PRESETS),
        components: { [DEMO_FOOTER_NAME]: parseComponentFile(DEMO_FOOTER_NAME, `<mjml><mj-body>${DEMO_FOOTER}</mj-body></mjml>`) },
      },
      editor,
    );
    await new Promise((resolve) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', resolve);
    });
    editor.setComponents(DEMO_EMAIL);
    exported = editor.runCommand(cmdGetMjml) as string;
    const out = (await editor.runCommand(cmdGetMjmlToHtml)) as { html: string; errors: unknown[] };
    expect(out.errors || []).toEqual([]);
    html = out.html;
  });

  afterAll(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  test('built from components only: no raw HTML, text holds inline formatting only', () => {
    [DEMO_EMAIL, DEMO_FOOTER].forEach((src) => expect(src).not.toContain('<mj-raw'));
    const inline = new Set(['a', 'b', 'br', 'ul', 'li', 'sup', 'sub', 'strong', 'em', 'i', 'u', 'span']);
    // Text elements (not the self-closing defaults in <mj-attributes>).
    const texts = DEMO_EMAIL.match(/<mj-text\b[^>]*[^/]>[\s\S]*?<\/mj-text>/g) || [];
    expect(texts.length).toBeGreaterThan(40);
    texts.forEach((text) => {
      const inner = text.replace(/^<mj-text[^>]*>|<\/mj-text>$/g, '');
      (inner.match(/<\/?([a-z0-9-]+)/gi) || []).forEach((tag) => expect(inline).toContain(tag.replace(/[</]/g, '').toLowerCase()));
    });
  });

  test('Outlook: 808px tables, VML buttons and dots, rounded shapes hidden from Word', () => {
    expect(html).toMatch(/<!--\[if mso \| IE\]><table align="center"[^>]*style="width:808px;" width="808"/);
    // The 1280px hero is wider only where CSS works.
    expect(html).toContain('max-width:1280px');
    expect(html.match(/<v:roundrect /g)?.length).toBe(3);
    // The tax legend's two dot keys.
    expect(html.match(/<v:oval /g)?.length).toBe(2);
    // The HTML button and dot are hidden from Word (3 buttons + 2 dots).
    expect(html.match(/<!--\[if !mso\]><!-->/g)!.length).toBeGreaterThanOrEqual(5);
    // Every image has its size in attributes (Outlook ignores CSS sizes).
    (html.match(/<img\b[^>]*>/g) || []).forEach((img) => expect(img).toMatch(/\bwidth="\d+"/));
  });

  test('desktop-first: Desktop inline, Tablet ≤991 and Mobile ≤767 in media queries', () => {
    // The editor's meta lives in the MJML; recipients never get it.
    expect(exported).toContain('"mode":"desktop-first","breakpoints":{"tablet":768,"desktop":992}');
    expect(html).not.toMatch(/grapesjs-mjml:|mahmail:/);
    expect(html).toContain('font-size:32px;font-weight:bold;line-height:40px');
    expect(html).toMatch(/max-width: ?991px\)\s*\{[^}]*\.mah-fs-32 > div \{ font-size: 28px !important; line-height: 36px !important; \}/);
    expect(html).toMatch(/max-width: ?767px\)\s*\{[\s\S]*?\.mah-fs-32 > div \{ font-size: 24px !important; line-height: 36px !important; \}/);
    // Hero: stacked on Desktop, text | image below 992px.
    expect(html).toMatch(/@media only screen and \(max-width:991px\) \{ table\.mahr-layout\.mahr-l-mjr-[\w-]+ > tbody \{ display: table !important;/);
    // Gutter 32px → 8px.
    expect(html).toMatch(/div\.mjr-[\w-]+ \{ padding: 0 8px !important; \}/);
  });

  test('inbox details: preheader, Apple meta, link style, rounded cards', () => {
    expect(html).toMatch(/mso-hide:all;">Understand your retirement options (&nbsp;&zwnj;){100}<\/div>/);
    expect(html).toContain('<meta name="x-apple-disable-message-reformatting">');
    expect(html).toContain('style="color: #035ea5; font-weight: bold; text-decoration: underline;"');
    expect(html).toContain('border-radius:8px;overflow:hidden;');
  });

  test('every member scenario renders, no directive left', () => {
    Object.keys(scenarios).forEach((name) => {
      const out = velocity.render(html, scenarios[name]);
      expect(out).not.toMatch(/#(if|else|elseif|end|set)\b/);
      expect(out).not.toMatch(/\$\{?[a-zA-Z]/);
      expect(visibleText(out).length).toBeGreaterThan(4000);
    });
  });

  test('project images can go out as clean cid: links', () => {
    const { html: out, cids } = toCidImages('<img src="assets/logo.png"><img src="assets/Banner.png">', 'clean');
    expect(out).toBe('<img src="cid:logo"><img src="cid:Banner">');
    expect(Object.values(cids)).toEqual(['logo', 'Banner']);
  });

  test('round-trips: reloading the export gives the same export', () => {
    // Deterministic element ids: byte-identical, no per-session class names.
    editor.setComponents(exported);
    expect(editor.runCommand(cmdGetMjml) as string).toBe(exported);
  });

  (PRODUCTION && existsSync(PRODUCTION) ? test : test.skip)('text matches the production email in every scenario', () => {
    const production = readFileSync(PRODUCTION as string, 'utf8');
    Object.keys(scenarios).forEach((name) => {
      const ours = visibleText(velocity.render(html, scenarios[name]));
      const theirs = visibleText(velocity.render(production, scenarios[name]));
      expect({ name, score: similarity(ours, theirs) >= 0.99 }).toEqual({ name, score: true });
    });
  });
});
