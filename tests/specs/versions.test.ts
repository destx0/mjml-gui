/** Versions (Changes and Graph): the same views in a project and in Studio's folder. */
import grapesjs, { Editor } from 'grapesjs';
import { flushSync } from 'svelte';
import grapesJSMJML from '../../src';
import type { CodeDockHandle } from '../../src/codeEditor/dock';
import { ensureCodeDock } from '../../src/codeEditor/toggleCodeDock';
import { resetImageMemory } from '../../src/htmlTools/imageLibrary';
import { resetMemoryFiles } from '../../src/htmlTools/store';
import { openStudio } from '../../src/htmlTools/studio';
import { exists, readText, writeFile } from '../../src/workspace/fsa';
import { createRepo } from '../../src/workspace/git';
import { createSession, Session } from '../../src/workspace/session';
import { mountCodeViews } from '../../src/workspace/ui/codeViews';
import { createProjectVersions, ProjectVersions } from '../../src/workspace/ui/projectVersions';
import { memRoot } from '../helpers/memoryFsa';

vi.mock('../../src/workspace/idb', () => ({ kvGet: async () => undefined, kvSet: async () => {}, kvDel: async () => {} }));
vi.mock('../../src/clientPreview/models', () => ({ loadModels: vi.fn(() => Promise.resolve({})) }));
vi.mock('../../src/clientPreview/draw', () => ({
  drawEmail: vi.fn(async (_m: unknown, layer: HTMLElement) => {
    const frame = layer.ownerDocument.createElement('iframe');
    layer.appendChild(frame);
    return { frame, findings: { ready: 'ok', approximate: false, diagnostics: [], removed: [], missing: [], fonts: [], error: null } };
  }),
}));

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
/** Until `ok` says so (4 s at most). */
const until = async (ok: () => unknown) => {
  for (let i = 0; i < 200 && !ok(); i++) {
    await wait();
    flushSync();
  }
  expect(ok()).toBeTruthy();
};
const button = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === text || b.title === text || b.getAttribute('aria-label') === text)!;
const confirmDialog = async (label: string) => {
  await until(() => document.querySelector('.mjws-dialog'));
  button(document.querySelector('.mjws-dialog')!, label).click();
};
const type = (el: HTMLTextAreaElement | HTMLInputElement, text: string) => {
  el.value = text;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
};

