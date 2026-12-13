/**
 * Elements panel: the project's components (category "Components") and the
 * shared library's (category "Library"). A library component is copied into
 * the project the first time it's dropped, so the project stays self-contained.
 */
import type { Editor } from 'grapesjs';
import { COMPONENT_TAG, getLibraryContext, onLibraryContext } from '../../library/context';
import { T as MAH_T } from '../../mah/editor/convert';
import { componentUse } from '../../mah/editor/extract';
import { COMPONENT_BLOCK_CLASS } from '../../mah/editor/blocks';
import { componentPreviewSvg } from '../../mah/editor/preview';
import { componentTarget } from '../../mah/include';
import { evMahState, getMahState, isMahActive } from '../../mah/editor/state';
import { scanMjml } from '../../mjmlScan';
import { Session, evState } from '../session';
import { isMahName } from '../workspace';
import { toast } from './kit';

const PREFIX = 'mjws-cmp:';
const LIB_PREFIX = 'mjws-lib:';
/** `.mah` library blocks (the `mahb-` prefix shows them only while a .mah file is open). */
const MAH_LIB_PREFIX = 'mahb-lib-';

const media = (level: 'section' | 'content') =>
  `<svg class="mj-block-icon" viewBox="0 0 48 48" style="fill:none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
    level === 'section'
      ? '<rect x="6" y="9" width="36" height="30" rx="3"/><path d="M24 15l5 5-5 5-5-5z" fill="currentColor" fill-opacity=".2"/><path d="M14 31h20" stroke-opacity=".45"/>'
      : '<rect x="9" y="14" width="30" height="20" rx="2.5" stroke-dasharray="3 3"/><path d="M24 18l5 5-5 5-5-5z" fill="currentColor" fill-opacity=".2"/>'
  }</svg>`;

/** Names referenced by a component body (to copy nested components along). */
const refsIn = (src: string) => {
  const out = new Set<string>();
  const walk = (nodes: ReturnType<typeof scanMjml>) =>
    nodes.forEach((n) => {
      if (n.tag === COMPONENT_TAG && n.attrs.ref) out.add(n.attrs.ref);
      walk(n.children);
    });
  walk(scanMjml(src));
  return Array.from(out);
};

