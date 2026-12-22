import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource, cmdGetHtml } from '../../src/commands';
import { loadMahSource } from '../../src/mah/editor';
import { applyLink, listenForPaste, richTextActions } from '../../src/richText';

describe('rich text', () => {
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

  const wrap = (inner: string) => `<body>\n  <div>${inner}</div>\n</body>\n`;
  const open = (src: string) => loadMahSource(editor, { path: 'emails/T.mah', src, files: {} });

  test('selecting is not an undo step: one undo reverts a text edit, and redo survives a click', async () => {
    const um = editor.UndoManager;
    open('<body>\n  <h2>Alpha</h2>\n  <p>Bravo</p>\n</body>\n');
    const before = editor.runCommand(cmdGetSource);
    const [alpha, bravo] = editor.getWrapper()!.components().models;
    const tick = () => new Promise((r) => setTimeout(r));
    um.clear();
    for (const c of [alpha, bravo, alpha]) {
      editor.select(c);
      await tick();
    }
    expect(um.hasUndo()).toBe(false);

    bravo.components().resetFromString('Zulu');
    await tick();
    editor.select(bravo);
    await tick();
    expect(editor.runCommand(cmdGetSource)).toContain('Zulu');
    um.undo();
    expect(editor.runCommand(cmdGetSource)).toBe(before);
    editor.select(alpha);
    await tick();
    um.redo();
    expect(editor.runCommand(cmdGetSource)).toContain('Zulu');
  });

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
    // The email: lists are tables (Word ignores a list's padding), the item's spacing its cells' padding.
    expect(html).toContain('105<sup>th</sup> H<sub>2</sub>O');
    expect(html).not.toMatch(/<(ul|ol|li)\b/);
    expect(html).toMatch(/<table[^>]*role="list" class="mah-ul">/);
    expect(html).toMatch(/width="24"[^>]*style="width:24px;[^"]*padding-bottom:16px"[^>]*>&bull;<\/td>\s*<td valign="top" class="mah-li" style="padding-bottom:16px">one<\/td>/);
    expect(html).toContain('>1.</td>');
  });

  test('pastes into an edited text go in cleaned, before the core paste handler', async () => {
    const doc = document;
    listenForPaste(editor, doc);
    const box = doc.createElement('div');
    box.setAttribute('contenteditable', 'true');
    doc.body.appendChild(box);
    const inserted: string[] = [];
    (doc as any).execCommand = (cmd: string, _ui: boolean, value: string) => (cmd === 'insertHTML' && inserted.push(value), true);
    const later = vi.fn();
    doc.addEventListener('paste', later);
    const realExec = (doc as any).execCommand;
    const paste = (data: Record<string, string>, target: Node) => {
      const ev = new Event('paste', { bubbles: true, cancelable: true }) as any;
      ev.clipboardData = { getData: (type: string) => data[type] || '' };
      target.dispatchEvent(ev);
      return ev as Event;
    };
    const ev = paste({ 'text/html': '<p style="font-family:Calibri"><b>Hi</b> it\'s "here"</p>', 'text/plain': 'Hi' }, box);
    expect(ev.defaultPrevented).toBe(true);
    // The first paste may have to wait for pasteClean.ts to load; later ones go in at once.
    const clean = '<b>Hi</b> it&rsquo;s &ldquo;here&rdquo;';
    await vi.waitFor(() => expect(inserted).toEqual([clean]), 5000);
    paste({ 'text/html': '<b>Hi</b> it\'s "here"' }, box);
    expect(inserted).toEqual([clean, clean]);
    expect(later).not.toHaveBeenCalled();
    // Outside an editable text: untouched.
    const plain = paste({ 'text/plain': 'x' }, doc.body);
    expect(plain.defaultPrevented).toBe(false);
    expect(later).toHaveBeenCalledTimes(1);
    doc.removeEventListener('paste', later);
    box.remove();
    (doc as any).execCommand = realExec;
  });

  test('the link popover writes email-safe inline styles on <a>', () => {
    const a = document.createElement('a');
    a.innerHTML = '<b><u>Pension Wise</u></b>';
    a.setAttribute('data-selectme', '');
    applyLink(a, { href: 'https://pw.test', color: '#035ea5', bold: true, underline: true, blank: true });
    // Browsers spell the color rgb(3, 94, 165), happy-dom keeps #035ea5: same color either way.
    const html = a.outerHTML.replace('color: rgb(3, 94, 165);', 'color: #035ea5;');
    expect(html).toBe('<a href="https://pw.test" target="_blank" style="color: #035ea5; font-weight: bold; text-decoration: underline;">Pension Wise</a>');
    applyLink(a, { href: 'https://pw.test' });
    expect(a.outerHTML).toBe('<a href="https://pw.test">Pension Wise</a>');
  });

  test('toolbar actions: lists, sup/sub, color and the link popover', () => {
    expect(richTextActions(editor).map((a) => a.attributes.title)).toEqual(['Text color', 'Highlight', 'Link', 'Superscript', 'Subscript', 'Align left', 'Align center', 'Align right', 'Bulleted list', 'Numbered list', 'List item spacing', 'Clear formatting']);
  });
});
