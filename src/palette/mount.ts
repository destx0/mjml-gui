/** The palette with everything the app itself brings; Studio, the PNG fixer and Send add their own while open. */
import type { Editor } from 'grapesjs';
import type { Route } from '../workspace/router';
import type { Session } from '../workspace/session';
import type { Home } from '../workspace/ui/home';
import type { Topbar } from '../workspace/ui/topbar';
import { mountPalette } from '.';
import { provideApp } from './sources/app';
import { provideCompat } from './sources/compat';
import { provideEmail } from './sources/email';
import { provideFiles } from './sources/files';
import { provideInboxes } from './sources/inboxes';
import { provideLayouts } from './sources/layouts';
import { provideCodeEditors } from './sources/monaco';
import { createOpeners } from './sources/open';
import { provideViews } from './sources/views';

export interface AppPaletteParts {
  session: Session;
  home: Home;
  topbar: Topbar;
  go: (route: Route) => unknown;
}

export function mountAppPalette(editor: Editor, { session, home, topbar, go }: AppPaletteParts): () => void {
  const open = createOpeners(editor, session, go, home.isShown);
  const offs = [
    mountPalette(),
    provideApp({ editor, session, go, isHome: home.isShown }),
    provideFiles({ editor, session, go, home, topbar, open }),
    provideEmail(editor, session, open),
    provideCodeEditors(),
    provideCompat(go, open.inEmail),
    provideInboxes(editor),
    provideViews(),
    provideLayouts(),
  ];
  return () => offs.forEach((off) => off());
}
