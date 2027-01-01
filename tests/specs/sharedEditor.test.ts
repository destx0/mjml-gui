/** The code editor both screens share: sections, bookmarks, search and class links in a project's code view. */
import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { findRule, ruleText } from '../../src/codeEditor/classLinks';
import type { CodeDockHandle } from '../../src/codeEditor/dock';
import { dropIgnoreComments } from '../../src/codeEditor/ignore';
import { ensureCodeDock } from '../../src/codeEditor/toggleCodeDock';
import { runTools } from '../../src/htmlTools/tools';
import { createSession, Session } from '../../src/workspace/session';
import { createProjectVersions } from '../../src/workspace/ui/projectVersions';
import { mountCodeViews } from '../../src/workspace/ui/codeViews';
import { memRoot } from '../helpers/memoryFsa';

const EMAIL = `<body>
  <!-- #region Hero -->
  <box>
    <h1>Hello there</h1>
  </box>
  <!-- #endregion -->
  <box>
    <p class="note">Goodbye there</p>
  </box>
</body>
`;
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
/** Until `ok` says so (3 s at most). */
const until = async (ok: () => unknown) => {
  for (let i = 0; i < 150 && !ok(); i++) await wait();
  expect(ok()).toBeTruthy();
};

vi.mock('../../src/workspace/idb', () => ({ kvGet: async () => undefined, kvSet: async () => {}, kvDel: async () => {} }));