export function createComponentBlocks(editor: Editor, session: Session) {
  const Blocks = editor.Blocks;
  let libraryKey = '';

  const removeOurs = (prefix: string) =>
    Blocks.getAll()
      .filter((b: any) => String(b.id).startsWith(prefix))
      .forEach((b: any) => Blocks.remove(b.id));

  /** Project components, from the library context (always current). */
  let projectKey = '';
  const paintProject = () => {
    const project = session.state.project;
    const components = getLibraryContext(editor).components || {};
    const file = session.state.file;
    const key = project ? `${project.id}|${file?.kind}:${file?.name}|${Object.values(components).map((c) => `${c.name}/${c.level}`).join(',')}` : '';
    if (key === projectKey) return;
    projectKey = key;
    removeOurs(PREFIX);
    if (!project) return;
    Object.values(components)
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((cmp) => {
        // A component can't contain itself.
        if (session.state.file?.kind === 'component' && session.state.file.name === cmp.name) return;
        Blocks.add(`${PREFIX}${cmp.name}`, {
          label: cmp.name,
          category: { id: 'mjws-components', label: 'Components', order: -2 } as any,
          media: media(cmp.level),
          select: true,
          content: { type: COMPONENT_TAG, attributes: { ref: cmp.name } },
        });
      });
  };

  /** Shared library components the project doesn't have yet. */
  const paintLibrary = async () => {
    const project = session.state.project;
    const key = project ? `${project.id}:${Object.keys(getLibraryContext(editor).components || {}).join(',')}` : '';
    if (key === libraryKey) return;
    libraryKey = key;
    removeOurs(LIB_PREFIX);
    if (!project || project.isLibrary || !session.state.workspace) return;
    try {
      const library = await session.library();
      const own = getLibraryContext(editor).components || {};
      const ctx = await library.libraryContext();
      Object.values(ctx.components || {})
        .filter((cmp) => !own[cmp.name])
        .sort((a, b) => a.name.localeCompare(b.name))
        .forEach((cmp) => {
          Blocks.add(`${LIB_PREFIX}${cmp.name}`, {
            label: cmp.name,
            category: { id: 'mjws-library', label: 'Library', order: -1 } as any,
            media: media(cmp.level),
            select: true,
            content: { type: COMPONENT_TAG, attributes: { ref: cmp.name } },
            attributes: { title: 'From the shared library — copied into this project when you drop it' },
          } as any);
        });
    } catch {
      // No library yet.
    }
  };

  /** Copy a library component (and the ones it uses) into the project. */
  async function adopt(name: string) {
    const project = session.state.project;
    if (!project) return;
    const library = await session.library();
    if (isMahName(name)) {
      const copied = await project.copyMahComponentFrom(library, name);
      if (!copied.length) return;
      // The dropped <include> expands once the project has the file.
      await session.refreshLibrary();
      session.filesChanged();
      session.refreshStatus();
      toast(`Added “${name}” from the library to this project`);
      return;
    }
    const own = new Set(await project.components());
    const queue = [name];
    const copied: string[] = [];
    while (queue.length) {
      const next = queue.shift()!;
      if (own.has(next)) continue;
      const src = await library.readComponent(next).catch(() => null);
      if (src == null) continue;
      await project.writeComponent(next, src);
      own.add(next);
      copied.push(next);
      queue.push(...refsIn(src));
    }
    if (!copied.length) return;
    await session.refreshLibrary();
    session.filesChanged();
    session.refreshStatus();
    toast(`Added “${name}” from the library to this project`);
  }

  editor.on('block:drag:stop', (cmp: any, block: any) => {
    const id = String(block?.id || '');
    if (cmp && id.startsWith(LIB_PREFIX)) adopt(id.slice(LIB_PREFIX.length));
    if (cmp && id.startsWith(MAH_LIB_PREFIX)) adopt(id.slice(MAH_LIB_PREFIX.length));
  });

  /** Shared library `.mah` components the project doesn't have yet (while a .mah file is open). */
  let mahLibKey = '';
  const paintMahLibrary = async () => {
    const project = session.state.project;
    const state = getMahState(editor);
    const key = project && state && isMahActive(editor) ? `${project.id}|${state.path}|${Object.keys(state.files).join(',')}` : '';
    if (key === mahLibKey) return;
    mahLibKey = key;
    removeOurs(MAH_LIB_PREFIX);
    if (!key || !project || project.isLibrary || !session.state.workspace) return;
    try {
      const library = await session.library();
      const own = new Set(await project.components());
      const names = (await library.components()).filter(isMahName);
      // Sources by library path, for previews (nested components included).
      const files: Record<string, string> = {};
      for (const n of names) files[`components/${n}`] = await library.readComponent(n).catch(() => '');
      if (mahLibKey !== key) return; // repainted meanwhile
      const host = { readFile: (p: string) => files[p] };
      names
        .filter((n) => !own.has(n))
        .sort((a, b) => a.localeCompare(b))
        .forEach((name) => {
          const file = `components/${name}`;
          const preview = componentPreviewSvg(files[file] || '', {
            resolve: (node) => {
              const target = componentTarget(node, file, host).path;
              return target ? files[target] : undefined;
            },
          });
          Blocks.add(`${MAH_LIB_PREFIX}${name}`, {
            label: name.replace(/\.mah$/, ''),
            category: { id: 'mahb-library', label: 'Library', order: -1 } as any,
            media: preview || media('section'),
            select: true,
            content: {
              type: MAH_T.include,
              tagName: 'div',
              ...componentUse(state!.path, name),
              mahSelfClosing: true,
              mahInner: [],
            },
            attributes: {
              ...(preview ? { class: COMPONENT_BLOCK_CLASS } : {}),
              title: 'From the shared library — copied into this project when you drop it',
            },
          } as any);
        });
    } catch {
      // No library yet.
    }
  };
  editor.on(evMahState, () => paintMahLibrary());

  const paint = () => {
    paintProject();
    paintLibrary();
  };
  onLibraryContext(paint, editor);
  editor.on('workspace:library-changed', () => {
    libraryKey = '';
    mahLibKey = '';
    paintLibrary();
    paintMahLibrary();
  });
  editor.on(evState, () => {
    // Opening a component hides its own block.
    paintProject();
    paintLibrary();
  });
  paint();
}
