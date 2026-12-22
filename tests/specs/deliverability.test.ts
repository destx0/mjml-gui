/**
 * Outlook / Gmail hardening: linked web fonts, the compiled-HTML audit
 * (size, <style>, bgcolor, VML widths, links) and the demo's budget.
 */
import grapesjs, { Editor } from 'grapesjs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import { cmdGetHtml } from '../../src/commands';
import { deliveryChecks } from '../../src/commands/exportMenu';
import { auditCompiledHtml, linkProblems, missingBgcolor, sizeSummary, styleBytes, vmlPercentShapes } from '../../src/compat/htmlAudit';
import { setLibraryContext } from '../../src/library/context';
import { compileMah, registerSass } from '../../src/mah';
import { loadMahSource } from '../../src/mah/editor';
import { DEMO_DATA, DEMO_FONTS } from '../../src/mah/editor/demoData';
import { MAH_DEMO_FILES } from '../../src/mah/editor/demoFiles';
import { velocity } from '../../src/templating/velocity';
import { WebFont, embedEditorFonts, embedWebFonts, fontMode, fontsFile, getWebFonts, parseFontsFile, setFontMode } from '../../src/webFonts';

registerSass(sass);

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const MULISH: WebFont = { family: 'Mulish', fallback: 'Arial, sans-serif', faces: [{ url: 'fonts/Mulish-400.woff2', weight: 400, href: 'https://cdn.example.com/Mulish-400.woff2' }] };
const PAGE = (body: string, style = '') => `<html><head><style>${style}</style></head><body>${body}</body></html>`;

describe('deliverability', () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(async () => {
    await tick();
    setFontMode('link');
    editor.destroy();
  });

  const compile = async (body: string) => {
    loadMahSource(editor, { path: 'emails/T.mah', src: `<body width="600">\n${body}\n</body>\n`, files: {} });
    return ((await editor.runCommand(cmdGetHtml)) as { html: string }).html;
  };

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
      const html = await compile('  <p style="font-family: Mulish, Arial">Hi</p>');
      expect(html).toContain('https://cdn.example.com/Mulish-400.woff2');
      setLibraryContext({}, editor);
      expect(getWebFonts(editor)).toEqual([]);
    });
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
      expect(vmlPercentShapes('<v:roundrect style="height:40px;width:100%;">')).toHaveLength(1);
      expect(vmlPercentShapes('<v:roundrect style="height:40px;width:200px;">')).toEqual([]);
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

    test('export checks warn about the size the recipient gets', async () => {
      const big = PAGE(`<p>${'x'.repeat(95 * 1024)}</p>`);
      expect((await deliveryChecks(big))[0]).toMatchObject({ level: 'warn', text: expect.stringMatching(/^Email is 95/) });
      // A template: measured per scenario (the largest one).
      const checks = await deliveryChecks(big, [
        { name: 'Short', html: PAGE('<p>x</p>') },
        { name: 'Long', html: PAGE(`<p>${'x'.repeat(88 * 1024)}</p>`) },
      ]);
      expect(checks[0].text).toMatch(/^Email is 88\.\d KB \(Long\)$/);
    });

    test('the demo: every scenario well under Gmail’s clip, Outlook-safe fills and shapes', () => {
      const html = compileMah('emails/Retirement.mah', { readFile: (p) => MAH_DEMO_FILES[p] }).html;
      expect(missingBgcolor(html)).toEqual([]);
      expect(vmlPercentShapes(html)).toEqual([]);
      const scenarios: Record<string, Record<string, unknown>> = JSON.parse(DEMO_DATA).$scenarios;
      const rendered = Object.keys(scenarios).map((name) => ({ name, html: velocity.render(html, scenarios[name]) }));
      // Every scenario stays under the 85 KB warning (Gmail clips at 102 KB).
      const sizes = Object.fromEntries(rendered.map(({ name, html: out }) => [name, Math.round(Buffer.byteLength(out) / 102.4) / 10]));
      expect(Object.values(sizes).every((kib) => kib < 85) ? 'ok' : sizes).toBe('ok');
      expect(auditCompiledHtml(html, { rendered }).filter((i) => i.level === 'error')).toEqual([]);
    });
  });
});
