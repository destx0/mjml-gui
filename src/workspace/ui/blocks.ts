/**
 * Elements panel: `.mah` components the project doesn't have yet (its own come
 * from `mah/editor/blocks`): the shared library's ("Library") and the ones the
 * app brings ("Ready-made"). One is copied into the project, with what it
 * needs, the first time it's dropped, so the project stays self-contained.
 */
import type { Editor } from 'grapesjs';
import { lazy } from '../../core/lazy';
import { componentBlock } from '../../mah/editor/blocks';
import { hasStyles, linkStylesheet } from '../../mah/editor/head';
import { evMahState, getMahState, isMahActive } from '../../mah/editor/state';
import { projectStyleClasses } from '../../mah/editor/tokens';
import { Session, evState } from '../session';
import { READY_MADE_STYLE, isMahName, componentNamesIn, readyMadeNames } from '../workspace';
import { toast } from './kit';

/** The `mahb-` prefix shows them only while a .mah file is open. */
const LIB_PREFIX = 'mahb-lib-';
const READY_PREFIX = 'mahb-ready-';
const INCLUDE_PREFIX = 'mahb-inc-';

const loadReadyMade = lazy(async () => (await import('../../mah/editor/demoFiles')).MAH_DEMO_FILES);

export function createComponentBlocks(editor: Editor, session: Session) {
  const Blocks = editor.Blocks;

  /** Copy a library component (and the ones it uses) into the project. */
  async function adoptLibrary(name: string) {
    const project = session.state.project;
    if (!project) return;
    const copied = await project.copyMahComponentFrom(await session.library(), name);
    if (!copied.length) return;
    // The dropped component expands once the project has the file.
    await session.refreshLibrary();
    session.filesChanged();
    session.refreshStatus();
    toast(`Added “${name.replace(/\.mah$/, '')}” from the library to this project`, { kind: 'done' });
  }

  /** Bring a ready-made component (and the ones it uses) with its styles. */
  async function adoptReadyMade(name: string) {
    const project = session.state.project;
    if (!project) return;
    const added = await project.addReadyMade([name]);
    if (added.length) {
      await session.refreshLibrary();
      session.filesChanged();
      session.refreshStatus();
    }
    await linkReadyMadeStyles(name);
  }

  /** A ready-made component's classes live in `system.scss`: link it when this email's own styles lack them. */
  async function linkReadyMadeStyles(name: string) {
    const state = getMahState(editor);
    const src = state?.files[`components/${name}`];
    if (!src || !state!.files[READY_MADE_STYLE] || !((await loadReadyMade())[`components/${name}`])) return;
    const have = new Set(hasStyles(editor) ? projectStyleClasses(editor).map((c) => c.name) : []);
    const uses = Array.from(src.matchAll(/\bclass="([^"{$]+)"/g)).flatMap((m) => m[1].trim().split(/\s+/));
    if (!uses.some((c) => !have.has(c)) || !linkStylesheet(editor, READY_MADE_STYLE)) return;
    await session.refreshLibrary();
  }

  editor.on('block:drag:stop', (cmp: any, block: any) => {
    const id = String(block?.id || '');
    if (!cmp) return;
    const run = id.startsWith(LIB_PREFIX)
      ? adoptLibrary(id.slice(LIB_PREFIX.length))
      : id.startsWith(READY_PREFIX)
        ? adoptReadyMade(id.slice(READY_PREFIX.length))
        : id.startsWith(INCLUDE_PREFIX)
          ? linkReadyMadeStyles(`${id.slice(INCLUDE_PREFIX.length)}.mah`)
          : null;
    run?.catch((err) => toast(`Couldn't add the component to this project: ${err?.message || err}`, { kind: 'error' }));
  });

  /** What isn't in the project yet (while a .mah file is open). */
  let key = '';
  const paint = async () => {
    const project = session.state.project;
    const state = getMahState(editor);
    const now = project && state && isMahActive(editor) ? `${project.id}|${state.path}|${Object.keys(state.files).join(',')}` : '';
    if (now === key) return;
    key = now;
    const clear = () =>
      Blocks.getAll()
        .filter((b: any) => String(b.id).startsWith(LIB_PREFIX) || String(b.id).startsWith(READY_PREFIX))
        .forEach((b: any) => Blocks.remove(b.id));
    if (!now || !project || project.isLibrary || !session.state.workspace) return clear();

    const own = new Set(await project.components());
    /** Sources by project path (nested components included, for previews). */
    const libraryFiles = async () => {
      const files: Record<string, string> = {};
      try {
        const library = await session.library();
        for (const n of (await library.components()).filter(isMahName)) files[`components/${n}`] = await library.readComponent(n).catch(() => '');
      } catch {
        // No library yet.
      }
      return files;
    };
    const [library, ready] = await Promise.all([libraryFiles(), loadReadyMade().catch(() => ({}) as Record<string, string>)]);
    if (key !== now) return; // repainted meanwhile
    clear();
    const add = (prefix: string, category: any, files: Record<string, string>, title: string, names = componentNamesIn(files)) => {
      const componentFiles = Object.fromEntries(Object.entries(files).filter(([path]) => path.startsWith('components/')));
      names
        .filter((n) => !own.has(n))
        .sort((a, b) => a.localeCompare(b))
        .forEach((name) => {
          own.add(name);
          const { hint, ...block } = componentBlock(state!.path, `components/${name}`, files);
          Blocks.add(`${prefix}${name}`, {
            ...block,
            category,
            // Lent to the email while the block is dragged (mah/editor/drag/session.ts).
            files: componentFiles,
            // Its picture in the Elements panel is drawn with its styles too.
            previewFiles: files,
            attributes: { ...block.attributes, 'data-mah-block': `${prefix}${name}`, title: [title, hint].filter(Boolean).join('\n') },
          } as any);
        });
    };
    add(LIB_PREFIX, { id: 'mahb-library', label: 'Library', order: -1 }, library, 'From the shared library: copied into this project when you drop or click it');
    add(READY_PREFIX, { id: 'mahb-ready', label: 'Ready-made', order: -1 }, ready, 'Comes with mahMail: added to this project, with its styles, when you drop or click it', readyMadeNames(ready));
  };
  const repaint = () => void paint();
  editor.on(evMahState, repaint);
  editor.on('workspace:library-changed', () => {
    key = '';
    repaint();
  });
  editor.on(evState, repaint);
}
