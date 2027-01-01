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
import { sendPayload } from '../../src/sendTest';
import { createSession, type OpenFile, type Session } from '../../src/workspace/session';
import { memRoot } from '../helpers/memoryFsa';

vi.mock('../../src/workspace/idb', () => ({ kvGet: async () => undefined, kvSet: async () => {}, kvDel: async () => {} }));
/** As long as `soon` below waits. */
vi.setConfig({ testTimeout: 20000 });

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => unknown) => {
  for (let i = 0; i < 150 && !ok(); i++) {
    await wait();
    flushSync();
  }
  expect(ok()).toBeTruthy();
};
/** Fails instead of hanging (long: a busy machine is slow, a deadlock never ends). */
const soon = <T,>(p: Promise<T>): Promise<T> => Promise.race([p, wait(12000).then(() => Promise.reject(new Error('still waiting: a deadlock')))]);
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
        try {
          if (session.state.project?.id !== project) await session.openProject(project, file);
          else if (file) await session.openFile(file);
        } catch {
          // As the real one: says so, over the projects.
          homeShown = true;
        }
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

  test('back and forth, each email keeps its own title and styles', async () => {
    const src = (name: string) => `<head>\n  <title>Subject of ${name}</title>\n  <meta name="preheader" content="Preview of ${name}">\n  <style>\n    .${name} { color: red; }\n  </style>\n</head>\n${mail(`Welcome to ${name}`)}`;
    for (const [i, name] of ['First', 'Other'].entries()) await session.state.workspace!.project(ids[i]).writeEmail('Welcome.mah', src(name));
    const tabs = [await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah'))), await soon(ctrl.openTarget(email(ids[1], 'Welcome.mah')))];
    for (const i of [0, 1, 0, 1]) {
      await soon(ctrl.activate(tabs[i].id));
      const [mine, other] = i ? ['Other', 'First'] : ['First', 'Other'];
      const now = session.readCanvas();
      [`Subject of ${mine}`, `Preview of ${mine}`, `.${mine} {`, `Welcome to ${mine}`].forEach((text) => expect(now).toContain(text));
      expect(now).not.toContain(other);
    }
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

  test('Send test’s tab sends its own email, subject and body, whatever was opened since', async () => {
    for (const [i, name] of ['First', 'Other'].entries()) {
      const project = await session.state.workspace!.project(ids[i]);
      await project.writeEmail('Welcome.mah', `<head>\n  <title>Subject of ${name}</title>\n</head>\n${mail(`Welcome to ${name}`)}`);
    }
    await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    const send = await soon(ctrl.openTarget({ kind: 'send' }));
    expect(send.target).toMatchObject({ kind: 'send', project: ids[0], file: 'Welcome.mah' });
    await soon(ctrl.openTarget(email(ids[1], 'Welcome.mah')));
    expect(session.readCanvas()).toContain('Welcome to Other');
    await soon(ctrl.activate(send.id));
    expect(session.state.project!.id).toBe(ids[0]);
    expect(editor.Commands.isActive(cmdSendPanel)).toBe(true);
    const sent = await sendPayload(editor, ['a@example.com']);
    expect(sent.subject).toBe('Subject of First');
    expect(sent.html).toMatch(/Welcome to(\s|&nbsp;)First/);
    // Another email's Send test is another tab.
    await soon(ctrl.openTarget(email(ids[1], 'Welcome.mah')));
    const other = await soon(ctrl.openTarget({ kind: 'send' }));
    expect(other.id).not.toBe(send.id);
    // Asked for one email, another one opened while it compiles: still one email.
    const late = sendPayload(editor, ['a@example.com']);
    await soon(ctrl.activate(send.id));
    expect(await late.then(({ subject, html }) => [subject, /Welcome to(?:\s|&nbsp;)(\w+)/.exec(html)![1]])).toEqual(['Subject of Other', 'Other']);
  });

  test('Send test of a deleted email lights no tab that isn’t on screen', async () => {
    await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    const send = await soon(ctrl.openTarget({ kind: 'send' }));
    const b = await soon(ctrl.openTarget(email(ids[1], 'Welcome.mah')));
    await session.state.workspace!.project(ids[0]).deleteEmail('Welcome.mah');
    await soon(ctrl.activate(send.id));
    expect(ctrl.getActiveView()!.id).not.toBe(send.id);
    expect(editor.Commands.isActive(cmdSendPanel)).toBe(false);
    expect(b).toBeTruthy();
  });

  test('two Studio tabs stay two when one moves to a workspace that has one', async () => {
    const one = await soon(ctrl.openNewStudio());
    const two = await soon(ctrl.openNewStudio());
    const home = ctrl.getActiveSet().id;
    const other = await soon(ctrl.createWorkspace('Client B', one.id));
    await soon(ctrl.switchWorkspace(home));
    await soon(ctrl.moveToWorkspace(two.id, other!.id));
    const views = ctrl.getState().sets.find((s) => s.id === other!.id)!.views.map((v) => v.id);
    expect(views).toEqual(expect.arrayContaining([one.id, two.id]));
  });

  test('a new workspace made from Studio does not take the email under it', async () => {
    await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    await soon(ctrl.openNewStudio());
    const other = await soon(ctrl.createWorkspace('Client B'));
    await wait(50);
    expect(ctrl.getActiveSet().id).toBe(other!.id);
    expect(ctrl.getActiveSet().views.filter((v) => v.target.kind === 'email')).toEqual([]);
    expect(homeShown).toBe(true);
  });

  test('Compatibility’s tab remembers the feature and the search it was left at', async () => {
    const a = await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    await loadCompat();
    const guide = await soon(ctrl.openTarget({ kind: 'compat', tab: 'features' }));
    await until(() => document.querySelector('[data-page="compat"]'));
    const search = () => document.querySelector<HTMLInputElement>('[data-page="compat"] input[aria-label="Search features"]')!;
    search().value = 'border-radius';
    search().dispatchEvent(new Event('input', { bubbles: true }));
    await wait(250);
    flushSync();
    document.querySelector<HTMLElement>('[data-page="compat"] [data-slug="css-border-radius"]')!.click();
    flushSync();
    await wait(50);
    await soon(ctrl.activate(a.id));
    const kept = () => ctrl.getState().sets[0].views.find((v) => v.id === guide.id)!.target;
    expect(kept()).toMatchObject({ kind: 'compat', slug: 'css-border-radius', query: 'border-radius' });
    await soon(ctrl.activate(guide.id));
    await until(() => search()?.value === 'border-radius');
    expect(kept()).toMatchObject({ slug: 'css-border-radius', query: 'border-radius' });
    await soon(ctrl.activate(a.id));
  });

  test('Left, Right, Home and End move along the tabs; one of them is in the Tab order', async () => {
    await soon(ctrl.openTarget(email(ids[0], 'Welcome.mah')));
    await soon(ctrl.openTarget(email(ids[1], 'Welcome.mah')));
    const strip = mountViewStrip(ctrl);
    document.body.append(strip.el);
    await wait();
    const tabs = () => Array.from(strip.el.querySelectorAll<HTMLElement>('.mah-vtab'));
    const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const stops = () => tabs().map((t) => t.tabIndex);
    const last = tabs().length - 1;
    expect(last).toBeGreaterThan(0);
    expect(stops().filter((t) => t === 0)).toHaveLength(1);
    tabs()[0].focus();
    press('ArrowRight');
    expect(document.activeElement).toBe(tabs()[1]);
    expect(stops()[1]).toBe(0);
    expect(stops().filter((t) => t === 0)).toHaveLength(1);
    press('Home');
    press('ArrowLeft');
    expect(document.activeElement).toBe(tabs()[last]);
    press('Home');
    expect(document.activeElement).toBe(tabs()[0]);
    press('End');
    expect(document.activeElement).toBe(tabs()[last]);
    expect(tabs().every((t) => t.querySelector<HTMLElement>('.mah-vtab-close')!.tabIndex === -1)).toBe(true);
    strip.destroy();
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
