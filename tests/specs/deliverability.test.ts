/**
 * Phase 2: Outlook / Gmail hardening — linked web fonts, bgcolor on colored
 * tables, pixel VML widths, <mj-breakpoint> from the Tablet breakpoint, a
 * compact HTML and the compiled-HTML audit.
 */
import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { deliveryChecks } from '../../src/commands/exportMenu';
import { compactHtml } from '../../src/compactHtml';
import { auditCompiledHtml, linkProblems, missingBgcolor, sizeSummary, styleBytes, vmlPercentShapes } from '../../src/compat/htmlAudit';
import { parseComponentFile, presetsMeta, presetsToClasses, setLibraryContext } from '../../src/library/context';
import { getResponsive } from '../../src/responsive';
import { syncMjBreakpoint } from '../../src/responsive/mjBreakpoint';
import { velocity } from '../../src/templating/velocity';
import { WebFont, embedEditorFonts, embedWebFonts, fontMode, fontsFile, getWebFonts, parseFontsFile, setFontMode } from '../../src/webFonts';
import { DEMO_DATA, DEMO_EMAIL, DEMO_FONTS, DEMO_FOOTER, DEMO_FOOTER_NAME, DEMO_PRESETS } from '../../src/workspace/demoEmail';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const MULISH: WebFont = { family: 'Mulish', fallback: 'Arial, sans-serif', faces: [{ url: 'fonts/Mulish-400.woff2', weight: 400, href: 'https://cdn.example.com/Mulish-400.woff2' }] };
const PAGE = (body: string, style = '') => `<html><head><style>${style}</style></head><body>${body}</body></html>`;

