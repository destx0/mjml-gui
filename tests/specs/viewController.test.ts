/** Tabs of the top bar, with a real session behind them: switching, new emails, new workspaces, leaving a page. */
import grapesjs, { Editor } from 'grapesjs';
import { flushSync } from 'svelte';
import mahmail from '../../src';
import { cmdPngFixer, cmdReleases, cmdSendPanel, cmdStudio } from '../../src/core/contracts';
import { loadCompat } from '../../src/compat/data';
import CompatPage from '../../src/compat/view/CompatPage.svelte';
import { ensureStudioCss } from '../../src/htmlTools/studioCss';
import { APP_VERSION } from '../../src/core/version';
import { mountComponent } from '../../src/ui/kit/mount';
import { mountViewStrip } from '../../src/ui/views/ViewStrip';
import { setActiveViewController } from '../../src/ui/views/bridge';
import { createViewController } from '../../src/workspace/views/activate';
import type { ViewController } from '../../src/workspace/views/types';
import { createSession, type OpenFile, type Session } from '../../src/workspace/session';
import { memRoot } from '../helpers/memoryFsa';

vi.mock('../../src/workspace/idb', () => ({ kvGet: async () => undefined, kvSet: async () => {}, kvDel: async () => {} }));

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => unknown) => {
  for (let i = 0; i < 150 && !ok(); i++) {
    await wait();
    flushSync();
  }
  expect(ok()).toBeTruthy();
};
/** Fails instead of hanging. */
const soon = <T,>(p: Promise<T>): Promise<T> => Promise.race([p, wait(3000).then(() => Promise.reject(new Error('still waiting: a deadlock')))]);
const mail = (text: string) => `<body>\n  <box>\n    <p>${text}</p>\n  </box>\n</body>\n`;
const email = (project: string, name: string) => ({ kind: 'email' as const, project, file: { kind: 'email' as const, name } });