describe('the code view of a project', () => {
  let editor: Editor;
  let session: Session;
  let dock: CodeDockHandle;
  let views: ReturnType<typeof mountCodeViews>;
  const $ = <T extends HTMLElement>(sel: string) => dock.el.querySelector<T>(sel)!;
  const $$ = (sel: string) => [...dock.el.querySelectorAll<HTMLElement>(sel)];
  const search = (text: string) => {
    const query = $<HTMLInputElement>('.mhw-search-input');
    query.value = text;
    query.dispatchEvent(new Event('input'));
  };
  const found = () => $$('.mhw-search-fname').map((n) => n.textContent);

  beforeAll(async () => {
    localStorage.clear();
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    await new Promise((r) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', r);
    });
    session = createSession(editor);
    session.useWorkspace(memRoot() as any);
    const project = await session.state.workspace!.createProject('Shared');
    await project.writeEmail('One.mah', EMAIL);
    await project.writeEmail('Two.mah', '<body>\n  <box>\n    <p>Over there</p>\n  </box>\n</body>\n');
    await project.writeStylesheet('styles/extra.css', '.other { color: red; }\n\n.note {\n  color: #333;\n}\n');
    dock = ensureCodeDock(editor)!;
    views = mountCodeViews(editor, session, dock, createProjectVersions(editor, session));
    await session.openProject(project.id, { kind: 'email', name: 'One.mah' });
    dock.open();
    await wait();
    dock.refresh();
  });
  afterAll(() => {
    views.destroy();
    editor.destroy();
  });

  test('Layers shows its sections; stepping goes from one to the next', () => {
    dock.setView('layers');
    expect(dock.sections.panel.el.textContent).toContain('Hero');
    dock.code.revealOffset(0, 0);
    dock.sections.step(1);
    expect(dock.code.lineOfOffset(dock.code.getCursorOffset())).toBe(2);
  });

  test('a pin stays with the project’s file, also after another one was open', async () => {
    dock.bookmarks.toggle(4);
    await session.openFile({ kind: 'email', name: 'Two.mah' });
    dock.refresh();
    expect(dock.bookmarks.of('emails/One.mah')).toEqual([{ line: 4, text: '<h1>Hello there</h1>' }]);
    expect(dock.bookmarks.of('emails/Two.mah')).toEqual([]);
    await session.openFile({ kind: 'email', name: 'One.mah' });
    dock.refresh();
    expect(dock.bookmarks.of('emails/One.mah')).toHaveLength(1);
    dock.bookmarks.toggle(4);
    expect(JSON.parse(localStorage.getItem('mahmail.code.pins')!)).toEqual({});
  });

  test('Search finds and replaces in every file, the open one through its code', async () => {
    dock.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'F', ctrlKey: true, shiftKey: true, bubbles: true }));
    expect(dock.getView()).toBe('search');
    expect($<HTMLInputElement>('.mhw-search-input').placeholder).toBe('Search the project');
    expect($('.mhw-search-foot')).toBeNull();
    search(' there<');
    await until(() => $$('.mhw-search-hit').length === 3);
    expect(found()).toEqual(['One.mah', 'Two.mah']);

    $('.mhw-search-twist').click();
    $<HTMLInputElement>('.mhw-search-replace-row input').value = ' you<';
    $('.mhw-search-replall').click();
    expect($('.mhw-search-replall').textContent).toBe('Replace 3 in 2 files?');
    $('.mhw-search-replall').click();
    await until(() => /Replaced 3 in 2 files/.test($('.mhw-search-summary').textContent!));
    expect(dock.getSource()).toContain('<h1>Hello you</h1>');
    expect(dock.isDirty()).toBe(false);
    expect(session.readCanvas()).toContain('Goodbye you');
    expect(await session.state.project!.readEmail('Two.mah')).toContain('Over you');

    // Taken back in both files at once, then done again for what follows.
    const undo = () => [...document.querySelectorAll<HTMLElement>('.mjws-toast-action')].filter((b) => b.textContent === 'Undo').pop()!.click();
    undo();
    await until(() => $$('.mhw-search-hit').length === 3);
    expect(dock.getSource()).toContain('<h1>Hello there</h1>');
    expect(session.readCanvas()).toContain('Goodbye there');
    expect(await session.state.project!.readEmail('Two.mah')).toContain('Over there');
    $('.mhw-search-replall').click();
    $('.mhw-search-replall').click();
    await until(() => /Replaced 3 in 2 files/.test($('.mhw-search-summary').textContent!));
    // Edited since: that file stays as it is now.
    await session.state.project!.writeEmail('Two.mah', (await session.state.project!.readEmail('Two.mah')) + '<!-- mine -->');
    undo();
    await until(() => /1 file changed since/.test(document.body.textContent!));
    expect(dock.getSource()).toContain('<h1>Hello there</h1>');
    expect(await session.state.project!.readEmail('Two.mah')).toContain('Over you');
  });

  test('a hit in a stylesheet opens it there; one in another email opens that email', async () => {
    search('color: #333');
    await until(() => found().includes('extra.css'));
    const rows = $$('.mhw-search-file, .mhw-search-hit');
    rows[rows.findIndex((n) => n.textContent!.includes('extra.css')) + 1].click();
    await until(() => dock.getOpenStylesheet()?.path === 'styles/extra.css');

    search('Over you');
    await until(() => found().join() === 'Two.mah');
    $('.mhw-search-hit').click();
    await until(() => session.state.file?.name === 'Two.mah' && dock.getActiveTab() === 'source' && /Over you/.test(dock.getSource()));
  });
});

describe('class rules and ignore comments', () => {
  test('a class’s own rule comes before a mention of it', () => {
    const files = { 'styles/a.css': '.card .note { color: red; }\n.note {\n  color: blue;\n  &:hover { color: green; }\n}\n.after {}\n', 'emails/x.mah': '.note {}' };
    const at = findRule(files, 'note')!;
    expect(at).toEqual({ path: 'styles/a.css', line: 2 });
    expect(ruleText(files['styles/a.css'], at.line)).toBe('.note {\n  color: blue;\n  &:hover { color: green; }\n}');
    expect(findRule(files, 'not')).toBeNull();
  });

  test('Studio’s output leaves the ignore comments out, whatever tools are on', () => {
    const src = '<table>\n  <!-- mah-ignore-next-line html-semantics -->\n  <tr><td>a<!-- mah-ignore css-gap --></td></tr>\n  <!-- kept -->\n</table>\n';
    const out = '<table>\n  <tr><td>a</td></tr>\n  <!-- kept -->\n</table>\n';
    expect(dropIgnoreComments(src)).toBe(out);
    expect(runTools(src, { mso: false, brackets: false, velocity: false, links: false, chars: false, widows: false, inline: false, unused: false, names: false, markers: false, minify: false }).html).toBe(out);
  });
});