describe('deliverability', () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await tick();
    setFontMode('link');
    editor.destroy();
  });

  const compile = async (mjml: string) => {
    editor.setComponents(mjml);
    return ((await editor.runCommand(cmdGetMjmlToHtml)) as { html: string }).html;
  };
  const wrap = (inner: string) => `<mjml><mj-body><mj-section><mj-column>${inner}</mj-column></mj-section></mj-body></mjml>`;

  describe('web fonts', () => {
    test('exports link fonts by URL by default, hidden from Outlook; embedding is opt-in', async () => {
      expect(fontMode()).toBe('link');
      const html = PAGE('<div style="font-family:Mulish, Arial">Hi</div>');
      const linked = embedWebFonts(html, [MULISH], 'link');
      expect(linked).toContain('<!--[if !mso]><!--><style type="text/css" data-mah-webfonts>');
      expect(linked).toContain("src: url(https://cdn.example.com/Mulish-400.woff2) format('woff2')");
      expect(linked).not.toContain('base64');
      // Inline: data: URLs (when loaded); off: nothing.
      const inline = embedWebFonts(html, [MULISH], new Map([[new URL('fonts/Mulish-400.woff2', document.baseURI).href, 'data:font/woff2;base64,AAAA']]));
      expect(inline).toContain('src: url(data:font/woff2;base64,AAAA)');
      expect(await embedEditorFonts(editor, html, 'off')).toBe(html);
    });

    test('a project brings its own fonts (fonts.json); nothing brand-specific is global', async () => {
      expect(getWebFonts(editor).map((f) => f.family)).not.toContain('Hurme Geometric Sans 4');
      expect(parseFontsFile(fontsFile(DEMO_FONTS))).toEqual(DEMO_FONTS);
      expect(parseFontsFile('not json')).toEqual([]);
      setLibraryContext({ webFonts: [MULISH] }, editor);
      expect(getWebFonts(editor).map((f) => f.family)).toEqual(['Mulish']);
      const html = await compile(wrap('<mj-text font-family="Mulish, Arial">Hi</mj-text>'));
      expect(html).toContain('https://cdn.example.com/Mulish-400.woff2');
      setLibraryContext({}, editor);
      expect(getWebFonts(editor)).toEqual([]);
    });
  });

  describe('Outlook fills', () => {
    test('rows, cards, columns and sections carry bgcolor next to their CSS color', async () => {
      const html = await compile(`<mjml><mj-body>
        <mj-section background-color="#eeeeee" border-radius="8px"><mj-column>
          <mah-row background-color="#ffffff" border-radius="8px"><mj-column background-color="#123456"><mj-text>A</mj-text></mj-column><mj-column><mj-text>B</mj-text></mj-column></mah-row>
          <mj-icon-card background-color="#f3f6fb" border-radius="12px"><mj-image src="cid:icon" width="40px" /><mj-text>Card</mj-text></mj-icon-card>
        </mj-column></mj-section>
        <mj-section><mj-column padding="0 0 24px" inner-background-color="#f4f6f7" inner-border-radius="8px"><mj-text>Inner</mj-text></mj-column></mj-section>
        <mj-section><mj-column background-color="rgba(0,0,0,.1)"><mj-text>No plain color</mj-text></mj-column></mj-section>
      </mj-body></mjml>`);
      expect(html).toMatch(/<table class="mahr"[^>]*bgcolor="#ffffff"/);
      expect(html).toMatch(/<td class="mahr-col mahr-col0"[^>]*bgcolor="#123456"/);
      expect(html).toMatch(/<table class="mjic[^"]*"[^>]*bgcolor="#f3f6fb"/);
      // A rounded inner fill: bgcolor for Outlook, a clipping div elsewhere.
      expect(html).toMatch(/<div style="border-radius:8px;overflow:hidden;">\s*<table[^>]*bgcolor="#f4f6f7"/);
      expect(html).toMatch(/<table align="center"[^>]*bgcolor="#eeeeee"/);
      expect(html).not.toContain('bgcolor="rgba');
      expect(missingBgcolor(html)).toEqual([]);
    });

    test('a VML button never has a % width', async () => {
      const html = await compile(wrap('<mj-button vml="true" width="100%" href="https://x.com">Go</mj-button>'));
      expect(vmlPercentShapes(html)).toEqual([]);
      expect(vmlPercentShapes('<v:roundrect style="height:40px;width:100%;">')).toHaveLength(1);
    });
  });

  describe('<mj-breakpoint> follows the Tablet breakpoint', () => {
    test('sync helper: one tag, none for MJML’s 480px', () => {
      expect(syncMjBreakpoint('<mjml><mj-body></mj-body></mjml>', 768)).toBe('<mjml><mj-head><mj-breakpoint width="768px" /></mj-head><mj-body></mj-body></mjml>');
      expect(syncMjBreakpoint('<mjml><mj-head><mj-breakpoint width="320px" /><mj-title>x</mj-title></mj-head></mjml>', 600)).toBe(
        '<mjml><mj-head><mj-breakpoint width="600px" /><mj-title>x</mj-title></mj-head></mjml>',
      );
      expect(syncMjBreakpoint('<mjml><mj-head><mj-breakpoint width="320px"></mj-breakpoint></mj-head></mjml>', 480)).toBe('<mjml><mj-head></mj-head></mjml>');
      expect(syncMjBreakpoint('<mj-section></mj-section>', 768)).toBe('<mj-section></mj-section>');
    });

    test('export MJML and HTML switch columns at the Tablet breakpoint, and keep up with it', async () => {
      const ctrl = getResponsive(editor);
      editor.setComponents(wrap('<mj-text>Hi</mj-text>'));
      const tablet = ctrl.getBreakpoints().tablet;
      let mjml = editor.runCommand(cmdGetMjml) as string;
      expect(mjml.match(/<mj-breakpoint /g)).toHaveLength(1);
      expect(mjml).toContain(`<mj-breakpoint width="${tablet}px" />`);
      let html = ((await editor.runCommand(cmdGetMjmlToHtml)) as { html: string }).html;
      expect(html).toContain(`@media only screen and (min-width:${tablet}px)`);

      ctrl.setBreakpoints({ tablet: 700 });
      mjml = editor.runCommand(cmdGetMjml) as string;
      expect(mjml).toContain('<mj-breakpoint width="700px" />');
      html = ((await editor.runCommand(cmdGetMjmlToHtml)) as { html: string }).html;
      expect(html).toContain('@media only screen and (min-width:700px)');

      // Round trip: the generated tag isn't duplicated.
      editor.setComponents(mjml);
      expect((editor.runCommand(cmdGetMjml) as string).match(/<mj-breakpoint /g)).toHaveLength(1);
    });

    test('a hand-written <mj-breakpoint> (plain MJML) sets the Tablet breakpoint', () => {
      editor.setComponents('<mjml><mj-head><mj-breakpoint width="640px" /></mj-head><mj-body><mj-section><mj-column><mj-text>x</mj-text></mj-column></mj-section></mj-body></mjml>');
      expect(getResponsive(editor).getBreakpoints().tablet).toBe(640);
      expect(editor.runCommand(cmdGetMjml)).toContain('<mj-breakpoint width="640px" />');
    });
  });

  test('compact HTML: structure whitespace goes, inline spaces and <pre> stay', () => {
    const html = '<table>\n  <tr>\n    <td>\n      <div style="x">\n        <a href="#">One</a> <b>two</b>\n      </div>\n    </td>\n  </tr>\n</table>\n<pre>  keep\n    this</pre>\n#if($a)\n  <p>x</p>\n#end';
    const out = compactHtml(html);
    expect(out).toBe('<table><tr><td><div style="x"><a href="#">One</a> <b>two</b></div></td></tr></table>\n<pre>  keep\n    this</pre>\n#if($a)\n<p>x</p>\n#end');
  });

  describe('compiled-HTML audit', () => {
    test('size and <style> limits', () => {
      const small = PAGE('<p>Hi</p>');
      expect(auditCompiledHtml(small)).toEqual([]);
      const warn = auditCompiledHtml(PAGE(`<p>${'x'.repeat(90 * 1024)}</p>`));
      expect(warn.find((i) => i.id === 'size')).toMatchObject({ level: 'warn', text: expect.stringMatching(/^Email is 90\.\d KB$/) });
      expect(auditCompiledHtml(PAGE(`<p>${'x'.repeat(101 * 1024)}</p>`)).find((i) => i.id === 'size')!.level).toBe('error');
      const css = `.a{color:red}`.repeat(1400);
      expect(styleBytes(PAGE('', css))).toBe(css.length);
      expect(auditCompiledHtml(PAGE('', css)).find((i) => i.id === 'style-size')!.level).toBe('error');
      expect(sizeSummary(small).text).toMatch(/^0\.\d KB of 102 KB · <style> 0\.0 KB of 16 KB$/);
    });

    test('SVG, unresolved cid:, missing bgcolor (Outlook-visible only), % VML', () => {
      const html = PAGE(
        '<img src="data:image/svg+xml,%3Csvg"><table style="background-color:#ff0000;"><tr><td style="background:#00ff00">x</td></tr></table>' +
          '<!--[if !mso]><!--><table style="background:#0000ff"></table><!--<![endif]--><!--[if mso]><v:roundrect style="width:50%;"></v:roundrect><![endif]-->',
      );
      const ids = auditCompiledHtml(html, { unresolvedCids: ['logo'] }).map((i) => i.id);
      expect(ids).toEqual(['svg', 'cid', 'bgcolor', 'vml-percent']);
      expect(missingBgcolor(html)).toHaveLength(2);
    });

    test('links: javascript:, no target, http://, raw spaces; template code is ignored', () => {
      const html = PAGE(
        [
          '<a href="javascript:void(0)">a</a>',
          '<a href="#">b</a><a href="">c</a>',
          '<a href="http://example.com">d</a>',
          '<a href="https://example.com/?utm_campaign=Welcome Comms&amp;x=1">e</a>',
          '<a href="https://example.com/?utm_campaign=Welcome%20Comms">ok</a>',
          '<a href="https://example.com/${member.id}?n=$!{name}&amp;t={{my.Token Name}}">ok</a>',
          '<a href="${link}">ok</a><a href="mailto:help@example.com">ok</a>',
          '<!--[if mso]><v:roundrect href="http://example.com/btn" style="width:200px;"></v:roundrect><![endif]-->',
        ].join(''),
      );
      expect(linkProblems(html).map((l) => [l.kind, l.href])).toEqual([
        ['script', 'javascript:void(0)'],
        ['empty', '#'],
        ['empty', ''],
        ['http', 'http://example.com'],
        ['space', 'https://example.com/?utm_campaign=Welcome Comms&x=1'],
        ['http', 'http://example.com/btn'],
      ]);
      const issues = auditCompiledHtml(html).filter((i) => i.id === 'link');
      expect(issues.map((i) => [i.level, i.text])).toEqual([
        ['error', '1 javascript: link'],
        ['warn', '2 links with no target'],
        ['warn', '2 http:// links'],
        ['warn', '1 web address with a space'],
      ]);
    });

    test('export checks warn about the size the recipient gets', () => {
      const big = PAGE(`<p>${'x'.repeat(95 * 1024)}</p>`);
      expect(deliveryChecks(big)[0]).toMatchObject({ level: 'warn', text: expect.stringMatching(/^Email is 95/) });
      // A template: measured per scenario (the largest one).
      const checks = deliveryChecks(big, [
        { name: 'Short', html: PAGE('<p>x</p>') },
        { name: 'Long', html: PAGE(`<p>${'x'.repeat(88 * 1024)}</p>`) },
      ]);
      expect(checks[0].text).toMatch(/^Email is 88\.\d KB \(Long\)$/);
    });

    test('the demo: every scenario well under Gmail’s clip, Outlook-safe fills and shapes', async () => {
      setLibraryContext(
        {
          presets: presetsToClasses(DEMO_PRESETS),
          presetMeta: presetsMeta(DEMO_PRESETS),
          components: { [DEMO_FOOTER_NAME]: parseComponentFile(DEMO_FOOTER_NAME, `<mjml><mj-body>${DEMO_FOOTER}</mj-body></mjml>`) },
        },
        editor,
      );
      const html = await compile(DEMO_EMAIL);
      expect(missingBgcolor(html)).toEqual([]);
      expect(vmlPercentShapes(html)).toEqual([]);
      expect(html).toContain('@media only screen and (min-width:768px)');
      const scenarios: Record<string, Record<string, unknown>> = JSON.parse(DEMO_DATA).$scenarios;
      const rendered = Object.keys(scenarios).map((name) => ({ name, html: velocity.render(html, scenarios[name]) }));
      // Boxes and merged sections keep every scenario under the 85 KB warning (Gmail clips at 102 KB).
      const sizes = Object.fromEntries(rendered.map(({ name, html: out }) => [name, Math.round(Buffer.byteLength(out) / 102.4) / 10]));
      expect(Object.values(sizes).every((kib) => kib < 85) ? 'ok' : sizes).toBe('ok');
      expect(auditCompiledHtml(html, { rendered }).filter((i) => i.level === 'error')).toEqual([]);
    });
  });
});
