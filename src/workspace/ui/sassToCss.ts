/** A project from before v1.101 has Sass stylesheets: offered as plain CSS, once, with nothing looking different. */
import type { Editor } from 'grapesjs';
import { onProject } from '../projectSass';
import type { Session } from '../session';
import { dialog, el, toast, W } from './kit';

async function turn(session: Session): Promise<void> {
  const { project, workspace } = session.state;
  if (!project || !workspace) return;
  await session.flush();
  const { files, problems } = await onProject(project, project.isLibrary ? null : await session.library());
  if (problems.length) {
    const list = el('ul', { class: `${W}-hint` }, ...problems.slice(0, 12).map((p) => el('li', {}, p)));
    await dialog({
      title: 'A few things have no CSS of their own',
      body: el('div', { class: `${W}-form` }, el('p', {}, 'Nothing was changed. Write these by hand first, then try again.'), list, ...(problems.length > 12 ? [el('p', { class: `${W}-hint` }, `And ${problems.length - 12} more.`)] : [])),
      buttons: [{ label: 'Close', value: '', primary: true }],
    });
    return;
  }
  if (!files) return toast('This project has no Sass stylesheets');
  await session.reload();
  toast(`${files} stylesheet${files === 1 ? ' is' : 's are'} plain CSS now. The version before is under Versions.`, { kind: 'done', ms: 8000 });
}

export const sassToCss = (session: Session): Promise<void> => turn(session).catch((err) => toast(`Couldn’t turn the styles into CSS: ${err?.message || err}`, { kind: 'error' }));

/** Says it once for each project opened that still has some. */
export function offerCss(editor: Editor, session: Session, evFiles: string): void {
  const asked = new Set<string>();
  editor.on(evFiles, async () => {
    const project = session.state.project;
    if (!project || asked.has(project.id)) return;
    asked.add(project.id);
    const sass = (await project.stylesheets().catch(() => [])).some((p) => /\.s[ac]ss$/i.test(p));
    if (sass && session.state.project === project) toast('This project’s styles are Sass, which mahMail no longer reads. Turn them into plain CSS to see them again?', { ms: 60_000, action: 'Turn into CSS', onAction: () => void sassToCss(session) });
  });
}
