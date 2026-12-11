import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { applyLink, getLinkStyle, linkStyleCss, parseLinkStyle, richTextActions, setLinkStyle } from '../../src/richText';

describe('rich text inside mj-text', () => {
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

  const wrap = (inner: string, head = '') => `<mjml>${head}<mj-body><mj-section><mj-column><mj-text>${inner}</mj-text></mj-column></mj-section></mj-body></mjml>`;

  test('inline styles on links and spans survive export, compile and re-import', async () => {
    editor.setComponents(
      wrap('Hi <a href="https://x.test" style="color:#035ea5;font-weight:bold;">link <b>bold</b></a> <span style="color:#e66e00;">orange</span> <a id="top" href="#top">anchor</a>'),
    );
    const mjml = editor.runCommand(cmdGetMjml) as string;
    expect(mjml).toContain('<a href="https://x.test" style="color:#035ea5;font-weight:bold;">link <b>bold</b></a>');
    expect(mjml).toContain('<span style="color:#e66e00;">orange</span>');
    // A real id stays; generated ones don't leak.
    expect(mjml).toContain('<a id="top" href="#top">anchor</a>');
    expect(mjml).not.toMatch(/id="i[a-z0-9]{3,8}"/);
    const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(html).toContain('style="color:#035ea5;font-weight:bold;"');
    editor.setComponents(mjml);
    expect(editor.runCommand(cmdGetMjml)).toBe(mjml);
  });

  test('lists, list item spacing, superscript and subscript round-trip', async () => {
    const inner = 'You need to:<ul style="margin:0;padding:0 0 0 24px;"><li style="margin-bottom:16px;">one</li><li>two</li></ul>105<sup>th</sup> H<sub>2</sub>O<ol style="margin:0;padding:0 0 0 24px;"><li>first</li></ol>';
    editor.setComponents(wrap(inner));
    const mjml = editor.runCommand(cmdGetMjml) as string;
    expect(mjml).toContain(inner);
    const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(errors || []).toEqual([]);
    expect(html).toContain(inner);
  });

  test('email default link style: stored in an inlined mj-style, own style wins', async () => {
    editor.setComponents(wrap('<a href="https://a.test">plain</a> <a href="https://b.test" style="color:#ffffff;">white</a>'));
    expect(getLinkStyle(editor)).toEqual({});
    setLinkStyle(editor, { color: '#035ea5', bold: true, underline: true });
    expect(getLinkStyle(editor)).toEqual({ color: '#035ea5', bold: true, underline: true });
    const mjml = editor.runCommand(cmdGetMjml) as string;
    expect(mjml).toContain('<mj-style inline="inline">');
    expect(mjml).toContain('a { color: #035ea5; font-weight: bold; text-decoration: underline; }');
    const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(html).toContain('<a href="https://a.test" style="color: #035ea5; font-weight: bold; text-decoration: underline;">plain</a>');
    expect(html).toContain('<a href="https://b.test" style="color: #ffffff; font-weight: bold; text-decoration: underline;">white</a>');
    // Reloads with the same settings; clearing removes the style.
    editor.setComponents(mjml);
    expect(getLinkStyle(editor)).toEqual({ color: '#035ea5', bold: true, underline: true });
    setLinkStyle(editor, {});
    expect(editor.runCommand(cmdGetMjml)).not.toContain('mahmail:links');
  });

  test('link style css / meta helpers', () => {
    expect(linkStyleCss({})).toBe('');
    const css = linkStyleCss({ color: '#035ea5', underline: false });
    expect(css).toContain('a { color: #035ea5; text-decoration: none; }');
    expect(parseLinkStyle(css)).toEqual({ color: '#035ea5', underline: false });
    expect(parseLinkStyle('a { color: red }')).toBeNull();
    expect(linkStyleCss({ color: 'red;}<script>' })).toBe('');
  });

  test('the link popover writes email-safe inline styles on <a>', () => {
    const a = document.createElement('a');
    a.innerHTML = '<b><u>Pension Wise</u></b>';
    a.setAttribute('data-selectme', '');
    applyLink(a, { href: 'https://pw.test', color: '#035ea5', bold: true, underline: true, blank: true });
    expect(a.outerHTML).toBe('<a href="https://pw.test" target="_blank" style="color: rgb(3, 94, 165); font-weight: bold; text-decoration: underline;">Pension Wise</a>');
    applyLink(a, { href: 'https://pw.test' });
    expect(a.outerHTML).toBe('<a href="https://pw.test">Pension Wise</a>');
  });

  test('toolbar actions: lists, sup/sub, color and the link popover', () => {
    expect(richTextActions(editor).map((a) => a.attributes.title)).toEqual(['Bulleted list', 'Numbered list', 'Superscript', 'Subscript', 'List item spacing', 'Text color', 'Clear formatting', 'Link']);
  });
});
