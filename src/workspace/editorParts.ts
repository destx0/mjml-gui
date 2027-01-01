/** What an open email has around it: the top bar, the project's files and versions, the code's views, its blocks and images. */
import type { Editor } from 'grapesjs';
import { ensureCodeDock } from '../codeEditor/codeMode';
import { mountEmailMenus } from '../contextMenu/email';
import { bindLayoutEditor } from '../layouts/registry';
import { provideEmail } from '../palette/sources/email';
import { createOpeners } from '../palette/sources/open';
import { setTemplateDataStore } from '../templating';
import { mountPathBar } from '../ui/pathBar';
import type { Shell } from '../ui/shellRef';
import { mountVariantBoard } from '../ui/variants/board';
import type { Session } from './session';
import type { WorkspaceApp } from './start';
import { bindProjectAssets } from './ui/assets';
import { createComponentBlocks } from './ui/blocks';
import { mountCodeViews } from './ui/codeViews';
import { createPages } from './ui/pages';
import { createProjectVersions } from './ui/projectVersions';
import { createTopbar } from './ui/topbar';
import { LIBRARY_ID } from './workspace';

/** "Preview with data": sample data lives next to the open email. */
function keepSampleData(editor: Editor, session: Session) {
  const open = () => {
    const { project, file } = session.state;
    return project && file ? { project, ...session.diskFile(file) } : null;
  };
  setTemplateDataStore({
    key: () => {
      const { project, file } = session.state;
      return project && file ? `${project.id}/${file.kind}/${file.name}` : 'none';
    },
    async load() {
      const at = open();
      return at && at.project.readData(at.kind, at.name);
    },
    async save(text) {
      const at = open();
      if (!at) return;
      await at.project.writeData(at.kind, at.name, text.endsWith('\n') ? text : `${text}\n`);
      session.refreshStatus();
    },
  }, editor);
}

export function mountEditorParts(editor: Editor, app: WorkspaceApp, shell: Shell): void {
  const { session, home, go } = app;
  // The docks of the workspace on screen.
  bindLayoutEditor(editor);
  keepSampleData(editor, session);
  const pages = (app.files = createPages(editor, session, () => (pages.close(), home.show())));
  // The code view's sidebar: Files (what the open file uses + the tree), Changes, Graph.
  const versions = createProjectVersions(editor, session, shell);
  const dock = ensureCodeDock(editor);
  const codeViews =
    dock &&
    mountCodeViews(editor, session, dock, versions, {
      onOpenLibrary: () => void session.library().then(() => session.openProject(LIBRARY_ID)),
    });
  editor.on('destroy', () => codeViews?.destroy());
  app.topbar = createTopbar(editor, session, versions, () => home.show(), (anchor) => pages.toggle(anchor), app.views);
  createComponentBlocks(editor, session);
  bindProjectAssets(editor, session);
  editor.on('destroy', provideEmail(editor, session, createOpeners(editor, session, go, home.isShown)));
  editor.on('destroy', mountEmailMenus(editor));
  mountPathBar(editor);
  mountVariantBoard(editor);
}
