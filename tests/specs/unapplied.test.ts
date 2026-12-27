/** Code that isn't applied is never passed off as the email: Preview, exports and the top bar say so. */
import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import type { CodeDockHandle } from '../../src/codeEditor/dock';
import { keepDraft, takeDraft } from '../../src/codeEditor/dockDrafts';
import { ensureCodeDock, isCodeMode } from '../../src/codeEditor/toggleCodeDock';
import { unappliedCode, unappliedText } from '../../src/codeEditor/unapplied';
import { cmdCopyHtml, exportChecks } from '../../src/commands/exportMenu';
import { cmdPreview } from '../../src/core/contracts';
import { getMahState } from '../../src/mah/editor/state';
import { createSession, Session } from '../../src/workspace/session';
import { createProjectVersions } from '../../src/workspace/ui/projectVersions';
import { createTopbar } from '../../src/workspace/ui/topbar';
import { memRoot } from '../helpers/memoryFsa';

vi.mock('../../src/workspace/idb', () => ({ kvGet: async () => undefined, kvSet: async () => {}, kvDel: async () => {} }));

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const mail = (text: string) => `<body>\n  <box>\n    <p>${text}</p>\n  </box>\n</body>\n`;
const DRAFT = mail('Typed, not applied');

describe('unapplied code', () => {
  let editor: Editor;
  let session: Session;
  let dock: CodeDockHandle;
  const type = (text: string) => {
    const area = dock.el.querySelector<HTMLTextAreaElement>('textarea[aria-label=".mah source"]')!;
    area.value = text;
    area.dispatchEvent(new Event('input'));
  };
  const saveBtn = () => document.querySelector<HTMLButtonElement>('.mjws-save')!;
  const hint = () => document.getElementById('mj-hint')?.textContent ?? '';

  beforeEach(async () => {
    localStorage.clear();
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    await new Promise((r) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', r);
    });
    // happy-dom loads no iframe, so the canvas never says it is ready.
    editor.trigger('load', editor);
    session = createSession(editor);
    session.useWorkspace(memRoot() as any);
    const project = await session.state.workspace!.createProject('First');
    await project.writeEmail('Welcome.mah', mail('Welcome'));
    createTopbar(editor, session, createProjectVersions(editor, session));
    await session.openProject(project.id, { kind: 'email', name: 'Welcome.mah' });
    dock = ensureCodeDock(editor)!;
    dock.open();
    await wait();
  });
  afterEach(() => {
    const { doc } = getMahState(editor)!;
    editor.destroy();
    // Kept in memory for the next time it is open.
    takeDraft(doc);
  });

  test('is known, with its errors, until it is applied', async () => {
    expect(unappliedCode(editor)).toBeNull();
    type(DRAFT);
    expect(unappliedCode(editor)).toEqual({ errors: 0 });
    expect(unappliedText({ errors: 0 })).toBe('Code has unapplied changes');
    expect(unappliedText({ errors: 1 })).toBe('Code has unapplied changes (1 error)');
    expect(unappliedText({ errors: 2 })).toBe('Code has unapplied changes (2 errors)');
    expect((await dock.apply()).applied).toBe(true);
    expect(unappliedCode(editor)).toBeNull();
    // A copy left behind by a page that came back: the code itself says it is applied.
    const doc = getMahState(editor)!.doc;
    keepDraft(doc, { text: DRAFT, base: '' });
    expect(unappliedCode(editor)).toBeNull();
    // Kept from before a reload, the code not opened yet.
    dock.destroy();
    keepDraft(doc, { text: DRAFT, base: '' });
    expect(unappliedCode(editor)).toEqual({ errors: 0 });
    takeDraft(doc);
    expect(unappliedCode(editor)).toBeNull();
  });

  test('code that can’t be applied counts its errors', async () => {
    type('<body>\n  <box>\n    <p>Open</p>\n</body>\n');
    const res = await dock.apply();
    expect(res.applied).toBe(false);
    expect(unappliedCode(editor)!.errors).toBe(res.errors.length);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  test('the top bar doesn’t say Saved', async () => {
    session.state.changes = [];
    editor.trigger('workspace:state');
    expect(saveBtn().textContent).toBe('Saved');
    expect(saveBtn().title).toBe('Everything is in the last version.');
    type(DRAFT);
    expect(saveBtn().textContent).toBe('Not applied');
    expect(saveBtn().title).toContain('Code has unapplied changes');
    expect(saveBtn().title).not.toContain('Everything is in the last version');
    expect(saveBtn().disabled).toBe(false);
    session.state.changes = [{ path: 'emails/Welcome.mah', state: 'modified' }] as any;
    editor.trigger('workspace:state');
    expect(saveBtn().textContent).toBe('Save');
    expect(saveBtn().title).toContain('they won’t be in it');
    session.state.changes = [];
    dock.refresh();
    expect(saveBtn().textContent).toBe('Saved');
  });

  test('Preview says it shows the last applied email, and leads to the code', async () => {
    type(DRAFT);
    await editor.runCommand(cmdPreview);
    await wait(60);
    const bar = editor.Canvas.getElement().querySelector<HTMLElement>('.mjtplp-status')!;
    expect(bar.hidden).toBe(false);
    expect(bar.querySelector('.mjtplp-stale')!.firstChild!.textContent).toBe('Code has unapplied changes — showing last applied email');
    dock.refresh();
    expect(bar.hidden).toBe(true);
    type(DRAFT);
    expect(bar.hidden).toBe(false);
    bar.querySelector<HTMLButtonElement>('.mjtplp-stale button')!.click();
    expect(isCodeMode(editor)).toBe(true);
    expect(editor.Commands.isActive(cmdPreview)).toBe(false);
  });

  test('Export warns first, and so does every way around its window', async () => {
    const about = async () => (await exportChecks(editor)).findIndex((c) => c.text.startsWith('Code has unapplied changes'));
    expect(await about()).toBe(-1);
    await editor.runCommand(cmdCopyHtml);
    expect(hint()).toBe('');
    type(DRAFT);
    expect(await about()).toBe(0);
    const [check] = await exportChecks(editor);
    expect(check).toMatchObject({ level: 'warn', action: { label: 'Show code' } });
    const html = await editor.Commands.run(cmdCopyHtml, { force: true });
    expect(html).toContain('Welcome');
    expect(hint()).toContain('Code has unapplied changes: this is the last applied email');
  });
});
