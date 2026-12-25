/**
 * Addresses for the app's places, kept in sync with what's open (History API):
 *
 *   /                                   Projects
 *   /projects/<id>                      a project (its first file)
 *   /projects/<id>/emails/<name>        an email
 *   /projects/<id>/components/<name>    a component
 *   /library[/components/<name>]        the shared library
 *   /compatibility[/<feature>]            Compatibility (?q= search)
 *   /compatibility/this-email[/<feature>] …what the open email uses
 *   /send                               Send test, over the last project
 *   /studio                             Studio: any email HTML, code + previews + tools
 *                                       (/check, /tools, and /minify in Split: old addresses)
 *   /png                                PNG fixer: resize PNGs onto a transparent canvas
 *   /can-i-email/…                        old name, still opens it
 *
 * Opening a project or another file adds a history entry; Back/Forward and
 * reloads land on the same place. The guide and Send test sit over the editor:
 * closing them goes back to the email they were opened from.
 */
import type { Editor } from 'grapesjs';
import { GuidePlace, closeCompatGuide } from '../compat/guideState';
import {
  cmdCompatGuide,
  cmdPngFixer,
  cmdSendPanel,
  cmdSettings,
  cmdStudio,
  evCompatGuide,
  evPngFixer,
  evSendPanel,
  evSettings,
  evStudio,
} from '../core/contracts';
import { appPreferences } from '../settings/preferences';
import { SettingsSectionId, isSettingsSection } from '../settings/sectionMeta';
import { Session, evRenamed, evState, OpenFile } from './session';
import { setCovered } from '../ui/cover';
import type { Home } from './ui/home';
import { LIBRARY_ID } from './workspace';

export type Route =
  | { view: 'home' }
  /** `edit`: the library in the editor, without a file (its address shows its components). */
  | { view: 'project'; project: string; file?: OpenFile; edit?: boolean }
  | ({ view: 'guide' } & GuidePlace)
  | { view: 'send' }
  /** `split`: the old /minify address (Studio with input and output side by side). */
  | { view: 'studio'; mode?: 'split' }
  | { view: 'png' }
  | { view: 'settings'; section?: SettingsSectionId };

const GUIDE = 'compatibility';
/** The page's old address: links to it still open it. */
const OLD_GUIDE = 'can-i-email';
const THIS_EMAIL = 'this-email';
const SEND = 'send';
const STUDIO = 'studio';
const PNG = 'png';
const SETTINGS = 'settings';
/** Studio's old addresses (the Email checker and Minify pages it replaced). */
const OLD_STUDIO = ['check', 'tools'];
const OLD_MINIFY = 'minify';
const FOLDER: Record<OpenFile['kind'], string> = { email: 'emails', component: 'components' };
const APP = 'mahMail';

const decode = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};
const enc = encodeURIComponent;

export function parseRoute(pathname: string, search = ''): Route {
  const [a, b, c, d] = pathname.split('/').filter(Boolean).map(decode);
  if (a === GUIDE || a === OLD_GUIDE) {
    const email = b === THIS_EMAIL;
    return { view: 'guide', tab: email ? 'email' : 'features', slug: (email ? c : b) || '', query: new URLSearchParams(search).get('q') || '' };
  }
  const project = (id: string, folder?: string, name?: string): Route => {
    const kind = (Object.keys(FOLDER) as OpenFile['kind'][]).find((k) => FOLDER[k] === folder);
    return { view: 'project', project: id, file: kind && name ? { kind, name } : undefined };
  };
  if (a === SEND && !b) return { view: 'send' };
  if ((a === STUDIO || OLD_STUDIO.includes(a)) && !b) return { view: 'studio' };
  if (a === OLD_MINIFY && !b) return { view: 'studio', mode: 'split' };
  if (a === PNG && !b) return { view: 'png' };
  if (a === SETTINGS && !c) {
    if (!b) return { view: 'settings' };
    if (isSettingsSection(b)) return { view: 'settings', section: b === 'general' ? undefined : b };
  }
  if (a === 'library') return project(LIBRARY_ID, b, c);
  if (a === 'projects' && b) return project(b, c, d);
  return { view: 'home' };
}

export function routePath(route: Route): string {
  if (route.view === 'send') return `/${SEND}`;
  if (route.view === 'studio') return `/${STUDIO}`;
  if (route.view === 'png') return `/${PNG}`;
  if (route.view === 'settings') return route.section && route.section !== 'general' ? `/${SETTINGS}/${enc(route.section)}` : `/${SETTINGS}`;
  if (route.view === 'guide') {
    const parts = [GUIDE, route.tab === 'email' ? THIS_EMAIL : '', route.slug].filter(Boolean).map(enc);
    return `/${parts.join('/')}${route.query ? `?q=${enc(route.query)}` : ''}`;
  }
  if (route.view === 'project') {
    const base = route.project === LIBRARY_ID ? '/library' : `/projects/${enc(route.project)}`;
    return route.file ? `${base}/${FOLDER[route.file.kind]}/${enc(route.file.name)}` : base;
  }
  // The projects list has its own address: a bare `/` opens Studio.
  return '/projects';
}

