/** Unapplied code belongs to the email it was typed in: another one never gets it, and it is back with its own. */
import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import type { CodeDockHandle } from '../../src/codeEditor/dock';
import { createDockOwner } from '../../src/codeEditor/dockOwner';
import { ensureCodeDock } from '../../src/codeEditor/toggleCodeDock';
import { loadMahSource } from '../../src/mah/editor';
import { createSession, Session } from '../../src/workspace/session';
import { mountCodeViews } from '../../src/workspace/ui/codeViews';
import { createProjectVersions } from '../../src/workspace/ui/projectVersions';
import { renameInTrail } from '../../src/workspace/trail';
import { memRoot } from '../helpers/memoryFsa';

vi.mock('../../src/workspace/idb', () => ({ kvGet: async () => undefined, kvSet: async () => {}, kvDel: async () => {} }));

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
/** Past the canvas → code debounce (300 ms) and an autosave. */
const settle = () => wait(400);
const mail = (text: string) => `<body>\n  <box>\n    <p>${text}</p>\n  </box>\n</body>\n`;
const WELCOME = { kind: 'email' as const, name: 'Welcome.mah' };
const SECOND = { kind: 'email' as const, name: 'Second.mah' };
const DRAFT = mail('Welcome, not applied');

describe('whose code the code view holds', () => {
  let editor: Editor;
  let session: Session;
  let dock: CodeDockHandle;
  let views: ReturnType<typeof mountCodeViews>;
  let ids: string[];
  const $ = <T extends HTMLElement>(sel: string) => dock.el.querySelector<T>(sel)!;
  const conflictShown = () => $('.mjml-dock-banner--warn').classList.contains('is-on');
  const onDisk = (name: string) => session.state.project!.readEmail(name);
  const type = (text: string) => {
    const area = $<HTMLTextAreaElement>('textarea[aria-label=".mah source"]');
    area.value = text;
    area.dispatchEvent(new Event('input'));
  };

  beforeEach(async () => {
    localStorage.clear();
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    await new Promise((r) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', r);
    });
    session = createSession(editor);
    session.useWorkspace(memRoot() as any);
    ids = [];
    for (const name of ['First', 'Other']) {
      const project = await session.state.workspace!.createProject(name);
      await project.writeEmail('Welcome.mah', mail(`Welcome to ${name}`));
      await project.writeEmail('Second.mah', mail(`Second of ${name}`));
      ids.push(project.id);
    }
    dock = ensureCodeDock(editor)!;
    views = mountCodeViews(editor, session, dock, createProjectVersions(editor, session));
    await session.openProject(ids[0], WELCOME);
    dock.open();
    await settle();
  });
  afterEach(() => {
    views.destroy();
    editor.destroy();
  });

  test('another email opens with its own code, and can’t be overwritten with the first one’s', async () => {
    type(DRAFT);
    expect(dock.isDirty()).toBe(true);
    await session.openFile(SECOND);
    expect(dock.getSource()).toContain('Second of First');
    expect(dock.isDirty()).toBe(false);
    await settle();
    expect(conflictShown()).toBe(false);

    // The button that did it, and the call behind it.
    dock.el.querySelectorAll<HTMLButtonElement>('.mjml-dock-banner--warn button')[1].click();
    await dock.apply({ force: true });
    await session.flush();
    expect(session.readCanvas()).toContain('Second of First');
    expect(await onDisk('Second.mah')).toContain('Second of First');
    expect(await onDisk('Welcome.mah')).toContain('Welcome to First');
  });

  test('back in the first one its code is there, still not applied; applying it changes that one only', async () => {
    type(DRAFT);
    await session.openFile(SECOND);
    await settle();
    await session.openFile(WELCOME);
    await settle();
    expect(dock.getSource()).toBe(DRAFT);
    expect(dock.isDirty()).toBe(true);
    expect(dock.hasConflict()).toBe(false);
    await session.flush();
    expect(session.readCanvas()).toContain('Welcome to First');
    expect(await onDisk('Welcome.mah')).toContain('Welcome to First');

    expect((await dock.apply()).applied).toBe(true);
    await session.flush();
    expect(await onDisk('Welcome.mah')).toContain('Welcome, not applied');
    expect(await onDisk('Second.mah')).toContain('Second of First');
    // Applied: nothing is waiting for it any more.
    await session.openFile(SECOND);
    await session.openFile(WELCOME);
    expect(dock.isDirty()).toBe(false);
  });

  test('code given up is not brought back', async () => {
    type(DRAFT);
    await session.openFile(SECOND);
    await session.openFile(WELCOME);
    dock.refresh();
    await session.openFile(SECOND);
    await session.openFile(WELCOME);
    expect(dock.isDirty()).toBe(false);
    expect(dock.getSource()).toContain('Welcome to First');
  });

  test('changed on disk meanwhile: the code is back, and says so before it overwrites', async () => {
    type(DRAFT);
    await session.openFile(SECOND);
    await session.state.project!.writeEmail('Welcome.mah', mail('Changed elsewhere'));
    await session.openFile(WELCOME);
    expect(dock.getSource()).toBe(DRAFT);
    expect(conflictShown()).toBe(true);
    expect(await dock.apply()).toMatchObject({ applied: false, conflict: true });
    expect(session.readCanvas()).toContain('Changed elsewhere');
  });

  test('the same path in another project is another email', async () => {
    type(DRAFT);
    await session.openProject(ids[1], WELCOME);
    await settle();
    expect(dock.getSource()).toContain('Welcome to Other');
    expect(dock.isDirty()).toBe(false);
    await session.openProject(ids[0], WELCOME);
    expect(dock.getSource()).toBe(DRAFT);
  });

  test('an apply that was under way when another email opened writes nothing', async () => {
    type(DRAFT);
    const applying = dock.apply({ force: true });
    // What opening an email does to the canvas, before the check is done.
    loadMahSource(editor, { path: 'emails/Second.mah', src: mail('Second'), files: {}, doc: 'x/emails/Second.mah' });
    expect(await applying).toMatchObject({ applied: false, moved: true });
    expect(session.readCanvas()).toContain('Second');
    expect(session.readCanvas()).not.toContain('not applied');
  });

  test('with the code view closed it is kept too, and goes along when the file is renamed', async () => {
    type(DRAFT);
    dock.close();
    dock.open();
    expect(dock.getSource()).toBe(DRAFT);
    dock.close();
    await session.openFile(SECOND);
    expect(dock.isDirty()).toBe(false);
    dock.open();
    expect(dock.getSource()).toContain('Second of First');
    // As the file list does it.
    const name = await session.state.project!.renameEmail('Welcome.mah', 'Hello.mah');
    renameInTrail(session, 'email', 'Welcome.mah', name);
    await session.openFile({ kind: 'email', name });
    expect(dock.getSource()).toBe(DRAFT);
  });

  test('a reload of the page keeps what was put away', async () => {
    type(DRAFT);
    await session.openFile(SECOND);
    expect(JSON.parse(localStorage.getItem('mahmail.code.drafts')!)).toEqual([[expect.stringMatching(/emails\/Welcome\.mah$/), { text: DRAFT, base: mail('Welcome to First') }]]);
    await session.openFile(WELCOME);
    expect(localStorage.getItem('mahmail.code.drafts')).toBeNull();
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem('mahmail.code.drafts')).toContain('not applied');
    // It came back after all, and the code was applied.
    await dock.apply();
    await session.openFile(SECOND);
    await session.openFile(WELCOME);
    expect(dock.isDirty()).toBe(false);
  });

  test('files open one at a time, in the order asked for; one that fails doesn’t stop the next', async () => {
    const { project } = session.state;
    const log: string[] = [];
    const read = project!.readVersion;
    let slow = true;
    project!.readVersion = async (path: string) => {
      const name = path.slice('emails/'.length);
      log.push(`read ${name}`);
      if (slow) await wait(60);
      slow = false;
      const found = await read(path);
      if (found) log.push(`got ${name}`);
      return found;
    };
    const missing = session.openFile({ kind: 'email', name: 'Missing.mah' }).then(() => 'opened', () => 'failed');
    const second = session.openFile(SECOND);
    const welcome = session.openFile(WELCOME);
    expect(await missing).toBe('failed');
    await Promise.all([second, welcome]);
    project!.readVersion = read;
    expect(log).toEqual(['read Missing.mah', 'read Second.mah', 'got Second.mah', 'read Welcome.mah', 'got Welcome.mah']);
    expect(session.state.file).toEqual(WELCOME);
    expect(session.readCanvas()).toContain('Welcome to First');

    // Closed right after opening another project: closed is what it ends as.
    await Promise.all([session.openProject(ids[1]), session.closeProject()]);
    expect(session.state).toMatchObject({ project: null, file: null });
    await settle();
    expect(await (session.state.workspace!.project(ids[1])).readEmail('Second.mah')).toBe(mail('Second of Other'));
  });
});

describe('the owner of the code', () => {
  test('a document of no project is its own, and isn’t kept in the browser', () => {
    localStorage.clear();
    let open: string | null = '#1/emails/a.mah';
    let edits: { text: string; base: string } | null = null;
    const owner = createDockOwner({ open: () => open, edits: () => edits });
    expect(owner.isOpen()).toBe(false);
    owner.enter();
    expect(owner.isOpen()).toBe(true);
    edits = { text: 'b', base: 'a' };
    open = '#2/emails/a.mah';
    expect(owner.isOpen()).toBe(false);
    expect(owner.enter()).toEqual({ kept: 'a.mah', draft: null });
    expect(localStorage.getItem('mahmail.code.drafts')).toBeNull();
  });
});