describe('tabs over a real session', () => {
  let editor: Editor;
  let session: Session;
  let ctrl: ViewController;
  let homeShown: boolean;
  let ids: string[];
  const dialog = () => document.querySelector<HTMLElement>('.mjws-dialog');
  const answer = async (text: string) => {
    await until(dialog);
    const input = dialog()!.querySelector('input')!;
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    dialog()!.querySelector<HTMLButtonElement>('.mjws-btn-primary')!.click();
  };

  beforeEach(async () => {
    localStorage.clear();
    history.replaceState(null, '', '/projects');
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    await new Promise((r) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', r);
    });
    // The canvas frame never loads here: without this no edit is announced.
    (editor.getModel() as any).loadTriggered = true;
    session = createSession(editor);
    session.useWorkspace(memRoot() as any);
    ids = [];
    for (const name of ['First', 'Other']) {
      const project = await session.state.workspace!.createProject(name);
      await project.writeEmail('Welcome.mah', mail(`Welcome to ${name}`));
      ids.push(project.id);
    }
    homeShown = false;
    const home = {
      open: async (project: string, file?: OpenFile) => {
        homeShown = false;
        if (session.state.project?.id !== project) await session.openProject(project, file);
        else if (file) await session.openFile(file);
      },
      show: async () => {
        await session.closeProject();
        homeShown = true;
      },
      isShown: () => homeShown,
    };
    ctrl = createViewController({ editor, session, home: home as any });
    setActiveViewController(ctrl);
  });
  afterEach(() => {
    setActiveViewController(null);
    ctrl.destroy();
    editor.destroy();
  });

  test('switching opens the other project and never waits for itself', async () => {
    const a = await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    const b = await soon(ctrl.openTarget(email(ids[1], 'Welcome.mah')));
    expect(session.readCanvas()).toContain('Welcome to Other');
    await soon(ctrl.activate(a.id));
    expect(session.readCanvas()).toContain('Welcome to First');
    // Quicker than they open: the last one asked for is the one on screen.
    await soon(Promise.all([ctrl.activate(b.id), ctrl.activate(a.id), ctrl.activate(b.id)]));
    expect(session.state.project!.id).toBe(ids[1]);
    expect(session.readCanvas()).toContain('Welcome to Other');
    expect(ctrl.getActiveView()!.id).toBe(b.id);
  });

  test('+ New email never writes over one of the same name', async () => {
    await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    const made = ctrl.createNewEmail();
    await answer('Welcome');
    await soon(made);
    expect((await session.state.project!.emails()).sort()).toEqual(['Welcome 2.mah', 'Welcome.mah']);
    expect(await session.state.project!.readEmail('Welcome.mah')).toContain('Welcome to First');
    expect(session.state.file).toEqual({ kind: 'email', name: 'Welcome 2.mah' });
    // The starter every new email gets, not one with tags that are gone.
    expect(await session.state.project!.readEmail('Welcome 2.mah')).not.toContain('<section');
  });

  test('“Saving edits…” goes once they are saved', async () => {
    await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    await soon(ctrl.openTarget({ kind: 'releases' }));
    await soon(ctrl.activate(ctrl.getActiveSet().views[0].id));
    const strip = mountViewStrip(ctrl);
    document.body.append(strip.el);
    await wait();
    const tab = () => strip.el.querySelector<HTMLElement>('.mah-vtab')!;
    editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === 'p' && c.components('Edited')));
    await until(() => session.hasPendingEdits());
    strip.paint();
    expect(tab().title).toContain('Saving edits');
    await session.flush();
    await until(() => !/Saving/.test(tab().title));
    expect(tab().dataset.dirty).toBeUndefined();
    strip.destroy();
  });

  test('a new workspace starts on the projects; made for a tab, with that tab', async () => {
    const a = await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    const other = await soon(ctrl.createWorkspace('Client B'));
    expect(homeShown).toBe(true);
    expect(session.state.file).toBeNull();
    expect(ctrl.getActiveSet().id).toBe(other!.id);
    await soon(ctrl.switchWorkspace(ctrl.getState().sets[0].id));
    expect(session.readCanvas()).toContain('Welcome to First');
    await soon(ctrl.createWorkspace('Client C', a.id));
    expect(homeShown).toBe(false);
    expect(ctrl.getActiveSet().views.map((v) => v.id)).toEqual([a.id]);
    expect(session.state.file?.name).toBe('Welcome.mah');
  });

  test('from Compatibility back to an email: the editor answers again', async () => {
    const a = await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    await loadCompat();
    await soon(ctrl.openTarget({ kind: 'compat', tab: 'features' }));
    await until(() => document.querySelector('[data-page="compat"]'));
    const covered = () => !!(editor.getContainer() as HTMLElement).closest('[inert]') || !!(editor.getContainer() as HTMLElement).querySelector('.gjs-editor-cont[inert], .gjs-editor[inert]') || (editor.getContainer() as any).inert;
    await soon(ctrl.activate(a.id));
    await wait(300);
    expect(document.querySelector('[data-page="compat"]')).toBeNull();
    expect(covered()).toBeFalsy();
  });

  test.each([[cmdSendPanel, 'send'], [cmdPngFixer, 'png'], [cmdReleases, 'releases']])('%s closed with Esc: its tab stays, and the email on screen is the lit one', async (cmd, kind) => {
    const a = await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    const strip = mountViewStrip(ctrl);
    document.body.append(strip.el);
    const lit = () => strip.el.querySelector<HTMLElement>('[aria-selected="true"]')?.dataset.viewId;
    editor.runCommand(cmd);
    await until(() => ctrl.getActiveView()!.target.kind === kind);
    expect(lit()).not.toBe(a.id);
    editor.stopCommand(cmd);
    await until(() => ctrl.getActiveView()!.id === a.id);
    expect(lit()).toBe(a.id);
    expect(ctrl.getActiveSet().views.map((v) => v.target.kind)).toEqual(['email', kind]);
    strip.destroy();
  });

  test('Send closed over Studio: Studio is the lit one', async () => {
    await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    const studio = await soon(ctrl.openTarget({ kind: 'studio' }));
    editor.runCommand(cmdSendPanel);
    expect(ctrl.getActiveView()!.target.kind).toBe('send');
    editor.stopCommand(cmdSendPanel);
    await until(() => ctrl.getActiveView()!.id === studio.id);
    editor.stopCommand(cmdStudio);
    await until(() => ctrl.getActiveView()!.target.kind === 'email');
  });

  test('the searches of Compatibility and the release log stay with several tabs open, and keep the focus', async () => {
    await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    await soon(ctrl.openTarget({ kind: 'studio' }, { activate: false }));
    expect(ctrl.getActiveSet().views.length).toBeGreaterThan(1);
    const slash = () => {
      (document.activeElement as HTMLElement)?.blur();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
      flushSync();
      return document.activeElement;
    };

    await loadCompat();
    const page = mountComponent(CompatPage as any, { start: { query: '', category: 'all', tier: '', breaks: '', tab: 'features', slug: '' }, issues: () => [], onPlace() {}, onRemember() {}, onClose() {} });
    await wait();
    const features = document.querySelector<HTMLInputElement>('[data-page="compat"] header input[aria-label="Search features"]')!;
    expect(document.querySelector('[data-page="compat"] header .mah-vtab')).toBeTruthy();
    expect(features).toBeTruthy();
    expect(slash()).toBe(features);
    page.destroy();

    await (editor.runCommand(cmdReleases) as any).ready;
    flushSync();
    const releases = document.querySelector<HTMLInputElement>('[data-page="releases"] header input[aria-label="Search releases"]')!;
    expect(releases).toBeTruthy();
    expect(document.activeElement).toBe(releases);
    expect(slash()).toBe(releases);
    editor.stopCommand(cmdReleases);
  });

  test('a Studio put away is not drawn, whatever its own display says', () => {
    expect(editor.Commands.has(cmdStudio)).toBe(true);
    ensureStudioCss();
    const page = document.createElement('div');
    page.className = 'mhw';
    page.hidden = true;
    document.body.append(page);
    expect(getComputedStyle(page).display).toBe('none');
    page.hidden = false;
    expect(getComputedStyle(page).display).not.toBe('none');
    expect(APP_VERSION).toBeTruthy();
  });
});