const here = () => routePath(parseRoute(location.pathname, location.search));

export function createRouter(editor: Editor, session: Session, home: Home) {
  /** >0 while following the address: changes then replace the entry instead of adding one. */
  let applying = 0;
  /** The editor/projects place last put in the address. */
  let base: Route | null = null;
  /** The guide's place while it's open. */
  let guide: GuidePlace | null = null;
  /** Whether Send test is open (it owns the address meanwhile). */
  let sending = false;
  /** Whether Studio is open (it owns the address meanwhile). */
  let studio = false;
  /** Whether the PNG fixer is open (it owns the address meanwhile). */
  let png = false;
  /** Active Settings section while Settings is open (null when closed). */
  let settingsSection: SettingsSectionId | null = null;
  /** Our own `history.back()` (closing the guide or Send test): nothing to follow. */
  let ownBack = false;

  const go = (path: string, replace: boolean, state: Record<string, unknown> = {}) => {
    if (path === here()) return replace && history.replaceState({ ...history.state, ...state }, '');
    replace ? history.replaceState({ ...history.state, ...state }, '', path) : history.pushState(state, '', path);
  };

  const title = () => {
    setCovered(editor, 'page', !!(guide || sending || studio || png || settingsSection));
    const { project, projectName, file } = session.state;
    if (guide) document.title = `Compatibility · ${APP}`;
    else if (sending) document.title = `Send test · ${APP}`;
    else if (studio) document.title = `Studio · ${APP}`;
    else if (png) document.title = `PNG fixer · ${APP}`;
    else if (settingsSection) document.title = `Settings · ${APP}`;
    else if (home.isLibrary()) document.title = `Library · ${APP}`;
    else if (!session.state.workspace || !project) document.title = APP;
    else document.title = [file?.name, project.id === LIBRARY_ID ? 'Library' : projectName, APP].filter(Boolean).join(' · ');
  };

  /** What's open in the editor / projects screen (null on the welcome screen: keep the address asked for). */
  const current = (): Route | null => {
    const { workspace, project, file } = session.state;
    if (!workspace) return null;
    if (home.isLibrary()) return { view: 'project', project: LIBRARY_ID };
    if (!project || home.isShown()) return { view: 'home' };
    return { view: 'project', project: project.id, file: file || undefined };
  };

  const sync = () => {
    title();
    const next = current();
    if (!next) return;
    const prev = base;
    base = next;
    if (guide || sending || studio || png || settingsSection) return; // an overlay owns the address until it closes
    // Opening a project shows `/projects/x` for a moment, then its first file: one entry.
    const fillIn = prev?.view === 'project' && next.view === 'project' && prev.project === next.project && !prev.file && next.project !== LIBRARY_ID;
    go(routePath(next), applying > 0 || !prev || fillIn);
  };

  editor.on(evState, sync);
  // A renamed file keeps its history entry (the old name would lead nowhere).
  editor.on(evRenamed, () => {
    applying++;
    sync();
    applying--;
  });

  editor.on(evCompatGuide, (place: GuidePlace | null) => {
    if (place) {
      const opening = !guide;
      guide = place;
      title();
      go(routePath({ view: 'guide', ...place }), applying > 0 || !opening, opening && !applying ? { guide: true } : {});
      return;
    }
    // Closed by the user: back to where it was opened from.
    guide = null;
    title();
    if (history.state?.guide) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evSendPanel, (open: boolean) => {
    if (open) {
      if (sending) return;
      sending = true;
      title();
      go(routePath({ view: 'send' }), applying > 0, applying ? {} : { send: true });
      return;
    }
    if (!sending) return;
    sending = false;
    title();
    if (applying) return; // closed because the address moved on: it's already right
    // Closed by the user: back to where it was opened from.
    if (history.state?.send) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evStudio, (open: boolean) => {
    if (open) {
      if (studio) return;
      if (png) {
        applying++;
        editor.stopCommand(cmdPngFixer);
        applying--;
      }
      if (settingsSection) {
        applying++;
        editor.stopCommand(cmdSettings);
        applying--;
      }
      studio = true;
      title();
      go(routePath({ view: 'studio' }), applying > 0, applying ? {} : { studio: true });
      // An old address (/check, /tools, /minify) becomes /studio in place.
      if (location.pathname !== routePath({ view: 'studio' })) history.replaceState(history.state, '', routePath({ view: 'studio' }));
      return;
    }
    if (!studio) return;
    studio = false;
    title();
    if (applying) return;
    if (history.state?.studio) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evPngFixer, (open: boolean) => {
    if (open) {
      if (png) return;
      // One full-screen page at a time: opening this one (the app menu) closes Studio.
      if (studio) {
        applying++;
        editor.stopCommand(cmdStudio);
        applying--;
      }
      if (settingsSection) {
        applying++;
        editor.stopCommand(cmdSettings);
        applying--;
      }
      png = true;
      title();
      go(routePath({ view: 'png' }), applying > 0, applying ? {} : { png: true });
      return;
    }
    if (!png) return;
    png = false;
    title();
    if (applying) return;
    if (history.state?.png) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evSettings, (section: SettingsSectionId | null) => {
    if (section) {
      const opening = !settingsSection;
      if (opening) {
        if (studio) {
          applying++;
          editor.stopCommand(cmdStudio);
          applying--;
        }
        if (png) {
          applying++;
          editor.stopCommand(cmdPngFixer);
          applying--;
        }
      }
      settingsSection = section;
      title();
      go(routePath({ view: 'settings', section }), applying > 0 || !opening, opening && !applying ? { settings: true } : {});
      return;
    }
    if (!settingsSection) return;
    settingsSection = null;
    title();
    if (applying) return;
    if (history.state?.settings) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  async function follow(route: Route) {
    applying++;
    try {
      if (route.view === 'send') {
        guide && (closeCompatGuide(), (guide = null));
        studio && editor.stopCommand(cmdStudio);
        png && editor.stopCommand(cmdPngFixer);
        settingsSection && editor.stopCommand(cmdSettings);
        editor.runCommand(cmdSendPanel);
        return;
      }
      sending && editor.stopCommand(cmdSendPanel);
      if (route.view === 'studio') {
        guide && (closeCompatGuide(), (guide = null));
        png && editor.stopCommand(cmdPngFixer);
        settingsSection && editor.stopCommand(cmdSettings);
        editor.runCommand(cmdStudio, { mode: route.mode, force: true });
        return;
      }
      studio && editor.stopCommand(cmdStudio);
      if (route.view === 'png') {
        guide && (closeCompatGuide(), (guide = null));
        settingsSection && editor.stopCommand(cmdSettings);
        editor.runCommand(cmdPngFixer);
        return;
      }
      png && editor.stopCommand(cmdPngFixer);
      if (route.view === 'settings') {
        guide && (closeCompatGuide(), (guide = null));
        editor.runCommand(cmdSettings, { section: route.section || 'general', force: true });
        return;
      }
      settingsSection && editor.stopCommand(cmdSettings);
      if (route.view === 'guide') {
        editor.runCommand(cmdCompatGuide, { slug: route.slug || undefined, tab: route.tab, query: route.query });
        return;
      }
      if (guide) {
        guide = null;
        closeCompatGuide();
      }
      if (route.view === 'home') {
        if (session.state.workspace && (session.state.project || !home.isShown())) await home.show();
      } else await home.open(route.project, route.file, route.edit);
    } finally {
      applying--;
      sync();
    }
  }

  addEventListener('popstate', () => {
    if (ownBack) {
      ownBack = false;
      // A page opened over another one (Settings from Studio): that one again.
      const under = parseRoute(location.pathname, location.search);
      if (under.view === 'studio' || under.view === 'png') {
        void follow(under);
        return;
      }
      // Settle on what's open (it may have changed while the guide showed).
      applying++;
      sync();
      applying--;
      return;
    }
    follow(parseRoute(location.pathname, location.search));
  });

  /** First load: open what the address names (Studio on a bare `/`). */
  async function start() {
    const route = parseRoute(location.pathname, location.search);
    applying++;
    try {
      if (route.view === 'project') await home.start({ kind: 'project', id: route.project, file: route.file });
      else if (route.view === 'send') {
        await home.start({ kind: 'resume' });
        // Needs an open email to sit over; on the projects screen, stay there.
        home.isShown() || editor.runCommand(cmdSendPanel);
      } else if (route.view === 'studio') {
        await home.start({ kind: 'resume' });
        editor.runCommand(cmdStudio, { mode: route.mode });
      } else if (route.view === 'png') {
        await home.start({ kind: 'resume' });
        editor.runCommand(cmdPngFixer);
      } else if (route.view === 'settings') {
        await home.start({ kind: 'resume' });
        editor.runCommand(cmdSettings, { section: route.section });
      } else if (route.view === 'home') {
        // Opening the app at `/` lands on Studio by default (Settings → General).
        const first = location.pathname === '/' ? appPreferences.get().startupPage : 'projects';
        if (first === 'projects') await home.start({ kind: 'home' });
        else {
          await home.start({ kind: 'resume' });
          if (first === 'studio') editor.runCommand(cmdStudio);
          else if (first === 'png') editor.runCommand(cmdPngFixer);
          else if (first === 'compatibility') editor.runCommand(cmdCompatGuide, { tab: 'features' });
        }
      }
      else {
        await home.start({ kind: 'resume' });
        editor.runCommand(cmdCompatGuide, { slug: route.slug || undefined, tab: route.tab, query: route.query });
      }
    } finally {
      applying--;
      sync();
    }
  }

  /** Goes to a place and puts it in the address (the palette). */
  function open(route: Route) {
    const path = routePath(route);
    if (path !== here()) history.pushState({}, '', path);
    return follow(route);
  }

  return { start, go: follow, open };
}

export type Router = ReturnType<typeof createRouter>;
