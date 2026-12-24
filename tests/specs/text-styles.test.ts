/** Text styles of the whole email, per device (`textStyles.ts`), and what a text sets itself. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { compileMah } from '../../src/mah/compile';
import { documentCss } from '../../src/mah/editor/canvas';
import { cmdGetSource } from '../../src/core/contracts';
import { getResponsive } from '../../src/responsive';
import { loadMahSource } from '../../src/mah/editor';
import { getMahState } from '../../src/mah/editor/state';
import { textStyleAt, textStyleBinding, useForAll, withOwnLook } from '../../src/mah/editor/textStyles';

const compile = (style: string, body: string) => compileMah('emails/T.mah', { readFile: () => `<head><style>${style}</style></head><body>${body}</body>` } as any).html;
const PHONE = '@media (max-width: 600px) { p, li { font-size: 14px; } .small { color: red; } }';

describe('a device’s text styles in the email', () => {
  test('reach plain texts; one with a size of its own keeps it', () => {
    const html = compile(`p, li { font-size: 18px; } ${PHONE}`, '<section><p>a</p><p style="font-size:12px">b</p></section>');
    expect(html).toMatch(/p, \.mah-li \{ font-size: 14px !important; \}/);
    expect(html).toMatch(/\.mah-own1 \{ font-size: 12px !important; \}/);
    expect(html).toMatch(/<p [^>]*class="mah-own1"[^>]*>b|<p class="mah-own1"[^>]*>b/);
  });
  test('a class with a size keeps it too; its own value for the device wins over both', () => {
    const html = compile(`.fine { font-size: 13px; } @media (max-width: 600px) { p, li { font-size: 14px; } .t { font-size: 20px; } }`, '<section><p class="fine">a</p><p class="t" style="font-size:12px">b</p></section>');
    expect(html).toContain('.mah-own1 { font-size: 13px !important; }');
    expect(html).not.toContain('font-size: 12px !important');
  });
  test('!important overrides what is written on the text, as before', () => {
    expect(compile('@media (max-width: 600px) { p { font-size: 14px !important; } }', '<section><p style="font-size:12px">b</p></section>')).not.toContain('mah-own');
  });
});

describe('text styles in the editor', () => {
  let editor: Editor;
  const SRC = `<head>
  <link rel="stylesheet" href="../styles/a.css">
</head>
<body stack-at="600px">
  <section>
    <h2 style="font-size: 24px; line-height: 32px; color: #28465f">A</h2>
    <h2 style="font-size: 24px; line-height: 32px">B</h2>
    <h2 style="font-size: 30px">C</h2>
    <p>t</p>
  </section>
</body>
`;
  const source = () => String(editor.Commands.run(cmdGetSource));
  const byTag = (tag: string, n = 0): Component => {
    const out: Component[] = [];
    editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === tag && out.push(c)));
    return out[n];
  };
  const tier = (t: 'desktop' | 'tablet' | 'mobile') => getResponsive(editor).setTier(t);
  beforeEach(() => new Promise<void>((done) => {
    localStorage.clear();
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => {
      loadMahSource(editor, { path: 'emails/T.mah', src: SRC, files: { 'styles/a.css': 'p { font-size: 16px; line-height: 24px; margin: 0 0 16px; } h2 { font-size: 22px; line-height: 30px; }' } });
      done();
    });
  }));
  afterEach(() => editor.destroy());

  test('space above and below is for paragraphs, not for each bullet', () => {
    const b = textStyleBinding(editor, () => 'p');
    b.set({ 'style:margin-bottom': '28px', 'style:font-size': '18px' });
    expect(source()).toMatch(/p, li \{ font-size: 18px; line-height: 27px; \}/);
    expect(source()).toMatch(/(^|\s)p \{ margin-bottom: 28px; \}/);
    expect(b.get('style:margin-bottom')).toMatchObject({ value: '28px', inherited: false });
    b.set({ 'style:margin-bottom': '' });
    expect(source()).not.toContain('28px;');
    expect(b.get('style:margin-bottom')).toMatchObject({ value: '16px', inherited: true });
  });

  test('show what the stylesheet says, and write each device', () => {
    const b = textStyleBinding(editor, () => 'p');
    expect(b.get('style:font-size')).toMatchObject({ value: '16px', inherited: true });
    expect(b.get('style:margin-bottom').value).toBe('16px');
    b.set({ 'style:font-size': '18px' });
    expect(source()).toMatch(/p, li \{ font-size: 18px; line-height: 27px; \}/);
    tier('mobile');
    b.set({ 'style:font-size': '16px' });
    expect(source()).toMatch(/@media \(max-width: 600px\) \{\s*p, li \{ font-size: 16px; line-height: 24px; \}/);
    tier('desktop');
    expect(b.get('style:font-size').value).toBe('18px');
    expect(textStyleAt(editor, 'p', 'mobile', 'font-size')).toBe('16px');
    // Only the canvas needs that: nothing of it for the email or its checks.
    expect(documentCss(getMahState(editor)!)).not.toContain(':not(');
    expect(documentCss(getMahState(editor)!, true)).toContain('p:where(:not([style*="font-size"]))');
  });

  test('one heading’s look for all of them: the same ones follow, another keeps its own', () => {
    const b = byTag('h2');
    useForAll(editor, b);
    const src = source();
    expect(src).toMatch(/h2 \{ font-size: 24px; line-height: 32px; color: #28465f; \}/);
    expect(src).toContain('<h2>A</h2>');
    expect(src).toContain('<h2>B</h2>');
    expect(src).toMatch(/<h2 style="font-size: ?30px;?">C/);
    expect(withOwnLook(editor, 'h2')).toHaveLength(1);
    tier('mobile');
    textStyleBinding(editor, () => 'h2').set({ 'style:font-size': '20px' });
    expect(source()).toMatch(/max-width: 600px\) \{\s*h2 \{ font-size: 20px; line-height: 27px; \}/);
  });

  test('undo takes it back in one step', () => {
    const was = source();
    useForAll(editor, byTag('h2'));
    editor.UndoManager.undo();
    expect(source()).toBe(was);
  });
});
