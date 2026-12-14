import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource, cmdGetHtml } from '../../src/commands';
import { loadMahSource } from '../../src/mah/editor';
import { applyLink, richTextActions } from '../../src/richText';

describe('rich text', () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  const wrap = (inner: string) => `<body>\n  <div>${inner}</div>\n</body>\n`;
  const open = (src: string) => loadMahSource(editor, { path: 'emails/T.mah', src, files: {} });

  test('inline styles on links and spans survive export, compile and re-import', async () => {
    open(
      wrap('Hi <a href="https://x.test" style="color:#035ea5;font-weight:bold;">link <b>bold</b></a> <span style="color:#e66e00;">orange</span> <a id="top" href="#top">anchor</a>'),
    );
    const mjml = editor.runCommand(cmdGetSource) as string;
    expect(mjml).toContain('<a href="https://x.test" style="color:#035ea5;font-weight:bold;">link <b>bold</b></a>');
    expect(mjml).toContain('<span style="color:#e66e00;">orange</span>');
    // A real id stays; generated ones don't leak.
    expect(mjml).toContain('<a id="top" href="#top">anchor</a>');
    expect(mjml).not.toMatch(/id="i[a-z0-9]{3,8}"/);
    const { html } = (await editor.runCommand(cmdGetHtml)) as any;
    // The compiler drops the trailing semicolon.
    expect(html).toContain('style="color:#035ea5;font-weight:bold"');
    open(mjml);
    expect(editor.runCommand(cmdGetSource)).toBe(mjml);
  });

  test('lists, list item spacing, superscript and subscript round-trip', async () => {
    const inner = 'You need to:<ul style="margin:0;padding:0 0 0 24px;"><li style="margin-bottom:16px;">one</li><li>two</li></ul>105<sup>th</sup> H<sub>2</sub>O<ol style="margin:0;padding:0 0 0 24px;"><li>first</li></ol>';
    open(wrap(inner));
    const mjml = editor.runCommand(cmdGetSource) as string;
    expect(mjml).toContain(inner);
    const { html, errors } = (await editor.runCommand(cmdGetHtml)) as any;
    expect(errors || []).toEqual([]);
    expect(html).toContain(inner.replace(/;"/g, '"'));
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
