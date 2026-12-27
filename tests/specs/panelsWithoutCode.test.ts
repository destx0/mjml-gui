/** Files, Layers and Graph beside the canvas, the code never opened: filled on the first look and after a reload. */
import grapesjs, { Editor } from 'grapesjs';
import { flushSync } from 'svelte';
import mahmail from '../../src';
import type { CodeDockHandle } from '../../src/codeEditor/dock';
import { ensureCodeDock } from '../../src/codeEditor/toggleCodeDock';
import { mountShell, type Shell } from '../../src/ui/shell';
import { createSession, type Session } from '../../src/workspace/session';
import { mountCodeViews } from '../../src/workspace/ui/codeViews';
import { createProjectVersions } from '../../src/workspace/ui/projectVersions';
import { memRoot } from '../helpers/memoryFsa';

vi.mock('../../src/workspace/idb', () => ({ kvGet: async () => undefined, kvSet: async () => {}, kvDel: async () => {} }));

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => unknown) => {
  for (let i = 0; i < 200 && !ok(); i++) {
    await wait();
    flushSync();
  }
  expect(ok()).toBeTruthy();
};
const MAIL = '<body>\n  <!-- #region Hero -->\n  <box class="hero">\n    <p>Hello</p>\n  </box>\n  <!-- #endregion -->\n  <box class="foot">\n    <p>Bye</p>\n  </box>\n</body>\n';

describe('side views without the code', () => {
  let editor: Editor;
  let session: Session;
  let shell: Shell;
  let dock: CodeDockHandle;
  let views: ReturnType<typeof mountCodeViews>;
  let root: any;
  let id: string;

  /** The page as a reload finds it: the panels are there (`shown` on screen) before the project is. */
  const load = async (shown: string) => {
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    await new Promise((r) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', r);
    });
    // The canvas frame never loads here: without this no edit is announced.
    (editor.getModel() as any).loadTriggered = true;
    shell = mountShell(editor, {} as any);
    await wait();
    session = createSession(editor);
    const versions = createProjectVersions(editor, session, shell);
    dock = ensureCodeDock(editor)!;
    views = mountCodeViews(editor, session, dock, versions);
    shell.dockHost.activatePanel(shown);
    await wait(50);
    session.useWorkspace(root);
    await session.openProject(id, { kind: 'email', name: 'One.mah' });
  };
  const rows = () => [...dock.sections.panel.el.querySelectorAll('[role="treeitem"]')].map((r) => r.textContent!.trim());

  beforeEach(async () => {
    localStorage.clear();
    Object.defineProperty(window, 'innerWidth', { value: 1600, configurable: true, writable: true });
    root = memRoot();
    const { createWorkspace } = await import('../../src/workspace/workspace');
    const project = await createWorkspace(root, () => ({ name: 'T', email: 't@example.com' }) as any).createProject('P');
    await project.writeEmail('One.mah', MAIL);
    await project.repo.commitAll('One');
    id = project.id;
  });
  afterEach(() => {
    views.destroy();
    editor.destroy();
  });

  test('Layers lists the email’s sections, and follows the canvas and the open file', async () => {
    await load('layers');
    await until(() => rows().some((r) => r.includes('Hero')));
    expect(dock.isOpen()).toBe(false);
    const before = rows().length;
    const boxes: any[] = [];
    editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === 'box' && boxes.push(c)));
    boxes[boxes.length - 1].remove();
    await until(() => rows().length < before);
    // Opened after all: the same text, nothing left to apply, its HTML there.
    dock.open();
    await wait(50);
    expect(dock.isDirty()).toBe(false);
    expect(dock.getSource()).toContain('Hello');
    await until(() => dock.el.querySelector<HTMLTextAreaElement>('textarea[aria-label="HTML output (read-only)"]')!.value.includes('Hello'));
  });

  test('Files are listed when the project comes after them', async () => {
    await load('files');
    await until(() => dock.isViewShown('files') && views.tree.el.querySelector('file-tree-container'));
  });

  test('Graph is History: one panel, its button beside the others; it has its versions, with another view open in another dock', async () => {
    await load('graph');
    expect(shell.dockHost.getPanels().map((p) => p.id).filter((x) => /graph|history/.test(x))).toEqual(['history']);
    expect(document.querySelectorAll('[data-graph]')).toHaveLength(1);
    expect(shell.dockHost.getActivePanel('right')).toBe('history');
    expect(shell.status.views.querySelector('[data-view="graph"]')!.getAttribute('aria-pressed')).toBe('true');
    const versions = () => shell.right.querySelectorAll('[data-version]').length;
    await until(() => versions() >= 2);
    expect(dock.isOpen()).toBe(false);
    // Two at once: each still knows that it is on screen.
    shell.dockHost.movePanel('files', 'bottom');
    expect(dock.isViewShown('files') && dock.isViewShown('graph')).toBe(true);
    await session.state.project!.writeStylesheet('styles/a.scss', '.a { color: red; }\n');
    await session.state.project!.repo.commitAll('Two');
    const had = versions();
    await session.reload();
    shell.dockHost.setSideOpen('right', false);
    shell.dockHost.activatePanel('graph');
    await until(() => versions() > had);
  });
});