describe('a project', () => {
  let editor: Editor;
  let session: Session;
  let dock: CodeDockHandle;
  let versions: ProjectVersions;
  let views: ReturnType<typeof mountCodeViews>;
  const changes = () => dock.el.querySelector<HTMLElement>('[data-changes]')!;
  const graph = () => dock.el.querySelector<HTMLElement>('[data-graph]')!;
  const listed = () => [...changes().querySelectorAll<HTMLElement>('[data-change]')].map((n) => n.dataset.change);

  beforeAll(async () => {
    localStorage.clear();
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    await new Promise((r) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', r);
    });
    session = createSession(editor);
    session.useWorkspace(memRoot() as any);
    const project = await session.state.workspace!.createProject('Versions');
    await project.writeEmail('One.mah', '<body>\n  <box>\n    <p>Hello</p>\n  </box>\n</body>\n');
    await project.repo.commitAll('One');
    dock = ensureCodeDock(editor)!;
    versions = createProjectVersions(editor, session);
    views = mountCodeViews(editor, session, dock, versions);
    await session.openProject(project.id, { kind: 'email', name: 'One.mah' });
    dock.open();
    await wait();
  });
  afterAll(() => {
    views.destroy();
    // Messages go by a timer, which would outlive the page.
    document.querySelectorAll<HTMLElement>('.mjws-toast button[aria-label]').forEach((b) => b.click());
    editor.destroy();
  });

  test('Changes lists the files and saves them as a version', async () => {
    dock.setView('changes');
    const { project } = session.state;
    await project!.writeStylesheet('styles/extra.css', '.a { color: red; }\n');
    session.refreshStatus(0);
    await until(() => listed().includes('styles/extra.css'));
    type(changes().querySelector('textarea')!, 'Red');
    button(changes(), 'Save version').click();
    await until(() => !versions.state.changes.length);
    expect((await project!.repo.log())[0].message).toBe('Red');
    expect(changes().querySelector('textarea')!.value).toBe('');
    expect(changes().textContent).toContain('No changes since the last version');
  });

  test('the graph shows every version, its files, and finds them', async () => {
    dock.setView('graph');
    await until(() => graph().querySelectorAll('[data-version]').length >= 3);
    const red = [...graph().querySelectorAll<HTMLElement>('[data-version]')].find((n) => n.textContent!.includes('Red'))!;
    red.querySelector('button')!.click();
    await until(() => red.querySelector('[data-file="styles/extra.css"]'));
    type(graph().querySelector('input')!, 'red');
    expect(graph().querySelectorAll('[data-version]')).toHaveLength(1);
    type(graph().querySelector('input')!, 'nothing like it');
    expect(graph().textContent).toContain('No version with');
    type(graph().querySelector('input')!, '');
  });

  test('a diff draws the email before and after', async () => {
    await session.state.project!.writeEmail('One.mah', '<body>\n  <box>\n    <p>Goodbye</p>\n  </box>\n</body>\n');
    await session.reload();
    await until(() => versions.state.changes.length);
    void versions.actions.openWorkingDiff('emails/One.mah');
    await until(() => document.querySelector('[data-version-overlay]'));
    const overlay = document.querySelector<HTMLElement>('[data-version-overlay]')!;
    button(overlay, 'Email').click();
    await until(() => overlay.querySelectorAll('iframe').length === 2);
    const [before, after] = [...overlay.querySelectorAll('iframe')].map((f) => f.getAttribute('srcdoc'));
    expect(before).toContain('Hello');
    expect(after).toContain('Goodbye');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    flushSync();
    expect(document.querySelector('[data-version-overlay]')).toBe(null);
  });

  test('discarding puts the file back, on the canvas too', async () => {
    void versions.actions.discard(['emails/One.mah']);
    await confirmDialog('Discard');
    await until(() => !versions.state.changes.length);
    expect(session.readCanvas()).toContain('Hello');
  });

  test('merging what both branches changed: each file side by side, and one of the two is kept', async () => {
    const { project } = session.state;
    const write = async (word: string, css: string) => {
      await project!.writeEmail('One.mah', `<body>\n  <box>\n    <p>${word}</p>\n  </box>\n</body>\n`);
      await project!.writeStylesheet('styles/extra.css', css);
      await project!.repo.commitAll(word);
    };
    const { repo } = project!;
    const main = await repo.currentBranch();
    await repo.createBranch('redesign');
    await write('Theirs', '.a { color: blue; }\n');
    await repo.switchBranch(main);
    await write('Ours', '.a { color: green; }\n');
    await versions.moved({ files: true });

    const open = async () => {
      const done = versions.branches.merge('redesign');
      await until(() => document.querySelector('[data-version-overlay]'));
      return { done, overlay: document.querySelector<HTMLElement>('[data-version-overlay]')! };
    };
    const first = await open();
    expect([...first.overlay.querySelectorAll<HTMLElement>('[data-file]')].map((n) => n.dataset.file)).toEqual(['emails/One.mah', 'styles/extra.css']);
    button(first.overlay, 'Email').click();
    await until(() => first.overlay.querySelectorAll('iframe').length === 2);
    expect([...first.overlay.querySelectorAll('iframe')].map((f) => /Ours|Theirs/.exec(f.getAttribute('srcdoc')!)?.[0])).toEqual(['Ours', 'Theirs']);
    // Closed: nothing is merged.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await first.done;
    expect((await repo.log())[0].message).toBe('Ours');

    const { done, overlay } = await open();
    button(overlay, 'Take “redesign”').click();
    flushSync();
    expect(overlay.querySelector('[data-file="emails/One.mah"]')!.textContent).toContain('redesign');
    button(overlay, 'Merge').click();
    await done;
    expect((await repo.log())[0].parents).toHaveLength(2);
    expect(await project!.readEmail('One.mah')).toContain('Theirs');
    expect(await repo.readAt((await repo.head())!, 'styles/extra.css')).toContain('green');
  });
});

