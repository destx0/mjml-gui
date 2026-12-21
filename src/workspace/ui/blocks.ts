/**
 * Elements panel: the shared library's `.mah` components (category
 * "Library"; the project's own come from `mah/editor/blocks`). A library
 * component is copied into the project the first time it's dropped, so the
 * project stays self-contained.
 */
import type { Editor } from 'grapesjs';
import { T as MAH_T } from '../../mah/editor/convert';
import { componentUse } from '../../mah/editor/extract';
import { COMPONENT_BLOCK_CLASS } from '../../mah/editor/blocks';
import { componentPreviewSvg } from '../../mah/editor/preview';
import { componentTarget } from '../../mah/include';
import { evMahState, getMahState, isMahActive } from '../../mah/editor/state';
import { Session, evState } from '../session';
import { isMahName } from '../workspace';
import { toast } from './kit';

/** `.mah` library blocks (the `mahb-` prefix shows them only while a .mah file is open). */
const MAH_LIB_PREFIX = 'mahb-lib-';

/** Fallback block icon when a component has no preview. */
const MEDIA =
  '<svg class="mj-block-icon" viewBox="0 0 48 48" style="fill:none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="9" width="36" height="30" rx="3"/><path d="M24 15l5 5-5 5-5-5z" fill="currentColor" fill-opacity=".2"/><path d="M14 31h20" stroke-opacity=".45"/></svg>';

export function createComponentBlocks(editor: Editor, session: Session) {
  const Blocks = editor.Blocks;

  const removeOurs = (prefix: string) =>
    Blocks.getAll()
      .filter((b: any) => String(b.id).startsWith(prefix))
      .forEach((b: any) => Blocks.remove(b.id));

  /** Copy a library component (and the ones it uses) into the project. */
  async function adopt(name: string) {
    const project = session.state.project;
    if (!project) return;
    const library = await session.library();
    const copied = await project.copyMahComponentFrom(library, name);
    if (!copied.length) return;
    // The dropped <include> expands once the project has the file.
    await session.refreshLibrary();
    session.filesChanged();
    session.refreshStatus();
    toast(`Added “${name}” from the library to this project`);
  }

  editor.on('block:drag:stop', (cmp: any, block: any) => {
    const id = String(block?.id || '');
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
            media: preview || MEDIA,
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
              'data-mah-block': `${MAH_LIB_PREFIX}${name}`,
              title: 'From the shared library — copied into this project when you drop or click it',
            },
          } as any);
        });
    } catch {
      // No library yet.
    }
  };
  editor.on(evMahState, () => paintMahLibrary());

  editor.on('workspace:library-changed', () => {
    mahLibKey = '';
    paintMahLibrary();
  });
  editor.on(evState, () => paintMahLibrary());
}
