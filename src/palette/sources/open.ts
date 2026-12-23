/** Opening a file, a stylesheet or a line from anywhere in the app: whatever page is open makes way. */
import type { Editor } from 'grapesjs';
import { getCodeDock } from '../../codeEditor/toggleCodeDock';
import { cmdStudio } from '../../core/contracts';
import { getShell } from '../../ui/shell';
import type { Route } from '../../workspace/router';
import type { OpenFile, Session } from '../../workspace/session';
import { openStylesheetEditor } from '../../workspace/ui/stylesheets';
import { isPageOpen } from './app';
import { goToLine } from './monaco';

/** What Studio's command gives back, by what is used here (a type import would tie the chunks). */
type StudioPage = { openDoc: (id: string, line?: number) => Promise<boolean> };
export type StyleScope = 'project' | 'library';

export interface Openers {
  /** The open project's editor is on screen, nothing over it. */
  inEmail: () => boolean;
  file: (project: string, file: OpenFile) => unknown;
  /** Shows a line of its code. */
  fileAt: (project: string, file: OpenFile, line: number) => Promise<void>;
  style: (project: string, path: string, scope: StyleScope, line?: number) => Promise<void>;
  studio: (id: string, line?: number) => Promise<void>;
}

export function createOpeners(editor: Editor, session: Session, go: (route: Route) => unknown, isHome: () => boolean): Openers {
  const inEmail = () => !!session.state.project && !isHome() && !isPageOpen(editor);
  const code = () => getCodeDock(editor)?.el;
  const file = (project: string, f: OpenFile) => {
    getCodeDock(editor)?.closeStylesheet();
    return go({ view: 'project', project, file: f });
  };
  return {
    inEmail,
    file,
    async fileAt(project, f, line) {
      await file(project, f);
      getShell(editor)?.setCodeOpen(true);
      getCodeDock(editor)?.showTab('source');
      await goToLine(line, code);
    },
    async style(project, path, scope, line = 0) {
      const open = session.state.project;
      if (open?.id !== project && !(scope === 'library' && open)) await go({ view: 'project', project, edit: true });
      else if (!inEmail()) await go({ view: 'project', project: open!.id, file: session.state.file || undefined });
      getShell(editor)?.setCodeOpen(true);
      await openStylesheetEditor(editor, session, path, { scope: session.state.project?.isLibrary ? 'library' : scope });
      if (line) await goToLine(line, code);
    },
    async studio(id, line = 0) {
      await go({ view: 'studio' });
      const page = editor.runCommand(cmdStudio, { force: true }) as StudioPage | undefined;
      await page?.openDoc(id, line);
    },
  };
}