describe('Studio’s folder', () => {
  const editor = { AssetManager: { getAll: () => [] }, getProjectData: () => ({}), on: () => {}, off: () => {}, trigger: () => {} } as any;
  const XML = '<job><letter transactionId="A"><name>Ana</name></letter></job>';
  let root: any;
  let page: ReturnType<typeof openStudio>;
  const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
  const tab = (view: string) => $<HTMLButtonElement>(`.mhw [role="tab"][data-view="${view}"]`);
  const listed = () => [...document.querySelectorAll<HTMLElement>('.mhw [data-change]')].map((n) => n.dataset.change);

  beforeEach(async () => {
    localStorage.clear();
    resetMemoryFiles();
    resetImageMemory();
    root = memRoot();
    await writeFile(root, 'welcome/welcome.vm', '<p>One $name</p>');
    page = openStudio(editor);
    // Its views open and close on a click: start from the files.
    await wait();
  });
  afterEach(() => page.close());

  const started = async () => {
    await page.connectFolder(root);
    tab('changes').click();
    await until(() => button($('.mhw [data-changes]'), 'Start version history'));
    button($('.mhw [data-changes]'), 'Start version history').click();
    await until(() => $('.mhw [data-st="branch"] button')?.textContent!.trim() === 'main');
  };

  test('without a folder it says how versions are kept', async () => {
    tab('changes').click();
    flushSync();
    expect($('.mhw [data-changes]').textContent).toContain('Versions are kept in a folder');
    expect(tab('changes').getAttribute('aria-selected')).toBe('true');
  });

  test('starting, saving a version, and going back to the first', async () => {
    await started();
    expect($('.mhw [data-st="branch"] button').textContent!.trim()).toBe('main');
    const repo = createRepo(root, '');
    expect((await repo.log()).map((v) => v.message)).toEqual(['First version']);
    // What is open and how wide the panels are isn't a change.
    expect(await repo.filesAt((await repo.head())!)).toEqual(['welcome/welcome.vm']);
    expect(listed()).toEqual([]);

    page.setCode('<p>Two $name</p>');
    await page.loadData(new File([XML], 'data.xml', { type: 'application/xml' }));
    await page.flushSaves();
    await until(() => listed().length === 2);
    expect(listed()).toEqual(['welcome/data.xml', 'welcome/welcome.vm']);
    expect(tab('changes').dataset.badge).toBe('2');
    button($('.mhw [data-changes]'), 'Save version').click();
    await until(() => !listed().length && tab('changes').dataset.badge === undefined);
    expect((await repo.log())[0].message).toBe('Update welcome.vm');

    tab('graph').click();
    await until(() => document.querySelectorAll('.mhw [data-version]').length === 2);
    const first = document.querySelectorAll<HTMLElement>('.mhw [data-version]')[1];
    first.querySelector('button')!.click();
    await until(() => button(first, 'Put these files back, as changes you can save or discard'));
    button(first, 'Put these files back, as changes you can save or discard').click();
    await confirmDialog('Restore');
    await until(() => page.treePaths().every((p) => !p.includes('data.xml')) && page.output().includes('One'));
    expect(await readText(root, 'welcome/welcome.vm')).toBe('<p>One $name</p>');
    // The test data it didn't have then is gone, and isn't written again.
    await page.flushSaves();
    expect(await exists(root, 'welcome/data.xml')).toBe(null);
  });

  test('one of two changed files goes into a version, the other waits, and a file has versions of its own', async () => {
    await writeFile(root, 'zebra/other.vm', '<p>Other</p>');
    await started();
    const repo = createRepo(root, '');
    page.setCode('<p>Two $name</p>');
    await page.flushSaves();
    await writeFile(root, 'zebra/other.vm', '<p>Else</p>');
    button($('.mhw [data-top]'), 'Sync').click();
    await until(() => listed().length === 2);
    const box = (path: string) => $<HTMLInputElement>(`.mhw [data-change="${path}"] input`);
    box('zebra/other.vm').click();
    flushSync();
    button($('.mhw [data-changes]'), 'Save 1 of 2').click();
    await until(() => listed().length === 1);
    expect(listed()).toEqual(['zebra/other.vm']);
    expect(await repo.readAt((await repo.head())!, 'zebra/other.vm')).toBe('<p>Other</p>');
    // Nothing else is left: it is taken again.
    expect(button($('.mhw [data-changes]'), 'Save version').disabled).toBe(false);

    tab('graph').click();
    await until(() => document.querySelectorAll('.mhw [data-version]').length === 3);
    [...document.querySelectorAll<HTMLElement>('.mhw [data-graph] [role="radio"]')].find((b) => b.textContent!.trim() === 'File')!.click();
    await until(() => $<HTMLInputElement>('.mhw [data-graph] input').placeholder === 'Versions of welcome.vm');
    await until(() => document.querySelectorAll('.mhw [data-version]').length === 2);
    const first = document.querySelectorAll<HTMLElement>('.mhw [data-version]')[1];
    first.querySelector('button')!.click();
    flushSync();
    button(first, 'Restore').click();
    await until(() => page.output().includes('One'));
    expect(await readText(root, 'welcome/welcome.vm')).toBe('<p>One $name</p>');
    // The other file stays as it is now.
    expect(await readText(root, 'zebra/other.vm')).toBe('<p>Else</p>');
  });

  test('with one changed file, asked from the header: it goes in, also when it was left out before', async () => {
    await writeFile(root, 'zebra/other.vm', '<p>Other</p>');
    await started();
    page.setCode('<p>Two $name</p>');
    await page.flushSaves();
    await writeFile(root, 'zebra/other.vm', '<p>Else</p>');
    button($('.mhw [data-top]'), 'Sync').click();
    await until(() => listed().length === 2);
    $<HTMLInputElement>('.mhw [data-change="zebra/other.vm"] input').click();
    flushSync();
    const save = async () => {
      $<HTMLButtonElement>('.mhw [data-version-save]').click();
      await until(() => document.querySelector('.mjws-dialog'));
      return button(document.querySelector('.mjws-dialog')!, 'Save version');
    };
    expect((await save()).disabled).toBe(false);
    button(document.querySelector('.mjws-dialog')!, 'Cancel').click();
    await writeFile(root, 'welcome/welcome.vm', '<p>One $name</p>');
    button($('.mhw [data-top]'), 'Sync').click();
    await until(() => listed().length === 1);
    const last = await save();
    expect(document.querySelector('.mjws-dialog')!.textContent).toContain('1 changed file');
    expect(last.disabled).toBe(false);
    last.click();
    await until(() => !listed().length);
  });

  test('a version saved with Git elsewhere shows on coming back to the window', async () => {
    await started();
    page.setCode('<p>Two $name</p>');
    await page.flushSaves();
    await until(() => listed().length === 1);
    await createRepo(root, '').commitAll('From the terminal');
    window.dispatchEvent(new Event('focus'));
    await until(() => !listed().length);
    tab('graph').click();
    await until(() => $('.mhw [data-graph]').textContent!.includes('From the terminal'));
  });

  test('a branch has its own emails', async () => {
    await started();
    const repo = createRepo(root, '');
    $('.mhw [data-st="branch"] button').click();
    await until(() => document.querySelector('.mjws-menu'));
    [...document.querySelectorAll<HTMLButtonElement>('.mjws-menu button')].find((b) => b.textContent!.includes('New branch'))!.click();
    await until(() => document.querySelector('.mjws-dialog input'));
    type($<HTMLInputElement>('.mjws-dialog input'), 'red');
    await confirmDialog('Create');
    await until(() => $('.mhw [data-st="branch"] button').textContent!.trim() === 'red');
    page.setCode('<p>Red $name</p>');
    await page.flushSaves();
    await until(() => listed().length === 1);
    button($('.mhw [data-changes]'), 'Save version').click();
    await until(() => !listed().length);

    $('.mhw [data-st="branch"] button').click();
    await until(() => document.querySelector('.mjws-menu'));
    [...document.querySelectorAll<HTMLButtonElement>('.mjws-menu button')].find((b) => b.textContent!.trim() === 'main')!.click();
    await until(() => page.output().includes('One'));
    expect(await repo.currentBranch()).toBe('main');
    await until(() => $('.mhw [data-st="branch"] button').textContent!.trim() === 'main');
  });
});
