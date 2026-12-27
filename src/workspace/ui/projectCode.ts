/**
 * What the code view needs to know of the open project: where its files are,
 * their bookmarks (kept in this browser, by project and file), and the Search
 * view across every email, component and stylesheet, with replace.
 */
import type { Editor } from 'grapesjs';
import type { CodeDockHandle, CodeProject } from '../../codeEditor/dock';
import type { RuleAt } from '../../codeEditor/classLinks';
import type { Pin } from '../../codeEditor/pins';
import { createSearchPanel, type Replaced, SearchFile } from '../../codeEditor/searchPanel';
import { plural } from '../../core/dom';
import { EDITOR_CLS } from '../../codeEditor/sections';
import { replaceAll } from '../../codeEditor/textSearch';
import { evFiles, evState, OpenFile, Session } from '../session';
import { toast, undoToast } from './kit';
import type { ProjectVersions } from './projectVersions';
import { openStylesheetEditor } from './stylesheets';

const PINS_KEY = 'mahmail.code.pins';
const isStyle = (path: string) => /\.(s[ac]ss|css)$/i.test(path);
const leaf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

type Kept = Record<string, Record<string, Pin[]>>;
const readKept = (): Kept => {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(PINS_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
};

const fileOf = (path: string): OpenFile | null => {
  const kind = path.startsWith('emails/') ? 'email' : path.startsWith('components/') ? 'component' : null;
  return kind && { kind, name: path.slice(path.indexOf('/') + 1) };
};

export function createProjectCode(editor: Editor, session: Session, dock: CodeDockHandle, versions: ProjectVersions) {
  const openPath = () => (session.state.project && session.state.file ? session.pathOf(session.state.file) : null);

  /** Shows an email's or a component's code, read and ready to be scrolled. */
  const showSource = async (path: string) => {
    dock.closeStylesheet();
    if (path !== openPath()) {
      const file = fileOf(path);
      if (!file) return false;
      // Unapplied code is applied first, so going to another file never drops it.
      if (dock.isDirty() && !(await dock.apply()).applied) return false;
      await session.openFile(file);
      dock.follow();
    }
    dock.showTab('source');
    return true;
  };
  const reveal = (path: string, start: number, end: number) => {
    const go = isStyle(path)
      ? openStylesheetEditor(editor, session, path.replace(/^library\//, ''), { scope: path.startsWith('library/') || session.state.project?.isLibrary ? 'library' : 'project', at: { start, end } })
      : showSource(path).then((ok) => {
          ok && dock.code.revealOffset(start, end);
        });
    go.catch(failed(path));
  };
  const failed = (path: string) => (err: any) => void toast(`Couldn't open “${leaf(path)}”: ${err?.message || err}`, { kind: 'error' });

  /* ================= bookmarks and class rules ================= */
  const project: CodeProject = {
    current: openPath,
    files: () => Object.keys(readKept()[session.state.project?.id ?? ''] || {}).map((key) => ({ key, name: leaf(key) })),
    loadPins: (byKey) => Object.entries(readKept()[session.state.project?.id ?? ''] || {}).forEach(([key, pins]) => byKey.set(key, pins)),
    savePins(byKey) {
      const id = session.state.project?.id;
      if (!id) return;
      const all = readKept();
      if (byKey.size) all[id] = Object.fromEntries(byKey);
      else delete all[id];
      try {
        globalThis.localStorage?.setItem(PINS_KEY, JSON.stringify(all));
      } catch {
        // private mode
      }
    },
    open: (path, line) => void showSource(path).then((ok) => ok && dock.bookmarks.goToLine(line), failed(path)),
    // The code view writes its own layout: a file that isn't changed on disk has nothing to mark.
    async lastVersion(path) {
      const { project: open, changes } = session.state;
      if (!open || !changes.some((c) => c.path === path && c.state === 'modified')) return null;
      const head = await open.repo.head();
      return head && open.repo.readAt(head, path);
    },
    showChanges: (path) => void versions.actions.openWorkingDiff(path),
    openRule({ path, line }: RuleAt) {
      const project = session.state.project;
      if (!project) return;
      void project
        .stylesheets()
        .then((own) => {
          const shared = path.startsWith('library/') || !own.includes(path);
          return openStylesheetEditor(editor, session, path.replace(/^library\//, ''), { scope: shared ? 'library' : 'project', line });
        })
        .catch(failed(path));
    },
    reveal: (path, start, end) => reveal(path, start, end),
  };
  let wasOpen: string | null = null;
  const follow = () => {
    const now = session.state.project ? `${session.state.project.id}/${openPath()}` : null;
    if (now === wasOpen) return;
    wasOpen = now;
    dock.setProject(now ? project : null);
  };

  /* ================= Search ================= */
  /** The project's own text files; the open one as the code view has it. */
  const files = async (): Promise<SearchFile[]> => {
    const { project } = session.state;
    if (!project) return [];
    const [emails, components, styles] = await Promise.all([project.emails(), project.components(), project.stylesheets()]);
    const paths = [...emails.map((n) => project.emailPath(n)), ...components.map((n) => project.componentPath(n)), ...styles];
    const texts = await Promise.all(paths.map((p) => textOf(p).catch(() => null)));
    return paths.flatMap((path, i) => {
      const text = texts[i];
      return text === null ? [] : [{ key: path, name: leaf(path), dir: path.slice(0, Math.max(0, path.lastIndexOf('/'))), text }];
    });
  };
  const textOf = async (path: string): Promise<string> => {
    const project = session.state.project!;
    if (path === openPath()) return dock.isOpen() ? dock.getSource() : session.readCanvas();
    if (isStyle(path)) return project.readStylesheet(path);
    const file = fileOf(path)!;
    return file.kind === 'email' ? project.readEmail(file.name) : project.readComponent(file.name);
  };

  /** `text` over `before` in one file: the open one through its code, as one undo step. */
  const put = async (path: string, before: string, text: string) => {
    const project = session.state.project!;
    if (path === openPath()) {
      // On to the email unless other edits were waiting there.
      const waiting = dock.isDirty();
      dock.code.applySourceEdits([{ start: 0, end: before.length, text }]);
      if (!waiting) await dock.apply();
    } else if (isStyle(path)) {
      const sheet = dock.getOpenStylesheet();
      if (sheet?.path === path && sheet.scope === 'project' && dock.hasEdits()) throw new Error(`Save ${leaf(path)} first: it has edits of its own`);
      await session.saveStylesheet(path, text);
      if (sheet?.path === path && sheet.scope === 'project') await openStylesheetEditor(editor, session, path, { scope: 'project' });
    } else {
      const file = fileOf(path)!;
      if (file.kind === 'email') await project.writeEmail(file.name, text);
      else {
        await project.writeComponent(file.name, text);
        await session.refreshLibrary();
      }
    }
  };
  const replaceIn = async (path: string, re: RegExp, replacement: string, regex: boolean): Promise<Replaced> => {
    const { project } = session.state;
    if (!project) return null;
    const before = await textOf(path);
    const { text, count } = replaceAll(before, re, replacement, regex);
    if (!count) return null;
    await put(path, before, text);
    const undo = async () => {
      // Edited since, or another project is open: what is there now stays.
      if (session.state.project !== project || (await textOf(path)) !== text) return false;
      await put(path, text, before);
      return true;
    };
    return { count, undo };
  };

  const search = createSearchPanel({
    cls: EDITOR_CLS,
    label: 'Search the project',
    files,
    open: (path, start, end) => reveal(path, start, end),
    replaceIn: (path, re, replacement, regex) =>
      replaceIn(path, re, replacement, regex).catch((err: any) => {
        toast(`Couldn't replace in “${leaf(path)}”: ${err?.message || err}`, { kind: 'error' });
        return null;
      }),
    replaced(count, files, undo) {
      const changed = () => {
        session.filesChanged();
        session.refreshStatus();
      };
      changed();
      if (!files) return;
      undoToast(`Replaced ${count} in ${plural(files, 'file')}`, async () => {
        const kept = await undo();
        changed();
        if (kept) toast(`${plural(kept, 'file')} changed since and stayed as ${kept === 1 ? 'it is' : 'they are'}`);
      });
    },
  });

  /** The Search view, with the selected text in it. */
  const openSearch = () => {
    const text = dock.getActiveTab() === 'source' ? dock.code.getSelectionText() : '';
    dock.setView('search');
    search.focus(text);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.key.toLowerCase() !== 'f') return;
    e.preventDefault();
    e.stopPropagation();
    openSearch();
  };
  dock.el.addEventListener('keydown', onKey, true);

  const reread = () => {
    dock.isViewShown('search') && search.refresh();
    const { project } = session.state;
    project && void dock.rereadStylesheet(async (path, scope) => (scope === 'library' && !project.isLibrary ? await session.library() : project).readStylesheet(path)).catch(() => undefined);
  };
  editor.on(evState, follow);
  editor.on(evFiles, reread);
  follow();

  return {
    search,
    openSearch,
    destroy() {
      dock.el.removeEventListener('keydown', onKey, true);
      editor.off(evState, follow);
      editor.off(evFiles, reread);
    },
  };
}
